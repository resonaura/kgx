// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! OpenSubsonic / Navidrome and Jellyfin Music connectors for self-hosted lossless libraries.

use anyhow::{Result, anyhow};
use md5::{Digest, Md5};
use rand::Rng;
use reqwest::Client;
use serde::{Deserialize, Serialize};

use crate::models::{CatalogBundle, MusicAlbum, MusicSource, MusicTrack};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubsonicConfig {
    pub url: String,
    pub username: String,
    pub password: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JellyfinConfig {
    pub url: String,
    pub api_key: String,
    pub user_id: String,
}

fn subsonic_auth_params(cfg: &SubsonicConfig) -> String {
    let salt: String = rand::thread_rng()
        .sample_iter(&rand::distributions::Alphanumeric)
        .take(10)
        .map(char::from)
        .collect();
    let mut hasher = Md5::new();
    hasher.update(format!("{}{}", cfg.password, salt).as_bytes());
    let token = hex::encode(hasher.finalize());
    format!(
        "u={}&t={}&s={}&v=1.16.1&c=YuzuOSMusic&f=json",
        urlencoding::encode(&cfg.username),
        token,
        salt
    )
}

pub async fn subsonic_ping(http: &Client, cfg: &SubsonicConfig) -> Result<bool> {
    let base = cfg.url.trim_end_matches('/');
    let url = format!("{base}/rest/ping.view?{}", subsonic_auth_params(cfg));
    let v: serde_json::Value = http.get(url).send().await?.error_for_status()?.json().await?;
    Ok(v.pointer("/subsonic-response/status").and_then(|s| s.as_str()) == Some("ok"))
}

pub async fn subsonic_search(
    http: &Client,
    cfg: &SubsonicConfig,
    query: &str,
    limit: usize,
) -> Result<CatalogBundle> {
    let base = cfg.url.trim_end_matches('/');
    let auth = subsonic_auth_params(cfg);
    let url = format!(
        "{base}/rest/search3.view?{auth}&query={}&songCount={limit}&albumCount={limit}&artistCount=10",
        urlencoding::encode(query)
    );
    let v: serde_json::Value = http.get(&url).send().await?.error_for_status()?.json().await?;
    let songs = v
        .pointer("/subsonic-response/searchResult3/song")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default();
    let albums_raw = v
        .pointer("/subsonic-response/searchResult3/album")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default();

    let tracks = songs
        .into_iter()
        .filter_map(|s| map_subsonic_song(base, &auth, &s))
        .collect();
    let albums = albums_raw
        .into_iter()
        .filter_map(|a| {
            let id = a.get("id")?.as_str()?;
            let name = a.get("name")?.as_str()?.to_owned();
            let artist = a
                .get("artist")
                .and_then(|s| s.as_str())
                .unwrap_or("Unknown")
                .to_owned();
            let cover = a
                .get("coverArt")
                .and_then(|s| s.as_str())
                .map(|cid| format!("{base}/rest/getCoverArt.view?{auth}&id={cid}&size=512"));
            Some(MusicAlbum {
                id: format!("subsonic:album:{id}"),
                source: MusicSource::Subsonic,
                source_id: id.to_owned(),
                title: name,
                artist,
                artist_slug: None,
                release_type: Some("album".into()),
                release_date: a.get("year").and_then(|y| y.as_u64()).map(|y| y.to_string()),
                artwork_url: cover,
                genres: Vec::new(),
                tracks: Vec::new(),
                external_url: None,
            })
        })
        .collect();
    Ok(CatalogBundle {
        tracks,
        albums,
        artists: Vec::new(),
        playlists: Vec::new(),
    })
}

pub async fn subsonic_recent(http: &Client, cfg: &SubsonicConfig) -> Result<CatalogBundle> {
    let base = cfg.url.trim_end_matches('/');
    let auth = subsonic_auth_params(cfg);
    let url = format!("{base}/rest/getAlbumList2.view?{auth}&type=newest&size=12");
    let v: serde_json::Value = http.get(&url).send().await?.error_for_status()?.json().await?;
    let list = v
        .pointer("/subsonic-response/albumList2/album")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default();
    let mut albums = Vec::new();
    let mut tracks = Vec::new();
    for item in list.into_iter().take(6) {
        let Some(id) = item.get("id").and_then(|s| s.as_str()) else {
            continue;
        };
        if let Ok(alb) = subsonic_album(http, cfg, id).await {
            tracks.extend(alb.tracks.iter().take(4).cloned());
            albums.push(alb);
        }
    }
    Ok(CatalogBundle {
        tracks,
        albums,
        artists: Vec::new(),
        playlists: Vec::new(),
    })
}

pub async fn subsonic_album(http: &Client, cfg: &SubsonicConfig, id: &str) -> Result<MusicAlbum> {
    let base = cfg.url.trim_end_matches('/');
    let auth = subsonic_auth_params(cfg);
    let clean = id.strip_prefix("subsonic:album:").unwrap_or(id);
    let url = format!("{base}/rest/getAlbum.view?{auth}&id={}", urlencoding::encode(clean));
    let v: serde_json::Value = http.get(&url).send().await?.error_for_status()?.json().await?;
    let alb = v
        .pointer("/subsonic-response/album")
        .ok_or_else(|| anyhow!("OpenSubsonic album {clean} not found"))?;
    let songs = alb
        .get("song")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default();
    let tracks: Vec<MusicTrack> = songs
        .iter()
        .filter_map(|s| map_subsonic_song(base, &auth, s))
        .collect();
    let cover = alb
        .get("coverArt")
        .and_then(|s| s.as_str())
        .map(|cid| format!("{base}/rest/getCoverArt.view?{auth}&id={cid}&size=600"));
    Ok(MusicAlbum {
        id: format!("subsonic:album:{clean}"),
        source: MusicSource::Subsonic,
        source_id: clean.to_owned(),
        title: alb
            .get("name")
            .and_then(|s| s.as_str())
            .unwrap_or("Album")
            .to_owned(),
        artist: alb
            .get("artist")
            .and_then(|s| s.as_str())
            .unwrap_or("Unknown")
            .to_owned(),
        artist_slug: None,
        release_type: Some("album".into()),
        release_date: alb.get("year").and_then(|y| y.as_u64()).map(|y| y.to_string()),
        artwork_url: cover,
        genres: Vec::new(),
        tracks,
        external_url: None,
    })
}

fn map_subsonic_song(base: &str, auth: &str, s: &serde_json::Value) -> Option<MusicTrack> {
    let id = s.get("id")?.as_str()?;
    let suffix = s.get("suffix").and_then(|v| v.as_str()).unwrap_or("flac");
    let bitrate = s.get("bitRate").and_then(|v| v.as_u64()).map(|b| b as u32);
    let badge = if suffix.eq_ignore_ascii_case("flac") {
        "Lossless FLAC".into()
    } else if let Some(b) = bitrate {
        format!("{b} kbps")
    } else {
        suffix.to_ascii_uppercase()
    };
    let cover = s
        .get("coverArt")
        .and_then(|c| c.as_str())
        .map(|cid| format!("{base}/rest/getCoverArt.view?{auth}&id={cid}&size=512"));
    Some(MusicTrack {
        id: format!("subsonic:track:{id}"),
        source: MusicSource::Subsonic,
        source_id: id.to_owned(),
        title: s.get("title")?.as_str()?.to_owned(),
        artist: s
            .get("artist")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown")
            .to_owned(),
        artist_id: s
            .get("artistId")
            .and_then(|v| v.as_str())
            .map(|a| format!("subsonic:artist:{a}")),
        artist_slug: None,
        album: s
            .get("album")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_owned(),
        album_id: s
            .get("albumId")
            .and_then(|v| v.as_str())
            .map(|a| format!("subsonic:album:{a}")),
        track_number: s.get("track").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
        disc_number: s.get("discNumber").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
        duration_ms: s.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000,
        artwork_url: cover,
        stream_url: Some(format!("{base}/rest/stream.view?{auth}&id={id}&format=raw")),
        local_path: None,
        quality_badge: Some(badge),
        sample_rate_hz: s.get("samplingRate").and_then(|v| v.as_u64()).map(|v| v as u32),
        bit_depth: s.get("bitDepth").and_then(|v| v.as_u64()).map(|v| v as u16),
        bitrate_kbps: bitrate,
        replay_gain_db: s
            .pointer("/replayGain/trackGain")
            .and_then(|v| v.as_f64())
            .map(|v| v as f32),
        genre: s.get("genre").and_then(|v| v.as_str()).map(ToOwned::to_owned),
        year: s.get("year").and_then(|v| v.as_u64()).map(|v| v as u32),
        liked: s.get("starred").is_some(),
        downloaded: false,
        lyrics_offset_ms: 0,
        external_url: None,
        rsnra_track_id: None,
        rsnra_release_id: None,
        rsnra_artist_id: None,
    })
}

pub async fn jellyfin_search(
    http: &Client,
    cfg: &JellyfinConfig,
    query: &str,
    limit: usize,
) -> Result<CatalogBundle> {
    let base = cfg.url.trim_end_matches('/');
    let url = format!(
        "{base}/Users/{}/Items?IncludeItemTypes=Audio&Recursive=true&SearchTerm={}&Limit={limit}",
        urlencoding::encode(&cfg.user_id),
        urlencoding::encode(query),
    );
    let v: serde_json::Value = http
        .get(&url)
        .header("X-Emby-Token", &cfg.api_key)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let items = v
        .get("Items")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default();
    let tracks = items
        .into_iter()
        .filter_map(|it| {
            let id = it.get("Id")?.as_str()?;
            let title = it.get("Name")?.as_str()?.to_owned();
            let artist = it
                .get("AlbumArtist")
                .and_then(|v| v.as_str())
                .or_else(|| {
                    it.get("Artists")
                        .and_then(|a| a.as_array())
                        .and_then(|a| a.first())
                        .and_then(|v| v.as_str())
                })
                .unwrap_or("Unknown")
                .to_owned();
            let ticks = it.get("RunTimeTicks").and_then(|v| v.as_u64()).unwrap_or(0);
            let stream = format!(
                "{base}/Audio/{id}/universal?UserId={}&ApiKey={}&Container=flac,alac,mp3,aac,opus&TranscodingContainer=flac",
                urlencoding::encode(&cfg.user_id),
                urlencoding::encode(&cfg.api_key)
            );
            let cover = Some(format!("{base}/Items/{id}/Images/Primary?maxWidth=512"));
            Some(MusicTrack {
                id: format!("jellyfin:track:{id}"),
                source: MusicSource::Jellyfin,
                source_id: id.to_owned(),
                title,
                artist,
                artist_id: None,
                artist_slug: None,
                album: it
                    .get("Album")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_owned(),
                album_id: it
                    .get("AlbumId")
                    .and_then(|v| v.as_str())
                    .map(|a| format!("jellyfin:album:{a}")),
                track_number: it.get("IndexNumber").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
                disc_number: it.get("ParentIndexNumber").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
                duration_ms: ticks / 10_000,
                artwork_url: cover,
                stream_url: Some(stream),
                local_path: None,
                quality_badge: Some("Jellyfin Lossless".into()),
                sample_rate_hz: None,
                bit_depth: None,
                bitrate_kbps: None,
                replay_gain_db: None,
                genre: None,
                year: it.get("ProductionYear").and_then(|v| v.as_u64()).map(|v| v as u32),
                liked: it
                    .pointer("/UserData/IsFavorite")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                downloaded: false,
                lyrics_offset_ms: 0,
                external_url: None,
                rsnra_track_id: None,
                rsnra_release_id: None,
                rsnra_artist_id: None,
            })
        })
        .collect();
    Ok(CatalogBundle {
        tracks,
        albums: Vec::new(),
        artists: Vec::new(),
        playlists: Vec::new(),
    })
}
