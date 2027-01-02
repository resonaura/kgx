// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! JSON-RPC method dispatch table for `yuzu-musicd`.

use std::path::PathBuf;
use std::sync::Arc;

use anyhow::{Result, anyhow};
use serde_json::{Value, json};

use crate::decode::AudioInput;
use crate::dsp::eq_preset_gains;
use crate::engine::EngineCommand;
use crate::lyrics::resolve_lyrics;
use crate::models::{CatalogBundle, EqConfig, MusicTrack, RepeatMode};
use crate::providers::MusicProvider;
use crate::providers::local::{
    default_music_folders, enrich_cover_art_musicbrainz, group_local_catalog, index_audio_file,
    scan_local_folders,
};
use crate::providers::subsonic::{
    JellyfinConfig, SubsonicConfig, jellyfin_search, subsonic_ping, subsonic_recent,
    subsonic_search,
};
use crate::providers::web_sources::{
    bandcamp_resolve_url, radio_browse, soundcloud_search, ytmusic_search,
};
use crate::rpc::MusicdContext;

pub async fn dispatch(ctx: &Arc<MusicdContext>, method: &str, params: Value) -> Result<Value> {
    match method {
        "health" => Ok(json!({ "ok": true, "daemon": "yuzu-musicd" })),
        "status" => Ok(json!({
            "ok": true,
            "playback": ctx.engine.snapshot().await,
            "providers": ctx.provider_statuses().await,
            "spotify": ctx.spotify.status_snapshot(),
            "fft": ctx.engine.latest_spectrum(),
        })),
        "catalog.home" => handle_home(ctx).await,
        "catalog.search" => handle_search(ctx, &params).await,
        "catalog.artist" => {
            let slug = req_str(&params, "slug")?;
            let (artist, albums, tracks) = ctx.rsnra.artist(slug).await?;
            Ok(json!({ "artist": artist, "albums": albums, "tracks": tracks }))
        }
        "catalog.album" => {
            let id = req_str(&params, "id")?;
            let album = ctx.rsnra.album(id).await?;
            Ok(json!({ "album": album }))
        }
        "catalog.bandcamp" => {
            let tracks = bandcamp_resolve_url(&ctx.http, req_str(&params, "url")?).await?;
            Ok(json!({ "tracks": tracks }))
        }
        "rsnra.wave_next" => {
            let last_id = params.get("lastTrackId").and_then(|v| v.as_i64());
            let outcome = params.get("lastOutcome").and_then(|v| v.as_str());
            Ok(json!({ "track": ctx.rsnra.wave_next(last_id, outcome).await? }))
        }
        "rsnra.login_password" => {
            let email = req_str(&params, "email")?;
            let password = req_str(&params, "password")?;
            let (token, user) = ctx.rsnra.login_with_password(email, password).await?;
            ctx.store.lock().await.set_secret("rsnra_jwt", &token)?;
            let _ = ctx.events.send(json!({ "event": "library.updated" }));
            Ok(json!({ "ok": true, "user": user }))
        }
        "rsnra.auth_url" => {
            let redirect = params
                .get("redirectUri")
                .and_then(|v| v.as_str())
                .unwrap_or("https://rsnra.link/auth/callback");
            let state = uuid::Uuid::new_v4().simple().to_string();
            Ok(json!({ "url": ctx.rsnra.authorize_url(redirect, &state), "state": state }))
        }
        "rsnra.exchange_code" => {
            let code = req_str(&params, "code")?;
            let redirect = params
                .get("redirectUri")
                .and_then(|v| v.as_str())
                .unwrap_or("http://127.0.0.1:43822/callback");
            let (token, user) = ctx.rsnra.exchange_oauth_code(code, redirect).await?;
            ctx.store.lock().await.set_secret("rsnra_jwt", &token)?;
            Ok(json!({ "ok": true, "user": user }))
        }
        "rsnra.sign_out" => {
            ctx.rsnra.sign_out();
            let _ = ctx.store.lock().await.delete_secret("rsnra_jwt");
            Ok(json!({ "ok": true }))
        }
        "rsnra.toggle_save" => {
            let track_id = params
                .get("trackId")
                .and_then(|v| v.as_i64())
                .ok_or_else(|| anyhow!("trackId required"))?;
            let saved = ctx.rsnra.toggle_library(track_id).await?;
            let _ = ctx
                .store
                .lock()
                .await
                .set_liked(&format!("rsnra:{track_id}"), saved);
            Ok(json!({ "saved": saved }))
        }
        "library.toggle_like" => {
            let track_id = req_str(&params, "trackId")?;
            let liked = params.get("liked").and_then(|v| v.as_bool()).unwrap_or(true);
            ctx.store.lock().await.set_liked(track_id, liked)?;
            Ok(json!({ "ok": true, "liked": liked }))
        }
        "spotify.login_start" => {
            let ctx_cb = Arc::clone(ctx);
            let authorize_url = ctx
                .spotify
                .start_one_click_login(move |creds_json| {
                    let c = Arc::clone(&ctx_cb);
                    tokio::spawn(async move {
                        let _ = c
                            .store
                            .lock()
                            .await
                            .set_secret("spotify_librespot", &creds_json);
                        let _ = c.events.send(json!({
                            "event": "spotify.state",
                            "spotify": c.spotify.status_snapshot(),
                        }));
                    });
                })
                .await?;
            // Also silently enable phone Spotify Connect discovery in background if not yet active.
            if !ctx.spotify.status_snapshot().zeroconf_active {
                let ctx_zc = Arc::clone(ctx);
                let _ = ctx.spotify.start_zeroconf_discovery(move |creds_json| {
                    let c = Arc::clone(&ctx_zc);
                    tokio::spawn(async move {
                        let _ = c
                            .store
                            .lock()
                            .await
                            .set_secret("spotify_librespot", &creds_json);
                        let _ = c.spotify.connect_librespot().await;
                        let _ = c.events.send(json!({
                            "event": "spotify.state",
                            "spotify": c.spotify.status_snapshot(),
                        }));
                    });
                });
            }
            Ok(json!({
                "ok": true,
                "authorizeUrl": authorize_url,
                "deviceName": ctx.spotify.status_snapshot().device_name,
                "spotify": ctx.spotify.status_snapshot(),
            }))
        }
        "spotify.start_zeroconf" => {
            let ctx_save = Arc::clone(ctx);
            let msg = ctx.spotify.start_zeroconf_discovery(move |creds_json| {
                let c = Arc::clone(&ctx_save);
                tokio::spawn(async move {
                    let _ = c.store.lock().await.set_secret("spotify_librespot", &creds_json);
                    let _ = c.spotify.connect_librespot().await;
                    let _ = c.events.send(json!({
                        "event": "spotify.state",
                        "spotify": c.spotify.status_snapshot(),
                    }));
                });
            })?;
            Ok(json!({ "ok": true, "message": msg, "spotify": ctx.spotify.status_snapshot() }))
        }
        "spotify.byo_begin" => {
            let cid = req_str(&params, "clientId")?;
            let port = params.get("port").and_then(|v| v.as_u64()).unwrap_or(43821) as u16;
            let pkce = ctx.spotify.begin_byo_pkce(cid, port)?;
            ctx.store.lock().await.set_kv("spotify_byo_client_id", cid)?;
            Ok(serde_json::to_value(pkce)?)
        }
        "spotify.byo_complete" => {
            let tok = ctx
                .spotify
                .complete_byo_pkce(req_str(&params, "code")?, req_str(&params, "state")?)
                .await?;
            ctx.store.lock().await.set_secret("spotify_byo_token", &tok)?;
            Ok(json!({ "ok": true, "spotify": ctx.spotify.status_snapshot() }))
        }
        "spotify.disconnect" => {
            ctx.spotify.disconnect();
            let st = ctx.store.lock().await;
            let _ = st.delete_secret("spotify_librespot");
            let _ = st.delete_secret("spotify_byo_token");
            Ok(json!({ "ok": true }))
        }
        "subsonic.configure" => {
            let cfg: SubsonicConfig = serde_json::from_value(params)?;
            if !subsonic_ping(&ctx.http, &cfg).await? {
                return Err(anyhow!("OpenSubsonic server ping failed"));
            }
            ctx.store
                .lock()
                .await
                .set_secret("subsonic_cfg", &serde_json::to_string(&cfg)?)?;
            *ctx.subsonic.write().await = Some(cfg);
            Ok(json!({ "ok": true, "providers": ctx.provider_statuses().await }))
        }
        "jellyfin.configure" => {
            let cfg: JellyfinConfig = serde_json::from_value(params)?;
            ctx.store
                .lock()
                .await
                .set_secret("jellyfin_cfg", &serde_json::to_string(&cfg)?)?;
            *ctx.jellyfin.write().await = Some(cfg);
            Ok(json!({ "ok": true, "providers": ctx.provider_statuses().await }))
        }
        "local.scan" => handle_local_scan(ctx, &params).await,
        "local.open_file" => {
            let path = req_str(&params, "path")?;
            let art_dir = ctx.store.lock().await.cache_dir().join("art");
            let tr = index_audio_file(std::path::Path::new(path), &art_dir)
                .ok_or_else(|| anyhow!("unreadable audio file: {path}"))?;
            ctx.store.lock().await.upsert_track(&tr)?;
            ctx.play_track(tr.clone(), Some(vec![tr.clone()]), Some(0)).await?;
            Ok(json!({ "ok": true, "track": tr }))
        }
        "radio.browse" => {
            let tag = params.get("tag").and_then(|v| v.as_str());
            let query = params.get("query").and_then(|v| v.as_str());
            let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(24) as usize;
            Ok(json!({ "stations": radio_browse(&ctx.http, tag, query, limit).await? }))
        }
        "playback.play" => {
            let track: MusicTrack = serde_json::from_value(
                params.get("track").cloned().ok_or_else(|| anyhow!("track required"))?,
            )?;
            let queue: Option<Vec<MusicTrack>> = params
                .get("queue")
                .and_then(|q| serde_json::from_value(q.clone()).ok());
            let index = params.get("index").and_then(|v| v.as_u64()).map(|i| i as usize);
            ctx.play_track(track, queue, index).await?;
            Ok(json!({ "ok": true }))
        }
        "playback.toggle" => {
            let snap = ctx.engine.snapshot().await;
            ctx.spotify.set_playback_playing(!snap.playing);
            ctx.engine.send(EngineCommand::TogglePlayPause);
            Ok(json!({ "ok": true }))
        }
        "playback.next" => {
            ctx.step_queue(1).await?;
            Ok(json!({ "ok": true }))
        }
        "playback.previous" => {
            ctx.step_queue(-1).await?;
            Ok(json!({ "ok": true }))
        }
        "playback.seek" => {
            let pos = params.get("positionMs").and_then(|v| v.as_u64()).unwrap_or(0);
            ctx.spotify.seek_playback(pos as u32);
            ctx.engine.send(EngineCommand::SeekMs(pos));
            Ok(json!({ "ok": true }))
        }
        "playback.volume" => {
            let vol = params.get("volume").and_then(|v| v.as_f64()).unwrap_or(0.85) as f32;
            ctx.spotify.set_playback_volume(vol);
            ctx.engine.send(EngineCommand::SetVolume(vol));
            if let Some(m) = params.get("muted").and_then(|v| v.as_bool()) {
                ctx.engine.send(EngineCommand::SetMuted(m));
            }
            Ok(json!({ "ok": true }))
        }
        "playback.modes" => {
            if let Some(s) = params.get("shuffle").and_then(|v| v.as_bool()) {
                ctx.engine.send(EngineCommand::SetShuffle(s));
            }
            if let Some(r) = params.get("repeat").and_then(|v| v.as_str()) {
                let mode = match r {
                    "one" => RepeatMode::One,
                    "all" => RepeatMode::All,
                    _ => RepeatMode::Off,
                };
                ctx.engine.send(EngineCommand::SetRepeat(mode));
            }
            Ok(json!({ "ok": true }))
        }
        "playback.eq" => {
            let fallback = ctx.store.lock().await.load_eq();
            let mut eq: EqConfig = serde_json::from_value(params.clone()).unwrap_or(fallback);
            if let Some(preset) = params.get("applyPreset").and_then(|v| v.as_str()) {
                eq.preset = preset.to_owned();
                eq.gains_db = eq_preset_gains(preset);
                eq.enabled = preset != "flat";
            }
            ctx.store.lock().await.save_eq(&eq)?;
            ctx.engine.send(EngineCommand::SetEq(eq.clone()));
            Ok(json!({ "ok": true, "eq": eq }))
        }
        "cache.download" => {
            let track: MusicTrack = serde_json::from_value(
                params.get("track").cloned().ok_or_else(|| anyhow!("track required"))?,
            )?;
            let url = match ctx.resolve_audio_input(&track).await? {
                AudioInput::HttpUrl(u) => u,
                AudioInput::LocalFile(p) => {
                    return Ok(json!({ "ok": true, "path": p.to_string_lossy() }));
                }
                AudioInput::MemoryBytes { .. } => return Err(anyhow!("in-memory track")),
            };
            let (dest, bytes) = ctx.engine.cache_remote_track(&ctx.http, &track.id, &url).await?;
            ctx.store.lock().await.record_cache(&track.id, &dest, bytes)?;
            Ok(json!({ "ok": true, "path": dest.to_string_lossy(), "bytes": bytes }))
        }
        "lyrics.get" => {
            let track: MusicTrack = serde_json::from_value(params)?;
            Ok(serde_json::to_value(resolve_lyrics(&ctx.http, ctx.rsnra.api_base(), &track).await)?)
        }
        "playlists.create" => {
            let name = req_str(&params, "name")?;
            let desc = params.get("description").and_then(|v| v.as_str());
            Ok(serde_json::to_value(ctx.store.lock().await.create_playlist(name, desc)?)?)
        }
        "playlists.add_track" => {
            let pid = req_str(&params, "playlistId")?;
            let track: MusicTrack = serde_json::from_value(
                params.get("track").cloned().ok_or_else(|| anyhow!("track required"))?,
            )?;
            ctx.store.lock().await.add_to_playlist(pid, &track)?;
            Ok(json!({ "ok": true }))
        }
        "playlists.list" => Ok(json!({ "playlists": ctx.store.lock().await.list_playlists()? })),
        other => Err(anyhow!("unknown yuzu-musicd RPC method: {other}")),
    }
}

fn req_str<'a>(params: &'a Value, key: &str) -> Result<&'a str> {
    params
        .get(key)
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("{key} required"))
}

async fn handle_home(ctx: &Arc<MusicdContext>) -> Result<Value> {
    let rsnra = ctx.rsnra.home().await.unwrap_or_default();
    let local_tracks = ctx.store.lock().await.list_tracks(Some("local"), 500)?;
    let (local_albums, local_artists) = group_local_catalog(&local_tracks);
    let local_playlists = ctx.store.lock().await.list_playlists()?;
    let subsonic = match ctx.subsonic.read().await.clone() {
        Some(cfg) => subsonic_recent(&ctx.http, &cfg).await.unwrap_or_default(),
        None => CatalogBundle::default(),
    };
    let mut playlists = local_playlists;
    playlists.extend(rsnra.playlists.clone());
    Ok(json!({
        "rsnra": rsnra,
        "local": { "tracks": local_tracks, "albums": local_albums, "artists": local_artists },
        "subsonic": subsonic,
        "playlists": playlists,
        "providers": ctx.provider_statuses().await,
    }))
}

async fn handle_search(ctx: &Arc<MusicdContext>, params: &Value) -> Result<Value> {
    let q = params.get("query").and_then(|v| v.as_str()).unwrap_or("");
    let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(20) as usize;
    let local = ctx.store.lock().await.search_tracks(q, limit).unwrap_or_default();
    let sub_cfg = ctx.subsonic.read().await.clone();
    let jf_cfg = ctx.jellyfin.read().await.clone();
    let (rsnra, yt, sc, sp, sub, jf) = tokio::join!(
        ctx.rsnra.search(q, limit),
        ytmusic_search(&ctx.http, q, limit.min(12)),
        soundcloud_search(&ctx.http, q, limit.min(8)),
        ctx.spotify.search_web_api(q, limit.min(12)),
        async {
            match sub_cfg {
                Some(c) => subsonic_search(&ctx.http, &c, q, limit).await.unwrap_or_default(),
                None => CatalogBundle::default(),
            }
        },
        async {
            match jf_cfg {
                Some(c) => jellyfin_search(&ctx.http, &c, q, limit).await.unwrap_or_default(),
                None => CatalogBundle::default(),
            }
        },
    );
    let mut all_tracks = Vec::new();
    let rsnra_b = rsnra.unwrap_or_default();
    all_tracks.extend(rsnra_b.tracks.clone());
    all_tracks.extend(local);
    all_tracks.extend(sp.as_ref().map(|b| b.tracks.clone()).unwrap_or_default());
    all_tracks.extend(sub.tracks);
    all_tracks.extend(jf.tracks);
    all_tracks.extend(yt.unwrap_or_default());
    all_tracks.extend(sc.unwrap_or_default());
    Ok(json!({
        "tracks": all_tracks,
        "albums": rsnra_b.albums,
        "artists": rsnra_b.artists,
    }))
}

async fn handle_local_scan(ctx: &Arc<MusicdContext>, params: &Value) -> Result<Value> {
    let extra: Vec<PathBuf> = params
        .get("folders")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|s| s.as_str().map(PathBuf::from)).collect())
        .unwrap_or_default();
    if !extra.is_empty() {
        *ctx.local_folders.write().await = extra;
    }
    let folders = {
        let f = ctx.local_folders.read().await.clone();
        if f.is_empty() { default_music_folders() } else { f }
    };
    let art_dir = ctx.store.lock().await.cache_dir().join("art");
    let scanned = tokio::task::spawn_blocking(move || scan_local_folders(&folders, &art_dir)).await?;
    let count = scanned.len();
    let mut missing_art = Vec::new();
    {
        let st = ctx.store.lock().await;
        for tr in &scanned {
            let _ = st.upsert_track(tr);
            if tr.artwork_url.is_none() && missing_art.len() < 12 {
                missing_art.push(tr.clone());
            }
        }
    }
    if !missing_art.is_empty() {
        let ctx_bg = Arc::clone(ctx);
        tokio::spawn(async move {
            for mut tr in missing_art {
                if let Ok(Some(url)) =
                    enrich_cover_art_musicbrainz(&ctx_bg.http, &tr.artist, &tr.album).await
                {
                    tr.artwork_url = Some(url);
                    let _ = ctx_bg.store.lock().await.upsert_track(&tr);
                }
            }
        });
    }
    let _ = ctx.events.send(json!({ "event": "library.updated", "count": count }));
    Ok(json!({ "ok": true, "count": count }))
}
