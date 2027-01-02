// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::catalog::{attach_user_state, gather_library_only, gather_unified_catalog};
use crate::jellyfin::{authenticate_password, quick_connect_finish, quick_connect_initiate};
use crate::jellyfin_resolve::{
    enrich_detail_ownership, resolve_playable as resolve_jellyfin_playable, JellyfinIndex,
};
use crate::profiler::{run_probe_cycle, ProviderProfiler};
use crate::sync::{push_single_progress, sync_all, SyncCoordinator};
use crate::local_scan::{discover_local_videos, parse_media_filename, probe_local_file};
use crate::metadata::{
    fetch_cinemeta_catalog, fetch_cinemeta_meta, fetch_wikidata_localized_title,
    fetch_wikidata_ratings, search_imdb_suggest,
};
use crate::player::NativePlayerController;
use crate::recommender::rank_personalized_rows;
use crate::store::MediaStore;
use crate::types::{LampaPluginEntry, MediaItem, MediaKind, RecommenderSignal, WatchProgress};
use anyhow::{anyhow, Result};
use chrono::{Datelike, Local, Timelike, Utc};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tokio::sync::{broadcast, Mutex as AsyncMutex};

pub struct MediaDaemonState {
    pub store: Mutex<MediaStore>,
    pub mirrors: crate::mirrors::Mirrors,
    pub tickets: crate::tickets::Tickets,
    pub pairing: crate::accounts::Pairing,
    pub http: reqwest::Client,
    pub player: AsyncMutex<NativePlayerController>,
    pub events: broadcast::Sender<Value>,
    pub lampa_worker_path: PathBuf,
    pub lampa: crate::lampa::LampaCoordinator,
    pub profiler: ProviderProfiler,
    pub jellyfin_index: JellyfinIndex,
    pub sync: SyncCoordinator,
    pub downloads: crate::downloads::DownloadManager,
    pub started_at_ms: i64,
}

impl MediaDaemonState {
    pub fn new(store: MediaStore, runtime_dir: PathBuf, lampa_worker_path: PathBuf) -> Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("YuzuOS-Mediad/0.1")
            .build()?;
        let (events, _) = broadcast::channel(64);
        let profiler = ProviderProfiler::load(&store);
        Ok(Self {
            store: Mutex::new(store),
            pairing: Default::default(),
            tickets: Default::default(),
            mirrors: Default::default(),
            http,
            player: AsyncMutex::new(NativePlayerController::new(runtime_dir)),
            events,
            lampa_worker_path,
            lampa: Default::default(),
            profiler,
            jellyfin_index: JellyfinIndex::default(),
            sync: SyncCoordinator::default(),
            downloads: Default::default(),
            started_at_ms: Utc::now().timestamp_millis(),
        })
    }
}

pub async fn dispatch(state: &Arc<MediaDaemonState>, method: &str, params: Value) -> Result<Value> {
    match method {
        "health" => {
            let accounts = state.store.lock().unwrap().accounts_state()?;
            let player = state.player.lock().await.status();
            Ok(json!({
                "ok": true,
                "service": "yuzu-mediad",
                "startedAtMs": state.started_at_ms,
                "accounts": accounts,
                "player": player
            }))
        }

        "catalog.home" => {
            // Serve immediately from local SQLite cache; refresh catalog & sync Jellyfin/CUB in background.
            let cached = state.store.lock().unwrap().list_cached_items(80)?;
            let mut items = if cached.is_empty() {
                gather_unified_catalog(state, None).await?
            } else {
                let bg = Arc::clone(state);
                tokio::spawn(async move {
                    let refreshed = gather_unified_catalog(&bg, None).await.unwrap_or_default();
                    let _ = sync_all(&bg, false).await;
                    crate::downloads::warm_artwork_cache(&bg.http, &refreshed).await;
                    let _ = bg.events.send(json!({ "type": "catalog.updated" }));
                });
                cached
            };
            {
                let s = state.store.lock().unwrap();
                crate::downloads::attach_downloads(&s, &mut items);
            }
            for it in &mut items { crate::downloads::apply_cached_artwork(it); }
            let (mut signals, history, watchlist) = {
                let s = state.store.lock().unwrap();
                (s.list_signals(500)?, s.list_history(60)?, s.watchlist_ids()?.into_iter().collect::<HashSet<_>>())
            };
            let sig_ids: HashSet<String> = signals.iter().map(|s| s.imdb_id.clone()).collect();
            for h in &history {
                if !sig_ids.contains(&h.imdb_id) && h.completion_ratio >= 0.05 {
                    signals.push(RecommenderSignal { imdb_id: h.imdb_id.clone(), event_type: "watch_completion".to_string(), value: h.completion_ratio, hour_of_day: 20, is_weekend: false, created_at_ms: h.updated_at_ms });
                }
            }
            let enriched = attach_user_state(items, &history, &watchlist);
            let (ranked, rows) = rank_personalized_rows(&enriched, &signals, Utc::now().timestamp_millis(), None, None);
            let by_id: HashMap<&str, &MediaItem> = ranked.iter().map(|i| (i.imdb_id.as_str(), i)).collect();
            let (mut continue_watching, mut seen_cw) = (Vec::new(), HashSet::new());
            for h in &history {
                if h.completion_ratio >= 0.02 && h.completion_ratio < 0.92 && seen_cw.insert(h.imdb_id.clone()) {
                    let found = by_id.get(h.imdb_id.as_str()).map(|it| (*it).clone())
                        .or_else(|| state.store.lock().unwrap().get_cached_item(&h.imdb_id).ok().flatten());
                    if let Some(mut c) = found { c.progress = Some(h.clone()); continue_watching.push(c); }
                }
            }
            Ok(json!({ "hero": ranked.first().cloned(), "continueWatching": continue_watching, "rows": rows, "items": ranked }))
        }

        "catalog.discover" => {
            let kind_raw = params.get("kind").and_then(|v| v.as_str()).unwrap_or("all");
            let genre = params.get("genre").and_then(|v| v.as_str());
            let mut out = Vec::new();
            if kind_raw == "all" || kind_raw == "movie" {
                if let Ok(m) = fetch_cinemeta_catalog(&state.http, MediaKind::Movie, genre).await { out.extend(m.into_iter().take(24)); }
            }
            if kind_raw == "all" || kind_raw == "series" {
                if let Ok(s) = fetch_cinemeta_catalog(&state.http, MediaKind::Series, genre).await { out.extend(s.into_iter().take(24)); }
            }
            if out.is_empty() {
                out = state.store.lock().unwrap().list_cached_items(40)?;
            } else {
                let s = state.store.lock().unwrap();
                for it in &out { let _ = s.cache_item(it); }
            }
            let (signals, history, watchlist, has_lampa) = {
                let s = state.store.lock().unwrap();
                (s.list_signals(500)?, s.list_history(40)?, s.watchlist_ids()?.into_iter().collect::<HashSet<_>>(), s.list_lampa_plugins()?.iter().any(|p| p.enabled))
            };
            for it in &mut out {
                if has_lampa && !it.available_providers.iter().any(|p| p == "lampa") { it.available_providers.push("lampa".to_string()); }
                else if !has_lampa { it.available_providers.retain(|p| p != "lampa"); }
                crate::downloads::apply_cached_artwork(it);
            }
            let enriched = attach_user_state(out, &history, &watchlist);
            let (ranked, _) = rank_personalized_rows(&enriched, &signals, Utc::now().timestamp_millis(), None, None);
            Ok(json!({ "items": ranked }))
        }

        "library.list" => {
            let mut items = gather_library_only(state).await?;
            let (history, watchlist, dl_items) = {
                let s = state.store.lock().unwrap();
                (s.list_history(100)?, s.watchlist_ids()?.into_iter().collect::<HashSet<_>>(), crate::downloads::downloaded_library_items(&s))
            };
            for dl in dl_items {
                if !items.iter().any(|it| it.imdb_id == dl.imdb_id) { items.push(dl); }
            }
            {
                let s = state.store.lock().unwrap();
                crate::downloads::attach_downloads(&s, &mut items);
            }
            for it in &mut items { crate::downloads::apply_cached_artwork(it); }
            Ok(json!({ "items": attach_user_state(items, &history, &watchlist) }))
        }

        "search.query" => {
            let q = params.get("query").and_then(|v| v.as_str()).unwrap_or("").trim();
            if q.is_empty() {
                return Ok(json!({ "items": [] }));
            }
            let mut results = search_imdb_suggest(&state.http, q).await.unwrap_or_default();
            // Merge local/Jellyfin availability onto search hits
            let lib = gather_library_only(state).await.unwrap_or_default();
            let lib_map: HashMap<String, MediaItem> =
                lib.into_iter().map(|i| (i.imdb_id.clone(), i)).collect();
            let has_lampa = state.store.lock().unwrap().list_lampa_plugins()?.iter().any(|p| p.enabled);
            for item in &mut results {
                if let Some(owned) = lib_map.get(&item.imdb_id) {
                    item.available_providers = owned.available_providers.clone();
                    item.jellyfin_id = owned.jellyfin_id.clone();
                    item.local_path = owned.local_path.clone();
                    item.is_4k = owned.is_4k;
                }
                if has_lampa && !item.available_providers.iter().any(|p| p == "lampa") {
                    item.available_providers.push("lampa".to_string());
                }
            }
            // Also include local matches if offline
            let q_low = q.to_ascii_lowercase();
            for (_, owned) in lib_map {
                if owned.title.to_ascii_lowercase().contains(&q_low)
                    && !results.iter().any(|r| r.imdb_id == owned.imdb_id)
                {
                    results.push(owned);
                }
            }
            Ok(json!({ "items": results }))
        }

        "meta.detail" => {
            let imdb_id = req_str(&params, "imdbId")?;
            let kind = MediaKind::parse(params.get("kind").and_then(|v| v.as_str()).unwrap_or("movie"));
            let mut item = fetch_cinemeta_meta(&state.http, kind, imdb_id)
                .await
                .ok()
                .flatten()
                .or_else(|| state.store.lock().unwrap().get_cached_item(imdb_id).ok().flatten())
                .ok_or_else(|| anyhow!("metadata not found for {imdb_id}"))?;

            if let Some(lang) = params.get("lang").and_then(|v| v.as_str()) {
                if lang != "en" {
                    item.localized_title =
                        fetch_wikidata_localized_title(&state.http, imdb_id, lang).await;
                }
            }
            if let Some(ratings) = fetch_wikidata_ratings(&state.http, imdb_id).await {
                if item.rotten_tomatoes.is_none() { item.rotten_tomatoes = ratings.rotten_tomatoes; }
                if item.rotten_tomatoes_url.is_none() { item.rotten_tomatoes_url = ratings.rotten_tomatoes_url; }
                if item.metacritic.is_none() { item.metacritic = ratings.metacritic; }
            }
            enrich_detail_ownership(state, &mut item).await;
            let (progress, in_wl) = {
                let s = state.store.lock().unwrap();
                let has_lampa = s.list_lampa_plugins()?.iter().any(|p| p.enabled);
                if has_lampa && !item.available_providers.iter().any(|p| p == "lampa") { item.available_providers.push("lampa".to_string()); }
                else if !has_lampa { item.available_providers.retain(|p| p != "lampa"); }
                let _ = s.cache_item(&item);
                let wl = s.watchlist_ids()?.contains(&item.imdb_id);
                (s.latest_progress_for(&item.imdb_id)?, wl)
            };
            item.progress = progress;
            item.in_watchlist = in_wl;
            {
                let mut tmp = [item];
                crate::downloads::attach_downloads(&state.store.lock().unwrap(), &mut tmp);
                item = tmp.into_iter().next().unwrap();
            }
            crate::downloads::apply_cached_artwork(&mut item);
            Ok(json!({ "item": item }))
        }

        "sources.resolve" => {
            let imdb_id = req_str(&params, "imdbId")?;
            let season = params.get("season").and_then(|v| v.as_u64()).map(|n| n as u32);
            let episode = params.get("episode").and_then(|v| v.as_u64()).map(|n| n as u32);
            let item = state.store.lock().unwrap().get_cached_item(imdb_id)?.unwrap_or_else(|| MediaItem {
                imdb_id: imdb_id.to_string(), tmdb_id: None,
                kind: if season.is_some() { MediaKind::Series } else { MediaKind::Movie },
                title: params.get("title").and_then(|v| v.as_str()).unwrap_or(imdb_id).to_string(),
                localized_title: None, year: params.get("year").and_then(|v| v.as_u64()).unwrap_or(2024) as u32,
                runtime_min: None, rating: None, rotten_tomatoes: None, rotten_tomatoes_url: None, metacritic: None,
                genres: Vec::new(), keywords: Vec::new(), directors: Vec::new(), cast: Vec::new(),
                language: "en".to_string(), synopsis: String::new(), poster: None, backdrop: None, logo: None,
                trailer_url: None, available_providers: Vec::new(), is_4k: false, in_watchlist: false,
                seasons: Vec::new(), match_score: None, match_reason: None, progress: None,
                jellyfin_id: params.get("jellyfinId").and_then(|v| v.as_str()).map(str::to_string),
                local_path: params.get("localPath").and_then(|v| v.as_str()).map(str::to_string),
            });

            let (jf_cfg, cub_cfg, plugins, folders) = {
                let s = state.store.lock().unwrap();
                (s.get_jellyfin()?, s.get_cub()?, s.list_lampa_plugins()?, s.list_local_folders()?)
            };

            let mut sources = Vec::new();
            // Tier 0: completed offline download on disk (works with zero internet / zero Jellyfin).
            let dl_path = crate::downloads::completed_path_for(
                &state.store.lock().unwrap(), imdb_id, season.unwrap_or(0), episode.unwrap_or(0),
            );
            if let Some(lp) = dl_path {
                sources.push(probe_local_file(&lp).await);
            } else if let Some(lp) = &item.local_path {
                sources.push(probe_local_file(std::path::Path::new(lp)).await);
            } else {
                for path in discover_local_videos(&folders) {
                    if parse_media_filename(path.to_str().unwrap_or("")).title.eq_ignore_ascii_case(&item.title) {
                        sources.push(probe_local_file(&path).await);
                    }
                }
            }
            // LAN Jellyfin may be reachable even without internet; use short 30s unreachable cooldown.
            let requested_online = params["lampaSource"].as_str().filter(|s| !s.trim().is_empty());
            let tmdb_ref = params["tmdbId"].as_u64().filter(|id| *id > 0).or(item.tmdb_id);
            if requested_online.is_none() && !state.profiler.is_recently_unreachable("jellyfin", 30_000) {
                if let Some(cfg) = &jf_cfg {
                    if let Ok(jf_sources) = tokio::time::timeout(
                        std::time::Duration::from_secs(2),
                        resolve_jellyfin_playable(state, cfg, &item, tmdb_ref, season, episode),
                    ).await { sources.extend(jf_sources); }
                }
            }
            let enabled_online = plugins.iter().filter(|p| p.enabled).count();
            if !sources.is_empty() && requested_online.is_none() {
                let mut deferred = if enabled_online > 0 { state.profiler.ranked_online_names() } else { Vec::new() };
                if enabled_online > 0 && deferred.is_empty() { deferred.push("Online".to_string()); }
                return Ok(json!({ "sources": sources, "lampa": { "status": "deferred", "enabled": enabled_online, "providers": deferred } }));
            }
            let explicit_source = requested_online.filter(|s| !s.eq_ignore_ascii_case("online"));
            let preferred_online = state.profiler.ranked_online_names();
            let (lampa_sources, lampa) = crate::lampa::resolve(
                state, &plugins, cub_cfg.as_ref(), &item, (season, episode),
                crate::lampa::MovieReference {
                    tmdb_id: tmdb_ref, kinopoisk_id: params["kinopoiskId"].as_u64().filter(|id| *id > 0),
                    release_date: params["releaseDate"].as_str(), source: explicit_source,
                    audio: params["lampaVoice"].as_str(), preferred_providers: &preferred_online,
                },
            ).await;
            sources.extend(lampa_sources);
            Ok(json!({ "sources": sources, "lampa": lampa }))
        }

        "history.update" => {
            let p: WatchProgress = serde_json::from_value(params.clone())?;
            {
                let s = state.store.lock().unwrap();
                s.upsert_progress(&p)?;
                let now_local = Local::now();
                let is_weekend = matches!(now_local.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun);
                let _ = s.record_signal(&RecommenderSignal {
                    imdb_id: p.imdb_id.clone(),
                    event_type: "watch_completion".to_string(),
                    value: p.completion_ratio,
                    hour_of_day: now_local.hour(),
                    is_weekend,
                    created_at_ms: Utc::now().timestamp_millis(),
                });
            }
            push_single_progress(state, &p).await;
            let _ = state.events.send(json!({ "type": "history.updated", "progress": p }));
            Ok(json!({ "ok": true }))
        }

        "sync.now" => Ok(serde_json::to_value(sync_all(state, true).await)?),

        "history.list" => {
            let list = state.store.lock().unwrap().list_history(100)?;
            Ok(json!({ "history": list }))
        }

        "watchlist.toggle" => {
            let imdb_id = req_str(&params, "imdbId")?;
            let added = state.store.lock().unwrap().toggle_watchlist(imdb_id)?;
            if added {
                let now_local = Local::now();
                let is_weekend =
                    matches!(now_local.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun);
                let _ = state.store.lock().unwrap().record_signal(&RecommenderSignal {
                    imdb_id: imdb_id.to_string(),
                    event_type: "watchlist_add".to_string(),
                    value: 1.0,
                    hour_of_day: now_local.hour(),
                    is_weekend,
                    created_at_ms: Utc::now().timestamp_millis(),
                });
            }
            Ok(json!({ "inWatchlist": added }))
        }

        "recommender.signal" => {
            let imdb_id = req_str(&params, "imdbId")?;
            let event_type = req_str(&params, "eventType")?;
            let value = params.get("value").and_then(|v| v.as_f64()).unwrap_or(1.0);
            let now_local = Local::now();
            let is_weekend =
                matches!(now_local.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun);
            state.store.lock().unwrap().record_signal(&RecommenderSignal {
                imdb_id: imdb_id.to_string(),
                event_type: event_type.to_string(),
                value,
                hour_of_day: now_local.hour(),
                is_weekend,
                created_at_ms: Utc::now().timestamp_millis(),
            })?;
            Ok(json!({ "ok": true }))
        }

        "accounts.status" => Ok(serde_json::to_value(state.store.lock().unwrap().accounts_state()?)?),

        "accounts.jellyfin_login" => {
            let server_url = req_str(&params, "serverUrl")?;
            let username = req_str(&params, "username")?;
            let password = params.get("password").and_then(|v| v.as_str()).unwrap_or("");
            let cfg = authenticate_password(&state.http, server_url, username, password).await?;
            state.store.lock().unwrap().set_jellyfin(Some(&cfg))?;
            state.jellyfin_index.invalidate();
            state.sync.reset();
            state.lampa.invalidate_cache();
            let _ = sync_all(state, true).await;
            Ok(serde_json::to_value(state.store.lock().unwrap().accounts_state()?)?)
        }

        "accounts.jellyfin_quick_connect" => {
            let server_url = req_str(&params, "serverUrl")?;
            if let (Some(secret), Some(device_id)) = (
                params.get("secret").and_then(|v| v.as_str()),
                params.get("deviceId").and_then(|v| v.as_str()),
            ) {
                let base = crate::jellyfin::normalize_server_url(server_url)?;
                if !crate::jellyfin::approved(&state.http, &base, secret, device_id).await? {
                    return Ok(json!({ "connected": false }));
                }
                let cfg = quick_connect_finish(&state.http, server_url, secret, device_id).await?;
                state.store.lock().unwrap().set_jellyfin(Some(&cfg))?;
                state.jellyfin_index.invalidate();
                state.sync.reset();
                let _ = sync_all(state, true).await;
                Ok(json!({ "connected": true, "accounts": state.store.lock().unwrap().accounts_state()? }))
            } else {
                let (code, secret, device_id) = quick_connect_initiate(&state.http, server_url).await?;
                Ok(json!({ "connected": false, "code": code, "secret": secret, "deviceId": device_id }))
            }
        }

        "accounts.jellyfin_logout" => {
            state.store.lock().unwrap().set_jellyfin(None)?;
            state.jellyfin_index.invalidate();
            state.sync.reset();
            state.lampa.invalidate_cache();
            Ok(serde_json::to_value(state.store.lock().unwrap().accounts_state()?)?)
        }

        "providers.heartbeat" => {
            if state.profiler.touch_heartbeat() {
                let st = Arc::clone(state);
                tokio::spawn(async move { run_probe_cycle(&st).await; });
            }
            Ok(json!({ "ok": true, "ranking": state.profiler.rankings() }))
        }

        "providers.ranking" => Ok(json!({ "ranking": state.profiler.rankings() })),

        "providers.report_playback" => {
            let name = params.get("server").or_else(|| params.get("provider")).and_then(|v| v.as_str()).unwrap_or("");
            let kind = if params.get("provider").and_then(|v| v.as_str()) == Some("jellyfin") { "jellyfin" } else { "online" };
            let ok = params.get("ok").and_then(|v| v.as_bool()).unwrap_or(true);
            let ttff = params.get("ttffMs").and_then(|v| v.as_f64());
            let fps = params.get("fps").and_then(|v| v.as_f64());
            let stalled = params.get("stalled").and_then(|v| v.as_bool()).unwrap_or(false);
            if !name.is_empty() {
                state.profiler.record_playback(&state.store, name, kind, ok, ttff, fps, stalled);
            }
            Ok(json!({ "ok": true }))
        }

        "accounts.ticket" => state.tickets.issue(state,&params).await,
        "accounts.mirrors" | "accounts.cub_login" | "accounts.cub_logout" | "accounts.cub_sync"
        | "accounts.pair" | "accounts.poll" | "accounts.cancel" => {
            let res = crate::accounts::handle(state, method, &params).await?;
            if matches!(method, "accounts.cub_login" | "accounts.cub_logout" | "accounts.cub_sync") {
                state.lampa.invalidate_cache();
                state.sync.reset();
                if method != "accounts.cub_logout" { let _ = sync_all(state, true).await; }
            }
            Ok(res)
        }

        "diagnostics.library" | "diagnostics.probe" if crate::diagnostics::enabled() =>
            crate::diagnostics::handle(state, method, &params).await,

        "accounts.plugins_set" => {
            let plugins: Vec<LampaPluginEntry> = serde_json::from_value(params.get("plugins").cloned().unwrap_or(json!([])))?;
            state.store.lock().unwrap().replace_lampa_plugins(&plugins)?;
            state.lampa.invalidate_cache();
            Ok(serde_json::to_value(state.store.lock().unwrap().accounts_state()?)?)
        }
        "accounts.folders_set" => {
            let folders: Vec<String> = serde_json::from_value(params.get("folders").cloned().unwrap_or(json!([])))?;
            state.store.lock().unwrap().set_local_folders(&folders)?;
            Ok(serde_json::to_value(state.store.lock().unwrap().accounts_state()?)?)
        }
        "downloads.list" | "downloads.start" | "downloads.remove" =>
            crate::downloads::handle(state, method, &params).await,
        "player.load" => {
            let (url, start, sub) = (req_str(&params, "url")?, params["startSec"].as_f64().unwrap_or(0.0), params["subtitleUrl"].as_str());
            Ok(serde_json::to_value(state.player.lock().await.load(url, start, sub).await?)?)
        }
        "player.command" => {
            let action = req_str(&params, "action")?;
            let val = params.get("value").cloned().unwrap_or(Value::Null);
            Ok(serde_json::to_value(state.player.lock().await.command(action, &val).await?)?)
        }
        other => Err(anyhow!("unknown yuzu-mediad method '{other}'")),
    }
}

pub(crate) fn req_str<'a>(params: &'a Value, key: &str) -> Result<&'a str> {
    params.get(key).and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| anyhow!("missing required field '{key}'"))
}
