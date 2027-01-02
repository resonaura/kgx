// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Movie,
    Series,
}

impl MediaKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            MediaKind::Movie => "movie",
            MediaKind::Series => "series",
        }
    }

    pub fn parse(raw: &str) -> Self {
        if raw.eq_ignore_ascii_case("series") || raw.eq_ignore_ascii_case("tv") {
            MediaKind::Series
        } else {
            MediaKind::Movie
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrack {
    pub id: String,
    pub label: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dub: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channels: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codec: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stream_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    pub id: String,
    pub label: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamSource {
    pub id: String,
    pub label: String,
    pub provider: String, // "local" | "jellyfin" | "lampa" | "direct"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server: Option<String>,
    pub quality: String,
    #[serde(default)]
    pub hdr: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mime: Option<String>,
    #[serde(default)]
    pub audio_tracks: Vec<AudioTrack>,
    #[serde(default)]
    pub subtitle_tracks: Vec<SubtitleTrack>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeItem {
    pub id: String,
    pub season: u32,
    pub episode: u32,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overview: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub released: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime_min: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress_ratio: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonSummary {
    pub season: u32,
    pub title: String,
    pub episodes: Vec<EpisodeItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchProgress {
    pub imdb_id: String,
    pub season: u32,
    pub episode: u32,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub completion_ratio: f64,
    pub last_source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_audio_lang: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_subtitle_lang: Option<String>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub imdb_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tmdb_id: Option<u64>,
    pub kind: MediaKind,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub localized_title: Option<String>,
    pub year: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime_min: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rating: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rotten_tomatoes: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rotten_tomatoes_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metacritic: Option<u32>,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub directors: Vec<String>,
    #[serde(default)]
    pub cast: Vec<String>,
    #[serde(default = "default_lang")]
    pub language: String,
    #[serde(default)]
    pub synopsis: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub poster: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backdrop: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trailer_url: Option<String>,
    #[serde(default)]
    pub available_providers: Vec<String>,
    #[serde(default)]
    pub is_4k: bool,
    #[serde(default)]
    pub in_watchlist: bool,
    #[serde(default)]
    pub seasons: Vec<SeasonSummary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub match_score: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub match_reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<WatchProgress>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jellyfin_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local_path: Option<String>,
}

fn default_lang() -> String {
    "en".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommenderSignal {
    pub imdb_id: String,
    pub event_type: String,
    pub value: f64,
    pub hour_of_day: u32,
    pub is_weekend: bool,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedRow {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub items: Vec<MediaItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JellyfinConfig {
    pub server_url: String,
    pub user_id: String,
    pub user_name: String,
    pub access_token: String,
    pub device_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CubConfig {
    #[serde(default)]
    pub fixed_mirror: bool,
    pub base_url: String,
    pub email: String,
    pub token: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LampaPluginEntry {
    pub url: String,
    pub name: String,
    pub enabled: bool,
    pub source: String, // "cub" | "manual"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountsState {
    pub jellyfin_connected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jellyfin_server: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jellyfin_user: Option<String>,
    pub cub_connected: bool,
    pub cub_mirror: Option<String>,
    pub cub_fixed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cub_email: Option<String>,
    pub lampa_plugins: Vec<LampaPluginEntry>,
    pub local_folders: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub active: bool,
    pub playing: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub rate: f64,
    pub volume: f64,
    pub muted: bool,
    pub hwdec: String,
}
