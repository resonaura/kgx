// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Keyless public streaming & discovery connectors:
//! - YouTube Music InnerTube (`/youtubei/v1/search` + `/player` audio stream resolver)
//! - SoundCloud public client_id discovery + track/resolve streaming
//! - Bandcamp public page / tralbum metadata + stream resolver
//! - Radio Browser keyless global & genre Internet Radio API

use anyhow::{Result, anyhow};
use reqwest::Client;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::models::{MusicSource, MusicTrack, RadioStation};

const YT_INNERTUBE_SEARCH: &str = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
const YT_INNERTUBE_PLAYER: &str = "https://music.youtube.com/youtubei/v1/player?prettyPrint=false";
const RADIO_BROWSER_API: &str = "https://de1.api.radio-browser.info/json";

// ─── YouTube Music (Keyless InnerTube) ───────────────────────────────────────

pub async fn ytmusic_search(http: &Client, query: &str, limit: usize) -> Result<Vec<MusicTrack>> {
    let body = json!({
        "context": {
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20250601.01.00",
                "hl": "en",
                "gl": "US"
            }
        },
        "query": query,
        "params": "EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D"
    });
    let resp: Value = http
        .post(YT_INNERTUBE_SEARCH)
        .header("Origin", "https://music.youtube.com")
        .header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36")
        .json(&body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let mut out = Vec::new();
    collect_yt_renderers(&resp, &mut out, limit);
    Ok(out)
}

fn collect_yt_renderers(v: &Value, out: &mut Vec<MusicTrack>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    match v {
        Value::Object(map) => {
            if let Some(item) = map.get("musicResponsiveListItemRenderer")
                && let Some(track) = parse_yt_item(item)
            {
                out.push(track);
                if out.len() >= limit {
                    return;
                }
            }
            for child in map.values() {
                collect_yt_renderers(child, out, limit);
            }
        }
        Value::Array(arr) => {
            for child in arr {
                collect_yt_renderers(child, out, limit);
            }
        }
        _ => {}
    }
}

fn parse_yt_item(item: &Value) -> Option<MusicTrack> {
    let video_id = item
        .pointer("/playlistItemData/videoId")
        .or_else(|| {
            item.pointer(
                "/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/videoId",
            )
        })
        .and_then(|v| v.as_str())?;
    let cols = item.get("flexColumns")?.as_array()?;
    let title = cols
        .first()?
        .pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs/0/text")
        .and_then(|v| v.as_str())?
        .to_owned();
    let second_runs = cols
        .get(1)
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs"))
        .and_then(|r| r.as_array());
    let mut artist = "YouTube Music".to_owned();
    let mut album = String::new();
    if let Some(runs) = second_runs {
        let parts: Vec<&str> = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .filter(|s| *s != " • " && !s.trim().is_empty())
            .collect();
        if let Some(first) = parts.first() {
            artist = (*first).to_owned();
        }
        if let Some(second) = parts.get(1)
            && !second.contains(':')
        {
            album = (*second).to_owned();
        }
    }
    let thumb = item
        .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        .and_then(|a| a.as_array())
        .and_then(|a| a.last())
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())
        .map(ToOwned::to_owned);
    Some(MusicTrack {
        id: format!("ytmusic:{video_id}"),
        source: MusicSource::Ytmusic,
        source_id: video_id.to_owned(),
        title,
        artist,
        artist_id: None,
        artist_slug: None,
        album,
        album_id: None,
        track_number: 1,
        disc_number: 1,
        duration_ms: 0,
        artwork_url: thumb,
        stream_url: None,
        local_path: None,
        quality_badge: Some("256 kbps Opus".into()),
        sample_rate_hz: Some(48_000),
        bit_depth: None,
        bitrate_kbps: Some(256),
        replay_gain_db: None,
        genre: None,
        year: None,
        liked: false,
        downloaded: false,
        lyrics_offset_ms: 0,
        external_url: Some(format!("https://music.youtube.com/watch?v={video_id}")),
        rsnra_track_id: None,
        rsnra_release_id: None,
        rsnra_artist_id: None,
    })
}

pub async fn ytmusic_resolve_stream(http: &Client, video_id: &str) -> Result<String> {
    let body = json!({
        "context": {
            "client": {
                "clientName": "ANDROID_MUSIC",
                "clientVersion": "7.27.52",
                "androidSdkVersion": 34,
                "hl": "en",
                "gl": "US"
            }
        },
        "videoId": video_id
    });
    let resp: Value = http
        .post(YT_INNERTUBE_PLAYER)
        .header("User-Agent", "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14)")
        .json(&body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let formats = resp
        .pointer("/streamingData/adaptiveFormats")
        .and_then(|v| v.as_array())
        .ok_or_else(|| anyhow!("no adaptiveFormats returned for YouTube video {video_id}"))?;
    let best = formats
        .iter()
        .filter(|f| {
            f.get("mimeType")
                .and_then(|m| m.as_str())
                .is_some_and(|m| m.starts_with("audio/"))
                && f.get("url").and_then(|u| u.as_str()).is_some()
        })
        .max_by_key(|f| f.get("bitrate").and_then(|b| b.as_u64()).unwrap_or(0))
        .and_then(|f| f.get("url").and_then(|u| u.as_str()))
        .ok_or_else(|| anyhow!("no direct audio stream URL for {video_id}"))?;
    Ok(best.to_owned())
}

// ─── SoundCloud & Bandcamp Public Connectors ─────────────────────────────────

pub async fn soundcloud_search(http: &Client, query: &str, limit: usize) -> Result<Vec<MusicTrack>> {
    let cid = discover_soundcloud_client_id(http).await?;
    let url = format!(
        "https://api-v2.soundcloud.com/search/tracks?q={}&client_id={cid}&limit={limit}",
        urlencoding::encode(query)
    );
    let resp: Value = http.get(&url).send().await?.error_for_status()?.json().await?;
    let collection = resp
        .get("collection")
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();
    let tracks = collection
        .into_iter()
        .filter_map(|t| {
            let id = t.get("id")?.as_u64()?.to_string();
            let title = t.get("title")?.as_str()?.to_owned();
            let artist = t
                .pointer("/user/username")
                .and_then(|u| u.as_str())
                .unwrap_or("SoundCloud")
                .to_owned();
            let art = t
                .get("artwork_url")
                .and_then(|a| a.as_str())
                .map(|a| a.replace("-large", "-t500x500"));
            let transcoding = t
                .pointer("/media/transcodings")
                .and_then(|a| a.as_array())
                .and_then(|arr| {
                    arr.iter()
                        .find(|tr| {
                            tr.pointer("/format/protocol").and_then(|p| p.as_str())
                                == Some("progressive")
                        })
                        .or_else(|| arr.first())
                })
                .and_then(|tr| tr.get("url").and_then(|u| u.as_str()))
                .map(|u| format!("{u}?client_id={cid}"));
            Some(MusicTrack {
                id: format!("soundcloud:{id}"),
                source: MusicSource::Soundcloud,
                source_id: id,
                title,
                artist,
                artist_id: None,
                artist_slug: None,
                album: "SoundCloud".into(),
                album_id: None,
                track_number: 1,
                disc_number: 1,
                duration_ms: t.get("duration").and_then(|d| d.as_u64()).unwrap_or(0),
                artwork_url: art,
                stream_url: transcoding,
                local_path: None,
                quality_badge: Some("SoundCloud".into()),
                sample_rate_hz: None,
                bit_depth: None,
                bitrate_kbps: Some(128),
                replay_gain_db: None,
                genre: t.get("genre").and_then(|g| g.as_str()).map(ToOwned::to_owned),
                year: None,
                liked: false,
                downloaded: false,
                lyrics_offset_ms: 0,
                external_url: t
                    .get("permalink_url")
                    .and_then(|u| u.as_str())
                    .map(ToOwned::to_owned),
                rsnra_track_id: None,
                rsnra_release_id: None,
                rsnra_artist_id: None,
            })
        })
        .collect();
    Ok(tracks)
}

pub async fn soundcloud_resolve_transcoding(http: &Client, transcoding_url: &str) -> Result<String> {
    if !transcoding_url.contains("api-v2.soundcloud.com/media/") {
        return Ok(transcoding_url.to_owned());
    }
    let v: Value = http
        .get(transcoding_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    v.get("url")
        .and_then(|u| u.as_str())
        .map(ToOwned::to_owned)
        .ok_or_else(|| anyhow!("SoundCloud media URL missing"))
}

async fn discover_soundcloud_client_id(http: &Client) -> Result<String> {
    if let Ok(env_id) = std::env::var("SOUNDCLOUD_CLIENT_ID")
        && !env_id.trim().is_empty()
    {
        return Ok(env_id);
    }
    let html = http.get("https://soundcloud.com").send().await?.text().await?;
    for part in html.split("src=\"https://a-v2.sndcdn.com/assets/") {
        let Some(end) = part.find('"') else { continue };
        let path = &part[..end];
        if !path.ends_with(".js") {
            continue;
        }
        let js_url = format!("https://a-v2.sndcdn.com/assets/{path}");
        if let Ok(res) = http.get(&js_url).send().await
            && let Ok(js) = res.text().await
            && let Some(pos) = js.find("client_id:\"")
        {
            let rest = &js[pos + 11..];
            if let Some(q) = rest.find('"') {
                return Ok(rest[..q].to_owned());
            }
        }
    }
    Err(anyhow!("could not resolve public SoundCloud client_id"))
}

/// Resolves a public Bandcamp track/album page into playable `MusicTrack` entries via its
/// embedded `data-tralbum` JSON metadata.
pub async fn bandcamp_resolve_url(http: &Client, page_url: &str) -> Result<Vec<MusicTrack>> {
    let html = http.get(page_url).send().await?.error_for_status()?.text().await?;
    let marker = "data-tralbum=\"";
    let start = html
        .find(marker)
        .ok_or_else(|| anyhow!("Bandcamp page has no data-tralbum payload"))?;
    let rest = &html[start + marker.len()..];
    let end = rest.find('"').ok_or_else(|| anyhow!("unterminated data-tralbum"))?;
    let decoded = rest[..end]
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&#39;", "'");
    let v: Value = serde_json::from_str(&decoded)?;
    let artist = v
        .get("artist")
        .and_then(|s| s.as_str())
        .unwrap_or("Bandcamp Artist")
        .to_owned();
    let album = v
        .pointer("/current/title")
        .and_then(|s| s.as_str())
        .unwrap_or("Release")
        .to_owned();
    let art_id = v.get("art_id").and_then(|a| a.as_u64());
    let artwork = art_id.map(|id| format!("https://f4.bcbits.com/img/a{id}_10.jpg"));
    let tracks = v
        .get("trackinfo")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|t| {
            let id = t.get("id")?.as_u64()?.to_string();
            let stream = t
                .pointer("/file/mp3-128")
                .and_then(|u| u.as_str())
                .map(ToOwned::to_owned)?;
            Some(MusicTrack {
                id: format!("bandcamp:{id}"),
                source: MusicSource::Bandcamp,
                source_id: id,
                title: t.get("title")?.as_str()?.to_owned(),
                artist: artist.clone(),
                artist_id: None,
                artist_slug: None,
                album: album.clone(),
                album_id: None,
                track_number: t.get("track_num").and_then(|n| n.as_u64()).unwrap_or(1) as u32,
                disc_number: 1,
                duration_ms: (t.get("duration").and_then(|d| d.as_f64()).unwrap_or(0.0) * 1000.0)
                    as u64,
                artwork_url: artwork.clone(),
                stream_url: Some(stream),
                local_path: None,
                quality_badge: Some("Bandcamp".into()),
                sample_rate_hz: None,
                bit_depth: None,
                bitrate_kbps: Some(128),
                replay_gain_db: None,
                genre: None,
                year: None,
                liked: false,
                downloaded: false,
                lyrics_offset_ms: 0,
                external_url: Some(page_url.to_owned()),
                rsnra_track_id: None,
                rsnra_release_id: None,
                rsnra_artist_id: None,
            })
        })
        .collect();
    Ok(tracks)
}

// ─── Keyless Internet Radio (Radio Browser API) ──────────────────────────────

#[derive(Deserialize)]
struct RbStation {
    stationuuid: String,
    name: String,
    url_resolved: String,
    favicon: Option<String>,
    country: Option<String>,
    tags: Option<String>,
    bitrate: Option<u32>,
    codec: Option<String>,
}

pub async fn radio_browse(
    http: &Client,
    tag: Option<&str>,
    query: Option<&str>,
    limit: usize,
) -> Result<Vec<RadioStation>> {
    let url = if let Some(q) = query.filter(|s| !s.trim().is_empty()) {
        format!(
            "{RADIO_BROWSER_API}/stations/byname/{}?limit={limit}&hidebroken=true&order=votes&reverse=true",
            urlencoding::encode(q)
        )
    } else if let Some(t) = tag.filter(|s| !s.trim().is_empty()) {
        format!(
            "{RADIO_BROWSER_API}/stations/bytag/{}?limit={limit}&hidebroken=true&order=votes&reverse=true",
            urlencoding::encode(t)
        )
    } else {
        format!("{RADIO_BROWSER_API}/stations/topvote/{limit}?hidebroken=true")
    };
    let rows: Vec<RbStation> = http
        .get(&url)
        .header("User-Agent", "YuzuOS-Music/0.1")
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(rows
        .into_iter()
        .filter(|r| !r.url_resolved.trim().is_empty())
        .map(|r| RadioStation {
            id: format!("radio:{}", r.stationuuid),
            name: r.name.trim().to_owned(),
            stream_url: r.url_resolved,
            artwork_url: r.favicon.filter(|f| f.starts_with("http")),
            country: r.country.unwrap_or_default(),
            tags: r
                .tags
                .unwrap_or_default()
                .split(',')
                .map(|s| s.trim().to_owned())
                .filter(|s| !s.is_empty())
                .take(4)
                .collect(),
            bitrate_kbps: r.bitrate.unwrap_or(128),
            codec: r.codec.unwrap_or_else(|| "MP3".into()),
        })
        .collect())
}
