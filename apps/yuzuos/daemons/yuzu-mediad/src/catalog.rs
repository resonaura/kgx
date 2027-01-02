// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::jellyfin::fetch_library;
use crate::local_scan::{discover_local_videos, parse_media_filename, short_hash};
use crate::metadata::fetch_cinemeta_catalog;
use crate::rpc::MediaDaemonState;
use crate::types::{MediaItem, MediaKind, WatchProgress};
use anyhow::Result;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

pub async fn gather_unified_catalog(
    state: &Arc<MediaDaemonState>,
    genre: Option<&str>,
) -> Result<Vec<MediaItem>> {
    let mut by_id: HashMap<String, MediaItem> = HashMap::new();
    for owned in gather_library_only(state).await.unwrap_or_default() {
        by_id.insert(owned.imdb_id.clone(), owned);
    }
    if let Ok(movies) = fetch_cinemeta_catalog(&state.http, MediaKind::Movie, genre).await {
        for m in movies.into_iter().take(24) {
            merge_item(&mut by_id, m);
        }
    }
    if let Ok(series) = fetch_cinemeta_catalog(&state.http, MediaKind::Series, genre).await {
        for s in series.into_iter().take(18) {
            merge_item(&mut by_id, s);
        }
    }
    let has_lampa = state
        .store
        .lock()
        .unwrap()
        .list_lampa_plugins()?
        .iter()
        .any(|p| p.enabled);
    let mut list: Vec<MediaItem> = by_id.into_values().collect();
    let from_live = !list.is_empty();
    if !from_live {
        list = state.store.lock().unwrap().list_cached_items(50)?;
    }
    for item in &mut list {
        if has_lampa {
            if !item.available_providers.iter().any(|p| p == "lampa") {
                item.available_providers.push("lampa".to_string());
            }
        } else {
            item.available_providers.retain(|p| p != "lampa");
        }
        if from_live {
            let _ = state.store.lock().unwrap().cache_item(item);
        }
    }
    Ok(list)
}

pub async fn gather_library_only(state: &Arc<MediaDaemonState>) -> Result<Vec<MediaItem>> {
    let (jf_cfg, folders) = {
        let s = state.store.lock().unwrap();
        (s.get_jellyfin()?, s.list_local_folders()?)
    };
    let mut by_id: HashMap<String, MediaItem> = HashMap::new();

    if let Some(cfg) = jf_cfg {
        if let Ok(Ok(items)) = tokio::time::timeout(
            std::time::Duration::from_secs(3),
            fetch_library(&state.http, &cfg),
        )
        .await
        {
            for it in items {
                merge_item(&mut by_id, it);
            }
        }
    }
    for path in discover_local_videos(&folders) {
        let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("video.mkv");
        let parsed = parse_media_filename(fname);
        let id = format!("local:{}", short_hash(&path.to_string_lossy()));
        let item = MediaItem {
            imdb_id: id,
            tmdb_id: None,
            kind: if parsed.season.is_some() { MediaKind::Series } else { MediaKind::Movie },
            title: parsed.title,
            localized_title: None,
            year: parsed.year.unwrap_or(2024),
            runtime_min: None,
            rating: None,
            rotten_tomatoes: None,
            rotten_tomatoes_url: None,
            metacritic: None,
            genres: Vec::new(),
            keywords: Vec::new(),
            directors: Vec::new(),
            cast: Vec::new(),
            language: "en".to_string(),
            synopsis: String::new(),
            poster: None,
            backdrop: None,
            logo: None,
            trailer_url: None,
            available_providers: vec!["local".to_string()],
            is_4k: parsed.quality == "4K",
            in_watchlist: false,
            seasons: Vec::new(),
            match_score: None,
            match_reason: None,
            progress: None,
            jellyfin_id: None,
            local_path: Some(path.to_string_lossy().to_string()),
        };
        merge_item(&mut by_id, item);
    }
    Ok(by_id.into_values().collect())
}

pub fn has_cyrillic(s: &str) -> bool {
    s.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c))
}

pub fn merge_item(map: &mut HashMap<String, MediaItem>, incoming: MediaItem) {
    if let Some(existing) = map.get_mut(&incoming.imdb_id) {
        for p in incoming.available_providers {
            if !existing.available_providers.contains(&p) {
                existing.available_providers.push(p);
            }
        }
        if existing.tmdb_id.is_none() {
            existing.tmdb_id = incoming.tmdb_id;
        }
        // Prefer canonical Latin title over localized Jellyfin Name, preserving localized copy.
        let existing_cyr = has_cyrillic(&existing.title);
        let incoming_cyr = has_cyrillic(&incoming.title);
        if existing_cyr && !incoming_cyr && !incoming.title.is_empty() {
            if existing.localized_title.is_none() {
                existing.localized_title = Some(existing.title.clone());
            }
            existing.title = incoming.title;
        } else if existing.localized_title.is_none() && incoming.localized_title.is_some() {
            existing.localized_title = incoming.localized_title;
        }
        let is_jf_img = |u: &Option<String>| {
            u.as_deref()
                .is_some_and(|s| s.contains("/Items/") && s.contains("/Images/"))
        };
        if existing.poster.is_none() || (is_jf_img(&existing.poster) && incoming.poster.is_some() && !is_jf_img(&incoming.poster)) {
            existing.poster = incoming.poster;
        }
        if existing.backdrop.is_none() || (is_jf_img(&existing.backdrop) && incoming.backdrop.is_some() && !is_jf_img(&incoming.backdrop)) {
            existing.backdrop = incoming.backdrop;
        }
        // Prefer canonical English/non-Cyrillic synopsis over localized Jellyfin/CUB overviews.
        let existing_syn_cyr = has_cyrillic(&existing.synopsis);
        let incoming_syn_cyr = has_cyrillic(&incoming.synopsis);
        if existing.synopsis.is_empty()
            || (existing_syn_cyr && !incoming.synopsis.is_empty() && !incoming_syn_cyr)
        {
            existing.synopsis = incoming.synopsis;
        }
        if existing.genres.is_empty() {
            existing.genres = incoming.genres;
        }
        if existing.jellyfin_id.is_none() {
            existing.jellyfin_id = incoming.jellyfin_id;
        }
        if existing.local_path.is_none() {
            existing.local_path = incoming.local_path;
        }
        existing.is_4k |= incoming.is_4k;
    } else {
        map.insert(incoming.imdb_id.clone(), incoming);
    }
}

pub fn attach_user_state(
    mut items: Vec<MediaItem>,
    history: &[WatchProgress],
    watchlist: &HashSet<String>,
) -> Vec<MediaItem> {
    let mut latest: HashMap<&str, &WatchProgress> = HashMap::new();
    for h in history {
        latest.entry(h.imdb_id.as_str()).or_insert(h);
    }
    for it in &mut items {
        it.in_watchlist = watchlist.contains(&it.imdb_id);
        if let Some(p) = latest.get(it.imdb_id.as_str()) {
            it.progress = Some((*p).clone());
        }
    }
    items
}
