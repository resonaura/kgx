// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-musicd` JSON-RPC 2.0 context, queue/stream coordinator, and Unix socket listener.

use std::fs;
use std::os::unix::fs::PermissionsExt as _;
use std::path::PathBuf;
use std::sync::Arc;

use anyhow::{Result, anyhow};
use reqwest::Client;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixListener;
use tokio::sync::{Mutex, RwLock, broadcast};

use crate::decode::AudioInput;
use crate::engine::{AudioEngine, EngineCommand};
use crate::models::{MusicSource, MusicTrack, ProviderStatus, RepeatMode};
use crate::providers::MusicProvider;
use crate::providers::rsnra::RsnraProvider;
use crate::providers::spotify::SpotifyBridge;
use crate::providers::subsonic::{JellyfinConfig, SubsonicConfig};
use crate::providers::web_sources::{soundcloud_resolve_transcoding, ytmusic_resolve_stream};
use crate::rpc_handlers::dispatch;
use crate::store::MusicStore;

pub struct MusicdContext {
    pub store: Mutex<MusicStore>,
    pub engine: AudioEngine,
    pub http: Client,
    pub rsnra: Arc<RsnraProvider>,
    pub spotify: Arc<SpotifyBridge>,
    pub subsonic: RwLock<Option<SubsonicConfig>>,
    pub jellyfin: RwLock<Option<JellyfinConfig>>,
    pub local_folders: RwLock<Vec<PathBuf>>,
    pub events: broadcast::Sender<Value>,
}

impl MusicdContext {
    pub async fn provider_statuses(&self) -> Vec<ProviderStatus> {
        let local_count = self
            .store
            .lock()
            .await
            .list_tracks(Some("local"), 10_000)
            .map(|v| v.len())
            .unwrap_or(0);
        let sub_cfg = self.subsonic.read().await.clone();
        let jf_cfg = self.jellyfin.read().await.clone();
        vec![
            self.rsnra.status(),
            ProviderStatus {
                source: MusicSource::Local,
                name: "Local Library".into(),
                connected: true,
                default_pinned: false,
                account_label: Some(format!("{local_count} tracks")),
                detail: Some("FLAC / ALAC / WAV / MP3 · lofty + MusicBrainz".into()),
            },
            self.spotify.provider_status(),
            ProviderStatus {
                source: MusicSource::Subsonic,
                name: "OpenSubsonic / Navidrome".into(),
                connected: sub_cfg.is_some(),
                default_pinned: false,
                account_label: sub_cfg.as_ref().map(|c| c.username.clone()),
                detail: sub_cfg
                    .map(|c| c.url)
                    .or_else(|| Some("Self-hosted lossless music server".into())),
            },
            ProviderStatus {
                source: MusicSource::Jellyfin,
                name: "Jellyfin Music".into(),
                connected: jf_cfg.is_some(),
                default_pinned: false,
                account_label: None,
                detail: jf_cfg
                    .map(|c| c.url)
                    .or_else(|| Some("Self-hosted Jellyfin audio library".into())),
            },
            ProviderStatus {
                source: MusicSource::Ytmusic,
                name: "YouTube Music".into(),
                connected: true,
                default_pinned: false,
                account_label: None,
                detail: Some("Keyless InnerTube catalog & audio stream".into()),
            },
            ProviderStatus {
                source: MusicSource::Soundcloud,
                name: "SoundCloud & Bandcamp".into(),
                connected: true,
                default_pinned: false,
                account_label: None,
                detail: Some("Public indie artist & track streaming".into()),
            },
            ProviderStatus {
                source: MusicSource::Radio,
                name: "Internet Radio".into(),
                connected: true,
                default_pinned: false,
                account_label: None,
                detail: Some("Keyless Radio Browser live stations".into()),
            },
        ]
    }

    pub async fn resolve_audio_input(&self, track: &MusicTrack) -> Result<AudioInput> {
        if let Some(ref lp) = track.local_path {
            let p = PathBuf::from(lp);
            if p.exists() {
                return Ok(AudioInput::LocalFile(p));
            }
        }
        if let Some(cached) = self.store.lock().await.cached_path(&track.id) {
            return Ok(AudioInput::LocalFile(cached));
        }
        let url = match track.source {
            MusicSource::Rsnra => self.rsnra.resolve_stream_url(track).await?,
            MusicSource::Ytmusic => ytmusic_resolve_stream(&self.http, &track.source_id).await?,
            MusicSource::Soundcloud => {
                let raw = track
                    .stream_url
                    .as_deref()
                    .ok_or_else(|| anyhow!("missing SoundCloud stream URL"))?;
                soundcloud_resolve_transcoding(&self.http, raw).await?
            }
            _ => track
                .stream_url
                .clone()
                .ok_or_else(|| anyhow!("no stream URL for {}", track.title))?,
        };
        Ok(AudioInput::HttpUrl(url))
    }

    pub async fn play_track(
        &self,
        track: MusicTrack,
        queue: Option<Vec<MusicTrack>>,
        index: Option<usize>,
    ) -> Result<()> {
        let next_preload = queue.as_ref().and_then(|q| {
            let next_idx = index.unwrap_or(0) + 1;
            q.get(next_idx).cloned()
        });
        if track.source == MusicSource::Spotify {
            self.engine.send(EngineCommand::SetPlaying(false));
            self.spotify.play_spotify_track(&track.source_id, 0).await?;
            if let Some(ref next_tr) = next_preload
                && next_tr.source == MusicSource::Spotify
            {
                self.spotify.preload_spotify_track(&next_tr.source_id);
            }
            return Ok(());
        }
        self.spotify.stop_playback();
        let input = self.resolve_audio_input(&track).await?;
        let rsnra_ref = Arc::clone(&self.rsnra);
        let track_for_report = track.clone();
        tokio::spawn(async move {
            rsnra_ref
                .report_listen(&track_for_report, 0, track_for_report.duration_ms)
                .await;
        });

        self.engine.send(EngineCommand::PlayTrack {
            track,
            resolved_source: input,
            queue,
            index,
        });

        if let Some(next_tr) = next_preload
            && next_tr.source != MusicSource::Spotify
            && let Ok(next_in) = self.resolve_audio_input(&next_tr).await
        {
            self.engine.send(EngineCommand::PreloadNext {
                track: next_tr,
                resolved_source: next_in,
            });
        }
        Ok(())
    }

    pub async fn step_queue(&self, delta: isize) -> Result<()> {
        let snap = self.engine.snapshot().await;
        if snap.queue.is_empty() {
            return Ok(());
        }
        let len = snap.queue.len() as isize;
        let next_idx = if snap.repeat == RepeatMode::One && delta >= 0 {
            snap.queue_index
        } else {
            let raw = snap.queue_index as isize + delta;
            if raw < 0 {
                if snap.repeat == RepeatMode::All {
                    (len - 1) as usize
                } else {
                    0
                }
            } else if raw >= len {
                if snap.repeat == RepeatMode::All {
                    0
                } else {
                    self.engine.send(EngineCommand::SetPlaying(false));
                    return Ok(());
                }
            } else {
                raw as usize
            }
        };
        if let Some(track) = snap.queue.get(next_idx).cloned() {
            self.play_track(track, Some(snap.queue), Some(next_idx)).await?;
        }
        Ok(())
    }
}

pub fn default_socket_path() -> PathBuf {
    if let Ok(custom) = std::env::var("YUZU_MUSICD_SOCKET")
        && !custom.trim().is_empty()
    {
        return PathBuf::from(custom);
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "/tmp".into());
    PathBuf::from(runtime).join("yuzu/musicd.sock")
}

#[derive(Deserialize)]
struct RpcRequest {
    #[serde(default)]
    id: Value,
    method: String,
    #[serde(default)]
    params: Value,
}

pub async fn serve(ctx: Arc<MusicdContext>, socket_path: PathBuf) -> Result<()> {
    if let Some(parent) = socket_path.parent() {
        fs::create_dir_all(parent)?;
    }
    if socket_path.exists() {
        let _ = fs::remove_file(&socket_path);
    }
    let listener = UnixListener::bind(&socket_path)?;
    let _ = fs::set_permissions(&socket_path, fs::Permissions::from_mode(0o600));
    log::info!("yuzu-musicd listening on {}", socket_path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let ctx_c = Arc::clone(&ctx);
        tokio::spawn(async move {
            let (reader, mut writer) = stream.into_split();
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let req: RpcRequest = match serde_json::from_str(trimmed) {
                    Ok(r) => r,
                    Err(e) => {
                        let _ = writer
                            .write_all(
                                format!(
                                    "{}\n",
                                    json!({ "id": null, "error": { "message": e.to_string() } })
                                )
                                .as_bytes(),
                            )
                            .await;
                        continue;
                    }
                };
                if req.method == "events.subscribe" {
                    let mut rx = ctx_c.events.subscribe();
                    while let Ok(ev) = rx.recv().await {
                        if writer
                            .write_all(format!("{ev}\n").as_bytes())
                            .await
                            .is_err()
                        {
                            break;
                        }
                    }
                    break;
                }
                let resp = match dispatch(&ctx_c, &req.method, req.params).await {
                    Ok(result) => json!({ "id": req.id, "result": result }),
                    Err(err) => {
                        json!({ "id": req.id, "error": { "message": format!("{err:#}") } })
                    }
                };
                if writer
                    .write_all(format!("{resp}\n").as_bytes())
                    .await
                    .is_err()
                {
                    break;
                }
            }
        });
    }
}
