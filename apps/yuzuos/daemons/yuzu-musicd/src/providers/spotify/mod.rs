// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! 2-Tier Legal Spotify Bridge inside `yuzu-musicd`:
//! - Tier 1: Embedded `librespot` (`librespot-core`, `librespot-playback`, `librespot-connect`,
//!   `librespot-metadata`, `librespot-oauth`, `librespot-discovery`) for ZeroConf Spotify Connect
//!   ("YuzuOS Music"), encrypted credentials, native 320 kbps playback, and `spclient` metadata.
//! - Tier 2: Optional Power-User BYO Client ID via strict OAuth 2.0 PKCE (`127.0.0.1` callback).

mod pkce;
mod playback;

use std::sync::{Arc, RwLock};

use anyhow::{Result, anyhow};
use reqwest::Client;
use serde::{Deserialize, Serialize};
#[cfg(feature = "spotify-librespot")]
use sha2::{Digest, Sha256};

#[cfg(feature = "spotify-librespot")]
use crate::models::MusicTrack;
use crate::models::{CatalogBundle, MusicSource, ProviderStatus};
pub use pkce::PkceAuthSession;
use pkce::{
    SPOTIFY_PUBLIC_BIND_ADDR, await_loopback_callback, create_pkce_session,
    create_public_login_session, exchange_pkce_token, web_api_search,
};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatusSnapshot {
    pub connected: bool,
    pub zeroconf_active: bool,
    pub device_name: String,
    pub username: Option<String>,
    pub has_byo_client_id: bool,
    pub byo_authenticated: bool,
    pub detail: String,
}

#[derive(Default)]
struct SpotifyInner {
    username: Option<String>,
    credentials_json: Option<String>,
    zeroconf_active: bool,
    byo_client_id: Option<String>,
    byo_access_token: Option<String>,
    byo_refresh_token: Option<String>,
    pending_pkce: Option<PkceAuthSession>,
    #[cfg(feature = "spotify-librespot")]
    session: Option<librespot_core::Session>,
    #[cfg(feature = "spotify-librespot")]
    playback: Option<Arc<playback::SpotifyPlayback>>,
}

pub struct SpotifyBridge {
    http: Client,
    device_name: String,
    inner: Arc<RwLock<SpotifyInner>>,
}

impl SpotifyBridge {
    pub fn new(
        http: Client,
        saved_creds_json: Option<String>,
        byo_client_id: Option<String>,
        byo_token: Option<String>,
    ) -> Self {
        let username = saved_creds_json
            .as_deref()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
            .and_then(|v| {
                v.get("username")
                    .and_then(|u| u.as_str())
                    .map(ToOwned::to_owned)
            });
        Self {
            http,
            device_name: "YuzuOS Music".into(),
            inner: Arc::new(RwLock::new(SpotifyInner {
                username,
                credentials_json: saved_creds_json,
                zeroconf_active: false,
                byo_client_id,
                byo_access_token: byo_token,
                byo_refresh_token: None,
                pending_pkce: None,
                #[cfg(feature = "spotify-librespot")]
                session: None,
                #[cfg(feature = "spotify-librespot")]
                playback: None,
            })),
        }
    }

    pub fn provider_status(&self) -> ProviderStatus {
        let st = self.status_snapshot();
        ProviderStatus {
            source: MusicSource::Spotify,
            name: "Spotify".into(),
            connected: st.connected || st.byo_authenticated,
            default_pinned: false,
            account_label: st.username,
            detail: Some(st.detail),
        }
    }

    pub fn status_snapshot(&self) -> SpotifyStatusSnapshot {
        let guard = self.inner.read().unwrap();
        let connected = guard.credentials_json.is_some();
        let detail = if connected {
            format!(
                "Signed in as {} · 320 kbps",
                guard.username.as_deref().unwrap_or("Spotify Premium")
            )
        } else if guard.zeroconf_active {
            format!(
                "Open Spotify on your phone → Devices → “{}”",
                self.device_name
            )
        } else if guard.byo_access_token.is_some() {
            "Signed in to Spotify".into()
        } else {
            "Sign in with Spotify or connect from your phone".into()
        };
        SpotifyStatusSnapshot {
            connected,
            zeroconf_active: guard.zeroconf_active,
            device_name: self.device_name.clone(),
            username: guard.username.clone(),
            has_byo_client_id: guard.byo_client_id.is_some(),
            byo_authenticated: guard.byo_access_token.is_some(),
            detail,
        }
    }

    #[cfg(feature = "spotify-librespot")]
    pub fn start_zeroconf_discovery(
        &self,
        on_credentials: impl Fn(String) + Send + Sync + 'static,
    ) -> Result<String> {
        use futures::StreamExt as _;
        use librespot_core::config::DeviceType;
        use librespot_discovery::Discovery;

        let device_id = hex::encode(Sha256::digest(self.device_name.as_bytes()));
        let mut discovery = Discovery::builder(
            device_id,
            librespot_core::SessionConfig::default().client_id,
        )
        .name(self.device_name.clone())
        .device_type(DeviceType::Computer)
        .launch()
        .map_err(|e| anyhow!("launching Spotify ZeroConf discovery: {e}"))?;

        self.inner.write().unwrap().zeroconf_active = true;
        let inner = Arc::clone(&self.inner);
        tokio::spawn(async move {
            while let Some(creds) = discovery.next().await {
                if let Ok(serialized) = serde_json::to_string(&creds) {
                    {
                        let mut g = inner.write().unwrap();
                        g.username = creds.username.clone();
                        g.credentials_json = Some(serialized.clone());
                        g.zeroconf_active = false;
                    }
                    on_credentials(serialized);
                    break;
                }
            }
        });
        Ok(format!(
            "Open Spotify on your phone, tap the Devices icon, and pick “{}”.",
            self.device_name
        ))
    }

    /// 1-click user-friendly Spotify sign-in: opens Spotify's official login page (email/password,
    /// Apple/Google) with an automatic local callback on `127.0.0.1:8898/login` — zero Developer
    /// Account, zero copy-pasting codes.
    pub async fn start_one_click_login(
        &self,
        on_credentials: impl Fn(String) + Send + Sync + 'static,
    ) -> Result<String> {
        let session = create_public_login_session();
        let auth_url = session.authorize_url.clone();
        let listener = tokio::net::TcpListener::bind(SPOTIFY_PUBLIC_BIND_ADDR)
            .await
            .map_err(|e| anyhow!("Spotify sign-in listener already busy ({e})"))?;
        let http = self.http.clone();
        let inner = Arc::clone(&self.inner);
        let device_name = self.device_name.clone();
        tokio::spawn(async move {
            let Ok(code) = await_loopback_callback(listener, &session.state).await else {
                return;
            };
            let Ok((access_token, _refresh)) = exchange_pkce_token(&http, &session, &code).await
            else {
                return;
            };
            #[cfg(feature = "spotify-librespot")]
            {
                use librespot_core::authentication::Credentials;
                use librespot_core::config::SessionConfig;
                use librespot_core::session::Session;
                let creds = Credentials::with_access_token(access_token);
                let sp_session = Session::new(SessionConfig::default(), None);
                if sp_session.connect(creds.clone(), true).await.is_ok() {
                    let username = sp_session.username();
                    let pb = playback::SpotifyPlayback::start(
                        device_name,
                        sp_session.clone(),
                        creds.clone(),
                    )
                    .await
                    .ok()
                    .map(Arc::new);
                    if let Ok(serialized) = serde_json::to_string(&creds) {
                        {
                            let mut g = inner.write().unwrap();
                            g.username = Some(username);
                            g.credentials_json = Some(serialized.clone());
                            g.zeroconf_active = false;
                            g.session = Some(sp_session);
                            g.playback = pb;
                        }
                        on_credentials(serialized);
                    }
                }
            }
            #[cfg(not(feature = "spotify-librespot"))]
            {
                let _ = (access_token, inner, device_name, on_credentials);
            }
        });
        Ok(auth_url)
    }

    #[cfg(not(feature = "spotify-librespot"))]
    pub fn start_zeroconf_discovery(
        &self,
        _on_credentials: impl Fn(String) + Send + Sync + 'static,
    ) -> Result<String> {
        Err(anyhow!("built without spotify-librespot feature"))
    }

    #[cfg(feature = "spotify-librespot")]
    pub async fn connect_librespot(&self) -> Result<()> {
        use librespot_core::authentication::Credentials;
        use librespot_core::config::SessionConfig;
        use librespot_core::session::Session;

        let creds_json = self
            .inner
            .read()
            .unwrap()
            .credentials_json
            .clone()
            .ok_or_else(|| {
                anyhow!("no Spotify credentials stored — use Spotify Connect or OAuth")
            })?;
        let creds: Credentials = serde_json::from_str(&creds_json)?;
        let session = Session::new(SessionConfig::default(), None);
        session
            .connect(creds.clone(), true)
            .await
            .map_err(|e| anyhow!("librespot session connect failed: {e}"))?;
        let username = session.username();
        let pb = playback::SpotifyPlayback::start(
            self.device_name.clone(),
            session.clone(),
            creds,
        )
        .await
        .ok()
        .map(Arc::new);
        let mut g = self.inner.write().unwrap();
        g.username = Some(username);
        g.session = Some(session);
        g.playback = pb;
        Ok(())
    }

    pub async fn play_spotify_track(&self, spotify_id: &str, position_ms: u32) -> Result<()> {
        #[cfg(feature = "spotify-librespot")]
        {
            let needs_connect = self.inner.read().unwrap().playback.is_none();
            if needs_connect {
                self.connect_librespot().await?;
            }
            let pb = self
                .inner
                .read()
                .unwrap()
                .playback
                .clone()
                .ok_or_else(|| anyhow!("librespot playback engine unavailable"))?;
            pb.load_track(spotify_id, true, position_ms)?;
            Ok(())
        }
        #[cfg(not(feature = "spotify-librespot"))]
        {
            let _ = (spotify_id, position_ms);
            Err(anyhow!("built without spotify-librespot feature"))
        }
    }

    pub fn preload_spotify_track(&self, spotify_id: &str) {
        #[cfg(feature = "spotify-librespot")]
        if let Some(pb) = self.inner.read().unwrap().playback.clone() {
            let _ = pb.preload_track(spotify_id);
        }
        #[cfg(not(feature = "spotify-librespot"))]
        let _ = spotify_id;
    }

    pub fn set_playback_playing(&self, playing: bool) {
        #[cfg(feature = "spotify-librespot")]
        if let Some(pb) = self.inner.read().unwrap().playback.clone() {
            if playing {
                pb.play();
            } else {
                pb.pause();
            }
        }
        #[cfg(not(feature = "spotify-librespot"))]
        let _ = playing;
    }

    pub fn seek_playback(&self, position_ms: u32) {
        #[cfg(feature = "spotify-librespot")]
        if let Some(pb) = self.inner.read().unwrap().playback.clone() {
            pb.seek(position_ms);
        }
        #[cfg(not(feature = "spotify-librespot"))]
        let _ = position_ms;
    }

    pub fn set_playback_volume(&self, vol: f32) {
        #[cfg(feature = "spotify-librespot")]
        if let Some(pb) = self.inner.read().unwrap().playback.clone() {
            pb.set_volume(vol);
        }
        #[cfg(not(feature = "spotify-librespot"))]
        let _ = vol;
    }

    pub fn stop_playback(&self) {
        #[cfg(feature = "spotify-librespot")]
        if let Some(pb) = self.inner.read().unwrap().playback.clone() {
            pb.stop();
        }
    }

    #[cfg(not(feature = "spotify-librespot"))]
    pub async fn connect_librespot(&self) -> Result<()> {
        Err(anyhow!("built without spotify-librespot feature"))
    }

    #[cfg(feature = "spotify-librespot")]
    #[allow(dead_code)]
    pub async fn fetch_track_spclient(&self, spotify_id: &str) -> Result<MusicTrack> {
        use librespot_core::spotify_uri::SpotifyUri;
        use librespot_metadata::{Metadata, Track};

        let session = self
            .inner
            .read()
            .unwrap()
            .session
            .clone()
            .ok_or_else(|| anyhow!("librespot session not connected"))?;
        let clean = spotify_id
            .strip_prefix("spotify:track:")
            .unwrap_or(spotify_id);
        let uri = SpotifyUri::from_uri(&format!("spotify:track:{clean}"))
            .map_err(|_| anyhow!("invalid Spotify track ID: {spotify_id}"))?;
        let meta = Track::get(&session, &uri)
            .await
            .map_err(|e| anyhow!("spclient track fetch failed: {e}"))?;
        let artist_name = meta
            .artists
            .iter()
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        let cover = meta.album.covers.first().map(|img| {
            format!("https://i.scdn.co/image/{}", hex::encode(img.id.0))
        });
        Ok(MusicTrack {
            id: format!("spotify:track:{clean}"),
            source: MusicSource::Spotify,
            source_id: clean.to_owned(),
            title: meta.name,
            artist: artist_name,
            artist_id: None,
            artist_slug: None,
            album: meta.album.name,
            album_id: None,
            track_number: meta.number as u32,
            disc_number: meta.disc_number as u32,
            duration_ms: meta.duration as u64,
            artwork_url: cover,
            stream_url: Some(format!("spotify:track:{clean}")),
            local_path: None,
            quality_badge: Some("320 kbps Ogg".into()),
            sample_rate_hz: Some(44_100),
            bit_depth: Some(16),
            bitrate_kbps: Some(320),
            replay_gain_db: None,
            genre: None,
            year: None,
            liked: false,
            downloaded: false,
            lyrics_offset_ms: 0,
            external_url: Some(format!("https://open.spotify.com/track/{clean}")),
            rsnra_track_id: None,
            rsnra_release_id: None,
            rsnra_artist_id: None,
        })
    }

    pub fn begin_byo_pkce(&self, client_id: &str, callback_port: u16) -> Result<PkceAuthSession> {
        let cid = client_id.trim();
        if cid.is_empty() {
            return Err(anyhow!("Spotify Client ID cannot be empty"));
        }
        let session = create_pkce_session(cid, callback_port);
        let mut g = self.inner.write().unwrap();
        g.byo_client_id = Some(cid.to_owned());
        g.pending_pkce = Some(session.clone());
        Ok(session)
    }

    pub async fn complete_byo_pkce(&self, code: &str, state: &str) -> Result<String> {
        let pending = self
            .inner
            .read()
            .unwrap()
            .pending_pkce
            .clone()
            .ok_or_else(|| anyhow!("no pending Spotify PKCE flow"))?;
        if pending.state != state {
            return Err(anyhow!("Spotify PKCE state mismatch"));
        }
        let (access, refresh) = exchange_pkce_token(&self.http, &pending, code).await?;
        let mut g = self.inner.write().unwrap();
        g.byo_access_token = Some(access.clone());
        g.byo_refresh_token = refresh;
        g.pending_pkce = None;
        Ok(access)
    }

    pub async fn search_web_api(&self, query: &str, limit: usize) -> Result<CatalogBundle> {
        let Some(token) = self.inner.read().unwrap().byo_access_token.clone() else {
            return Ok(CatalogBundle::default());
        };
        web_api_search(&self.http, &token, query, limit).await
    }

    pub fn disconnect(&self) {
        let mut g = self.inner.write().unwrap();
        g.username = None;
        g.credentials_json = None;
        g.zeroconf_active = false;
        g.byo_access_token = None;
        g.byo_refresh_token = None;
        g.pending_pkce = None;
        #[cfg(feature = "spotify-librespot")]
        {
            if let Some(pb) = g.playback.take() {
                pb.shutdown();
            }
            g.session = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_uses_loopback_127_0_0_1_never_localhost() {
        let bridge = SpotifyBridge::new(Client::new(), None, None, None);
        let sess = bridge.begin_byo_pkce("my_personal_client_id", 43821).unwrap();
        assert_eq!(sess.redirect_uri, "http://127.0.0.1:43821/callback");
        assert!(!sess.authorize_url.contains("localhost"));
        assert!(sess.authorize_url.contains("code_challenge_method=S256"));
    }
}
