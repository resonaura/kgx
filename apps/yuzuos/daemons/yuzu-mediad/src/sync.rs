// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::cub_lampa::{cub_fetch_sync_dumps, cub_push_timeline, lampa_timeline_hash};
use crate::jellyfin_resolve::{fetch_user_progress, push_user_progress};
use crate::rpc::MediaDaemonState;
use crate::store::MediaStore;
use crate::types::{MediaItem, MediaKind, WatchProgress};
use chrono::Utc;
use rusqlite::params;
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex};

const SYNC_DEBOUNCE_MS: i64 = 90_000;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSummary {
    pub jellyfin_pulled: usize,
    pub cub_pulled: usize,
    pub cub_bookmarks: usize,
    pub pushed_jellyfin: usize,
    pub pushed_cub: usize,
    pub cub_push_blocked: bool,
}

#[derive(Default)]
pub struct SyncCoordinator {
    last_sync_ms: AtomicI64,
    in_flight: AtomicBool,
    pushed_cub: Mutex<HashMap<String, i64>>,
    pushed_jf: Mutex<HashMap<String, i64>>,
}

impl SyncCoordinator {
    pub fn reset(&self) {
        self.last_sync_ms.store(0, Ordering::Relaxed);
        if let Ok(mut g) = self.pushed_cub.lock() { g.clear(); }
        if let Ok(mut g) = self.pushed_jf.lock() { g.clear(); }
    }

    fn key(p: &WatchProgress) -> String {
        format!("{}:{}:{}", p.imdb_id, p.season, p.episode)
    }

    fn already_pushed(map: &Mutex<HashMap<String, i64>>, p: &WatchProgress) -> bool {
        map.lock().ok().and_then(|g| g.get(&Self::key(p)).copied()) == Some(p.updated_at_ms)
    }

    fn mark_pushed(map: &Mutex<HashMap<String, i64>>, p: &WatchProgress) {
        if let Ok(mut g) = map.lock() {
            g.insert(Self::key(p), p.updated_at_ms);
        }
    }
}

/// Merges `incoming` into `watch_history` ONLY if there is no existing row or `incoming` is newer
/// (or matches timestamp with further progress). Returns true if inserted/updated.
pub fn merge_progress_row(store: &MediaStore, p: &WatchProgress) -> bool {
    let existing: Option<(i64, f64)> = store
        .conn()
        .query_row(
            "SELECT updated_at_ms, completion_ratio FROM watch_history WHERE imdb_id=?1 AND season=?2 AND episode=?3",
            params![p.imdb_id, p.season, p.episode],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();
    let should_apply = match existing {
        None => true,
        Some((prev_ms, prev_ratio)) => {
            p.updated_at_ms > prev_ms
                || (p.updated_at_ms == prev_ms && p.completion_ratio > prev_ratio + 0.01)
        }
    };
    if should_apply {
        return store.upsert_progress(p).is_ok();
    }
    false
}

/// Bidirectional watch-history & resume sync across Local SQLite, Jellyfin, and CUB/Lampa.
/// Gracefully ignores CUB subscription/permission rejections (`secuses: false`, HTTP 402/403)
/// and unreachable Jellyfin servers without failing the caller.
pub async fn sync_all(state: &Arc<MediaDaemonState>, force: bool) -> SyncSummary {
    let now = Utc::now().timestamp_millis();
    let prev = state.sync.last_sync_ms.load(Ordering::Relaxed);
    if !force && prev > 0 && now.saturating_sub(prev) < SYNC_DEBOUNCE_MS {
        return SyncSummary::default();
    }
    if state.sync.in_flight.swap(true, Ordering::AcqRel) {
        return SyncSummary::default();
    }
    struct Guard<'a>(&'a AtomicBool);
    impl Drop for Guard<'_> {
        fn drop(&mut self) { self.0.store(false, Ordering::Release); }
    }
    let _guard = Guard(&state.sync.in_flight);
    state.sync.last_sync_ms.store(now, Ordering::Relaxed);

    let (jf_cfg, cub_cfg) = {
        let s = state.store.lock().unwrap();
        (s.get_jellyfin().ok().flatten(), s.get_cub().ok().flatten())
    };
    let mut summary = SyncSummary::default();

    // 1. Pull from Jellyfin (Resume + recently Played movies & episodes)
    if let Some(cfg) = &jf_cfg {
        let pulled = fetch_user_progress(&state.http, cfg, &state.jellyfin_index).await;
        let s = state.store.lock().unwrap();
        for p in pulled {
            if merge_progress_row(&s, &p) {
                summary.jellyfin_pulled += 1;
            }
            SyncCoordinator::mark_pushed(&state.sync.pushed_jf, &p);
        }
    }

    // 2. Pull from CUB (bookmarks + timeline hashes)
    if let Some(cfg) = &cub_cfg {
        let (tl_dump, bm_dump) = cub_fetch_sync_dumps(&state.http, cfg).await;
        let mut known_cards: Vec<(String, String, MediaKind)> = Vec::new();
        {
            let s = state.store.lock().unwrap();
            if let Ok(cached) = s.list_cached_items(200) {
                for it in cached {
                    known_cards.push((it.imdb_id, it.title, it.kind));
                }
            }
        }
        known_cards.extend(state.jellyfin_index.snapshot_titles());

        if let Some(bm_val) = bm_dump {
            if let Some(rows) = bm_val["bookmarks"].as_array() {
                let s = state.store.lock().unwrap();
                let wl_set: HashSet<String> = s.watchlist_ids().unwrap_or_default().into_iter().collect();
                for row in rows {
                    let btype = row["type"].as_str().unwrap_or("");
                    let parsed = row["data"].as_str().and_then(|raw| serde_json::from_str::<Value>(raw).ok());
                    let card = parsed.as_ref().unwrap_or(&row["data"]);
                    let Some(item) = media_item_from_cub_card(card) else { continue };
                    let orig = card["original_title"]
                        .as_str()
                        .or_else(|| card["original_name"].as_str())
                        .unwrap_or(&item.title)
                        .to_string();
                    known_cards.push((item.imdb_id.clone(), orig, item.kind));
                    if s.get_cached_item(&item.imdb_id).ok().flatten().is_none() {
                        let _ = s.cache_item(&item);
                    }
                    if matches!(btype, "book" | "wath" | "like") && !wl_set.contains(&item.imdb_id) {
                        let _ = s.toggle_watchlist(&item.imdb_id);
                    }
                    summary.cub_bookmarks += 1;
                }
            }
        }

        if let Some(tl_val) = tl_dump {
            let matched = match_cub_timelines(&tl_val, &known_cards, now);
            let s = state.store.lock().unwrap();
            for p in matched {
                if merge_progress_row(&s, &p) {
                    summary.cub_pulled += 1;
                }
                SyncCoordinator::mark_pushed(&state.sync.pushed_cub, &p);
            }
        }
    }

    // 3. Cross-provider push for recent unified watch_history entries
    let recent = state.store.lock().unwrap().list_history(15).unwrap_or_default();
    for p in recent {
        let cached = state.store.lock().unwrap().get_cached_item(&p.imdb_id).ok().flatten();
        let title = cached.as_ref().map(|c| c.title.as_str()).unwrap_or(&p.imdb_id);
        let tmdb = cached.as_ref().and_then(|c| c.tmdb_id);

        if let Some(cfg) = &jf_cfg {
            if p.last_source != "jellyfin" && !SyncCoordinator::already_pushed(&state.sync.pushed_jf, &p) {
                if push_user_progress(state, cfg, &p, title, tmdb).await {
                    SyncCoordinator::mark_pushed(&state.sync.pushed_jf, &p);
                    summary.pushed_jellyfin += 1;
                }
            }
        }
        if let Some(cfg) = &cub_cfg {
            if !summary.cub_push_blocked
                && p.last_source != "cub"
                && !SyncCoordinator::already_pushed(&state.sync.pushed_cub, &p)
            {
                let hash = lampa_timeline_hash(title, p.season, p.episode);
                match cub_push_timeline(&state.http, cfg, &hash, &p).await {
                    Ok(true) => {
                        SyncCoordinator::mark_pushed(&state.sync.pushed_cub, &p);
                        summary.pushed_cub += 1;
                    }
                    Ok(false) => {
                        // CUB rejected timeline write (e.g., no CUB subscription) — expected, stop pushing this pass.
                        summary.cub_push_blocked = true;
                    }
                    Err(_) => {
                        summary.cub_push_blocked = true;
                    }
                }
            }
        }
    }

    summary
}

/// Pushes a single live playback progress update to both Jellyfin and CUB (best-effort).
pub async fn push_single_progress(state: &Arc<MediaDaemonState>, progress: &WatchProgress) {
    let (jf_cfg, cub_cfg, cached) = {
        let s = state.store.lock().unwrap();
        (
            s.get_jellyfin().ok().flatten(),
            s.get_cub().ok().flatten(),
            s.get_cached_item(&progress.imdb_id).ok().flatten(),
        )
    };
    let title = cached.as_ref().map(|c| c.title.as_str()).unwrap_or(&progress.imdb_id);
    let tmdb = cached.as_ref().and_then(|c| c.tmdb_id);
    if let Some(cfg) = &jf_cfg {
        if push_user_progress(state, cfg, progress, title, tmdb).await {
            SyncCoordinator::mark_pushed(&state.sync.pushed_jf, progress);
        }
    }
    if let Some(cfg) = &cub_cfg {
        let hash = lampa_timeline_hash(title, progress.season, progress.episode);
        if let Ok(true) = cub_push_timeline(&state.http, cfg, &hash, progress).await {
            SyncCoordinator::mark_pushed(&state.sync.pushed_cub, progress);
        }
    }
}

pub fn match_cub_timelines(
    dump: &Value,
    known_cards: &[(String, String, MediaKind)],
    now_ms: i64,
) -> Vec<WatchProgress> {
    let Some(map) = dump["timelines"].as_object() else { return Vec::new() };
    if map.is_empty() { return Vec::new(); }

    let mut hash_to_target: HashMap<String, (String, u32, u32)> = HashMap::new();
    for (imdb_id, title, kind) in known_cards {
        if title.trim().is_empty() { continue; }
        hash_to_target.entry(lampa_timeline_hash(title, 0, 0)).or_insert_with(|| (imdb_id.clone(), 0, 0));
        if matches!(kind, MediaKind::Series) {
            for s in 1..=10 {
                for e in 1..=30 {
                    hash_to_target
                        .entry(lampa_timeline_hash(title, s, e))
                        .or_insert_with(|| (imdb_id.clone(), s, e));
                }
            }
        }
    }
    let mut out = Vec::new();
    for (hash, entry) in map {
        let Some((imdb_id, season, episode)) = hash_to_target.get(hash) else { continue };
        let time = entry["time"].as_f64().unwrap_or(0.0).max(0.0);
        let duration = entry["duration"].as_f64().unwrap_or(0.0).max(0.0);
        let pct = entry["percent"].as_f64().map(|p| (p / 100.0).clamp(0.0, 1.0));
        let ratio = if duration > 0.0 {
            (time / duration).clamp(0.0, 1.0)
        } else {
            pct.unwrap_or(0.0)
        };
        if ratio < 0.01 && time < 5.0 { continue; }
        out.push(WatchProgress {
            imdb_id: imdb_id.clone(),
            season: *season,
            episode: *episode,
            position_sec: time,
            duration_sec: if duration > 0.0 { duration } else { time.max(1.0) },
            completion_ratio: ratio,
            last_source: "cub".to_string(),
            selected_audio_lang: None,
            selected_subtitle_lang: None,
            updated_at_ms: now_ms,
        });
    }
    out
}

fn media_item_from_cub_card(card: &Value) -> Option<MediaItem> {
    let imdb_id = card["imdb_id"].as_str().filter(|s| s.starts_with("tt"))?.to_string();
    let kind = if card.get("first_air_date").is_some() || card.get("original_name").is_some() {
        MediaKind::Series
    } else {
        MediaKind::Movie
    };
    let title = card["original_title"]
        .as_str()
        .or_else(|| card["original_name"].as_str())
        .or_else(|| card["title"].as_str())
        .or_else(|| card["name"].as_str())
        .unwrap_or(&imdb_id)
        .to_string();
    let localized = card["title"]
        .as_str()
        .or_else(|| card["name"].as_str())
        .filter(|t| *t != title)
        .map(str::to_string);
    let year = card["release_date"]
        .as_str()
        .or_else(|| card["first_air_date"].as_str())
        .and_then(|s| s.get(..4)?.parse::<u32>().ok())
        .unwrap_or(2024);
    let tmdb_id = card["id"].as_u64().filter(|id| *id > 0);
    let poster = Some(format!("https://live.metahub.space/poster/medium/{imdb_id}/img"));
    let backdrop = Some(format!("https://live.metahub.space/background/medium/{imdb_id}/img"));
    Some(MediaItem {
        imdb_id,
        tmdb_id,
        kind,
        title,
        localized_title: localized,
        year,
        runtime_min: None,
        rating: card["vote_average"].as_f64(),
        rotten_tomatoes: None,
        rotten_tomatoes_url: None,
        metacritic: None,
        genres: Vec::new(),
        keywords: Vec::new(),
        directors: Vec::new(),
        cast: Vec::new(),
        language: "en".to_string(),
        synopsis: card["overview"]
            .as_str()
            .filter(|s| !crate::catalog::has_cyrillic(s))
            .unwrap_or("")
            .to_string(),
        poster,
        backdrop,
        logo: None,
        trailer_url: None,
        available_providers: vec!["lampa".to_string()],
        is_4k: false,
        in_watchlist: false,
        seasons: Vec::new(),
        match_score: None,
        match_reason: None,
        progress: None,
        jellyfin_id: None,
        local_path: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::Path;

    #[test]
    fn merges_newest_progress_and_matches_cub_timeline_hashes() {
        let store = MediaStore::open(Path::new(":memory:")).unwrap();
        let older = WatchProgress {
            imdb_id: "tt22084616".into(), season: 0, episode: 0,
            position_sec: 1200.0, duration_sec: 7200.0, completion_ratio: 0.16,
            last_source: "jellyfin".into(), selected_audio_lang: None, selected_subtitle_lang: None,
            updated_at_ms: 1000,
        };
        let newer = WatchProgress { position_sec: 2500.0, completion_ratio: 0.35, last_source: "lampa".into(), updated_at_ms: 2000, ..older.clone() };
        assert!(merge_progress_row(&store, &newer));
        assert!(!merge_progress_row(&store, &older));
        assert!((store.latest_progress_for("tt22084616").unwrap().unwrap().position_sec - 2500.0).abs() < 0.1);

        let mov_hash = lampa_timeline_hash("Spider-Man: Brand New Day", 0, 0);
        let ep_hash = lampa_timeline_hash("Breaking Bad", 4, 7);
        let dump = json!({
            "timelines": {
                mov_hash: { "time": 2591.5, "duration": 8700.0, "percent": 30 },
                ep_hash: { "time": 1654.0, "duration": 2832.0, "percent": 58 },
                "99999999": { "time": 100.0, "duration": 1000.0, "percent": 10 }
            }
        });
        let cards = vec![
            ("tt22084616".into(), "Spider-Man: Brand New Day".into(), MediaKind::Movie),
            ("tt0903747".into(), "Breaking Bad".into(), MediaKind::Series),
        ];
        let matched = match_cub_timelines(&dump, &cards, 5000);
        assert_eq!(matched.len(), 2);
        assert!(matched.iter().any(|p| p.imdb_id == "tt0903747" && p.season == 4 && p.episode == 7));
        assert!(matched.iter().any(|p| p.imdb_id == "tt22084616" && p.season == 0));
    }
}
