// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{AudioTrack, JellyfinConfig, MediaItem, MediaKind, StreamSource, SubtitleTrack};
use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use uuid::Uuid;

pub(crate) fn auth_header(device_id: &str, token: Option<&str>) -> String {
    let mut h = format!(
        "MediaBrowser Client=\"YuzuOS Cinema\", Device=\"YuzuOS\", DeviceId=\"{device_id}\", Version=\"0.1.0\""
    );
    if let Some(t) = token {
        h.push_str(&format!(", Token=\"{t}\""));
    }
    h
}

pub fn normalize_server_url(raw: &str) -> Result<String> {
    let mut url = reqwest::Url::parse(raw.trim()).map_err(|_| anyhow!("Invalid Jellyfin URL"))?;
    anyhow::ensure!(matches!(url.scheme(), "https" | "http") && url.has_host()
        && url.username().is_empty() && url.password().is_none(), "Invalid Jellyfin URL");
    url.set_query(None);
    url.set_fragment(None);
    let full = url.as_str().trim_end_matches('/');
    Ok(full.strip_suffix("/web/index.html").or_else(|| full.strip_suffix("/web"))
        .unwrap_or(full).to_string())
}

pub async fn approved(http: &reqwest::Client, base: &str, secret: &str, device_id: &str) -> Result<bool> {
    let response: Value = http.get(format!("{base}/QuickConnect/Connect"))
        .query(&[("secret", secret)])
        .header("Authorization", auth_header(device_id, None))
        .send().await?.error_for_status()?.json().await?;
    response["Authenticated"].as_bool().ok_or_else(|| anyhow!("Invalid Jellyfin approval response"))
}

/// Direct Jellyfin username + password login via `/Users/AuthenticateByName`.
pub async fn authenticate_password(
    http: &reqwest::Client,
    server_url: &str,
    username: &str,
    password: &str,
) -> Result<JellyfinConfig> {
    let base = normalize_server_url(server_url)?;
    let device_id = format!("yuzu-{}", Uuid::new_v4());
    let resp: Value = http
        .post(format!("{base}/Users/AuthenticateByName"))
        .header("Authorization", auth_header(&device_id, None))
        .json(&json!({ "Username": username, "Pw": password }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let access_token = resp
        .get("AccessToken")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Jellyfin response missing AccessToken"))?
        .to_string();
    let user_id = resp
        .get("User")
        .and_then(|u| u.get("Id"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Jellyfin response missing User.Id"))?
        .to_string();
    let user_name = resp
        .get("User")
        .and_then(|u| u.get("Name"))
        .and_then(|v| v.as_str())
        .unwrap_or(username)
        .to_string();

    Ok(JellyfinConfig {
        server_url: base,
        user_id,
        user_name,
        access_token,
        device_id,
        server_name: resp
            .get("ServerId")
            .and_then(|v| v.as_str())
            .map(str::to_string),
    })
}

/// Initiates Jellyfin Quick Connect (`/QuickConnect/Initiate`) returning `(code, secret)`.
pub async fn quick_connect_initiate(
    http: &reqwest::Client,
    server_url: &str,
) -> Result<(String, String, String)> {
    let base = normalize_server_url(server_url)?;
    let device_id = format!("yuzu-{}", Uuid::new_v4());
    let resp: Value = http
        .post(format!("{base}/QuickConnect/Initiate"))
        .header("Authorization", auth_header(&device_id, None))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let code = resp
        .get("Code")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Quick Connect missing Code"))?
        .to_string();
    let secret = resp
        .get("Secret")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Quick Connect missing Secret"))?
        .to_string();
    Ok((code, secret, device_id))
}

/// Completes Jellyfin Quick Connect once approved on the server.
pub async fn quick_connect_finish(
    http: &reqwest::Client,
    server_url: &str,
    secret: &str,
    device_id: &str,
) -> Result<JellyfinConfig> {
    let base = normalize_server_url(server_url)?;
    let resp: Value = http
        .post(format!("{base}/Users/AuthenticateWithQuickConnect"))
        .header("Authorization", auth_header(device_id, None))
        .json(&json!({ "Secret": secret }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let access_token = resp
        .get("AccessToken")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Quick Connect not yet authorized"))?
        .to_string();
    let user_id = resp
        .get("User")
        .and_then(|u| u.get("Id"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("Missing User.Id"))?
        .to_string();
    let user_name = resp
        .get("User")
        .and_then(|u| u.get("Name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Jellyfin User")
        .to_string();
    Ok(JellyfinConfig {
        server_url: base,
        user_id,
        user_name,
        access_token,
        device_id: device_id.to_string(),
        server_name: None,
    })
}

/// Fetches Movies & Series from Jellyfin and maps canonical IMDb `ProviderIds`.
pub async fn fetch_library(http: &reqwest::Client, cfg: &JellyfinConfig) -> Result<Vec<MediaItem>> {
    let url = format!(
        "{}/Users/{}/Items?IncludeItemTypes=Movie,Series&Recursive=true&Fields=ProviderIds,OriginalTitle,Genres,RunTimeTicks,CommunityRating,ProductionYear",
        cfg.server_url, cfg.user_id
    );
    let resp: Value = http
        .get(&url)
        .header("Authorization", auth_header(&cfg.device_id, Some(&cfg.access_token)))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let items = resp
        .get("Items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    Ok(items
        .iter()
        .filter_map(|raw| parse_jellyfin_item(raw, cfg))
        .collect())
}

pub fn parse_jellyfin_item(raw: &Value, cfg: &JellyfinConfig) -> Option<MediaItem> {
    let jf_id = raw.get("Id").and_then(|v| v.as_str())?.to_string();
    let imdb_id = raw
        .get("ProviderIds")
        .and_then(|p| p.get("Imdb"))
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| format!("jf:{jf_id}"));
    let kind_str = raw.get("Type").and_then(|v| v.as_str()).unwrap_or("Movie");
    let kind = if kind_str.eq_ignore_ascii_case("Series") {
        MediaKind::Series
    } else {
        MediaKind::Movie
    };
    let raw_name = raw
        .get("Name")
        .and_then(|v| v.as_str())
        .unwrap_or(&jf_id)
        .to_string();
    let orig_name = raw
        .get("OriginalTitle")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let (title, localized_title) = match orig_name {
        Some(orig) if orig != raw_name => (orig.to_string(), Some(raw_name)),
        _ => (raw_name, None),
    };
    let year = raw
        .get("ProductionYear")
        .and_then(|v| v.as_u64())
        .unwrap_or(2024) as u32;
    let runtime_min = raw
        .get("RunTimeTicks")
        .and_then(|v| v.as_u64())
        .map(|ticks| (ticks / 600_000_000) as u32);
    let rating = raw.get("CommunityRating").and_then(|v| v.as_f64());
    let genres = raw
        .get("Genres")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|g| g.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    let mut directors = Vec::new();
    let mut cast = Vec::new();
    if let Some(people) = raw.get("People").and_then(|v| v.as_array()) {
        for p in people {
            let role = p.get("Type").and_then(|v| v.as_str()).unwrap_or("");
            if let Some(name) = p.get("Name").and_then(|v| v.as_str()) {
                if role.eq_ignore_ascii_case("Director") {
                    directors.push(name.to_string());
                } else if role.eq_ignore_ascii_case("Actor") && cast.len() < 8 {
                    cast.push(name.to_string());
                }
            }
        }
    }
    let (poster, backdrop, logo) = if imdb_id.starts_with("tt") {
        // Offload artwork to external CDN by default so Jellyfin is never hammered for images.
        (
            Some(format!("https://live.metahub.space/poster/medium/{imdb_id}/img")),
            Some(format!("https://live.metahub.space/background/large/{imdb_id}/img")),
            Some(format!("https://live.metahub.space/logo/medium/{imdb_id}/img")),
        )
    } else {
        (
            Some(format!("{}/Items/{jf_id}/Images/Primary?api_key={}", cfg.server_url, cfg.access_token)),
            Some(format!("{}/Items/{jf_id}/Images/Backdrop?api_key={}", cfg.server_url, cfg.access_token)),
            None,
        )
    };

    let tmdb_id = raw
        .get("ProviderIds")
        .and_then(|p| p.get("Tmdb").or_else(|| p.get("tmdb")))
        .and_then(|v| v.as_str()?.parse::<u64>().ok())
        .filter(|id| *id > 0);
    Some(MediaItem {
        imdb_id,
        tmdb_id,
        kind,
        title,
        localized_title,
        year,
        runtime_min,
        rating,
        rotten_tomatoes: None,
        rotten_tomatoes_url: None,
        metacritic: None,
        genres,
        keywords: Vec::new(),
        directors,
        cast,
        language: "en".to_string(),
        synopsis: raw
            .get("Overview")
            .and_then(|v| v.as_str())
            .filter(|s| !crate::catalog::has_cyrillic(s))
            .unwrap_or("")
            .to_string(),
        poster,
        backdrop,
        logo,
        trailer_url: None,
        available_providers: vec!["jellyfin".to_string()],
        is_4k: false,
        in_watchlist: false,
        seasons: Vec::new(),
        match_score: None,
        match_reason: None,
        progress: None,
        jellyfin_id: Some(jf_id),
        local_path: None,
    })
}

/// Resolves Jellyfin `/Items/{id}/PlaybackInfo` into native `StreamSource`s (Direct Play + HLS),
/// including all enumerated audio streams (dubs/languages) and subtitle tracks.
pub async fn fetch_playback_sources(
    http: &reqwest::Client,
    cfg: &JellyfinConfig,
    item_id: &str,
) -> Result<Vec<StreamSource>> {
    let url = format!("{}/Items/{item_id}/PlaybackInfo?UserId={}", cfg.server_url, cfg.user_id);
    let resp: Value = http
        .post(&url)
        .header("Authorization", auth_header(&cfg.device_id, Some(&cfg.access_token)))
        .json(&json!({ "UserId": cfg.user_id }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(parse_playback_info(&resp, cfg, item_id))
}

pub fn parse_playback_info(
    resp: &Value,
    cfg: &JellyfinConfig,
    item_id: &str,
) -> Vec<StreamSource> {
    let mut sources = Vec::new();
    let server_label = cfg
        .server_name
        .clone()
        .unwrap_or_else(|| "Home Server".to_string());

    if let Some(media_sources) = resp.get("MediaSources").and_then(|v| v.as_array()) {
        for ms in media_sources {
            let ms_id = ms
                .get("Id")
                .and_then(|v| v.as_str())
                .unwrap_or(item_id)
                .to_string();
            let mut quality = "1080p".to_string();
            let mut hdr = false;
            let mut audio_tracks = Vec::new();
            let mut subtitle_tracks = Vec::new();

            if let Some(streams) = ms.get("MediaStreams").and_then(|v| v.as_array()) {
                for st in streams {
                    let stype = st.get("Type").and_then(|v| v.as_str()).unwrap_or("");
                    let idx = st.get("Index").and_then(|v| v.as_i64()).unwrap_or(0);
                    let lang = st
                        .get("Language")
                        .and_then(|v| v.as_str())
                        .unwrap_or("und")
                        .to_string();
                    let display = st
                        .get("DisplayTitle")
                        .or_else(|| st.get("Title"))
                        .and_then(|v| v.as_str())
                        .map(str::to_string);

                    match stype {
                        "Video" => {
                            let h = st.get("Height").and_then(|v| v.as_u64()).unwrap_or(0);
                            if h >= 1800 {
                                quality = "4K".to_string();
                            } else if h >= 900 {
                                quality = "1080p".to_string();
                            } else if h >= 600 {
                                quality = "720p".to_string();
                            }
                            let range = st
                                .get("VideoRange")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            if range.contains("HDR") || range.contains("DOVI") {
                                hdr = true;
                            }
                        }
                        "Audio" => {
                            audio_tracks.push(AudioTrack {
                                id: format!("jf-a-{idx}"),
                                label: display
                                    .clone()
                                    .unwrap_or_else(|| format!("Audio ({})", lang.to_uppercase())),
                                language: lang,
                                dub: display,
                                channels: st
                                    .get("ChannelLayout")
                                    .and_then(|v| v.as_str())
                                    .map(str::to_string),
                                codec: st
                                    .get("Codec")
                                    .and_then(|v| v.as_str())
                                    .map(|c| c.to_ascii_uppercase()),
                                stream_url: None,
                            });
                        }
                        "Subtitle" => {
                            let sub_url = format!(
                                "{}/Videos/{item_id}/{ms_id}/Subtitles/{idx}/0/Stream.vtt?api_key={}",
                                cfg.server_url, cfg.access_token
                            );
                            subtitle_tracks.push(SubtitleTrack {
                                id: format!("jf-s-{idx}"),
                                label: display
                                    .unwrap_or_else(|| format!("Subtitle ({})", lang.to_uppercase())),
                                language: lang,
                                format: Some("vtt".to_string()),
                                url: Some(sub_url),
                            });
                        }
                        _ => {}
                    }
                }
            }

            // Prefer full dubbing by default over multi-voice or original tracks.
            audio_tracks.sort_by_key(|a| {
                let s = format!("{} {}", a.label, a.dub.as_deref().unwrap_or("")).to_lowercase();
                if s.contains("dub") || s.contains("дубл") { 0u8 }
                else if s.contains("mvo") || s.contains("проф") || s.contains("лиценз") { 1 }
                else if s.contains("orig") || s.contains("оригин") { 3 }
                else { 2 }
            });
            let direct_url = format!(
                "{}/Videos/{item_id}/stream?static=true&mediaSourceId={ms_id}&api_key={}",
                cfg.server_url, cfg.access_token
            );
            sources.push(StreamSource {
                id: format!("jf-direct-{ms_id}"),
                label: "Jellyfin Direct".to_string(),
                provider: "jellyfin".to_string(),
                server: Some(server_label.clone()),
                quality: quality.clone(),
                hdr,
                detail: Some(format!(
                    "Direct Play · {} Audio · {} Subs",
                    audio_tracks.len().max(1),
                    subtitle_tracks.len()
                )),
                url: direct_url,
                mime: Some("video/x-matroska".to_string()),
                audio_tracks: audio_tracks.clone(),
                subtitle_tracks: subtitle_tracks.clone(),
            });

            // HLS transcoding fallback for browser / restricted codecs
            let hls_url = format!(
                "{}/Videos/{item_id}/master.m3u8?MediaSourceId={ms_id}&api_key={}",
                cfg.server_url, cfg.access_token
            );
            sources.push(StreamSource {
                id: format!("jf-hls-{ms_id}"),
                label: "Jellyfin HLS".to_string(),
                provider: "jellyfin".to_string(),
                server: Some(server_label.clone()),
                quality,
                hdr: false,
                detail: Some("Adaptive HLS Fallback".to_string()),
                url: hls_url,
                mime: Some("application/vnd.apple.mpegurl".to_string()),
                audio_tracks,
                subtitle_tracks,
            });
        }
    }
    sources
}

/// Pushes playback progress or completion back to Jellyfin (`/Sessions/Playing/Progress` or `/Stopped`).
pub async fn report_progress(
    http: &reqwest::Client,
    cfg: &JellyfinConfig,
    item_id: &str,
    position_sec: f64,
    is_paused: bool,
    stopped: bool,
) -> Result<()> {
    let endpoint = if stopped {
        format!("{}/Sessions/Playing/Stopped", cfg.server_url)
    } else {
        format!("{}/Sessions/Playing/Progress", cfg.server_url)
    };
    let ticks = (position_sec.max(0.0) * 10_000_000.0) as u64;
    http.post(&endpoint)
        .header("Authorization", auth_header(&cfg.device_id, Some(&cfg.access_token)))
        .json(&json!({
            "ItemId": item_id,
            "PositionTicks": ticks,
            "IsPaused": is_paused,
            "PlayMethod": "DirectPlay"
        }))
        .send()
        .await?
        .error_for_status()?;
    Ok(())
}
