// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Live Flathub API v2 (`https://flathub.org/api/v2/*`) and GNOME ODRS reviews client.

use std::time::Duration;

use anyhow::Result;
use serde::Deserialize;

use crate::model::{
    CompatibilityTier, PackageSource, RatingSummary, ReleaseNote, StoreAppSummary, StoreReview,
};

const FLATHUB_API_V2: &str = "https://flathub.org/api/v2";
const ODRS_API: &str = "https://odrs.gnome.org/1.0/reviews/api";

pub struct FlathubClient {
    http: reqwest::Client,
}

#[derive(Deserialize)]
struct SearchResponse {
    #[serde(default)]
    hits: Vec<SearchHit>,
}

#[derive(Deserialize)]
struct SearchHit {
    app_id: String,
    name: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    developer_name: Option<String>,
    #[serde(default)]
    verification_verified: bool,
    #[serde(default)]
    categories: Vec<String>,
}

#[derive(Deserialize)]
struct AppstreamResponse {
    id: String,
    name: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    developer_name: Option<String>,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    project_license: Option<String>,
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    screenshots: Vec<ScreenshotEntry>,
    #[serde(default)]
    releases: Vec<AppstreamRelease>,
    #[serde(default)]
    urls: Option<AppstreamUrls>,
}

#[derive(Deserialize)]
struct AppstreamUrls {
    homepage: Option<String>,
}

#[derive(Deserialize)]
struct ScreenshotEntry {
    #[serde(default)]
    sizes: Vec<ScreenshotSize>,
}

#[derive(Deserialize)]
struct ScreenshotSize {
    src: String,
}

#[derive(Deserialize)]
struct AppstreamRelease {
    version: String,
    #[serde(default)]
    timestamp: Option<String>,
    #[serde(default)]
    description: Option<String>,
}

#[derive(Deserialize)]
struct VerificationStatus {
    #[serde(default)]
    verified: bool,
}

#[derive(Deserialize)]
struct OdrsReviewRaw {
    #[serde(default)]
    review_id: i64,
    #[serde(default)]
    user_display: Option<String>,
    #[serde(default)]
    rating: u8,
    #[serde(default)]
    summary: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    date_created: Option<i64>,
    #[serde(default)]
    version: Option<String>,
}

impl FlathubClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent("YuzuOS-AppStore/0.1")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { http }
    }

    pub async fn search(&self, query: &str, limit: usize) -> Result<Vec<StoreAppSummary>> {
        let url = format!("{FLATHUB_API_V2}/search");
        let resp: SearchResponse = self
            .http
            .post(&url)
            .json(&serde_json::json!({
                "query": query,
                "hits_per_page": limit.clamp(1, 50),
                "page": 1
            }))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        Ok(resp.hits.into_iter().map(hit_to_summary).collect())
    }

    pub async fn collection(&self, name: &str, limit: usize) -> Result<Vec<StoreAppSummary>> {
        let url = format!(
            "{FLATHUB_API_V2}/collection/{name}?per_page={}&page=1",
            limit.clamp(1, 40)
        );
        let resp: SearchResponse = self
            .http
            .get(&url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        Ok(resp.hits.into_iter().map(hit_to_summary).collect())
    }

    pub async fn appstream(&self, app_id: &str) -> Result<StoreAppSummary> {
        let url = format!("{FLATHUB_API_V2}/appstream/{app_id}");
        let raw: AppstreamResponse = self
            .http
            .get(&url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        let verified = self
            .http
            .get(format!("{FLATHUB_API_V2}/verification/{app_id}/status"))
            .send()
            .await
            .ok()
            .and_then(|r| if r.status().is_success() { Some(r) } else { None });
        let is_verified = match verified {
            Some(r) => r
                .json::<VerificationStatus>()
                .await
                .map(|v| v.verified)
                .unwrap_or(false),
            None => false,
        };

        let screenshots: Vec<String> = raw
            .screenshots
            .into_iter()
            .filter_map(|s| s.sizes.into_iter().last().map(|sz| sz.src))
            .collect();

        let releases: Vec<ReleaseNote> = raw
            .releases
            .into_iter()
            .take(8)
            .map(|r| ReleaseNote {
                version: r.version,
                date: r.timestamp.unwrap_or_default(),
                notes: strip_html(&r.description.unwrap_or_default()),
            })
            .collect();

        let version = releases
            .first()
            .map(|r| r.version.clone())
            .unwrap_or_else(|| "Latest".into());

        let section = section_from_categories(&raw.categories);

        Ok(StoreAppSummary {
            id: raw.id.clone(),
            name: raw.name,
            subtitle: raw.summary,
            publisher: raw.developer_name.unwrap_or_else(|| "Flathub Publisher".into()),
            verified: is_verified,
            icon_url: raw.icon,
            composited_icon_path: None,
            categories: raw.categories,
            section: section.to_owned(),
            source: PackageSource::Flatpak,
            available_sources: vec![PackageSource::Auto, PackageSource::Flatpak],
            compatibility: CompatibilityTier::NativeLinux,
            version,
            size_bytes: 0,
            rating: 0.0,
            review_count: 0,
            installed: false,
            update_available: None,
            permissions: vec!["files-and-folders".into(), "local-network".into()],
            flatpak_id: Some(raw.id),
            native_pkg: None,
            recipe_id: None,
            nix_attr: None,
            license: raw.project_license.unwrap_or_else(|| "Open Source".into()),
            homepage: raw.urls.and_then(|u| u.homepage),
            screenshots,
            description: strip_html(&raw.description),
            releases,
            bundle_path: None,
        })
    }

    pub async fn fetch_odrs_reviews(&self, app_id: &str) -> Result<Vec<StoreReview>> {
        let url = format!("{ODRS_API}/app/{app_id}");
        let raw: Vec<OdrsReviewRaw> = self
            .http
            .get(&url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        Ok(raw
            .into_iter()
            .take(30)
            .map(|r| {
                // GNOME ODRS stores ratings on a 0..100 scale.
                let stars = ((r.rating as f32 / 20.0).round() as u8).clamp(1, 5);
                let date = r
                    .date_created
                    .and_then(|ts| chrono::DateTime::from_timestamp(ts, 0))
                    .map(|dt| dt.format("%Y-%m-%d").to_string())
                    .unwrap_or_default();
                StoreReview {
                    id: format!("odrs-{}", r.review_id),
                    app_id: app_id.to_owned(),
                    author: r.user_display.unwrap_or_else(|| "GNOME User".into()),
                    rating: stars,
                    summary: r.summary.unwrap_or_default(),
                    description: r.description.unwrap_or_default(),
                    date,
                    source: "GNOME ODRS".to_owned(),
                    version: r.version.unwrap_or_default(),
                }
            })
            .collect())
    }
}

pub fn summarize_ratings(reviews: &[StoreReview]) -> RatingSummary {
    let mut stars = [0u32; 5];
    let mut sum = 0u32;
    for r in reviews {
        let idx = r.rating.clamp(1, 5) as usize - 1;
        stars[idx] += 1;
        sum += r.rating.clamp(1, 5) as u32;
    }
    let total = reviews.len() as u32;
    let average = if total == 0 {
        0.0
    } else {
        (sum as f32 / total as f32 * 10.0).round() / 10.0
    };
    RatingSummary {
        average,
        total,
        stars,
    }
}

fn hit_to_summary(hit: SearchHit) -> StoreAppSummary {
    let section = section_from_categories(&hit.categories);
    StoreAppSummary {
        id: hit.app_id.clone(),
        name: hit.name,
        subtitle: hit.summary,
        publisher: hit
            .developer_name
            .unwrap_or_else(|| "Flathub Publisher".into()),
        verified: hit.verification_verified,
        icon_url: hit.icon,
        composited_icon_path: None,
        categories: hit.categories,
        section: section.to_owned(),
        source: PackageSource::Flatpak,
        available_sources: vec![PackageSource::Auto, PackageSource::Flatpak],
        compatibility: CompatibilityTier::NativeLinux,
        version: "Latest".into(),
        size_bytes: 0,
        rating: 0.0,
        review_count: 0,
        installed: false,
        update_available: None,
        permissions: vec!["files-and-folders".into()],
        flatpak_id: Some(hit.app_id),
        native_pkg: None,
        recipe_id: None,
        nix_attr: None,
        license: "Open Source".into(),
        homepage: None,
        screenshots: Vec::new(),
        description: String::new(),
        releases: Vec::new(),
        bundle_path: None,
    }
}

fn section_from_categories(categories: &[String]) -> &'static str {
    for cat in categories {
        match cat.to_ascii_lowercase().as_str() {
            "graphics" | "audiovideo" | "audio" | "video" | "photography" => return "create",
            "game" | "games" => return "play",
            "development" | "ide" => return "develop",
            "office" | "productivity" | "network" => return "work",
            _ => {}
        }
    }
    "discover"
}

fn strip_html(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut inside = false;
    for ch in raw.chars() {
        match ch {
            '<' => inside = true,
            '>' => inside = false,
            _ if !inside => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}
