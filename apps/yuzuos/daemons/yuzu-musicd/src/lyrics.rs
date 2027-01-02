// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Keyless multi-tier synced lyrics resolver:
//! 1. Embedded ID3/Vorbis `SYLT`/`USLT`/`LYRICS` tags (via `lofty`)
//! 2. `rsnra.link` native lyrics endpoint (`GET /v1/lyrics?artist=...&track=...`)
//! 3. Clashgram / LastWave word-synced TTML (`https://clashgram.org/v1/lyrics`)
//! 4. LRCLIB line-synced LRC (`https://lrclib.net/api/get`)

use std::path::Path;

use lofty::file::TaggedFileExt as _;
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use reqwest::Client;
use serde::Deserialize;

use crate::models::{LyricLine, LyricWord, LyricsDocument, MusicTrack};

pub async fn resolve_lyrics(
    http: &Client,
    rsnra_api_base: &str,
    track: &MusicTrack,
) -> LyricsDocument {
    // 1. Embedded local tags first (instant, offline, exact match)
    if let Some(ref path) = track.local_path
        && let Some(doc) = read_embedded_lyrics(Path::new(path), track.lyrics_offset_ms)
    {
        return doc;
    }

    // 2. rsnra.link native DB lyrics when available
    if let Some(doc) = fetch_rsnra_lyrics(http, rsnra_api_base, track).await {
        return doc;
    }

    // 3. Clashgram / LastWave word-synced TTML
    if let Some(doc) = fetch_clashgram_lyrics(http, track).await {
        return doc;
    }

    // 4. LRCLIB keyless synced LRC
    if let Some(doc) = fetch_lrclib_lyrics(http, track).await {
        return doc;
    }

    LyricsDocument {
        kind: "none".into(),
        source: "none".into(),
        lines: Vec::new(),
        plain: None,
        offset_ms: track.lyrics_offset_ms,
    }
}

pub fn read_embedded_lyrics(path: &Path, offset_ms: i64) -> Option<LyricsDocument> {
    let tagged = Probe::open(path).ok()?.read().ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    let raw = tag.get_string(&ItemKey::Lyrics)?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lines = parse_lrc(trimmed);
    if !lines.is_empty() {
        return Some(LyricsDocument {
            kind: "line-synced".into(),
            source: "embedded".into(),
            lines,
            plain: Some(trimmed.to_owned()),
            offset_ms,
        });
    }
    Some(LyricsDocument {
        kind: "plain".into(),
        source: "embedded".into(),
        lines: Vec::new(),
        plain: Some(trimmed.to_owned()),
        offset_ms,
    })
}

#[derive(Deserialize)]
struct RsnraLyricsResp {
    ok: bool,
    data: Option<RsnraLyricsData>,
}

#[derive(Deserialize)]
struct RsnraLyricsData {
    plain: Option<String>,
    synced: Option<Vec<RsnraLrcLine>>,
    source: Option<String>,
}

#[derive(Deserialize)]
struct RsnraLrcLine {
    timestamp: u64,
    text: String,
}

async fn fetch_rsnra_lyrics(
    http: &Client,
    api_base: &str,
    track: &MusicTrack,
) -> Option<LyricsDocument> {
    let url = format!(
        "{}/lyrics?artist={}&track={}",
        api_base.trim_end_matches('/'),
        urlencoding::encode(&track.artist),
        urlencoding::encode(&track.title)
    );
    let resp = http.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: RsnraLyricsResp = resp.json().await.ok()?;
    if !parsed.ok {
        return None;
    }
    let data = parsed.data?;
    if let Some(synced) = data.synced
        && !synced.is_empty()
    {
        let lines = synced
            .into_iter()
            .map(|l| LyricLine {
                start_ms: l.timestamp,
                end_ms: None,
                text: l.text,
                words: Vec::new(),
            })
            .collect();
        return Some(LyricsDocument {
            kind: "line-synced".into(),
            source: format!("rsnra.link/{}", data.source.unwrap_or_else(|| "db".into())),
            lines,
            plain: data.plain,
            offset_ms: track.lyrics_offset_ms,
        });
    }
    let plain = data.plain.filter(|p| !p.trim().is_empty())?;
    Some(LyricsDocument {
        kind: "plain".into(),
        source: "rsnra.link".into(),
        lines: Vec::new(),
        plain: Some(plain),
        offset_ms: track.lyrics_offset_ms,
    })
}

async fn fetch_clashgram_lyrics(http: &Client, track: &MusicTrack) -> Option<LyricsDocument> {
    let mut url = format!(
        "https://clashgram.org/v1/lyrics?artist={}&title={}",
        urlencoding::encode(&track.artist),
        urlencoding::encode(&track.title)
    );
    if !track.album.is_empty() {
        url.push_str(&format!("&album={}", urlencoding::encode(&track.album)));
    }
    if track.duration_ms > 0 {
        url.push_str(&format!("&duration={}", track.duration_ms / 1000));
    }
    let resp = http.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    if body.contains("<tt") || body.contains("<p ") {
        let lines = parse_ttml(&body);
        if !lines.is_empty() {
            let has_words = lines.iter().any(|l| !l.words.is_empty());
            return Some(LyricsDocument {
                kind: if has_words {
                    "word-synced".into()
                } else {
                    "line-synced".into()
                },
                source: "clashgram".into(),
                lines,
                plain: None,
                offset_ms: track.lyrics_offset_ms,
            });
        }
    }
    let v: serde_json::Value = serde_json::from_str(&body).ok()?;
    if let Some(ttml) = v
        .get("ttml")
        .or_else(|| v.pointer("/data/ttml"))
        .and_then(|s| s.as_str())
    {
        let lines = parse_ttml(ttml);
        if !lines.is_empty() {
            let has_words = lines.iter().any(|l| !l.words.is_empty());
            return Some(LyricsDocument {
                kind: if has_words {
                    "word-synced".into()
                } else {
                    "line-synced".into()
                },
                source: "clashgram".into(),
                lines,
                plain: None,
                offset_ms: track.lyrics_offset_ms,
            });
        }
    }
    if let Some(lrc) = v
        .get("lrc")
        .or_else(|| v.get("syncedLyrics"))
        .and_then(|s| s.as_str())
    {
        let lines = parse_lrc(lrc);
        if !lines.is_empty() {
            return Some(LyricsDocument {
                kind: "line-synced".into(),
                source: "clashgram".into(),
                lines,
                plain: None,
                offset_ms: track.lyrics_offset_ms,
            });
        }
    }
    None
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrclibResponse {
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
}

async fn fetch_lrclib_lyrics(http: &Client, track: &MusicTrack) -> Option<LyricsDocument> {
    let mut url = format!(
        "https://lrclib.net/api/get?artist_name={}&track_name={}",
        urlencoding::encode(&track.artist),
        urlencoding::encode(&track.title)
    );
    if !track.album.is_empty() {
        url.push_str(&format!("&album_name={}", urlencoding::encode(&track.album)));
    }
    if track.duration_ms > 0 {
        url.push_str(&format!("&duration={}", track.duration_ms / 1000));
    }
    let resp = http
        .get(url)
        .header("User-Agent", "YuzuOS-Music/0.1 (https://kazumigx.dev)")
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let data: LrclibResponse = resp.json().await.ok()?;
    if let Some(ref synced) = data.synced_lyrics {
        let lines = parse_lrc(synced);
        if !lines.is_empty() {
            return Some(LyricsDocument {
                kind: "line-synced".into(),
                source: "lrclib".into(),
                lines,
                plain: data.plain_lyrics,
                offset_ms: track.lyrics_offset_ms,
            });
        }
    }
    let plain = data.plain_lyrics.filter(|p| !p.trim().is_empty())?;
    Some(LyricsDocument {
        kind: "plain".into(),
        source: "lrclib".into(),
        lines: Vec::new(),
        plain: Some(plain),
        offset_ms: track.lyrics_offset_ms,
    })
}

/// Parses standard LRC (`[mm:ss.xx] text`) and enhanced word-synced LRC (`<mm:ss.xx>word`).
pub fn parse_lrc(raw: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for row in raw.lines() {
        let trimmed = row.trim();
        let mut rest = trimmed;
        let mut stamps = Vec::new();
        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else { break };
            let tag = &rest[1..close];
            if let Some(ms) = parse_timestamp_ms(tag) {
                stamps.push(ms);
                rest = &rest[close + 1..];
            } else {
                break;
            }
        }
        if stamps.is_empty() {
            continue;
        }
        let body = rest.trim();
        let (clean_text, words) = parse_enhanced_words(body);
        for start_ms in stamps {
            lines.push(LyricLine {
                start_ms,
                end_ms: None,
                text: clean_text.clone(),
                words: words.clone(),
            });
        }
    }
    lines.sort_by_key(|l| l.start_ms);
    for i in 0..lines.len().saturating_sub(1) {
        let next_start = lines[i + 1].start_ms;
        if lines[i].end_ms.is_none() {
            lines[i].end_ms = Some(next_start);
        }
    }
    lines
}

fn parse_enhanced_words(body: &str) -> (String, Vec<LyricWord>) {
    if !body.contains('<') {
        return (body.to_owned(), Vec::new());
    }
    let mut words = Vec::new();
    let mut full = String::new();
    let mut rest = body;
    while let Some(open) = rest.find('<') {
        let before = &rest[..open];
        if !before.is_empty() {
            full.push_str(before);
        }
        let after = &rest[open + 1..];
        let Some(close) = after.find('>') else {
            full.push_str(&rest[open..]);
            break;
        };
        let ts_str = &after[..close];
        rest = &after[close + 1..];
        if let Some(start_ms) = parse_timestamp_ms(ts_str) {
            let next_open = rest.find('<').unwrap_or(rest.len());
            let word = rest[..next_open].to_owned();
            rest = &rest[next_open..];
            full.push_str(&word);
            if !word.trim().is_empty() {
                words.push(LyricWord {
                    start_ms,
                    end_ms: start_ms + 350,
                    text: word,
                });
            }
        }
    }
    for i in 0..words.len().saturating_sub(1) {
        words[i].end_ms = words[i + 1].start_ms;
    }
    (full.trim().to_owned(), words)
}

/// Parses Apple/Clashgram TTML `<p begin="..." end="..."><span>...</span></p>` word-synced lyrics.
pub fn parse_ttml(xml: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    let mut cursor = xml;
    while let Some(p_start) = cursor.find("<p ") {
        let after_p = &cursor[p_start..];
        let Some(tag_end) = after_p.find('>') else { break };
        let open_tag = &after_p[..tag_end];
        let body_start = &after_p[tag_end + 1..];
        let Some(p_close) = body_start.find("</p>") else { break };
        let inner = &body_start[..p_close];
        cursor = &body_start[p_close + 4..];

        let Some(begin) = extract_attr(open_tag, "begin").and_then(parse_timestamp_ms) else {
            continue;
        };
        let end = extract_attr(open_tag, "end").and_then(parse_timestamp_ms);

        let mut words = Vec::new();
        let mut s_cur = inner;
        while let Some(s_pos) = s_cur.find("<span ") {
            let s_after = &s_cur[s_pos..];
            let Some(s_end) = s_after.find('>') else { break };
            let s_tag = &s_after[..s_end];
            let s_body = &s_after[s_end + 1..];
            let Some(s_close) = s_body.find("</span>") else { break };
            let w_text = decode_xml_entities(&s_body[..s_close]);
            s_cur = &s_body[s_close + 7..];
            if let Some(wb) = extract_attr(s_tag, "begin").and_then(parse_timestamp_ms) {
                let we = extract_attr(s_tag, "end")
                    .and_then(parse_timestamp_ms)
                    .unwrap_or(wb + 300);
                words.push(LyricWord {
                    start_ms: wb,
                    end_ms: we,
                    text: w_text,
                });
            }
        }
        let plain = if words.is_empty() {
            decode_xml_entities(&strip_tags(inner)).trim().to_owned()
        } else {
            words
                .iter()
                .map(|w| w.text.as_str())
                .collect::<Vec<_>>()
                .join(" ")
                .replace("  ", " ")
                .trim()
                .to_owned()
        };
        if !plain.is_empty() {
            lines.push(LyricLine {
                start_ms: begin,
                end_ms: end,
                text: plain,
                words,
            });
        }
    }
    lines.sort_by_key(|l| l.start_ms);
    lines
}

fn extract_attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let needle = format!("{name}=\"");
    let idx = tag.find(&needle)?;
    let rest = &tag[idx + needle.len()..];
    let end = rest.find('"')?;
    Some(&rest[..end])
}

fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut inside = false;
    for ch in s.chars() {
        match ch {
            '<' => inside = true,
            '>' => inside = false,
            _ if !inside => out.push(ch),
            _ => {}
        }
    }
    out
}

fn decode_xml_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
}

pub fn parse_timestamp_ms(raw: &str) -> Option<u64> {
    let s = raw.trim().trim_end_matches('s');
    let parts: Vec<&str> = s.split(':').collect();
    match parts.as_slice() {
        [secs] => Some((secs.parse::<f64>().ok()? * 1000.0).round() as u64),
        [mins, secs] => {
            let m = mins.parse::<u64>().ok()?;
            let sec = secs.parse::<f64>().ok()?;
            Some(m * 60_000 + (sec * 1000.0).round() as u64)
        }
        [hrs, mins, secs] => {
            let h = hrs.parse::<u64>().ok()?;
            let m = mins.parse::<u64>().ok()?;
            let sec = secs.parse::<f64>().ok()?;
            Some(h * 3_600_000 + m * 60_000 + (sec * 1000.0).round() as u64)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lrc_and_ttml_word_synced() {
        let lrc = "[00:12.50]First line\n[00:16.00]<00:16.00>Hello <00:16.40>world";
        let lines = parse_lrc(lrc);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].start_ms, 12_500);
        assert_eq!(lines[1].words.len(), 2);
        assert_eq!(lines[1].words[1].text.trim(), "world");

        let ttml = r#"<tt><body><div><p begin="00:05.10" end="00:08.00"><span begin="00:05.10" end="00:05.60">Glass</span><span begin="00:05.60" end="00:06.20">waves</span></p></div></body></tt>"#;
        let t_lines = parse_ttml(ttml);
        assert_eq!(t_lines.len(), 1);
        assert_eq!(t_lines[0].start_ms, 5_100);
        assert_eq!(t_lines[0].words.len(), 2);
    }
}
