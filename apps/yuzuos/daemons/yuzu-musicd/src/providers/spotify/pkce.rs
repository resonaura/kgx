// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Tier 2 Spotify optional Power-User OAuth 2.0 Authorization Code + PKCE (`127.0.0.1` loopback
//! redirect — never `localhost`) and Web API search mapper.

use std::collections::HashMap;

use anyhow::{Result, anyhow};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngCore;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader};
use tokio::net::TcpListener;

use crate::models::{CatalogBundle, MusicAlbum, MusicSource, MusicTrack};

pub const SPOTIFY_PUBLIC_CLIENT_ID: &str = "65b708073fc0480ea92a077233ca87bd";
pub const SPOTIFY_PUBLIC_REDIRECT_URI: &str = "http://127.0.0.1:8898/login";
pub const SPOTIFY_PUBLIC_BIND_ADDR: &str = "127.0.0.1:8898";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PkceAuthSession {
    pub client_id: String,
    pub redirect_uri: String,
    pub state: String,
    pub code_verifier: String,
    pub authorize_url: String,
}

pub fn create_public_login_session() -> PkceAuthSession {
    let mut raw_verifier = [0u8; 48];
    rand::thread_rng().fill_bytes(&mut raw_verifier);
    let code_verifier = URL_SAFE_NO_PAD.encode(raw_verifier);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
    let mut raw_state = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut raw_state);
    let state = URL_SAFE_NO_PAD.encode(raw_state);
    let redirect_uri = SPOTIFY_PUBLIC_REDIRECT_URI.to_owned();
    let scopes = "streaming";
    let authorize_url = format!(
        "https://accounts.spotify.com/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&state={}&code_challenge_method=S256&code_challenge={}",
        urlencoding::encode(SPOTIFY_PUBLIC_CLIENT_ID),
        urlencoding::encode(scopes),
        urlencoding::encode(&redirect_uri),
        urlencoding::encode(&state),
        urlencoding::encode(&challenge),
    );
    PkceAuthSession {
        client_id: SPOTIFY_PUBLIC_CLIENT_ID.to_owned(),
        redirect_uri,
        state,
        code_verifier,
        authorize_url,
    }
}

/// Waits for a single OAuth callback on `listener`, validates `state`, serves a clean confirmation
/// page to the browser, and returns the authorization code.
pub async fn await_loopback_callback(
    listener: TcpListener,
    expected_state: &str,
) -> Result<String> {
    let (mut stream, _) = tokio::time::timeout(
        std::time::Duration::from_secs(300),
        listener.accept(),
    )
    .await
    .map_err(|_| anyhow!("Spotify sign-in timed out"))??;
    let mut reader = BufReader::new(&mut stream);
    let mut request_line = String::new();
    reader.read_line(&mut request_line).await?;
    let path = request_line
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| anyhow!("invalid callback request"))?;
    let parsed = reqwest::Url::parse(&format!("http://127.0.0.1{path}"))?;
    let mut code: Option<String> = None;
    let mut state: Option<String> = None;
    let mut err_param: Option<String> = None;
    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "state" => state = Some(v.into_owned()),
            "error" => err_param = Some(v.into_owned()),
            _ => {}
        }
    }
    let ok_html = "<!doctype html><html><head><meta charset='utf-8'><title>YuzuOS Music</title></head><body style='font-family:system-ui,sans-serif;background:#111;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='text-align:center'><h2>Signed in to Spotify</h2><p style='opacity:.75'>You can close this tab and return to YuzuOS Music.</p></div></body></html>";
    let resp = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        ok_html.len(),
        ok_html
    );
    let _ = stream.write_all(resp.as_bytes()).await;
    let _ = stream.shutdown().await;
    if let Some(err) = err_param {
        return Err(anyhow!("Spotify sign-in cancelled ({err})"));
    }
    if state.as_deref() != Some(expected_state) {
        return Err(anyhow!("Spotify sign-in state mismatch"));
    }
    code.ok_or_else(|| anyhow!("missing authorization code from Spotify"))
}

pub fn create_pkce_session(client_id: &str, callback_port: u16) -> PkceAuthSession {
    let mut raw_verifier = [0u8; 48];
    rand::thread_rng().fill_bytes(&mut raw_verifier);
    let code_verifier = URL_SAFE_NO_PAD.encode(raw_verifier);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
    let mut raw_state = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut raw_state);
    let state = URL_SAFE_NO_PAD.encode(raw_state);
    let redirect_uri = format!("http://127.0.0.1:{callback_port}/callback");
    let scopes =
        "user-read-private user-library-read playlist-read-private user-read-playback-state";
    let authorize_url = format!(
        "https://accounts.spotify.com/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&state={}&code_challenge_method=S256&code_challenge={}",
        urlencoding::encode(client_id),
        urlencoding::encode(scopes),
        urlencoding::encode(&redirect_uri),
        urlencoding::encode(&state),
        urlencoding::encode(&challenge),
    );
    PkceAuthSession {
        client_id: client_id.to_owned(),
        redirect_uri,
        state,
        code_verifier,
        authorize_url,
    }
}

pub async fn exchange_pkce_token(
    http: &Client,
    pending: &PkceAuthSession,
    code: &str,
) -> Result<(String, Option<String>)> {
    let mut form = HashMap::new();
    form.insert("grant_type", "authorization_code");
    form.insert("code", code);
    form.insert("redirect_uri", pending.redirect_uri.as_str());
    form.insert("client_id", pending.client_id.as_str());
    form.insert("code_verifier", pending.code_verifier.as_str());
    #[derive(Deserialize)]
    struct TokenResp {
        access_token: String,
        refresh_token: Option<String>,
    }
    let resp: TokenResp = http
        .post("https://accounts.spotify.com/api/token")
        .form(&form)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok((resp.access_token, resp.refresh_token))
}

pub async fn web_api_search(http: &Client, token: &str, query: &str, limit: usize) -> Result<CatalogBundle> {
    let url = format!(
        "https://api.spotify.com/v1/search?q={}&type=track,album&limit={}",
        urlencoding::encode(query),
        limit.min(25)
    );
    let v: serde_json::Value = http
        .get(&url)
        .bearer_auth(token)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let tracks = v
        .pointer("/tracks/items")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|t| {
            let id = t.get("id")?.as_str()?;
            let artist = t
                .pointer("/artists/0/name")
                .and_then(|s| s.as_str())
                .unwrap_or("Spotify Artist")
                .to_owned();
            let cover = t
                .pointer("/album/images/0/url")
                .and_then(|s| s.as_str())
                .map(ToOwned::to_owned);
            Some(MusicTrack {
                id: format!("spotify:track:{id}"),
                source: MusicSource::Spotify,
                source_id: id.to_owned(),
                title: t.get("name")?.as_str()?.to_owned(),
                artist,
                artist_id: t
                    .pointer("/artists/0/id")
                    .and_then(|s| s.as_str())
                    .map(|a| format!("spotify:artist:{a}")),
                artist_slug: None,
                album: t
                    .pointer("/album/name")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_owned(),
                album_id: t
                    .pointer("/album/id")
                    .and_then(|s| s.as_str())
                    .map(|a| format!("spotify:album:{a}")),
                track_number: t.get("track_number").and_then(|n| n.as_u64()).unwrap_or(1) as u32,
                disc_number: t.get("disc_number").and_then(|n| n.as_u64()).unwrap_or(1) as u32,
                duration_ms: t.get("duration_ms").and_then(|d| d.as_u64()).unwrap_or(0),
                artwork_url: cover,
                stream_url: Some(format!("spotify:track:{id}")),
                local_path: None,
                quality_badge: Some("320 kbps".into()),
                sample_rate_hz: Some(44_100),
                bit_depth: Some(16),
                bitrate_kbps: Some(320),
                replay_gain_db: None,
                genre: None,
                year: None,
                liked: false,
                downloaded: false,
                lyrics_offset_ms: 0,
                external_url: Some(format!("https://open.spotify.com/track/{id}")),
                rsnra_track_id: None,
                rsnra_release_id: None,
                rsnra_artist_id: None,
            })
        })
        .collect();
    let albums = v
        .pointer("/albums/items")
        .and_then(|a| a.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|a| {
            let id = a.get("id")?.as_str()?;
            Some(MusicAlbum {
                id: format!("spotify:album:{id}"),
                source: MusicSource::Spotify,
                source_id: id.to_owned(),
                title: a.get("name")?.as_str()?.to_owned(),
                artist: a
                    .pointer("/artists/0/name")
                    .and_then(|s| s.as_str())
                    .unwrap_or("Spotify Artist")
                    .to_owned(),
                artist_slug: None,
                release_type: a
                    .get("album_type")
                    .and_then(|s| s.as_str())
                    .map(ToOwned::to_owned),
                release_date: a
                    .get("release_date")
                    .and_then(|s| s.as_str())
                    .map(ToOwned::to_owned),
                artwork_url: a
                    .pointer("/images/0/url")
                    .and_then(|s| s.as_str())
                    .map(ToOwned::to_owned),
                genres: Vec::new(),
                tracks: Vec::new(),
                external_url: Some(format!("https://open.spotify.com/album/{id}")),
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
