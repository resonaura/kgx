// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-musicd` — Native YuzuOS Music daemon:
//! - PipeWire + Symphonia gapless/crossfade engine with 10-band EQ, ReplayGain, and FFT spectrum
//! - Default pre-connected `rsnra.link` backend (public catalog + My Wave + optional OAuth)
//! - Embedded `librespot` Spotify Connect + optional BYO Client ID PKCE (`127.0.0.1`)
//! - Local `lofty` indexer, OpenSubsonic, Jellyfin, YouTube Music InnerTube, SoundCloud, Bandcamp,
//!   keyless Radio Browser, LRCLIB + Clashgram TTML synced lyrics, and MPRIS2 D-Bus service.

mod decode;
mod dsp;
mod engine;
mod lyrics;
mod models;
mod mpris;
mod providers;
mod rpc;
mod rpc_handlers;
mod store;

use std::sync::Arc;
use std::time::Duration;

use anyhow::Result;
use reqwest::Client;
use tokio::sync::{Mutex, RwLock, broadcast, mpsc};

use crate::engine::{AudioEngine, EngineCommand};
use crate::mpris::{MprisCommand, spawn_mpris};
use crate::providers::local::{default_music_folders, scan_local_folders};
use crate::providers::rsnra::RsnraProvider;
use crate::providers::spotify::SpotifyBridge;
use crate::providers::subsonic::{JellyfinConfig, SubsonicConfig};
use crate::rpc::{MusicdContext, default_socket_path, serve};
use crate::store::{DaemonLock, MusicStore};

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let data_dir = MusicStore::default_data_dir();
    let cache_dir = MusicStore::default_cache_dir();
    let _lock = DaemonLock::acquire(&data_dir)?;
    let store = MusicStore::open(data_dir, cache_dir.clone())?;

    let session_id = match store.get_kv("rsnra_session_id") {
        Some(id) => id,
        None => {
            let id = format!("yuzu-{}", uuid::Uuid::new_v4().simple());
            let _ = store.set_kv("rsnra_session_id", &id);
            id
        }
    };
    let eq = store.load_eq();
    let rsnra_token = store.get_secret("rsnra_jwt");
    let spotify_creds = store.get_secret("spotify_librespot");
    let spotify_byo_cid = store.get_kv("spotify_byo_client_id");
    let spotify_byo_tok = store.get_secret("spotify_byo_token");
    let subsonic_cfg: Option<SubsonicConfig> = store
        .get_secret("subsonic_cfg")
        .and_then(|s| serde_json::from_str(&s).ok());
    let jellyfin_cfg: Option<JellyfinConfig> = store
        .get_secret("jellyfin_cfg")
        .and_then(|s| serde_json::from_str(&s).ok());

    let http = Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("YuzuOS-Music/0.1 (https://kazumigx.dev)")
        .build()?;

    let (events_tx, _) = broadcast::channel(512);
    let (finished_tx, mut finished_rx) = mpsc::unbounded_channel();
    let engine = AudioEngine::spawn(eq, cache_dir, events_tx.clone(), finished_tx);

    let rsnra = Arc::new(RsnraProvider::new(http.clone(), session_id, rsnra_token));
    let spotify = Arc::new(SpotifyBridge::new(
        http.clone(),
        spotify_creds,
        spotify_byo_cid,
        spotify_byo_tok,
    ));

    let ctx = Arc::new(MusicdContext {
        store: Mutex::new(store),
        engine,
        http,
        rsnra,
        spotify,
        subsonic: RwLock::new(subsonic_cfg),
        jellyfin: RwLock::new(jellyfin_cfg),
        local_folders: RwLock::new(default_music_folders()),
        events: events_tx.clone(),
    });

    // Advance queue automatically when a track finishes decoding/playing.
    let ctx_eof = Arc::clone(&ctx);
    tokio::spawn(async move {
        while finished_rx.recv().await.is_some() {
            let _ = ctx_eof.step_queue(1).await;
        }
    });

    // Background startup tasks: refresh optional rsnra account, connect stored Spotify creds,
    // and perform initial local Music library scan.
    let ctx_boot = Arc::clone(&ctx);
    tokio::spawn(async move {
        let _ = ctx_boot.rsnra.refresh_account().await;
        let _ = ctx_boot.spotify.connect_librespot().await;
        let folders = ctx_boot.local_folders.read().await.clone();
        let art_dir = ctx_boot.store.lock().await.cache_dir().join("art");
        if let Ok(tracks) =
            tokio::task::spawn_blocking(move || scan_local_folders(&folders, &art_dir)).await
        {
            let st = ctx_boot.store.lock().await;
            for tr in &tracks {
                let _ = st.upsert_track(tr);
            }
        }
    });

    // Wire native Linux MPRIS2 (`org.mpris.MediaPlayer2.yuzu_music`).
    let mpris_state = Arc::new(RwLock::new(ctx.engine.snapshot().await));
    let mpris_state_sync = Arc::clone(&mpris_state);
    let mut mpris_ev = events_tx.subscribe();
    let ctx_mpris_sync = Arc::clone(&ctx);
    tokio::spawn(async move {
        while let Ok(ev) = mpris_ev.recv().await {
            if matches!(
                ev.get("event").and_then(|v| v.as_str()),
                Some("playback.state" | "playback.position")
            ) {
                *mpris_state_sync.write().await = ctx_mpris_sync.engine.snapshot().await;
            }
        }
    });
    let (mpris_tx, mut mpris_rx) = mpsc::unbounded_channel();
    if let Err(err) = spawn_mpris(mpris_state, events_tx.subscribe(), mpris_tx).await {
        log::warn!("MPRIS2 registration skipped: {err:#}");
    }
    let ctx_mpris = Arc::clone(&ctx);
    tokio::spawn(async move {
        while let Some(cmd) = mpris_rx.recv().await {
            match cmd {
                MprisCommand::Play => ctx_mpris.engine.send(EngineCommand::SetPlaying(true)),
                MprisCommand::Pause => ctx_mpris.engine.send(EngineCommand::SetPlaying(false)),
                MprisCommand::PlayPause => ctx_mpris.engine.send(EngineCommand::TogglePlayPause),
                MprisCommand::Stop => ctx_mpris.engine.send(EngineCommand::Stop),
                MprisCommand::Next => {
                    let _ = ctx_mpris.step_queue(1).await;
                }
                MprisCommand::Previous => {
                    let _ = ctx_mpris.step_queue(-1).await;
                }
                MprisCommand::SeekOffsetUs(us) => {
                    let cur = ctx_mpris.engine.snapshot().await.position_ms as i64;
                    let next = (cur + us / 1000).max(0) as u64;
                    ctx_mpris.engine.send(EngineCommand::SeekMs(next));
                }
                MprisCommand::SetPositionUs(us) => {
                    ctx_mpris.engine.send(EngineCommand::SeekMs(us / 1000));
                }
                MprisCommand::SetVolume(v) => {
                    ctx_mpris.engine.send(EngineCommand::SetVolume(v as f32));
                }
                MprisCommand::SetShuffle(s) => {
                    ctx_mpris.engine.send(EngineCommand::SetShuffle(s));
                }
                MprisCommand::SetLoopStatus(r) => {
                    ctx_mpris.engine.send(EngineCommand::SetRepeat(r));
                }
            }
        }
    });

    let sock = default_socket_path();
    serve(ctx, sock).await
}
