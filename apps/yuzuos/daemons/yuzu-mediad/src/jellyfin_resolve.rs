// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::jellyfin::{auth_header, fetch_playback_sources, report_progress};
use crate::rpc::MediaDaemonState;
use crate::types::{JellyfinConfig, MediaItem, MediaKind, StreamSource, WatchProgress};
use chrono::{DateTime, Utc};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tokio::time::timeout;

const INDEX_TTL: Duration = Duration::from_secs(300);
const PING_TIMEOUT: Duration = Duration::from_millis(4000);
const LOOKUP_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Default)]
struct IndexData {
    server_key: String,
    refreshed_at: Option<Instant>,
    by_imdb: HashMap<String, String>,
    by_tmdb: HashMap<u64, String>,
    by_title: HashMap<String, String>,
    by_jf_id: HashMap<String, (String, String, MediaKind)>,
}

/// In-memory index of the user's Jellyfin library for 0ms IMDb/TMDB/title matching
/// without slow server-side full-library scans on every detail open.
#[derive(Default)]
pub struct JellyfinIndex {
    inner: Mutex<IndexData>,
}

impl JellyfinIndex {
    pub fn invalidate(&self) {
        if let Ok(mut g) = self.inner.lock() {
            *g = IndexData::default();
        }
    }

    pub async fn refresh_if_stale(&self, http: &reqwest::Client, cfg: &JellyfinConfig) -> bool {
        let key = format!("{}|{}", cfg.server_url, cfg.user_id);
        let fresh = self.inner.lock().ok().is_some_and(|g| {
            g.server_key == key && g.refreshed_at.is_some_and(|t| t.elapsed() <= INDEX_TTL)
        });
        if fresh {
            return true;
        }
        let url = format!(
            "{}/Users/{}/Items?IncludeItemTypes=Movie,Series&Recursive=true&Fields=ProviderIds",
            cfg.server_url, cfg.user_id
        );
        let auth = auth_header(&cfg.device_id, Some(&cfg.access_token));
        let Ok(Ok(resp)) = timeout(LOOKUP_TIMEOUT, http.get(&url).header("Authorization", &auth).send()).await else {
            return false;
        };
        let Ok(resp) = resp.error_for_status() else {
            return false;
        };
        let Ok(Ok(json)) = timeout(LOOKUP_TIMEOUT, resp.json::<Value>()).await else {
            return false;
        };
        let Some(raw_items) = json.get("Items").and_then(|v| v.as_array()) else {
            return false;
        };
        let mut by_imdb = HashMap::new();
        let mut by_tmdb = HashMap::new();
        let mut by_title = HashMap::new();
        let mut by_jf_id = HashMap::new();
        for raw in raw_items {
            let Some(jf_id) = raw.get("Id").and_then(|v| v.as_str()).map(str::to_string) else { continue };
            let kind = if raw.get("Type").and_then(|v| v.as_str()).is_some_and(|t| t.eq_ignore_ascii_case("Series")) {
                MediaKind::Series
            } else {
                MediaKind::Movie
            };
            let title = raw.get("Name").and_then(|v| v.as_str()).unwrap_or(&jf_id).to_string();
            let pids = raw.get("ProviderIds");
            let imdb_id = pids
                .and_then(|p| p.get("Imdb").or_else(|| p.get("imdb")))
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| format!("jf:{jf_id}"));
            let tmdb_id = pids
                .and_then(|p| p.get("Tmdb").or_else(|| p.get("tmdb")))
                .and_then(|v| v.as_str()?.parse::<u64>().ok())
                .filter(|id| *id > 0);
            by_jf_id.insert(jf_id.clone(), (imdb_id.clone(), title.clone(), kind));
            if imdb_id.starts_with("tt") {
                by_imdb.insert(imdb_id, jf_id.clone());
            }
            if let Some(tid) = tmdb_id {
                by_tmdb.insert(tid, jf_id.clone());
            }
            let norm = title.trim().to_ascii_lowercase();
            if !norm.is_empty() {
                by_title.entry(norm).or_insert(jf_id);
            }
        }
        if let Ok(mut g) = self.inner.lock() {
            *g = IndexData {
                server_key: key,
                refreshed_at: Some(Instant::now()),
                by_imdb,
                by_tmdb,
                by_title,
                by_jf_id,
            };
        }
        true
    }

    pub fn lookup_imdb_by_jf_id(&self, jf_id: &str) -> Option<(String, String, MediaKind)> {
        self.inner.lock().ok()?.by_jf_id.get(jf_id).cloned()
    }

    pub fn snapshot_titles(&self) -> Vec<(String, String, MediaKind)> {
        self.inner
            .lock()
            .ok()
            .map(|g| g.by_jf_id.values().cloned().collect())
            .unwrap_or_default()
    }

    pub async fn lookup_id(
        &self,
        http: &reqwest::Client,
        cfg: &JellyfinConfig,
        imdb_id: &str,
        tmdb_id: Option<u64>,
        title: &str,
    ) -> Option<String> {
        let _ = self.refresh_if_stale(http, cfg).await;
        let g = self.inner.lock().ok()?;
        if let Some(id) = g.by_imdb.get(imdb_id) {
            return Some(id.clone());
        }
        if let Some(tid) = tmdb_id {
            if let Some(id) = g.by_tmdb.get(&tid) {
                return Some(id.clone());
            }
        }
        let norm = title.trim().to_ascii_lowercase();
        g.by_title.get(&norm).cloned()
    }
}

/// Fast reachability + RTT check against Jellyfin's `/System/Info/Public`.
pub async fn ping_latency_ms(http: &reqwest::Client, cfg: &JellyfinConfig) -> Option<u64> {
    let url = format!("{}/System/Info/Public", cfg.server_url);
    let t0 = Instant::now();
    let resp = timeout(PING_TIMEOUT, http.get(&url).send()).await.ok()?.ok()?;
    if resp.status().is_success() {
        Some(t0.elapsed().as_millis().max(1) as u64)
    } else {
        None
    }
}

/// Resolves the Jellyfin Episode ID for `(season, episode)` of a Series.
pub async fn find_episode_id(
    http: &reqwest::Client,
    cfg: &JellyfinConfig,
    series_id: &str,
    season: u32,
    episode: u32,
) -> Option<String> {
    let url = format!("{}/Shows/{series_id}/Episodes?UserId={}", cfg.server_url, cfg.user_id);
    let resp = timeout(
        LOOKUP_TIMEOUT,
        http.get(&url)
            .header("Authorization", auth_header(&cfg.device_id, Some(&cfg.access_token)))
            .send(),
    )
    .await
    .ok()?
    .ok()?
    .error_for_status()
    .ok()?;
    let json: Value = timeout(LOOKUP_TIMEOUT, resp.json()).await.ok()?.ok()?;
    let items = json.get("Items").and_then(|v| v.as_array())?;
    items
        .iter()
        .find(|ep| {
            ep.get("ParentIndexNumber").and_then(|v| v.as_u64()) == Some(u64::from(season))
                && ep.get("IndexNumber").and_then(|v| v.as_u64()) == Some(u64::from(episode))
        })
        .and_then(|ep| ep.get("Id").and_then(|v| v.as_str()).map(str::to_string))
}

/// Attempts to resolve playable Jellyfin streams for a movie or TV series episode.
/// Fails fast when Jellyfin is unreachable or does not carry the requested title/episode.
pub async fn resolve_playable(
    state: &MediaDaemonState,
    cfg: &JellyfinConfig,
    item: &MediaItem,
    tmdb_id: Option<u64>,
    season: Option<u32>,
    episode: Option<u32>,
) -> Vec<StreamSource> {
    let t0 = Instant::now();
    let jf_id = match item.jellyfin_id.clone() {
        Some(id) => id,
        None => match state
            .jellyfin_index
            .lookup_id(&state.http, cfg, &item.imdb_id, tmdb_id, &item.title)
            .await
        {
            Some(id) => id,
            None => return Vec::new(),
        },
    };
    let is_series = matches!(item.kind, MediaKind::Series) || season.is_some();
    let target_id = if is_series {
        let Some(ep_id) = find_episode_id(
            &state.http,
            cfg,
            &jf_id,
            season.unwrap_or(1),
            episode.unwrap_or(1),
        )
        .await
        else {
            return Vec::new();
        };
        ep_id
    } else {
        jf_id
    };

    match timeout(LOOKUP_TIMEOUT, fetch_playback_sources(&state.http, cfg, &target_id)).await {
        Ok(Ok(sources)) if !sources.is_empty() => {
            let ms = t0.elapsed().as_secs_f64() * 1000.0;
            state.profiler.record_probe(
                &state.store,
                "Jellyfin",
                "jellyfin",
                true,
                Some(ms),
                Some(40_000.0),
                None,
            );
            sources
        }
        Ok(Ok(_)) => Vec::new(),
        _ => {
            state
                .profiler
                .record_probe(&state.store, "Jellyfin", "jellyfin", false, None, None, None);
            Vec::new()
        }
    }
}

/// Preserves local/Jellyfin ownership fields across fresh Cinemeta detail fetches and
/// matches items in the cached Jellyfin library index so Jellyfin is never wiped on detail open.
pub async fn enrich_detail_ownership(state: &MediaDaemonState, item: &mut MediaItem) {
    let (cached, jf_cfg) = {
        let s = state.store.lock().unwrap();
        (s.get_cached_item(&item.imdb_id).ok().flatten(), s.get_jellyfin().ok().flatten())
    };
    if let Some(prev) = cached {
        if item.jellyfin_id.is_none() { item.jellyfin_id = prev.jellyfin_id; }
        if item.local_path.is_none() { item.local_path = prev.local_path; }
        if item.tmdb_id.is_none() { item.tmdb_id = prev.tmdb_id; }
        item.is_4k |= prev.is_4k;
        for p in prev.available_providers {
            if p != "lampa" && !item.available_providers.contains(&p) {
                item.available_providers.push(p);
            }
        }
    }
    if item.jellyfin_id.is_none() {
        if let Some(cfg) = &jf_cfg {
            if let Some(jf_id) = state
                .jellyfin_index
                .lookup_id(&state.http, cfg, &item.imdb_id, item.tmdb_id, &item.title)
                .await
            {
                item.jellyfin_id = Some(jf_id);
            }
        }
    }
    if item.jellyfin_id.is_some() && !item.available_providers.iter().any(|p| p == "jellyfin") {
        item.available_providers.push("jellyfin".to_string());
    }
}

/// Pulls active Resume items and recently Played movies/episodes from Jellyfin.
pub async fn fetch_user_progress(
    http: &reqwest::Client,
    cfg: &JellyfinConfig,
    index: &JellyfinIndex,
) -> Vec<WatchProgress> {
    let _ = index.refresh_if_stale(http, cfg).await;
    let auth = auth_header(&cfg.device_id, Some(&cfg.access_token));
    let resume_url = format!(
        "{}/Users/{}/Items/Resume?Recursive=true&MediaTypes=Video&Limit=25&Fields=ProviderIds,UserData,RunTimeTicks,SeriesId,ParentIndexNumber,IndexNumber",
        cfg.server_url, cfg.user_id
    );
    let played_url = format!(
        "{}/Users/{}/Items?IsPlayed=true&IncludeItemTypes=Movie,Episode&Recursive=true&Limit=30&SortBy=DatePlayed&SortOrder=Descending&Fields=ProviderIds,UserData,RunTimeTicks,SeriesId,ParentIndexNumber,IndexNumber",
        cfg.server_url, cfg.user_id
    );
    let fetch_items = |url: String| {
        let http = http.clone();
        let auth = auth.clone();
        async move {
            let resp = timeout(LOOKUP_TIMEOUT, http.get(&url).header("Authorization", &auth).send())
                .await.ok()?.ok()?.error_for_status().ok()?;
            let json: Value = timeout(LOOKUP_TIMEOUT, resp.json()).await.ok()?.ok()?;
            json.get("Items").and_then(|v| v.as_array()).cloned()
        }
    };
    let (resume_items, played_items) = tokio::join!(fetch_items(resume_url), fetch_items(played_url));
    let mut out = Vec::new();
    let now_ms = Utc::now().timestamp_millis();
    for raw in resume_items.into_iter().flatten().chain(played_items.into_iter().flatten()) {
        let Some(p) = parse_jellyfin_progress(&raw, index, now_ms) else { continue };
        out.push(p);
    }
    out
}

fn parse_jellyfin_progress(raw: &Value, index: &JellyfinIndex, fallback_ms: i64) -> Option<WatchProgress> {
    let kind_str = raw.get("Type").and_then(|v| v.as_str()).unwrap_or("");
    let ud = raw.get("UserData")?;
    let played = ud.get("Played").and_then(|v| v.as_bool()).unwrap_or(false);
    let pos_sec = (ud.get("PlaybackPositionTicks").and_then(|v| v.as_u64()).unwrap_or(0) as f64) / 10_000_000.0;
    let dur_sec = (raw.get("RunTimeTicks").and_then(|v| v.as_u64()).unwrap_or(0) as f64) / 10_000_000.0;
    if !played && pos_sec < 5.0 {
        return None;
    }
    let updated_at_ms = ud
        .get("LastPlayedDate")
        .and_then(|v| v.as_str())
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or(fallback_ms);

    let (imdb_id, season, episode) = if kind_str.eq_ignore_ascii_case("Episode") {
        let sid = raw.get("SeriesId").and_then(|v| v.as_str())?;
        let (series_imdb, _, _) = index.lookup_imdb_by_jf_id(sid)?;
        let s = raw.get("ParentIndexNumber").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
        let e = raw.get("IndexNumber").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
        (series_imdb, s, e)
    } else {
        let jf_id = raw.get("Id").and_then(|v| v.as_str())?;
        let imdb = raw
            .get("ProviderIds")
            .and_then(|p| p.get("Imdb"))
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .or_else(|| index.lookup_imdb_by_jf_id(jf_id).map(|(id, _, _)| id))
            .unwrap_or_else(|| format!("jf:{jf_id}"));
        (imdb, 0, 0)
    };

    let (position_sec, duration_sec, completion_ratio) = if played && pos_sec < 5.0 {
        let d = if dur_sec > 0.0 { dur_sec } else { 3600.0 };
        (d, d, 1.0)
    } else if dur_sec > 0.0 {
        (pos_sec, dur_sec, (pos_sec / dur_sec).clamp(0.0, 1.0))
    } else {
        (pos_sec, pos_sec.max(1.0), 0.5)
    };

    Some(WatchProgress {
        imdb_id,
        season,
        episode,
        position_sec,
        duration_sec,
        completion_ratio,
        last_source: "jellyfin".to_string(),
        selected_audio_lang: None,
        selected_subtitle_lang: None,
        updated_at_ms,
    })
}

/// Pushes a unified watch progress entry to Jellyfin (resolving Movie or Episode ID automatically).
pub async fn push_user_progress(
    state: &MediaDaemonState,
    cfg: &JellyfinConfig,
    progress: &WatchProgress,
    title: &str,
    tmdb_id: Option<u64>,
) -> bool {
    let Some(jf_id) = state
        .jellyfin_index
        .lookup_id(&state.http, cfg, &progress.imdb_id, tmdb_id, title)
        .await
    else {
        return false;
    };
    let target_id = if progress.season > 0 && progress.episode > 0 {
        let Some(ep) = find_episode_id(&state.http, cfg, &jf_id, progress.season, progress.episode).await else {
            return false;
        };
        ep
    } else {
        jf_id
    };
    let stopped = progress.completion_ratio >= 0.92;
    let ok = timeout(
        LOOKUP_TIMEOUT,
        report_progress(&state.http, cfg, &target_id, progress.position_sec, false, stopped),
    )
    .await
    .is_ok_and(|r| r.is_ok());
    if stopped {
        let url = format!("{}/Users/{}/PlayedItems/{target_id}", cfg.server_url, cfg.user_id);
        let _ = timeout(
            LOOKUP_TIMEOUT,
            state.http.post(&url).header("Authorization", auth_header(&cfg.device_id, Some(&cfg.access_token))).send(),
        )
        .await;
    }
    ok
}
