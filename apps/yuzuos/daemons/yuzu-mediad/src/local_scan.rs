// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{AudioTrack, StreamSource, SubtitleTrack};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tokio::process::Command;

const VIDEO_EXTS: &[&str] = &["mkv", "mp4", "m4v", "webm", "mov", "avi", "ts"];

/// Parsed canonical fields from a local video filename (`Movie.Name.2024.2160p.HDR.mkv`, `S01E02`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedFilename {
    pub title: String,
    pub year: Option<u32>,
    pub season: Option<u32>,
    pub episode: Option<u32>,
    pub quality: String,
    pub hdr: bool,
}

pub fn parse_media_filename(filename: &str) -> ParsedFilename {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    let cleaned = stem.replace(['.', '_', '-'], " ");
    let tokens: Vec<&str> = cleaned.split_whitespace().collect();

    let mut year: Option<u32> = None;
    let mut season: Option<u32> = None;
    let mut episode: Option<u32> = None;
    let mut quality = "1080p".to_string();
    let mut hdr = false;
    let mut title_end = tokens.len();

    for (idx, tok) in tokens.iter().enumerate() {
        let lower = tok.to_ascii_lowercase();
        if lower == "2160p" || lower == "4k" || lower == "uhd" {
            quality = "4K".to_string();
            title_end = title_end.min(idx);
        } else if lower == "1080p" {
            quality = "1080p".to_string();
            title_end = title_end.min(idx);
        } else if lower == "720p" {
            quality = "720p".to_string();
            title_end = title_end.min(idx);
        } else if lower == "hdr" || lower == "hdr10" || lower == "dv" || lower == "dolbyvision" {
            hdr = true;
            title_end = title_end.min(idx);
        } else if let Some((s, e)) = parse_season_episode(&lower) {
            season = Some(s);
            episode = Some(e);
            title_end = title_end.min(idx);
        } else if tok.len() == 4 {
            let trimmed = tok.trim_matches(|c| c == '(' || c == ')' || c == '[' || c == ']');
            if let Ok(y) = trimmed.parse::<u32>() {
                if (1920..=2035).contains(&y) && idx > 0 {
                    year = Some(y);
                    title_end = title_end.min(idx);
                }
            }
        }
    }

    let title = if title_end == 0 {
        cleaned.trim().to_string()
    } else {
        tokens[..title_end].join(" ")
    };

    ParsedFilename {
        title,
        year,
        season,
        episode,
        quality,
        hdr,
    }
}

fn parse_season_episode(lower: &str) -> Option<(u32, u32)> {
    let bytes = lower.as_bytes();
    if bytes.len() >= 6 && bytes[0] == b's' {
        if let Some(e_pos) = lower.find('e') {
            if e_pos > 1 && e_pos + 1 < lower.len() {
                let s = lower[1..e_pos].parse::<u32>().ok()?;
                let e = lower[e_pos + 1..].parse::<u32>().ok()?;
                return Some((s, e));
            }
        }
    }
    None
}

/// Parses `ffprobe -v quiet -print_format json -show_format -show_streams` JSON output into
/// real audio tracks, subtitle tracks, resolution label, HDR flag, and duration.
pub fn parse_ffprobe_json(
    raw: &Value,
    file_path: &str,
) -> (Vec<AudioTrack>, Vec<SubtitleTrack>, Option<String>, bool, f64) {
    let mut audio = Vec::new();
    let mut subs = Vec::new();
    let mut quality = None;
    let mut hdr = false;

    if let Some(streams) = raw.get("streams").and_then(|v| v.as_array()) {
        for (idx, st) in streams.iter().enumerate() {
            let codec_type = st.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            let tags = st.get("tags");
            let lang = tags
                .and_then(|t| t.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("und")
                .to_string();
            let title = tags
                .and_then(|t| t.get("title"))
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let codec = st
                .get("codec_name")
                .and_then(|v| v.as_str())
                .map(|s| s.to_ascii_uppercase());

            match codec_type {
                "video" => {
                    let h = st.get("height").and_then(|v| v.as_u64()).unwrap_or(0);
                    if h >= 1800 {
                        quality = Some("4K".to_string());
                    } else if h >= 900 {
                        quality = Some("1080p".to_string());
                    } else if h >= 600 {
                        quality = Some("720p".to_string());
                    }
                    let transfer = st
                        .get("color_transfer")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if transfer.contains("smpte2084") || transfer.contains("arib-std-b67") {
                        hdr = true;
                    }
                }
                "audio" => {
                    let channels = st.get("channels").and_then(|v| v.as_u64()).map(|c| match c {
                        8 => "7.1".to_string(),
                        6 => "5.1".to_string(),
                        2 => "2.0".to_string(),
                        other => format!("{other}ch"),
                    });
                    let label = title
                        .clone()
                        .unwrap_or_else(|| format!("Audio #{} ({})", audio.len() + 1, lang.to_uppercase()));
                    audio.push(AudioTrack {
                        id: format!("local-a-{idx}"),
                        label,
                        language: lang,
                        dub: title,
                        channels,
                        codec,
                        stream_url: None,
                    });
                }
                "subtitle" => {
                    let label = title.unwrap_or_else(|| {
                        format!("Subtitle #{} ({})", subs.len() + 1, lang.to_uppercase())
                    });
                    subs.push(SubtitleTrack {
                        id: format!("local-s-{idx}"),
                        label,
                        language: lang,
                        format: codec.map(|c| c.to_ascii_lowercase()).or_else(|| Some("embedded".into())),
                        url: Some(format!("file://{file_path}#sub={idx}")),
                    });
                }
                _ => {}
            }
        }
    }

    let duration = raw
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    (audio, subs, quality, hdr, duration)
}

pub async fn probe_local_file(path: &Path) -> StreamSource {
    let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("video.mkv");
    let parsed = parse_media_filename(fname);
    let path_str = path.to_string_lossy().to_string();
    let size_gb = std::fs::metadata(path)
        .map(|m| m.len() as f64 / (1024.0 * 1024.0 * 1024.0))
        .unwrap_or(0.0);

    let probe = Command::new("ffprobe")
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path_str,
        ])
        .output()
        .await;

    let (audio_tracks, subtitle_tracks, probed_q, probed_hdr) = match probe {
        Ok(out) if out.status.success() => match serde_json::from_slice::<Value>(&out.stdout) {
            Ok(json) => {
                let (a, s, q, h, _) = parse_ffprobe_json(&json, &path_str);
                (a, s, q, h)
            }
            Err(_) => (Vec::new(), Vec::new(), None, false),
        },
        _ => (Vec::new(), Vec::new(), None, false),
    };

    let quality = probed_q.unwrap_or(parsed.quality);
    let hdr = probed_hdr || parsed.hdr;
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("mkv")
        .to_ascii_uppercase();

    StreamSource {
        id: format!("local-{}", short_hash(&path_str)),
        label: "Local File".to_string(),
        provider: "local".to_string(),
        server: Some("This Computer".to_string()),
        quality: quality.clone(),
        hdr,
        detail: Some(format!(
            "{quality} {ext} · {:.1} GB · {} Audio",
            size_gb,
            audio_tracks.len().max(1)
        )),
        url: format!("file://{path_str}"),
        mime: Some(match ext.as_str() {
            "MP4" | "M4V" => "video/mp4".to_string(),
            "WEBM" => "video/webm".to_string(),
            _ => "video/x-matroska".to_string(),
        }),
        audio_tracks,
        subtitle_tracks,
    }
}

pub fn discover_local_videos(folders: &[String]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for root in folders {
        walk_videos(Path::new(root), 0, 3, &mut out);
    }
    out
}

fn walk_videos(dir: &Path, depth: usize, max_depth: usize, out: &mut Vec<PathBuf>) {
    if depth > max_depth || !dir.is_dir() {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            walk_videos(&p, depth + 1, max_depth, out);
        } else if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            if VIDEO_EXTS.iter().any(|allowed| ext.eq_ignore_ascii_case(allowed)) {
                out.push(p);
            }
        }
    }
}

pub fn short_hash(input: &str) -> String {
    let mut h = Sha256::new();
    h.update(input.as_bytes());
    let bytes = h.finalize();
    bytes[..6].iter().map(|b| format!("{b:02x}")).collect()
}
