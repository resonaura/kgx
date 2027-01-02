// SPDX-License-Identifier: Apache-2.0
use crate::cub_lampa as cub;
use crate::jellyfin;
use crate::rpc::{req_str, MediaDaemonState};
use anyhow::{anyhow, ensure, Result};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use uuid::Uuid;

pub fn public_error(error: &anyhow::Error) -> String {
    if let Some(err) = error.downcast_ref::<reqwest::Error>() {
        return if let Some(status) = err.status() {
            format!("HTTP {}", status.as_u16())
        } else if err.is_timeout() {
            "Connection timed out".into()
        } else if err.is_decode() {
            "Unexpected server response".into()
        } else {
            "Connection failed, check server URL and TLS".into()
        };
    }
    error.to_string()
}

enum Provider {
    Cub {
        secret: String,
        base: String,
        fixed: bool,
    },
    Jellyfin {
        base: String,
        device: String,
        secret: String,
    },
}

struct Request {
    provider: Provider,
    expires: Instant,
    next: Instant,
    interval: u64,
}

#[derive(Default)]
pub struct Pairing(Mutex<HashMap<String, Request>>);

async fn start(state: &MediaDaemonState, params: &Value) -> Result<Value> {
    let (provider, code, interval, lifetime) = match req_str(params, "provider")? {
        "cub" => {
            let pinned = params["mirror"].as_str();
            let base = state.mirrors.select(&state.http, pinned).await?;
            let data: Value = state
                .http
                .post(format!("{base}/device/code"))
                .form(&[("client", "lampa")])
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            (
                Provider::Cub {
                    secret: req_str(&data, "device_code")?.into(),
                    base,
                    fixed: pinned.is_some(),
                },
                req_str(&data, "user_code")?.to_owned(),
                data["interval"].as_u64().unwrap_or(5).clamp(2, 60),
                data["expires_in"].as_u64().unwrap_or(600).min(900),
            )
        }
        "jellyfin" => {
            let base = jellyfin::normalize_server_url(req_str(params, "serverUrl")?)?;
            let (code, secret, device) =
                jellyfin::quick_connect_initiate(&state.http, &base).await?;
            (
                Provider::Jellyfin {
                    base,
                    device,
                    secret,
                },
                code,
                5,
                600,
            )
        }
        _ => return Err(anyhow!("Unknown provider")),
    };
    let qr = if matches!(provider, Provider::Cub { .. }) {
        Some(crate::activation::qr(&code)?)
    } else {
        None
    };
    let now = Instant::now();
    let mut pending = state.pairing.0.lock().unwrap();
    pending.retain(|_, req| req.expires > now);
    ensure!(pending.len() < 10, "Too many pending requests");
    let id = Uuid::new_v4().to_string();
    pending.insert(
        id.clone(),
        Request {
            provider,
            expires: now + Duration::from_secs(lifetime),
            next: now + Duration::from_secs(interval),
            interval,
        },
    );
    Ok(json!({"id":id,"code":code,"qr":qr,"interval":interval,"expiresIn":lifetime}))
}

async fn poll(state: &MediaDaemonState, id: &str) -> Result<Value> {
    let mut req = state
        .pairing
        .0
        .lock()
        .unwrap()
        .remove(id)
        .ok_or_else(|| anyhow!("Code expired"))?;
    ensure!(req.expires > Instant::now(), "Code expired");
    if Instant::now() >= req.next {
        match &req.provider {
            Provider::Cub {
                secret,
                base,
                fixed,
            } => {
                let data: Value = state
                    .http
                    .post(format!("{base}/device/token"))
                    .form(&[("device_code", secret)])
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                match data["status"].as_str() {
                    Some("approved") => {
                        let mut account = cub::account(&data, base)?;
                        account.fixed_mirror = *fixed;
                        state.tickets.set_account(state, Some(&account)).await?;
                        return Ok(json!({"connected":true}));
                    }
                    Some("pending") => {
                        req.interval = data["interval"]
                            .as_u64()
                            .unwrap_or(req.interval)
                            .clamp(2, 60);
                    }
                    _ => return Err(anyhow!("Code expired or declined")),
                }
            }
            Provider::Jellyfin {
                base,
                device,
                secret,
            } => {
                if jellyfin::approved(&state.http, base, secret, device).await? {
                    let account =
                        jellyfin::quick_connect_finish(&state.http, base, secret, device).await?;
                    state.store.lock().unwrap().set_jellyfin(Some(&account))?;
                    return Ok(json!({"connected":true}));
                }
            }
        }
        req.next = Instant::now() + Duration::from_secs(req.interval);
    }
    let delay = req
        .next
        .saturating_duration_since(Instant::now())
        .as_secs_f64()
        .ceil() as u64;
    state.pairing.0.lock().unwrap().insert(id.into(), req);
    Ok(json!({"connected":false,"interval":delay.max(1)}))
}

pub async fn handle(state: &MediaDaemonState, method: &str, params: &Value) -> Result<Value> {
    match method {
        "accounts.mirrors" => Ok(json!(crate::mirrors::HOSTS)),
        "accounts.pair" => start(state, params).await,
        "accounts.poll" => poll(state, req_str(params, "id")?).await,
        "accounts.cancel" => {
            state
                .pairing
                .0
                .lock()
                .unwrap()
                .remove(req_str(params, "id")?);
            Ok(json!({"ok":true}))
        }
        "accounts.cub_logout" => {
            state.tickets.set_account(state, None).await?;
            let store = state.store.lock().unwrap();
            Ok(serde_json::to_value(store.accounts_state()?)?)
        }
        "accounts.cub_login" => {
            let code = params["deviceCode"]
                .as_str()
                .ok_or_else(|| anyhow!("Use device activation at cub.best"))?;
            let pinned = params["mirror"].as_str();
            let base = state.mirrors.select(&state.http, pinned).await?;
            let mut cfg = cub::cub_login_device_code(&state.http, &base, code).await?;
            cfg.fixed_mirror = pinned.is_some();
            state.tickets.set_account(state, Some(&cfg)).await?;
            let store = state.store.lock().unwrap();
            Ok(json!({"accounts":store.accounts_state()?,"syncedPlugins":0,"syncedBookmarks":0}))
        }
        "accounts.cub_sync" => {
            let mut cfg = state
                .store
                .lock()
                .unwrap()
                .get_cub()?
                .ok_or_else(|| anyhow!("Sign in to CUB first"))?;
            let pin = if cfg.fixed_mirror {
                reqwest::Url::parse(&cfg.base_url)?
                    .host_str()
                    .map(str::to_owned)
            } else {
                None
            };
            cfg.base_url = state.mirrors.select(&state.http, pin.as_deref()).await?;
            let data = match cub::cub_sync_account(&state.http, &cfg).await {
                Err(err) if pin.is_none() => {
                    state.mirrors.invalidate().await;
                    let next = state.mirrors.select(&state.http, None).await?;
                    if next == cfg.base_url {
                        return Err(err);
                    }
                    cfg.base_url = next;
                    cub::cub_sync_account(&state.http, &cfg).await?
                }
                result => result?,
            };
            let store = state.store.lock().unwrap();
            ensure!(
                store.get_cub()?.is_some_and(|c| c.token == cfg.token),
                "Account changed"
            );
            store.set_cub(Some(&cfg))?;
            if data.plugins_ok {
                store.replace_cub_plugins(&data.plugins)?;
            }
            let mut current = store
                .watchlist_ids()?
                .into_iter()
                .collect::<std::collections::HashSet<_>>();
            for id in &data.bookmark_imdb_ids {
                if current.insert(id.clone()) {
                    store.toggle_watchlist(id)?;
                }
            }
            Ok(
                json!({"syncedPlugins": data.plugins.len(),"pluginsOk":data.plugins_ok,
                "syncedBookmarks":data.bookmark_imdb_ids.len(),"bookmarks":data.bookmarks,
                "timeline":data.timeline,"accounts":store.accounts_state()?}),
            )
        }
        _ => Err(anyhow!("Unknown account operation")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normalize_jellyfin_web_ui_links_without_dropping_base_path() {
        assert_eq!(
            jellyfin::normalize_server_url(
                "https://media.example/jelly/web/index.html#!/home.html"
            )
            .unwrap(),
            "https://media.example/jelly"
        );
        assert_eq!(
            jellyfin::normalize_server_url("http://nas:8096/").unwrap(),
            "http://nas:8096"
        );
        assert!(jellyfin::normalize_server_url("file:///etc").is_err());
        assert!(jellyfin::normalize_server_url("https://name:password@host").is_err());
    }
    #[test]
    fn unrecognized_mirrors_are_not_credential_destinations() {
        assert!(crate::mirrors::validate("cub.best").is_ok());
        assert!(crate::mirrors::validate("cub.best.example").is_err());
    }
}
