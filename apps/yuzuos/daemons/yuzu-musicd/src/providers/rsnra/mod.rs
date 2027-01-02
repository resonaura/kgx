// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! First-class default `rsnra.link` connector: auth (`auth.rsnra.com` OAuth +
//! `POST /v1/auth/oauth/exchange`), adaptive My Wave (`POST /v1/wave/next`), library sync, and
//! playback reporting (`POST /v1/playback/events`).

mod catalog;
mod types;

use std::collections::HashSet;
use std::sync::RwLock;

use anyhow::{Context, Result, anyhow};
use reqwest::Client;
use serde::Deserialize;

use crate::models::{MusicPlaylist, MusicSource, MusicTrack};
pub use types::RsnraUserProfile;
use types::{PlaylistApi, ProjectedTrackApi};

pub const DEFAULT_RSNRA_API_BASE: &str = "https://api.rsnra.link/v1";
pub const DEFAULT_RSNRA_WEB_BASE: &str = "https://rsnra.link";
pub const DEFAULT_RSNRA_AUTH_BASE: &str = "https://auth.rsnra.com";
pub const DEFAULT_RSNRA_AUTH_API_BASE: &str = "https://auth-api.rsnra.com/v1";
pub const RSNRA_CALLBACK_URI: &str = "https://rsnra.link/auth/callback";
pub const RSNRA_OAUTH_CLIENT_ID: &str = "rsnra-link";

#[derive(Clone, Debug, Default)]
pub(crate) struct AuthState {
    pub token: Option<String>,
    pub profile: Option<RsnraUserProfile>,
    pub saved_ids: HashSet<i64>,
}

pub struct RsnraProvider {
    pub(crate) http: Client,
    pub(crate) api_base: String,
    pub(crate) web_base: String,
    pub(crate) auth_base: String,
    pub(crate) auth_api_base: String,
    pub(crate) session_id: String,
    pub(crate) auth: RwLock<AuthState>,
}

impl RsnraProvider {
    pub fn new(http: Client, session_id: String, saved_token: Option<String>) -> Self {
        let env_or = |key: &str, fallback: &str| {
            std::env::var(key)
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| fallback.into())
                .trim_end_matches('/')
                .to_owned()
        };
        Self {
            http,
            api_base: env_or("RSNRA_API_URL", DEFAULT_RSNRA_API_BASE),
            web_base: env_or("RSNRA_WEB_URL", DEFAULT_RSNRA_WEB_BASE),
            auth_base: env_or("RSNRA_AUTH_URL", DEFAULT_RSNRA_AUTH_BASE),
            auth_api_base: env_or("RSNRA_AUTH_API_URL", DEFAULT_RSNRA_AUTH_API_BASE),
            session_id,
            auth: RwLock::new(AuthState {
                token: saved_token,
                profile: None,
                saved_ids: HashSet::new(),
            }),
        }
    }

    pub fn api_base(&self) -> &str {
        &self.api_base
    }

    pub fn resolve_asset_url(&self, raw: Option<&str>) -> Option<String> {
        let url = raw?.trim();
        if url.is_empty() {
            return None;
        }
        if url.starts_with("http://") || url.starts_with("https://") || url.starts_with("data:") {
            return Some(url.to_owned());
        }
        let origin = self
            .api_base
            .strip_suffix("/v1")
            .or_else(|| self.api_base.strip_suffix("/api/v1"))
            .unwrap_or(&self.api_base);
        let clean = if url.starts_with('/') {
            url.to_owned()
        } else {
            format!("/{url}")
        };
        Some(format!("{origin}{clean}"))
    }

    pub fn authorize_url(&self, redirect_uri: &str, state: &str) -> String {
        format!(
            "{}/oauth/authorize?client_id={}&redirect_uri={}&state={}&response_type=code",
            self.auth_base,
            urlencoding::encode(RSNRA_OAUTH_CLIENT_ID),
            urlencoding::encode(redirect_uri),
            urlencoding::encode(state),
        )
    }

    pub async fn login_with_password(
        &self,
        email: &str,
        password: &str,
    ) -> Result<(String, RsnraUserProfile)> {
        let clean_email = email.trim();
        if clean_email.is_empty() || password.is_empty() {
            return Err(anyhow!("Enter your email and password."));
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct LoginResp {
            access_token: String,
        }
        #[derive(Deserialize)]
        struct AuthzResp {
            code: String,
        }
        let login_res = self
            .http
            .post(format!("{}/auth/login", self.auth_api_base))
            .json(&serde_json::json!({ "email": clean_email, "password": password }))
            .send()
            .await
            .context("connecting to auth-api.rsnra.com")?;
        if !login_res.status().is_success() {
            return Err(anyhow!("Invalid email or password."));
        }
        let login_data: LoginResp = login_res.json().await?;
        let authz_res = self
            .http
            .post(format!("{}/oauth/authorize", self.auth_api_base))
            .bearer_auth(&login_data.access_token)
            .json(&serde_json::json!({
                "clientId": RSNRA_OAUTH_CLIENT_ID,
                "redirectUri": RSNRA_CALLBACK_URI,
            }))
            .send()
            .await
            .context("authorizing rsnra.link session")?;
        if !authz_res.status().is_success() {
            return Err(anyhow!("Could not authorize rsnra.link account."));
        }
        let authz: AuthzResp = authz_res.json().await?;
        self.exchange_oauth_code(&authz.code, RSNRA_CALLBACK_URI).await
    }

    pub async fn exchange_oauth_code(
        &self,
        code: &str,
        redirect_uri: &str,
    ) -> Result<(String, RsnraUserProfile)> {
        #[derive(Deserialize)]
        struct Resp {
            ok: bool,
            data: ExchangeData,
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct ExchangeData {
            access_token: String,
            user: RsnraUserProfile,
        }
        let resp: Resp = self
            .http
            .post(format!("{}/auth/oauth/exchange", self.api_base))
            .json(&serde_json::json!({ "code": code, "redirectUri": redirect_uri }))
            .send()
            .await
            .context("POST /v1/auth/oauth/exchange")?
            .error_for_status()?
            .json()
            .await?;
        if !resp.ok {
            return Err(anyhow!("rsnra.link OAuth exchange rejected"));
        }
        {
            let mut st = self.auth.write().unwrap();
            st.token = Some(resp.data.access_token.clone());
            st.profile = Some(resp.data.user.clone());
        }
        let _ = self.refresh_account().await;
        Ok((resp.data.access_token, resp.data.user))
    }

    pub async fn refresh_account(&self) -> Result<Option<RsnraUserProfile>> {
        let Some(tok) = self.auth.read().unwrap().token.clone() else {
            return Ok(None);
        };
        #[derive(Deserialize)]
        struct MeResp {
            ok: bool,
            data: RsnraUserProfile,
        }
        #[derive(Deserialize)]
        struct LibResp {
            ok: bool,
            data: Vec<i64>,
        }
        let me_res = self
            .http
            .get(format!("{}/users/me", self.api_base))
            .bearer_auth(&tok)
            .send()
            .await?;
        if !me_res.status().is_success() {
            return Ok(None);
        }
        let me: MeResp = me_res.json().await?;
        let mut saved = HashSet::new();
        if let Ok(lib_res) = self
            .http
            .get(format!("{}/users/library", self.api_base))
            .bearer_auth(&tok)
            .send()
            .await
            && lib_res.status().is_success()
            && let Ok(parsed) = lib_res.json::<LibResp>().await
            && parsed.ok
        {
            saved = parsed.data.into_iter().collect();
        }
        if me.ok {
            let mut st = self.auth.write().unwrap();
            st.profile = Some(me.data.clone());
            st.saved_ids = saved;
            return Ok(Some(me.data));
        }
        Ok(None)
    }

    pub fn sign_out(&self) {
        let mut st = self.auth.write().unwrap();
        st.token = None;
        st.profile = None;
        st.saved_ids.clear();
    }

    pub async fn toggle_library(&self, track_id: i64) -> Result<bool> {
        let tok = self
            .auth
            .read()
            .unwrap()
            .token
            .clone()
            .ok_or_else(|| anyhow!("sign in to rsnra.link to sync saved tracks"))?;
        #[derive(Deserialize)]
        struct Resp {
            data: SavedFlag,
        }
        #[derive(Deserialize)]
        struct SavedFlag {
            saved: bool,
        }
        let resp: Resp = self
            .http
            .post(format!("{}/users/library/{track_id}", self.api_base))
            .bearer_auth(&tok)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let mut st = self.auth.write().unwrap();
        if resp.data.saved {
            st.saved_ids.insert(track_id);
        } else {
            st.saved_ids.remove(&track_id);
        }
        Ok(resp.data.saved)
    }

    pub async fn wave_next(
        &self,
        last_track_id: Option<i64>,
        last_outcome: Option<&str>,
    ) -> Result<Option<MusicTrack>> {
        #[derive(Deserialize)]
        struct Resp {
            data: Option<ProjectedTrackApi>,
        }
        let mut body = serde_json::json!({ "sessionId": self.session_id });
        if let Some(id) = last_track_id {
            body["lastTrackId"] = serde_json::json!(id);
        }
        if let Some(out) = last_outcome {
            body["lastOutcome"] = serde_json::json!(out);
        }
        let resp: Resp = self
            .http
            .post(format!("{}/wave/next", self.api_base))
            .json(&body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let saved = self.auth.read().unwrap().saved_ids.clone();
        Ok(resp.data.map(|t| self.map_projected_track(t, &saved)))
    }

    pub async fn report_listen(&self, track: &MusicTrack, listened_ms: u64, total_ms: u64) {
        let Some(track_id) = track.rsnra_track_id else {
            return;
        };
        let _ = self
            .http
            .post(format!("{}/releases/tracks/{track_id}/click", self.api_base))
            .send()
            .await;
        if let (Some(release_id), Some(artist_id)) = (track.rsnra_release_id, track.rsnra_artist_id)
        {
            let _ = self
                .http
                .post(format!("{}/playback/events", self.api_base))
                .json(&serde_json::json!({
                    "sessionId": self.session_id,
                    "trackId": track_id,
                    "releaseId": release_id,
                    "artistId": artist_id,
                    "listenedMs": listened_ms,
                    "totalMs": total_ms,
                    "skipEvents": [],
                    "source": "yuzuos-music",
                }))
                .send()
                .await;
        }
    }

    pub(crate) async fn fetch_user_playlists(&self) -> Vec<MusicPlaylist> {
        let Some(tok) = self.auth.read().unwrap().token.clone() else {
            return Vec::new();
        };
        #[derive(Deserialize)]
        struct Resp {
            data: Vec<PlaylistApi>,
        }
        let Ok(res) = self
            .http
            .get(format!("{}/playlists/mine", self.api_base))
            .bearer_auth(&tok)
            .send()
            .await
        else {
            return Vec::new();
        };
        let Ok(parsed) = res.json::<Resp>().await else {
            return Vec::new();
        };
        parsed
            .data
            .into_iter()
            .map(|p| {
                let raw_cover = p.cover_url.or_else(|| p.preview_cover_urls.into_iter().next());
                MusicPlaylist {
                    id: format!("rsnra:pl:{}", p.id),
                    source: MusicSource::Rsnra,
                    name: p.title,
                    description: p.description,
                    artwork_url: self.resolve_asset_url(raw_cover.as_deref()),
                    tracks: Vec::new(),
                    track_count: p.track_count,
                    editable: true,
                }
            })
            .collect()
    }
}
