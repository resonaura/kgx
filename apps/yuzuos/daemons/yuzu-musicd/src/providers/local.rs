// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Fast local audio library scanner (`lofty`) indexing FLAC, ALAC, WAV, AIFF, MP3, AAC/M4A,
//! Ogg/Opus from user Music folders (respecting `yuzu-tccd` / folder permissions), extracting
//! embedded cover art, ReplayGain tags, multi-disc metadata, and enriching missing covers via
//! keyless MusicBrainz + Cover Art Archive.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::Result;
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use lofty::file::{AudioFile as _, FileType, TaggedFileExt as _};
use lofty::probe::Probe;
use lofty::tag::{Accessor as _, ItemKey};
use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::models::{MusicAlbum, MusicArtist, MusicSource, MusicTrack};

const AUDIO_EXTS: &[&str] = &[
    "flac", "alac", "wav", "aiff", "aif", "mp3", "m4a", "aac", "ogg", "oga", "opus", "wv",
];

pub fn default_music_folders() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(xdg) = std::env::var("XDG_MUSIC_DIR")
        && !xdg.trim().is_empty()
    {
        dirs.push(PathBuf::from(xdg));
    }
    if let Ok(home) = std::env::var("HOME") {
        let p = PathBuf::from(home).join("Music");
        if p.exists() && !dirs.contains(&p) {
            dirs.push(p);
        }
    }
    dirs
}

pub fn scan_local_folders(folders: &[PathBuf], art_cache_dir: &Path) -> Vec<MusicTrack> {
    let _ = fs::create_dir_all(art_cache_dir);
    let mut out = Vec::new();
    for root in folders {
        if !root.exists() {
            continue;
        }
        walk_dir(root, art_cache_dir, &mut out);
    }
    out.sort_by(|a, b| {
        a.artist
            .cmp(&b.artist)
            .then(a.album.cmp(&b.album))
            .then(a.disc_number.cmp(&b.disc_number))
            .then(a.track_number.cmp(&b.track_number))
            .then(a.title.cmp(&b.title))
    });
    out
}

fn walk_dir(dir: &Path, art_cache_dir: &Path, out: &mut Vec<MusicTrack>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if !entry
                .file_name()
                .to_str()
                .is_some_and(|n| n.starts_with('.'))
            {
                walk_dir(&path, art_cache_dir, out);
            }
        } else if is_audio_file(&path)
            && let Some(track) = index_audio_file(&path, art_cache_dir)
        {
            out.push(track);
        }
    }
}

pub fn is_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn index_audio_file(path: &Path, art_cache_dir: &Path) -> Option<MusicTrack> {
    let tagged = Probe::open(path).ok()?.read().ok()?;
    let props = tagged.properties();
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag());

    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_owned();
    let title = tag
        .and_then(|t| t.title().map(|s| s.into_owned()))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(fallback_title);
    let artist = tag
        .and_then(|t| t.artist().map(|s| s.into_owned()))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Unknown Artist".into());
    let album = tag
        .and_then(|t| t.album().map(|s| s.into_owned()))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            path.parent()
                .and_then(|p| p.file_name())
                .and_then(|s| s.to_str())
                .unwrap_or("Singles")
                .to_owned()
        });
    let track_number = tag.and_then(|t| t.track()).unwrap_or(1);
    let disc_number = tag.and_then(|t| t.disk()).unwrap_or(1);
    let genre = tag.and_then(|t| t.genre().map(|s| s.into_owned()));
    let year = tag.and_then(|t| t.year());

    let replay_gain_db = tag.and_then(|t| {
        t.get_string(&ItemKey::ReplayGainTrackGain)
            .or_else(|| t.get_string(&ItemKey::ReplayGainAlbumGain))
            .and_then(parse_gain_db)
    });

    let sample_rate_hz = props.sample_rate();
    let bit_depth = props.bit_depth().map(u16::from);
    let bitrate_kbps = props.audio_bitrate();
    let duration_ms = props.duration().as_millis() as u64;
    let quality_badge = format_quality_badge(tagged.file_type(), sample_rate_hz, bit_depth, bitrate_kbps);

    let artwork_url = tag
        .and_then(|t| t.pictures().first())
        .and_then(|pic| {
            let mime = pic
                .mime_type()
                .map(|m| m.as_str())
                .unwrap_or("image/jpeg");
            let ext = if mime.contains("png") { "png" } else { "jpg" };
            let hash = hex::encode(&Sha256::digest(pic.data())[..10]);
            let dest = art_cache_dir.join(format!("{hash}.{ext}"));
            if !dest.exists() {
                let _ = fs::write(&dest, pic.data());
            }
            if pic.data().len() <= 240_000 {
                Some(format!("data:{mime};base64,{}", B64.encode(pic.data())))
            } else {
                Some(format!("file://{}", dest.display()))
            }
        });

    let id_hash = hex::encode(&Sha256::digest(path.to_string_lossy().as_bytes())[..12]);
    let album_key = format!("local:album:{artist}:{album}");
    let artist_key = format!("local:artist:{artist}");

    Some(MusicTrack {
        id: format!("local:{id_hash}"),
        source: MusicSource::Local,
        source_id: id_hash,
        title,
        artist,
        artist_id: Some(artist_key),
        artist_slug: None,
        album,
        album_id: Some(album_key),
        track_number,
        disc_number,
        duration_ms,
        artwork_url,
        stream_url: None,
        local_path: Some(path.to_string_lossy().into_owned()),
        quality_badge: Some(quality_badge),
        sample_rate_hz,
        bit_depth,
        bitrate_kbps,
        replay_gain_db,
        genre,
        year,
        liked: false,
        downloaded: true,
        lyrics_offset_ms: 0,
        external_url: None,
        rsnra_track_id: None,
        rsnra_release_id: None,
        rsnra_artist_id: None,
    })
}

fn parse_gain_db(raw: &str) -> Option<f32> {
    raw.split_whitespace().next()?.parse::<f32>().ok()
}

fn format_quality_badge(
    ft: FileType,
    sr: Option<u32>,
    bits: Option<u16>,
    kbps: Option<u32>,
) -> String {
    let hi_res = sr.unwrap_or(0) > 48_000 || bits.unwrap_or(0) >= 24;
    match ft {
        FileType::Flac if hi_res => format!(
            "Hi-Res FLAC {}-bit/{}kHz",
            bits.unwrap_or(24),
            sr.unwrap_or(96_000) / 1000
        ),
        FileType::Flac => "Lossless FLAC".into(),
        FileType::Wav | FileType::Aiff => "Hi-Res PCM".into(),
        FileType::Mp4 if hi_res => "Hi-Res ALAC".into(),
        FileType::Mp4 => "ALAC / AAC".into(),
        FileType::Opus => "Opus".into(),
        FileType::Vorbis => "Ogg Vorbis".into(),
        _ => match kbps {
            Some(k) if k > 0 => format!("{k} kbps"),
            _ => "Local Audio".into(),
        },
    }
}

/// Groups local tracks into normalized albums & artists.
pub fn group_local_catalog(tracks: &[MusicTrack]) -> (Vec<MusicAlbum>, Vec<MusicArtist>) {
    let mut album_map: HashMap<String, MusicAlbum> = HashMap::new();
    let mut artist_map: HashMap<String, MusicArtist> = HashMap::new();
    for tr in tracks {
        let aid = tr
            .album_id
            .clone()
            .unwrap_or_else(|| format!("local:album:{}:{}", tr.artist, tr.album));
        album_map
            .entry(aid.clone())
            .and_modify(|alb| {
                if alb.artwork_url.is_none() && tr.artwork_url.is_some() {
                    alb.artwork_url = tr.artwork_url.clone();
                }
                alb.tracks.push(tr.clone());
            })
            .or_insert_with(|| MusicAlbum {
                id: aid,
                source: MusicSource::Local,
                source_id: tr.album.clone(),
                title: tr.album.clone(),
                artist: tr.artist.clone(),
                artist_slug: None,
                release_type: Some("album".into()),
                release_date: tr.year.map(|y| y.to_string()),
                artwork_url: tr.artwork_url.clone(),
                genres: tr.genre.iter().cloned().collect(),
                tracks: vec![tr.clone()],
                external_url: None,
            });
        let art_id = tr
            .artist_id
            .clone()
            .unwrap_or_else(|| format!("local:artist:{}", tr.artist));
        artist_map.entry(art_id.clone()).or_insert_with(|| MusicArtist {
            id: art_id,
            source: MusicSource::Local,
            source_id: tr.artist.clone(),
            name: tr.artist.clone(),
            slug: None,
            bio: None,
            avatar_url: tr.artwork_url.clone(),
            profile_url: None,
            merch_url: None,
            genres: tr.genre.iter().cloned().collect(),
            social_links: Vec::new(),
            concerts: Vec::new(),
        });
    }
    (album_map.into_values().collect(), artist_map.into_values().collect())
}

/// Keyless MusicBrainz + Cover Art Archive enrichment for albums missing embedded cover art.
pub async fn enrich_cover_art_musicbrainz(
    http: &Client,
    artist: &str,
    album: &str,
) -> Result<Option<String>> {
    #[derive(Deserialize)]
    struct MbResp {
        releases: Option<Vec<MbRelease>>,
    }
    #[derive(Deserialize)]
    struct MbRelease {
        id: String,
    }
    let query = format!("release:\"{album}\" AND artist:\"{artist}\"");
    let url = format!(
        "https://musicbrainz.org/ws/2/release/?query={}&fmt=json&limit=1",
        urlencoding::encode(&query)
    );
    let resp = http
        .get(&url)
        .header("User-Agent", "YuzuOS-Music/0.1 (https://kazumigx.dev)")
        .send()
        .await?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let parsed: MbResp = resp.json().await?;
    let Some(mbid) = parsed
        .releases
        .and_then(|mut r| r.drain(..).next())
        .map(|r| r.id)
    else {
        return Ok(None);
    };
    let caa = format!("https://coverartarchive.org/release/{mbid}/front-500");
    let head = http.head(&caa).send().await?;
    if head.status().is_success() || head.status().is_redirection() {
        return Ok(Some(caa));
    }
    Ok(None)
}
