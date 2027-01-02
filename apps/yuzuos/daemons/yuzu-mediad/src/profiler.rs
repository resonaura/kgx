// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::jellyfin_resolve;
use crate::lampa_broker::{public_client, public_url};
use crate::rpc::MediaDaemonState;
use crate::store::MediaStore;
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const PROBE_INTERVAL_MS: i64 = 180_000;
const HEARTBEAT_TTL_MS: i64 = 240_000;
const PROBE_RANGE_BYTES: usize = 131_072;
const MAX_ONLINE_PROBES_PER_CYCLE: usize = 4;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderScore {
    pub key: String,
    pub display_name: String,
    pub kind: String,
    pub score: f64,
    pub ttfb_ms: f64,
    pub kbps: f64,
    pub fps: f64,
    pub successes: u64,
    pub failures: u64,
    pub stalls: u64,
    pub reachable: bool,
    pub last_probed_ms: i64,
}

#[derive(Debug, Clone)]
struct ProviderEntry {
    score: ProviderScore,
    sample_url: Option<String>,
}

pub fn normalize_provider_key(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

pub fn compute_score(s: &ProviderScore) -> f64 {
    let total = (s.successes + s.failures) as f64;
    let reliability = if total > 0.0 {
        (s.successes as f64 + 1.0) / (s.successes as f64 + (s.failures as f64) * 2.0 + (s.stalls as f64) * 0.75 + 1.0)
    } else {
        0.75
    };
    let speed_pts = if s.kbps > 0.0 {
        45.0 * (s.kbps / (s.kbps + 4500.0))
    } else {
        18.0
    };
    let latency_pts = if s.ttfb_ms > 0.0 {
        30.0 * (500.0 / (s.ttfb_ms + 500.0))
    } else {
        14.0
    };
    let fps_pts = if s.fps > 0.0 {
        15.0 * (s.fps / 24.0).clamp(0.0, 1.0)
    } else {
        9.0
    };
    let base = (speed_pts + latency_pts + fps_pts + 10.0) * reliability;
    let reachable_factor = if s.reachable { 1.0 } else { 0.15 };
    (base * reachable_factor).clamp(0.0, 100.0)
}

fn ewma(prev: f64, sample: f64, alpha: f64) -> f64 {
    if prev <= 0.0 { sample } else { prev * (1.0 - alpha) + sample * alpha }
}

pub struct ProviderProfiler {
    entries: Mutex<HashMap<String, ProviderEntry>>,
    last_heartbeat_ms: AtomicI64,
    last_probe_cycle_ms: AtomicI64,
}

impl ProviderProfiler {
    pub fn load(store: &MediaStore) -> Self {
        let _ = init_schema(store.conn());
        let mut map = HashMap::new();
        if let Ok(rows) = load_rows(store.conn()) {
            for score in rows {
                map.insert(score.key.clone(), ProviderEntry { score, sample_url: None });
            }
        }
        Self {
            entries: Mutex::new(map),
            last_heartbeat_ms: AtomicI64::new(0),
            last_probe_cycle_ms: AtomicI64::new(0),
        }
    }

    pub fn touch_heartbeat(&self) -> bool {
        let now = Utc::now().timestamp_millis();
        self.last_heartbeat_ms.store(now, Ordering::Relaxed);
        let last_probe = self.last_probe_cycle_ms.load(Ordering::Relaxed);
        last_probe == 0 || now.saturating_sub(last_probe) >= PROBE_INTERVAL_MS
    }

    pub fn is_client_active(&self) -> bool {
        let last = self.last_heartbeat_ms.load(Ordering::Relaxed);
        last > 0 && Utc::now().timestamp_millis().saturating_sub(last) <= HEARTBEAT_TTL_MS
    }

    pub fn record_probe(
        &self,
        store: &Mutex<MediaStore>,
        name: &str,
        kind: &str,
        reachable: bool,
        ttfb_ms: Option<f64>,
        kbps: Option<f64>,
        sample_url: Option<String>,
    ) {
        let key = normalize_provider_key(name);
        if key.is_empty() { return; }
        let now = Utc::now().timestamp_millis();
        let updated = {
            let mut guard = self.entries.lock().unwrap();
            let entry = guard.entry(key.clone()).or_insert_with(|| ProviderEntry {
                score: ProviderScore {
                    key: key.clone(),
                    display_name: name.trim().to_string(),
                    kind: kind.to_string(),
                    score: 50.0,
                    ttfb_ms: 0.0,
                    kbps: 0.0,
                    fps: 0.0,
                    successes: 0,
                    failures: 0,
                    stalls: 0,
                    reachable: true,
                    last_probed_ms: now,
                },
                sample_url: None,
            });
            if !name.trim().is_empty() {
                entry.score.display_name = name.trim().to_string();
            }
            entry.score.reachable = reachable;
            entry.score.last_probed_ms = now;
            if reachable {
                entry.score.successes = entry.score.successes.saturating_add(1);
                if let Some(ms) = ttfb_ms.filter(|v| v.is_finite() && *v > 0.0) {
                    entry.score.ttfb_ms = ewma(entry.score.ttfb_ms, ms, 0.35);
                }
                if let Some(rate) = kbps.filter(|v| v.is_finite() && *v > 0.0) {
                    entry.score.kbps = ewma(entry.score.kbps, rate, 0.35);
                }
            } else {
                entry.score.failures = entry.score.failures.saturating_add(1);
            }
            if let Some(url) = sample_url.filter(|u| public_url(u).is_some()) {
                entry.sample_url = Some(url);
            }
            entry.score.score = compute_score(&entry.score);
            entry.score.clone()
        };
        if let Ok(s) = store.lock() {
            let _ = save_row(s.conn(), &updated);
        }
    }

    pub fn record_playback(
        &self,
        store: &Mutex<MediaStore>,
        name: &str,
        kind: &str,
        ok: bool,
        ttff_ms: Option<f64>,
        fps: Option<f64>,
        stalled: bool,
    ) {
        let key = normalize_provider_key(name);
        if key.is_empty() { return; }
        let now = Utc::now().timestamp_millis();
        let updated = {
            let mut guard = self.entries.lock().unwrap();
            let entry = guard.entry(key.clone()).or_insert_with(|| ProviderEntry {
                score: ProviderScore {
                    key: key.clone(),
                    display_name: name.trim().to_string(),
                    kind: kind.to_string(),
                    score: 50.0,
                    ttfb_ms: 0.0,
                    kbps: 0.0,
                    fps: 0.0,
                    successes: 0,
                    failures: 0,
                    stalls: 0,
                    reachable: ok,
                    last_probed_ms: now,
                },
                sample_url: None,
            });
            entry.score.last_probed_ms = now;
            if ok {
                entry.score.reachable = true;
                entry.score.successes = entry.score.successes.saturating_add(1);
            } else {
                entry.score.reachable = false;
                entry.score.failures = entry.score.failures.saturating_add(1);
            }
            if stalled {
                entry.score.stalls = entry.score.stalls.saturating_add(1);
            }
            if let Some(ms) = ttff_ms.filter(|v| v.is_finite() && *v > 0.0) {
                entry.score.ttfb_ms = ewma(entry.score.ttfb_ms, ms, 0.45);
            }
            if let Some(f) = fps.filter(|v| v.is_finite() && *v > 0.0) {
                entry.score.fps = ewma(entry.score.fps, f, 0.45);
            }
            entry.score.score = compute_score(&entry.score);
            entry.score.clone()
        };
        if let Ok(s) = store.lock() {
            let _ = save_row(s.conn(), &updated);
        }
    }

    pub fn rankings(&self) -> Vec<ProviderScore> {
        let mut list: Vec<ProviderScore> = self
            .entries
            .lock()
            .unwrap()
            .values()
            .map(|e| e.score.clone())
            .collect();
        list.sort_by(|a, b| b.score.total_cmp(&a.score));
        list
    }

    pub fn ranked_online_names(&self) -> Vec<String> {
        self.rankings()
            .into_iter()
            .filter(|s| s.kind == "online" && s.reachable)
            .map(|s| s.display_name)
            .collect()
    }

    pub fn is_recently_unreachable(&self, name: &str, max_age_ms: i64) -> bool {
        let key = normalize_provider_key(name);
        let now = Utc::now().timestamp_millis();
        self.entries.lock().ok().and_then(|g| g.get(&key).map(|e| {
            !e.score.reachable && e.score.last_probed_ms > 0 && now.saturating_sub(e.score.last_probed_ms) < max_age_ms
        })).unwrap_or(false)
    }

    pub fn score_of(&self, name: &str) -> f64 {
        let key = normalize_provider_key(name);
        self.entries
            .lock()
            .unwrap()
            .get(&key)
            .map(|e| e.score.score)
            .unwrap_or(32.0)
    }

    pub fn register_sample_url(&self, name: &str, url: &str) {
        let key = normalize_provider_key(name);
        if key.is_empty() || public_url(url).is_none() { return; }
        let mut guard = self.entries.lock().unwrap();
        if let Some(entry) = guard.get_mut(&key) {
            entry.sample_url = Some(url.to_string());
        }
    }

    fn probe_candidates(&self) -> Vec<(String, String)> {
        let mut list: Vec<(i64, String, String)> = self
            .entries
            .lock()
            .unwrap()
            .values()
            .filter(|e| e.score.kind == "online")
            .filter_map(|e| {
                e.sample_url
                    .as_ref()
                    .map(|u| (e.score.last_probed_ms, e.score.display_name.clone(), u.clone()))
            })
            .collect();
        list.sort_by_key(|(ts, _, _)| *ts);
        list.into_iter()
            .take(MAX_ONLINE_PROBES_PER_CYCLE)
            .map(|(_, name, url)| (name, url))
            .collect()
    }
}

/// Runs one lightweight profiling pass (Jellyfin reachability/RTT + tiny 128 KB ranged CDN probes
/// for recently seen online providers). Never touches auth endpoints or downloads full videos.
pub async fn run_probe_cycle(state: &Arc<MediaDaemonState>) {
    let now = Utc::now().timestamp_millis();
    state.profiler.last_probe_cycle_ms.store(now, Ordering::Relaxed);

    let jf_cfg = state.store.lock().unwrap().get_jellyfin().ok().flatten();
    if let Some(cfg) = jf_cfg {
        let rtt = jellyfin_resolve::ping_latency_ms(&state.http, &cfg).await;
        state.profiler.record_probe(
            &state.store,
            "Jellyfin",
            "jellyfin",
            rtt.is_some(),
            rtt.map(|ms| ms as f64),
            rtt.map(|_| 40_000.0),
            None,
        );
        if rtt.is_some() {
            let _ = state.jellyfin_index.refresh_if_stale(&state.http, &cfg).await;
        }
    }

    let candidates = state.profiler.probe_candidates();
    if candidates.is_empty() { return; }
    let Ok(http) = public_client() else { return };
    for (name, url) in candidates {
        let Some(parsed) = public_url(&url) else { continue };
        let t0 = Instant::now();
        let req = http
            .get(parsed)
            .header("Range", format!("bytes=0-{}", PROBE_RANGE_BYTES - 1))
            .timeout(Duration::from_secs(4));
        match req.send().await {
            Ok(mut resp) if resp.status().is_success() || resp.status().as_u16() == 206 => {
                let ttfb = t0.elapsed().as_secs_f64() * 1000.0;
                let mut bytes = 0usize;
                while let Ok(Some(chunk)) = resp.chunk().await {
                    bytes += chunk.len();
                    if bytes >= PROBE_RANGE_BYTES { break; }
                }
                let elapsed = t0.elapsed().as_secs_f64().max(0.005);
                let kbps = (bytes as f64 * 8.0) / (elapsed * 1000.0);
                state.profiler.record_probe(
                    &state.store,
                    &name,
                    "online",
                    bytes > 0,
                    Some(ttfb),
                    if bytes > 4096 { Some(kbps) } else { None },
                    None,
                );
            }
            _ => {
                state.profiler.record_probe(&state.store, &name, "online", false, None, None, None);
            }
        }
    }
}

pub fn spawn_background_profiler(state: Arc<MediaDaemonState>) {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(45));
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tick.tick().await;
            if !state.profiler.is_client_active() { continue; }
            let now = Utc::now().timestamp_millis();
            let last = state.profiler.last_probe_cycle_ms.load(Ordering::Relaxed);
            if last == 0 || now.saturating_sub(last) >= PROBE_INTERVAL_MS {
                run_probe_cycle(&state).await;
            }
        }
    });
}

fn init_schema(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS provider_metrics (
             provider_key TEXT PRIMARY KEY,
             display_name TEXT NOT NULL,
             kind TEXT NOT NULL,
             score REAL NOT NULL,
             ttfb_ms REAL NOT NULL DEFAULT 0,
             kbps REAL NOT NULL DEFAULT 0,
             fps REAL NOT NULL DEFAULT 0,
             successes INTEGER NOT NULL DEFAULT 0,
             failures INTEGER NOT NULL DEFAULT 0,
             stalls INTEGER NOT NULL DEFAULT 0,
             reachable INTEGER NOT NULL DEFAULT 1,
             last_probed_ms INTEGER NOT NULL DEFAULT 0
         );",
    )
}

fn save_row(conn: &Connection, s: &ProviderScore) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO provider_metrics (
             provider_key, display_name, kind, score, ttfb_ms, kbps, fps,
             successes, failures, stalls, reachable, last_probed_ms
         ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
         ON CONFLICT(provider_key) DO UPDATE SET
             display_name=excluded.display_name, kind=excluded.kind, score=excluded.score,
             ttfb_ms=excluded.ttfb_ms, kbps=excluded.kbps, fps=excluded.fps,
             successes=excluded.successes, failures=excluded.failures, stalls=excluded.stalls,
             reachable=excluded.reachable, last_probed_ms=excluded.last_probed_ms",
        params![
            s.key, s.display_name, s.kind, s.score, s.ttfb_ms, s.kbps, s.fps,
            s.successes as i64, s.failures as i64, s.stalls as i64,
            if s.reachable { 1 } else { 0 }, s.last_probed_ms
        ],
    )?;
    Ok(())
}

fn load_rows(conn: &Connection) -> rusqlite::Result<Vec<ProviderScore>> {
    let mut stmt = conn.prepare(
        "SELECT provider_key, display_name, kind, score, ttfb_ms, kbps, fps,
                successes, failures, stalls, reachable, last_probed_ms
         FROM provider_metrics",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(ProviderScore {
                key: r.get(0)?,
                display_name: r.get(1)?,
                kind: r.get(2)?,
                score: r.get(3)?,
                ttfb_ms: r.get(4)?,
                kbps: r.get(5)?,
                fps: r.get(6)?,
                successes: r.get::<_, i64>(7)?.max(0) as u64,
                failures: r.get::<_, i64>(8)?.max(0) as u64,
                stalls: r.get::<_, i64>(9)?.max(0) as u64,
                reachable: r.get::<_, i64>(10)? != 0,
                last_probed_ms: r.get(11)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn ranks_faster_reliable_providers_above_stalling_or_unreachable_ones() {
        let store = Mutex::new(MediaStore::open(Path::new(":memory:")).unwrap());
        let profiler = ProviderProfiler::load(&store.lock().unwrap());
        profiler.record_probe(&store, "FastCDN", "online", true, Some(180.0), Some(18_000.0), None);
        profiler.record_playback(&store, "FastCDN", "online", true, Some(900.0), Some(24.0), false);
        profiler.record_probe(&store, "SlowCDN", "online", true, Some(2200.0), Some(1_200.0), None);
        profiler.record_playback(&store, "SlowCDN", "online", true, Some(4500.0), Some(14.0), true);
        profiler.record_probe(&store, "DeadCDN", "online", false, None, None, None);

        let ranked = profiler.ranked_online_names();
        assert_eq!(ranked, vec!["FastCDN".to_string(), "SlowCDN".to_string()]);
        assert!(profiler.score_of("FastCDN") > profiler.score_of("SlowCDN"));
        assert!(profiler.score_of("SlowCDN") > profiler.score_of("DeadCDN"));

        // Verify persistence across reload
        let reloaded = ProviderProfiler::load(&store.lock().unwrap());
        assert_eq!(reloaded.ranked_online_names(), vec!["FastCDN".to_string(), "SlowCDN".to_string()]);
    }
}
