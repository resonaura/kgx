// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Wire DTOs and helper mappers for the `rsnra.link` NestJS v1 API.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RsnraUserProfile {
    pub id: i64,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub handle: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArtistApi {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub bio: Option<String>,
    pub avatar_url: Option<String>,
    pub website_url: Option<String>,
    pub social_links: Option<String>,
    pub genres: Option<String>,
    pub is_public: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArtistDetailApi {
    #[serde(flatten)]
    pub artist: ArtistApi,
    pub releases: ReleasesGroupedApi,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReleasesGroupedApi {
    #[serde(default)]
    pub singles: Vec<ReleaseApi>,
    #[serde(default)]
    pub eps: Vec<ReleaseApi>,
    #[serde(default)]
    pub albums: Vec<ReleaseApi>,
    #[serde(default)]
    pub featuring: Vec<ReleaseApi>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReleaseApi {
    pub id: i64,
    pub artist_id: Option<i64>,
    pub artist_slug: Option<String>,
    pub artist_name: Option<String>,
    pub title: String,
    pub slug: Option<String>,
    pub r#type: String,
    pub release_date: String,
    pub cover_url: Option<String>,
    pub custom_cover_url: Option<String>,
    pub audio_url: Option<String>,
    pub tracks: Option<Vec<TrackApi>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrackApi {
    pub id: i64,
    pub title: String,
    pub number: u32,
    pub audio_url: Option<String>,
    pub lyrics_offset_ms: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectedTrackApi {
    pub id: i64,
    pub release_id: i64,
    pub release_title: String,
    pub release_slug: Option<String>,
    pub artist_id: i64,
    pub artist_name: String,
    pub artist_slug: String,
    pub title: String,
    pub number: u32,
    pub audio_url: Option<String>,
    pub cover_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConcertApi {
    pub id: i64,
    pub title: String,
    pub venue_name: String,
    pub city: String,
    pub country: Option<String>,
    pub starts_at: String,
    pub ticket_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlaylistApi {
    pub id: i64,
    pub title: String,
    pub description: Option<String>,
    pub cover_url: Option<String>,
    pub track_count: usize,
    #[serde(default)]
    pub preview_cover_urls: Vec<String>,
}

pub(crate) fn quality_from_url(url: Option<&str>) -> String {
    let lower = url.unwrap_or("").to_ascii_lowercase();
    if lower.ends_with(".flac") {
        "Lossless FLAC".into()
    } else if lower.ends_with(".wav") || lower.ends_with(".aiff") {
        "Hi-Res PCM".into()
    } else if lower.ends_with(".m4a") || lower.ends_with(".alac") {
        "ALAC / AAC".into()
    } else if lower.ends_with(".opus") || lower.ends_with(".ogg") {
        "Opus".into()
    } else {
        "320 kbps".into()
    }
}
