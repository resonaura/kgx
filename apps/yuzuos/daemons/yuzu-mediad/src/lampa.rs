// SPDX-License-Identifier: Apache-2.0
use crate::cub_lampa::parse_lampa_worker_output;
use crate::rpc::MediaDaemonState;
use crate::types::{CubConfig, LampaPluginEntry, MediaItem, StreamSource};
use reqwest::Url;
use serde::Serialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tokio::sync::{watch, Mutex as AsyncMutex};
use tokio::time::timeout;

const RESOLVE_TIMEOUT: Duration = Duration::from_secs(48);
const CACHE_TTL: Duration = Duration::from_secs(300);
const CACHE_LIMIT: usize = 32;

struct CachedResolve {
    stored_at: Instant,
    sources: Vec<StreamSource>,
    report: Report,
}

/// Serializes extension lookups, cancels superseded in-flight lookups immediately,
/// and caches recently resolved stream offers for snappy Play/Detail handoffs.
pub struct LampaCoordinator {
    active: AsyncMutex<()>,
    generation: watch::Sender<u64>,
    cache: Mutex<HashMap<String, CachedResolve>>,
}

impl Default for LampaCoordinator {
    fn default() -> Self {
        let (generation, _) = watch::channel(0u64);
        Self {
            active: AsyncMutex::new(()),
            generation,
            cache: Mutex::new(HashMap::new()),
        }
    }
}

impl LampaCoordinator {
    pub fn invalidate_cache(&self) {
        if let Ok(mut guard) = self.cache.lock() { guard.clear(); }
    }

    fn get_cached(&self, key: &str) -> Option<(Vec<StreamSource>, Report)> {
        let mut guard = self.cache.lock().ok()?;
        let entry = guard.get(key)?;
        if entry.stored_at.elapsed() <= CACHE_TTL {
            return Some((entry.sources.clone(), entry.report.clone()));
        }
        guard.remove(key);
        None
    }

    fn put_cached(&self, key: String, sources: &[StreamSource], report: &Report) {
        if sources.is_empty() || report.status != "resolved" { return; }
        if let Ok(mut guard) = self.cache.lock() {
            guard.retain(|_, v| v.stored_at.elapsed() <= CACHE_TTL);
            if guard.len() >= CACHE_LIMIT {
                if let Some(oldest) = guard.iter().min_by_key(|(_, v)| v.stored_at).map(|(k, _)| k.clone()) {
                    guard.remove(&oldest);
                }
            }
            guard.insert(key, CachedResolve { stored_at: Instant::now(), sources: sources.to_vec(), report: report.clone() });
        }
    }

    fn next_generation(&self) -> (u64, watch::Receiver<u64>) {
        let mut next = 0u64;
        self.generation.send_modify(|cur| { *cur = cur.saturating_add(1); next = *cur; });
        (next, self.generation.subscribe())
    }
}

#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub status: &'static str,
    pub enabled: usize,
    pub loaded: u64,
    pub tickets_issued: usize,
    pub tickets_failed: usize,
    pub authorization: Option<bool>,
    pub offers: Option<u64>,
    pub plugin_errors: u64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub providers: Vec<String>,
}

pub fn web_url(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    (matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

pub fn is_web_url(raw: &str) -> bool {
    web_url(raw).is_some()
}

pub struct MovieReference<'a> {
    pub tmdb_id: Option<u64>,
    pub kinopoisk_id: Option<u64>,
    pub release_date: Option<&'a str>,
    pub source: Option<&'a str>,
    pub audio: Option<&'a str>,
    pub preferred_providers: &'a [String],
}

pub async fn resolve(
    state: &MediaDaemonState,
    plugins: &[LampaPluginEntry],
    cub: Option<&CubConfig>,
    item: &MediaItem,
    episode: (Option<u32>, Option<u32>),
    reference: MovieReference<'_>,
) -> (Vec<StreamSource>, Report) {
    let plugins: Vec<_> = plugins
        .iter()
        .filter(|p| p.enabled)
        .filter_map(|p| web_url(&p.url).map(|url| (p, url)))
        .collect();
    let mut report = Report {
        enabled: plugins.len(),
        ..Report::default()
    };
    if plugins.is_empty() {
        report.status = "no_plugins";
        return (Vec::new(), report);
    }
    if !state.lampa_worker_path.is_file() {
        report.status = "worker_missing";
        return (Vec::new(), report);
    }

    let cache_key = {
        let mut h = Sha256::new();
        for (p, _) in &plugins {
            h.update(p.url.as_bytes());
            h.update([0]);
        }
        h.update(cub.map_or("", |c| c.email.as_str()).as_bytes());
        format!(
            "{}:{:?}:{:?}:{:?}:{}:{}:{:x}",
            item.imdb_id,
            reference.tmdb_id,
            episode.0,
            episode.1,
            reference.source.unwrap_or("").trim().to_ascii_lowercase(),
            reference.audio.unwrap_or("").trim().to_ascii_lowercase(),
            h.finalize(),
        )
    };
    if let Some(hit) = state.lampa.get_cached(&cache_key) {
        return hit;
    }

    let (my_gen, mut rx) = state.lampa.next_generation();
    let _slot = state.lampa.active.lock().await;
    if *rx.borrow() != my_gen {
        report.status = "cancelled";
        return (Vec::new(), report);
    }

    let mut scopes = Vec::new();
    let mut tickets = Map::new();
    let mut entries = Vec::new();
    let mut timeout_stage = "ticket_timeout";
    let wait_superseded = async {
        while rx.changed().await.is_ok() {
            if *rx.borrow() != my_gen {
                break;
            }
        }
    };
    let work = timeout(RESOLVE_TIMEOUT, async {
        for (plugin, mut url) in plugins {
            let _ = url.set_scheme("https");
            let mut grants = Map::new();
            if let (Some(cub), Some(host)) = (cub, url.domain()) {
                for aud in [host.to_owned(), format!("api.{host}")] {
                    if !tickets.contains_key(&aud) {
                        let value = state.tickets.issue(state, &json!({ "aud": aud })).await
                            .ok().and_then(|result| result["ticket"].as_str().map(str::to_owned));
                        if value.is_some() {
                            report.tickets_issued += 1;
                        } else {
                            report.tickets_failed += 1;
                        }
                        tickets.insert(aud.clone(), json!(value));
                    }
                    if let Some(ticket) = tickets[&aud].as_str() {
                        grants.insert(aud, json!(ticket));
                    }
                }
                if !state.store.lock().unwrap().get_cub().ok().flatten().is_some_and(|current| current.token == cub.token) {
                    return Err("account_changed");
                }
            }
            let mut hash = Sha256::new();
            hash.update(cub.map_or("", |account| account.email.as_str()));
            hash.update([0]);
            hash.update(cub.and_then(|account| account.profile_id.as_deref()).unwrap_or(""));
            hash.update([0]);
            hash.update(plugin.url.as_bytes());
            let scope = format!("{:x}", hash.finalize());
            let saved = state.store.lock().unwrap().lampa_session(&scope).map_err(|_| "session_storage_error")?;
            scopes.push(scope);
            entries.push(json!({ "url": url.as_str(), "original": plugin.url, "tickets": grants, "storage": saved }));
        }
        let (season, episode) = episode;
        let year = item.year;
        let release_date = reference.release_date
            .filter(|date| chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").is_ok())
            .map(str::to_owned).unwrap_or_else(|| format!("{year:04}"));
        let is_series = matches!(item.kind, crate::types::MediaKind::Series) || season.is_some();
        let mut movie = json!({
            "id": reference.tmdb_id.map_or_else(|| json!(item.imdb_id), |id| json!(id)),
            "imdb_id": item.imdb_id,
            "kp_id": reference.kinopoisk_id,
            "title": item.localized_title.as_deref().unwrap_or(&item.title),
            "original_title": item.title,
            "name": item.localized_title.as_deref().unwrap_or(&item.title),
            "original_name": item.title,
            "img": item.poster,
            "image": item.poster,
            "poster": item.poster,
            "backdrop": item.backdrop,
            "year": year,
            "kind": item.kind.as_str(),
            "number_of_seasons": if is_series { item.seasons.len().max(1) } else { 0 },
            "season": season,
            "episode": episode,
        });
        if is_series {
            movie["first_air_date"] = json!(release_date);
            movie["serial"] = json!(1);
        } else {
            movie["release_date"] = json!(release_date);
        }
        let payload = json!({
            "plugins": entries,
            "source": reference.source.filter(|name| name.len() <= 80),
            "preferredProviders": reference.preferred_providers,
            "voice": reference.audio.filter(|name| name.len() <= 80),
            "movie": movie,
            "account": { "email": cub.map(|c| c.email.as_str()).filter(|email| email.contains('@')) },
        });
        timeout_stage = "timeout";
        crate::lampa_broker::run(&state.lampa_worker_path, payload).await
    });
    let resolve_started = Instant::now();
    let outcome = tokio::select! {
        biased;
        _ = wait_superseded => {
            report.status = "cancelled";
            return (Vec::new(), report);
        }
        res = work => res,
    };
    let resolve_ms = resolve_started.elapsed().as_secs_f64() * 1000.0;
    report.status = match outcome {
        Ok(Ok(raw)) => {
            let store = state.store.lock().unwrap();
            let changed = store.get_cub().ok().flatten().as_ref().map(|account| &account.token)
                != cub.map(|account| &account.token);
            if changed {
                report.status = "account_changed";
                return (Vec::new(), report);
            }
            if let Some(items) = raw["storage"].as_array() {
                for (scope, value) in scopes.iter().zip(items) {
                    if let Err(error) = store.set_lampa_session(scope, value) {
                        log::warn!("Could not retain Lampa extension state: {}", error.root_cause());
                    }
                }
            }
            drop(store);
            let (mut sources, mut final_report) = summarize(&raw, report);
            if let Some(first) = sources.first() {
                let pname = first.server.as_deref().unwrap_or(&first.label);
                state.profiler.record_probe(
                    &state.store,
                    pname,
                    "online",
                    true,
                    Some(resolve_ms),
                    None,
                    Some(first.url.clone()),
                );
            } else if let Some(req_src) = reference.source {
                state.profiler.record_probe(&state.store, req_src, "online", false, None, None, None);
            }
            for s in &sources {
                if let Some(srv) = &s.server {
                    state.profiler.register_sample_url(srv, &s.url);
                }
            }
            sources.sort_by(|a, b| {
                let sa = state.profiler.score_of(a.server.as_deref().unwrap_or(&a.label));
                let sb = state.profiler.score_of(b.server.as_deref().unwrap_or(&b.label));
                sb.total_cmp(&sa)
            });
            final_report.providers.sort_by(|a, b| {
                state.profiler.score_of(b).total_cmp(&state.profiler.score_of(a))
            });
            state.lampa.put_cached(cache_key, &sources, &final_report);
            return (sources, final_report);
        }
        Ok(Err(stage)) => stage,
        Err(_) => timeout_stage,
    };
    (Vec::new(), report)
}

fn summarize(raw: &Value, mut report: Report) -> (Vec<StreamSource>, Report) {
    report.loaded = raw["loaded"].as_u64().unwrap_or_default();
    report.authorization = raw["authorization"].as_bool();
    report.offers = raw["offers"].as_u64();
    report.plugin_errors = raw["errorCount"].as_u64().unwrap_or_default();
    if let Some(list) = raw["providers"].as_array() {
        report.providers = list
            .iter()
            .filter_map(|v| v.as_str().map(str::trim))
            .filter(|s| !s.is_empty() && s.len() <= 80)
            .map(str::to_owned)
            .take(24)
            .collect();
    }
    let sources = parse_lampa_worker_output(raw);
    report.status = if !raw["sources"].is_array() {
        "worker_invalid_reply"
    } else if !sources.is_empty() {
        "resolved"
    } else if report.authorization == Some(false) {
        "authorization_required"
    } else if report.loaded == 0 {
        "plugin_load_failed"
    } else if report.offers.is_some_and(|count| count > 0) {
        "offers_only"
    } else if report.tickets_failed > 0 && report.tickets_issued == 0 {
        "ticket_failed"
    } else if report.plugin_errors > 0 {
        "plugin_failed"
    } else if report.offers == Some(0) {
        "no_offers"
    } else {
        "unresolved"
    };
    (sources, report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rpc::dispatch;
    use crate::store::MediaStore;
    use std::path::Path;
    use std::sync::Arc;

    #[tokio::test]
    async fn rpc_distinguishes_missing_worker_and_plugin_results() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().canonicalize().unwrap().join("fixture.mjs");
        let store = MediaStore::open(Path::new(":memory:")).unwrap();
        store
            .replace_lampa_plugins(&[LampaPluginEntry {
                url: "https://extension.example/".into(),
                name: "Fixture".into(),
                enabled: true,
                source: "manual".into(),
            }])
            .unwrap();
        let state =
            Arc::new(MediaDaemonState::new(store, dir.path().into(), path.clone()).unwrap());
        let resolve = |title| {
            dispatch(
                &state,
                "sources.resolve",
                json!({
                    "imdbId": "tt1234567", "title": title, "year": 2026, "tmdbId": 123,
                }),
            )
        };
        let missing = resolve("Fixture").await.unwrap();
        assert_eq!(missing["lampa"]["status"], "worker_missing");
        assert_eq!(missing["sources"], json!([]));

        std::fs::write(
            &path,
            r#"
import { createInterface } from 'node:readline';
const lines = createInterface({ input: process.stdin });
const raw = await new Promise((resolve) => lines.once('line', resolve));
const {movie, plugins} = JSON.parse(raw);
if (movie.id !== 123 || movie.imdb_id !== 'tt1234567' || plugins.length !== 1) process.exit(2);
const authorization = movie.title !== 'Sign-in required';
const offers = authorization ? 2 : null;
const sources = movie.title === 'Playable' ? [
  {url:'https://video.example/master.m3u8', quality:'1080p',
    dubs:[{language:'en'}], subtitles:[{language:'uk', url:'https://video.example/sub.vtt'}]},
  {url:'file:///should-not-be-playable.mp4'}
] : [];
console.log(JSON.stringify({kind:"result", authorization, offers, sources, loaded:1, errorCount:0}));
process.exit(0);
"#,
        )
        .unwrap();
        let offered = resolve("Fixture").await.unwrap();
        assert_eq!(offered["lampa"]["status"], "offers_only");
        assert_eq!(offered["lampa"]["offers"], 2);
        assert_eq!(offered["sources"], json!([]));
        let login = resolve("Sign-in required").await.unwrap();
        assert_eq!(login["lampa"]["status"], "authorization_required");
        let playable = resolve("Playable").await.unwrap();
        assert_eq!(playable["lampa"]["status"], "resolved");
        let sources = playable["sources"].as_array().unwrap();
        assert_eq!(sources.len(), 1);
        assert_eq!(sources[0]["audioTracks"][0]["language"], "en");
        assert_eq!(sources[0]["subtitleTracks"][0]["language"], "uk");
    }

    #[tokio::test]
    async fn lampa_sessions_persist_across_consecutive_resolves() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().canonicalize().unwrap().join("session-fixture.mjs");
        let store = MediaStore::open(Path::new(":memory:")).unwrap();
        store.replace_lampa_plugins(&[LampaPluginEntry { url: "https://extension.example/".into(), name: "Fixture".into(), enabled: true, source: "manual".into() }]).unwrap();
        std::fs::write(&path, r#"import { createInterface } from 'node:readline';
const raw = await new Promise((r) => createInterface({ input: process.stdin }).once('line', r));
const prior = JSON.parse(raw).plugins[0].storage ?? {};
const count = Number(prior.calls ?? 0) + 1;
const sources = count >= 2 ? [{ url: 'https://video.example/ok.m3u8', quality: '1080p' }] : [];
console.log(JSON.stringify({ kind: 'result', loaded: 1, authorization: count >= 2, offers: 1, sources,
  storage: [{ ...prior, device_id: prior.device_id ?? 'dev-1', calls: count }], errorCount: 0 }));
process.exit(0);"#).unwrap();
        let state = Arc::new(MediaDaemonState::new(store, dir.path().into(), path).unwrap());
        let first = dispatch(&state, "sources.resolve", json!({ "imdbId": "tt1234567", "title": "Persist", "year": 2026 })).await.unwrap();
        assert_eq!(first["lampa"]["authorization"], false);
        assert_eq!(first["lampa"]["status"], "authorization_required");
        let second = dispatch(&state, "sources.resolve", json!({ "imdbId": "tt1234567", "title": "Persist", "year": 2026 })).await.unwrap();
        assert_eq!(second["lampa"]["authorization"], true);
        assert_eq!(second["lampa"]["status"], "resolved");
        assert_eq!(second["sources"].as_array().unwrap().len(), 1);
        // Third identical call returns cached result immediately without re-running worker.
        let third = dispatch(&state, "sources.resolve", json!({ "imdbId": "tt1234567", "title": "Persist", "year": 2026 })).await.unwrap();
        assert_eq!(third["lampa"]["status"], "resolved");
        assert_eq!(third["sources"].as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn newer_resolve_cancels_slow_inflight_worker_instead_of_busy() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().canonicalize().unwrap().join("slow-fixture.mjs");
        let store = MediaStore::open(Path::new(":memory:")).unwrap();
        store.replace_lampa_plugins(&[LampaPluginEntry { url: "https://extension.example/".into(), name: "Fixture".into(), enabled: true, source: "manual".into() }]).unwrap();
        std::fs::write(&path, r#"import { createInterface } from 'node:readline';
const raw = await new Promise((r) => createInterface({ input: process.stdin }).once('line', r));
if (JSON.parse(raw).movie.title === 'Slow') await new Promise((r) => setTimeout(r, 15000));
console.log(JSON.stringify({ kind: 'result', loaded: 1, authorization: true, offers: 1,
  sources: [{ url: 'https://video.example/fast.m3u8', quality: '1080p' }], errorCount: 0 }));
process.exit(0);"#).unwrap();
        let state = Arc::new(MediaDaemonState::new(store, dir.path().into(), path).unwrap());
        let s1 = state.clone();
        let slow = tokio::spawn(async move {
            dispatch(&s1, "sources.resolve", json!({ "imdbId": "tt1", "title": "Slow", "year": 2026 })).await.unwrap()
        });
        tokio::time::sleep(Duration::from_millis(120)).await;
        let fast = dispatch(&state, "sources.resolve", json!({ "imdbId": "tt2", "title": "Fast", "year": 2026 })).await.unwrap();
        assert_eq!(slow.await.unwrap()["lampa"]["status"], "cancelled");
        assert_eq!(fast["lampa"]["status"], "resolved");
        assert_eq!(fast["sources"].as_array().unwrap().len(), 1);
    }
}
