// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

mod accounts;
mod tickets;
mod activation;
mod mirrors;
mod diagnostics;
mod downloads;
mod catalog;
mod cub_lampa;
mod jellyfin;
mod jellyfin_resolve;
mod lampa;
mod lampa_broker;
mod local_scan;
mod metadata;
mod player;
mod profiler;
mod recommender;
mod rpc;
mod store;
mod sync;
mod types;

use anyhow::Result;
use log::{info, warn};
use rpc::{dispatch, MediaDaemonState};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use store::MediaStore;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};

fn runtime_dir() -> PathBuf {
    let base = std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".to_string());
    PathBuf::from(base).join("yuzu")
}

fn default_worker_path() -> PathBuf {
    if let Ok(p) = std::env::var("YUZU_LAMPA_WORKER") {
        return PathBuf::from(p);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join("lampa-worker.mjs");
            if candidate.exists() {
                return candidate;
            }
        }
    }
    PathBuf::from("/usr/lib/yuzuos/lampa-worker.mjs")
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let sock_path = std::env::var_os("YUZU_MEDIAD_SOCKET").map(PathBuf::from)
        .unwrap_or_else(|| runtime_dir().join("mediad.sock"));
    let dir = sock_path.parent().ok_or_else(|| anyhow::anyhow!("Missing socket directory"))?.to_path_buf();
    std::fs::create_dir_all(&dir)?;
    if sock_path.exists() {
        use std::os::unix::fs::FileTypeExt;
        anyhow::ensure!(std::fs::symlink_metadata(&sock_path)?.file_type().is_socket(), "Invalid socket path");
        match UnixStream::connect(&sock_path).await {
            Ok(_) => return Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::ConnectionRefused => std::fs::remove_file(&sock_path)?,
            Err(e) => return Err(e.into()),
        }
    }
    let store = if diagnostics::enabled() {
        MediaStore::open(std::path::Path::new(":memory:"))?
    } else {
        MediaStore::open_default()?
    };
    let state = Arc::new(MediaDaemonState::new(store, dir, default_worker_path())?);
    profiler::spawn_background_profiler(Arc::clone(&state));
    let listener = UnixListener::bind(&sock_path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&sock_path, std::fs::Permissions::from_mode(0o600))?;
    }

    info!("yuzu-mediad listening on {}", sock_path.display());

    loop {
        tokio::select! {
            accept = listener.accept() => {
                match accept {
                    Ok((stream, _)) => {
                        let st = Arc::clone(&state);
                        tokio::spawn(async move {
                            if let Err(e) = handle_client(stream, st).await {
                                warn!("yuzu-mediad client closed: {e}");
                            }
                        });
                    }
                    Err(e) => warn!("yuzu-mediad accept error: {e}"),
                }
            }
            _ = tokio::signal::ctrl_c() => {
                info!("yuzu-mediad shutting down");
                state.player.lock().await.stop().await;
                let _ = std::fs::remove_file(&sock_path);
                break;
            }
        }
    }
    Ok(())
}

async fn handle_client(stream: UnixStream, state: Arc<MediaDaemonState>) -> Result<()> {
    let (reader, mut writer) = stream.into_split();
    let mut lines = BufReader::new(reader).lines();

    while let Some(line) = lines.next_line().await? {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let req: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(e) => {
                let err = json!({ "id": null, "error": format!("invalid json: {e}") });
                writer.write_all(format!("{err}\n").as_bytes()).await?;
                continue;
            }
        };
        let id = req.get("id").cloned().unwrap_or(Value::Null);
        let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");
        let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

        if method == "events.subscribe" {
            let ack = json!({ "id": id, "result": { "subscribed": true } });
            writer.write_all(format!("{ack}\n").as_bytes()).await?;
            let mut rx = state.events.subscribe();
            while let Ok(ev) = rx.recv().await {
                writer.write_all(format!("{ev}\n").as_bytes()).await?;
            }
            break;
        }

        let resp = match dispatch(&state, method, params).await {
            Ok(result) => json!({ "id": id, "result": result }),
            Err(e) => json!({ "id": id, "error": accounts::public_error(&e) }),
        };
        writer.write_all(format!("{resp}\n").as_bytes()).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cub_lampa::parse_lampa_worker_output;
    use crate::jellyfin::parse_playback_info;
    use crate::local_scan::{parse_ffprobe_json, parse_media_filename};
    use crate::recommender::rank_personalized_rows;
    use crate::types::{JellyfinConfig, MediaItem, MediaKind, RecommenderSignal, WatchProgress};
    use tempfile::tempdir;

    fn sample_item(id: &str, title: &str, genres: &[&str], dir: &str, rating: f64, rt: u32) -> MediaItem {
        MediaItem {
            imdb_id: id.into(),
            tmdb_id: None,
            kind: MediaKind::Movie,
            title: title.into(),
            localized_title: None,
            year: 2023,
            runtime_min: Some(rt),
            rating: Some(rating),
            rotten_tomatoes: None,
            rotten_tomatoes_url: None,
            metacritic: None,
            genres: genres.iter().map(|s| s.to_string()).collect(),
            keywords: vec!["desert".into(), "space".into()],
            directors: vec![dir.into()],
            cast: vec!["Actor A".into()],
            language: "en".into(),
            synopsis: "An atmospheric sci-fi voyage across distant worlds.".into(),
            poster: None,
            backdrop: None,
            logo: None,
            trailer_url: None,
            available_providers: vec!["lampa".into()],
            is_4k: true,
            in_watchlist: false,
            seasons: vec![],
            match_score: None,
            match_reason: None,
            progress: None,
            jellyfin_id: None,
            local_path: None,
        }
    }

    #[test]
    fn store_persists_unified_watch_history_and_accounts() {
        let dir = tempdir().unwrap();
        let store = MediaStore::open(&dir.path().join("history.db")).unwrap();
        store
            .upsert_progress(&WatchProgress {
                imdb_id: "tt15239678".into(),
                season: 0,
                episode: 0,
                position_sec: 1420.0,
                duration_sec: 9960.0,
                completion_ratio: 0.142,
                last_source: "jellyfin".into(),
                selected_audio_lang: Some("en".into()),
                selected_subtitle_lang: Some("uk".into()),
                updated_at_ms: 1_700_000_000_000,
            })
            .unwrap();
        let latest = store.latest_progress_for("tt15239678").unwrap().unwrap();
        assert_eq!(latest.last_source, "jellyfin");
        assert!((latest.position_sec - 1420.0).abs() < 0.01);
        assert!(store.toggle_watchlist("tt15239678").unwrap());
        assert!(!store.toggle_watchlist("tt15239678").unwrap());
    }

    #[test]
    fn parses_filenames_and_ffprobe_streams() {
        let parsed = parse_media_filename("Dune.Part.Two.2024.2160p.HDR.mkv");
        assert_eq!(parsed.title, "Dune Part Two");
        assert_eq!(parsed.year, Some(2024));
        assert_eq!(parsed.quality, "4K");
        assert!(parsed.hdr);

        let ep = parse_media_filename("Severance.S02E04.1080p.mkv");
        assert_eq!(ep.title, "Severance");
        assert_eq!(ep.season, Some(2));
        assert_eq!(ep.episode, Some(4));

        let probe = json!({
            "format": { "duration": "7200.5" },
            "streams": [
                { "codec_type": "video", "height": 2160, "color_transfer": "smpte2084" },
                { "codec_type": "audio", "codec_name": "eac3", "channels": 6, "tags": { "language": "eng", "title": "Original 5.1" } },
                { "codec_type": "subtitle", "codec_name": "subrip", "tags": { "language": "ukr", "title": "Ukrainian" } }
            ]
        });
        let (audio, subs, q, hdr, dur) = parse_ffprobe_json(&probe, "/movies/dune.mkv");
        assert_eq!(q.as_deref(), Some("4K"));
        assert!(hdr);
        assert_eq!(audio.len(), 1);
        assert_eq!(audio[0].channels.as_deref(), Some("5.1"));
        assert_eq!(subs.len(), 1);
        assert!((dur - 7200.5).abs() < 0.1);
    }

    #[test]
    fn parses_jellyfin_playback_and_lampa_worker_output() {
        let cfg = JellyfinConfig {
            server_url: "http://home.local:8096".into(),
            user_id: "u1".into(),
            user_name: "andrii".into(),
            access_token: "tok123".into(),
            device_id: "dev1".into(),
            server_name: Some("Home Server".into()),
        };
        let pb = json!({
            "MediaSources": [{
                "Id": "ms1",
                "MediaStreams": [
                    { "Type": "Video", "Height": 2160, "VideoRange": "HDR10" },
                    { "Type": "Audio", "Index": 1, "Language": "eng", "DisplayTitle": "English 5.1", "ChannelLayout": "5.1", "Codec": "aac" },
                    { "Type": "Subtitle", "Index": 2, "Language": "ukr", "DisplayTitle": "Ukrainian" }
                ]
            }]
        });
        let sources = parse_playback_info(&pb, &cfg, "item42");
        assert_eq!(sources.len(), 2); // Direct + HLS fallback
        assert_eq!(sources[0].quality, "4K");
        assert!(sources[0].hdr);
        assert_eq!(sources[0].audio_tracks.len(), 1);
        assert_eq!(sources[0].subtitle_tracks.len(), 1);

        let lampa_raw = json!({
            "sources": [{
                "balancer": "Source A",
                "quality": "4K",
                "hdr": true,
                "url": "https://cdn.example/stream.m3u8",
                "dubs": [{ "label": "Studio Dub", "language": "uk" }],
                "subtitles": [{ "label": "English", "language": "en", "url": "https://cdn.example/en.vtt" }]
            }]
        });
        let lampa_sources = parse_lampa_worker_output(&lampa_raw);
        assert_eq!(lampa_sources.len(), 1);
        assert_eq!(lampa_sources[0].provider, "lampa");
        assert_eq!(lampa_sources[0].audio_tracks.len(), 1);
        assert_eq!(lampa_sources[0].subtitle_tracks.len(), 1);
    }

    #[test]
    fn recommender_adapts_to_signals_and_enforces_mmr_diversity() {
        let now = 1_750_000_000_000_i64;
        let catalog = vec![
            sample_item("tt1", "Dune: Part Two", &["Sci-Fi", "Adventure"], "Denis Villeneuve", 8.6, 166),
            sample_item("tt2", "Arrival", &["Sci-Fi", "Drama"], "Denis Villeneuve", 7.9, 116),
            sample_item("tt3", "Blade Runner 2049", &["Sci-Fi", "Thriller"], "Denis Villeneuve", 8.0, 164),
            sample_item("tt4", "Ex Machina", &["Sci-Fi", "Thriller"], "Alex Garland", 7.7, 108),
            sample_item("tt5", "Slapstick Comedy", &["Comedy"], "Comedy Dir", 6.1, 88),
        ];
        let signals = vec![
            RecommenderSignal {
                imdb_id: "tt1".into(),
                event_type: "watch_completion".into(),
                value: 0.96,
                hour_of_day: 21,
                is_weekend: true,
                created_at_ms: now - 3_600_000,
            },
            RecommenderSignal {
                imdb_id: "tt5".into(),
                event_type: "watch_completion".into(),
                value: 0.08, // early drop -> negative signal
                hour_of_day: 21,
                is_weekend: false,
                created_at_ms: now - 7_200_000,
            },
        ];
        let (ranked, rows) = rank_personalized_rows(&catalog, &signals, now, Some(21), Some(true));
        assert_eq!(ranked.last().unwrap().imdb_id, "tt5");
        assert!(rows.iter().any(|r| r.title.contains("Because You Watched Dune: Part Two")));
        // MMR should diversify top picks so not every top pick has the identical director
        let top = &rows[0].items;
        assert!(top.iter().take(3).any(|it| it.directors[0] != "Denis Villeneuve"));
    }
}
