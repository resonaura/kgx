// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{
    AudioTrack, CubConfig, LampaPluginEntry, StreamSource, SubtitleTrack, WatchProgress,
};
use anyhow::{anyhow, Result};
use serde_json::{json, Value};

pub const DEFAULT_CUB_API: &str = "https://cub.best/api";

pub fn normalize_cub_base(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return DEFAULT_CUB_API.to_string();
    }
    if trimmed.ends_with("/api") {
        trimmed.to_string()
    } else {
        format!("{trimmed}/api")
    }
}

pub fn account(data: &Value, base: &str) -> Result<CubConfig> {
    let token = data["token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| anyhow!("CUB did not authorize this device"))?;
    let profile_id = match &data["profile"]["id"] {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => data["profile"].as_str().map(str::to_owned),
    };
    Ok(CubConfig {
        fixed_mirror: false,
        base_url: base.into(),
        email: data["email"].as_str().unwrap_or("CUB").into(),
        token: token.into(),
        profile_id,
    })
}

pub async fn cub_login_device_code(
    http: &reqwest::Client,
    base: &str,
    code: &str,
) -> Result<CubConfig> {
    let code = code.trim();
    anyhow::ensure!(
        code.len() == 6 && code.bytes().all(|c| c.is_ascii_digit()),
        "Expected 6 digits from cub.best/add"
    );
    let data: Value = http
        .post(format!("{base}/device/add"))
        .form(&[("code", code)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    account(&data, base)
}

#[derive(Debug, Default)]
pub struct CubSyncResult {
    pub plugins: Vec<LampaPluginEntry>,
    pub plugins_ok: bool,
    pub bookmarks: Option<usize>,
    pub timeline: Option<usize>,
    pub bookmark_imdb_ids: Vec<String>,
}

async fn read(http: &reqwest::Client, cfg: &CubConfig, resource: &str) -> Result<Value> {
    let mut request = http
        .get(format!("{}/{resource}", normalize_cub_base(&cfg.base_url)))
        .header("token", &cfg.token);
    if let Some(profile) = &cfg.profile_id {
        request = request.header("profile", profile);
    }
    Ok(request.send().await?.error_for_status()?.json().await?)
}

fn parse_plugins(data: &Value) -> Option<Vec<LampaPluginEntry>> {
    if data["secuses"] == false {
        return None;
    }
    Some(
        data["plugins"]
            .as_array()?
            .iter()
            .filter_map(|p| {
                let url = p["url"].as_str()?;
                if !matches!(reqwest::Url::parse(url).ok()?.scheme(), "http" | "https") {
                    return None;
                }
                Some(LampaPluginEntry {
                    url: url.into(),
                    name: p["name"]
                        .as_str()
                        .unwrap_or_else(|| plugin_name_from_url(url))
                        .into(),
                    enabled: !matches!(&p["status"], Value::Bool(false))
                        && p["status"] != 0
                        && p["status"] != "0",
                    source: "cub".into(),
                })
            })
            .collect(),
    )
}

pub async fn cub_sync_account(http: &reqwest::Client, cfg: &CubConfig) -> Result<CubSyncResult> {
    let (plugins, bookmarks, timeline) = tokio::join!(
        read(http, cfg, "plugins/all"),
        read(http, cfg, "bookmarks/dump"),
        read(http, cfg, "timeline/dump")
    );
    let mut out = CubSyncResult::default();
    if let Some(entries) = plugins.as_ref().ok().and_then(|v| parse_plugins(v)) {
        out.plugins_ok = true;
        out.plugins = entries;
    }
    if let Ok(data) = bookmarks {
        if let Some(rows) = data["bookmarks"].as_array() {
            out.bookmarks = Some(rows.len());
            for row in rows {
                let parsed = row["data"]
                    .as_str()
                    .and_then(|s| serde_json::from_str::<Value>(s).ok());
                let item = parsed.as_ref().unwrap_or(&row["data"]);
                if let Some(id) = item["imdb_id"].as_str().or_else(|| row["imdb_id"].as_str()) {
                    if id.starts_with("tt") {
                        out.bookmark_imdb_ids.push(id.into());
                    }
                }
            }
        }
    }
    if let Ok(data) = timeline {
        // Lampa timeline keys are not IMDb ids. Never overwrite history with an ambiguous match.
        out.timeline = data["timelines"]
            .as_object()
            .map(|m| m.len())
            .or_else(|| data["timelines"].as_array().map(Vec::len));
    }
    if !out.plugins_ok && out.bookmarks.is_none() && out.timeline.is_none() {
        plugins?;
        return Err(anyhow!("CUB sync returned no usable data"));
    }
    Ok(out)
}

/// Exact Lampa `Utils.hash` (UTF-16 32-bit rolling hash) used by CUB timeline keys.
pub fn lampa_hash(input: &str) -> String {
    if input.is_empty() {
        return "0".to_string();
    }
    let mut h: i32 = 0;
    for unit in input.encode_utf16() {
        h = h.wrapping_mul(31).wrapping_add(i32::from(unit));
    }
    (i64::from(h)).abs().to_string()
}

/// Computes Lampa's canonical timeline hash for a movie (`season == 0`) or series episode.
pub fn lampa_timeline_hash(original_title: &str, season: u32, episode: u32) -> String {
    let clean = original_title.trim();
    if season > 0 && episode > 0 {
        let sep = if season > 10 { ":" } else { "" };
        lampa_hash(&format!("{season}{sep}{episode}{clean}"))
    } else {
        lampa_hash(clean)
    }
}

/// Pushes playback progress back to CUB `/timeline/update` using Lampa's `hash` format.
/// Returns `Ok(true)` if accepted, `Ok(false)` if rejected due to missing CUB subscription/permissions.
pub async fn cub_push_timeline(
    http: &reqwest::Client,
    cfg: &CubConfig,
    hash: &str,
    progress: &WatchProgress,
) -> Result<bool> {
    let api = normalize_cub_base(&cfg.base_url);
    let percent = (progress.completion_ratio * 100.0).round().clamp(0.0, 100.0) as u32;
    let mut req = http
        .post(format!("{api}/timeline/update"))
        .header("token", &cfg.token)
        .timeout(std::time::Duration::from_secs(5))
        .form(&[
            ("hash", hash.to_string()),
            ("time", format!("{:.1}", progress.position_sec.max(0.0))),
            ("duration", format!("{:.1}", progress.duration_sec.max(0.0))),
            ("percent", percent.to_string()),
        ]);
    if let Some(profile) = &cfg.profile_id {
        req = req.header("profile", profile);
    }
    let resp = req.send().await?;
    let status = resp.status();
    if status.as_u16() == 402 || status.as_u16() == 403 || status.as_u16() == 401 {
        return Ok(false);
    }
    if !status.is_success() {
        return Ok(false);
    }
    let body: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    if body.get("secuses") == Some(&Value::Bool(false)) || body.get("error").is_some() {
        return Ok(false);
    }
    Ok(true)
}

/// Fetches raw CUB `/timeline/dump` and `/bookmarks/dump` payloads for cross-provider sync.
pub async fn cub_fetch_sync_dumps(
    http: &reqwest::Client,
    cfg: &CubConfig,
) -> (Option<Value>, Option<Value>) {
    let (tl, bm) = tokio::join!(
        read(http, cfg, "timeline/dump"),
        read(http, cfg, "bookmarks/dump")
    );
    (tl.ok(), bm.ok())
}

pub fn parse_lampa_worker_output(raw: &Value) -> Vec<StreamSource> {
    let mut out = Vec::new();
    let Some(arr) = raw.get("sources").and_then(|v| v.as_array()) else {
        return out;
    };
    for (idx, s) in arr.iter().enumerate() {
        let Some(url) = s.get("url").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(address) = crate::lampa::web_url(url) else {
            continue;
        };
        let url_path = address.path().to_ascii_lowercase();
        let mime = match url_path.rsplit_once('.').map(|(_, ext)| ext) {
            Some("m3u8") => Some("application/vnd.apple.mpegurl"),
            Some("mpd") => Some("application/dash+xml"),
            Some("mp4") => Some("video/mp4"),
            Some("webm") => Some("video/webm"),
            Some("mkv") => Some("video/x-matroska"),
            Some("mov") => Some("video/quicktime"),
            _ => None,
        };
        let server = s
            .get("server")
            .or_else(|| s.get("balancer"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let quality = s
            .get("quality")
            .and_then(|v| v.as_str())
            .unwrap_or("1080p")
            .to_string();
        let hdr = s.get("hdr").and_then(|v| v.as_bool()).unwrap_or(false);
        let label = s
            .get("label")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| server.clone().unwrap_or_else(|| "Online".to_string()));

        let audio_tracks: Vec<AudioTrack> = s
            .get("dubs")
            .or_else(|| s.get("audioTracks"))
            .and_then(|v| v.as_array())
            .map(|list| {
                list.iter()
                    .enumerate()
                    .map(|(i, a)| AudioTrack {
                        id: a
                            .get("id")
                            .and_then(|v| v.as_str())
                            .map(str::to_string)
                            .unwrap_or_else(|| format!("lampa-dub-{idx}-{i}")),
                        label: a
                            .get("label")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Voiceover")
                            .to_string(),
                        language: a
                            .get("language")
                            .and_then(|v| v.as_str())
                            .unwrap_or("und")
                            .to_string(),
                        dub: a.get("dub").and_then(|v| v.as_str()).map(str::to_string),
                        channels: None,
                        codec: None,
                        stream_url: a
                            .get("url")
                            .and_then(|v| v.as_str())
                            .filter(|url| crate::lampa::is_web_url(url))
                            .map(str::to_string),
                    })
                    .collect()
            })
            .unwrap_or_default();

        let subtitle_tracks: Vec<SubtitleTrack> = s
            .get("subtitles")
            .and_then(|v| v.as_array())
            .map(|list| {
                list.iter()
                    .enumerate()
                    .filter_map(|(i, sub)| {
                        let sub_url = sub.get("url").and_then(|v| v.as_str())?;
                        let url = crate::lampa::web_url(sub_url)?;
                        let path = url.path().to_ascii_lowercase();
                        let format = path
                            .rsplit_once('.')
                            .map(|(_, ext)| ext)
                            .filter(|ext| matches!(*ext, "vtt" | "srt" | "ass" | "ssa"))
                            .map(str::to_owned);
                        Some(SubtitleTrack {
                            id: format!("lampa-sub-{idx}-{i}"),
                            label: sub
                                .get("label")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Subtitles")
                                .to_string(),
                            language: sub
                                .get("language")
                                .and_then(|v| v.as_str())
                                .unwrap_or("und")
                                .to_string(),
                            format,
                            url: Some(sub_url.to_string()),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        out.push(StreamSource {
            id: format!("lampa-{idx}"),
            label,
            provider: "lampa".to_string(),
            server,
            quality,
            hdr,
            detail: s.get("detail").and_then(|v| v.as_str()).map(str::to_string),
            url: url.to_string(),
            mime: mime.map(str::to_owned),
            audio_tracks,
            subtitle_tracks,
        });
    }
    out
}

fn plugin_name_from_url(url: &str) -> &str {
    url.rsplit('/')
        .next()
        .and_then(|seg| seg.split('?').next())
        .filter(|s| !s.is_empty())
        .unwrap_or("Lampa Plugin")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn device_auth_accepts_numeric_profile_and_rejects_missing_token() {
        let cfg = account(
            &json!({"token":"fixture","profile":{"id":123}}),
            DEFAULT_CUB_API,
        )
        .unwrap();
        assert_eq!(cfg.profile_id.as_deref(), Some("123"));
        assert!(account(&json!({"status":"pending"}), DEFAULT_CUB_API).is_err());
    }

    #[test]
    fn extensions_respect_status_and_do_not_replace_a_failed_list_with_empty() {
        let entries = parse_plugins(&json!({"secuses":true,"plugins":[
            {"url":"https://a.example/first.js","status":false},
            {"url":"https://b.example/second.js","status":"0"},
            {"url":"https://c.example/","status":1},
            {"url":"file:///tmp/not-a-plugin","status":1}
        ]}))
        .unwrap();
        assert_eq!(
            entries.iter().map(|p| p.enabled).collect::<Vec<_>>(),
            [false, false, true]
        );
        assert!(parse_plugins(&json!({"secuses":false,"plugins":[]})).is_none());
        assert_eq!(parse_plugins(&json!({"plugins":[]})).unwrap().len(), 0);
    }

    #[test]
    fn lampa_hash_matches_js_utf16_rolling_hash() {
        assert_eq!(lampa_hash(""), "0");
        assert_eq!(lampa_hash("abc"), "96354");
        assert_ne!(
            lampa_timeline_hash("Breaking Bad", 4, 7),
            lampa_timeline_hash("Breaking Bad", 4, 8)
        );
        assert_eq!(
            lampa_timeline_hash("Breaking Bad", 11, 2),
            lampa_hash("11:2Breaking Bad")
        );
    }
}
