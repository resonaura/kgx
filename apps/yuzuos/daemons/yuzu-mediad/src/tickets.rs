// SPDX-License-Identifier: Apache-2.0
//! Each extension gets only its own short-lived integration token.
use crate::rpc::{req_str, MediaDaemonState};
use crate::types::CubConfig;
use anyhow::{anyhow, ensure, Result};
use reqwest::Url;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

struct Grant {
    issued: Instant,
    expiry: Instant,
    token: String,
}

#[derive(Default)]
pub struct Tickets(Mutex<HashMap<String, Grant>>);

fn matches_endpoint(url: &str, audience: &str) -> bool {
    let Ok(parsed) = Url::parse(url) else {
        return false;
    };
    let Some(domain) = parsed.domain() else {
        return false;
    };
    matches!(parsed.scheme(), "https" | "http")
        && domain.contains('.')
        && (domain == audience || audience.ends_with(&format!(".{domain}")))
}

impl Tickets {
    pub async fn set_account(
        &self,
        state: &MediaDaemonState,
        account: Option<&CubConfig>,
    ) -> Result<()> {
        let mut grants = self.0.lock().await;
        state.store.lock().unwrap().set_cub(account)?;
        grants.clear();
        Ok(())
    }
    pub async fn issue(&self, state: &MediaDaemonState, params: &Value) -> Result<Value> {
        let aud = req_str(params, "aud")?.trim().to_ascii_lowercase();
        ensure!(
            aud.len() <= 253
                && aud.split('.').all(|part| !part.is_empty()
                    && part.len() <= 63
                    && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')),
            "Invalid ticket domain"
        );
        let mut tickets = self.0.lock().await;
        let cfg = {
            let store = state.store.lock().unwrap();
            let cfg = store
                .get_cub()?
                .ok_or_else(|| anyhow!("CUB sign-in required"))?;
            let host = Url::parse(&cfg.base_url)?;
            ensure!(
                host.scheme() == "https"
                    && host
                        .domain()
                        .is_some_and(|h| crate::mirrors::HOSTS.contains(&h)),
                "Unknown CUB mirror"
            );
            ensure!(
                store
                    .list_lampa_plugins()?
                    .iter()
                    .any(|p| p.enabled && matches_endpoint(&p.url, &aud)),
                "Unregistered extension domain"
            );
            cfg
        };
        tickets.retain(|_, grant| grant.expiry > Instant::now());
        if let Some(grant) = tickets.get(&aud) {
            if params["refresh"] != true || grant.issued.elapsed() < Duration::from_secs(30) {
                return Ok(json!({"ticket":grant.token}));
            }
        }
        let start = Instant::now();
        let data: Value = state
            .http
            .post(format!("{}/integrations/token", cfg.base_url))
            .timeout(Duration::from_secs(8))
            .header("token", &cfg.token)
            .form(&[("aud", &aud)])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        ensure!(
            state
                .store
                .lock()
                .unwrap()
                .get_cub()?
                .is_some_and(|c| c.token == cfg.token),
            "Account changed"
        );
        let ticket = req_str(&data, "token")?;
        let seconds = data["expires_in"]
            .as_u64()
            .or_else(|| data["expires_in"].as_str()?.parse().ok())
            .unwrap_or(0);
        if seconds > 0 && tickets.len() < 128 {
            let lifetime = seconds.min(3600);
            tickets.insert(
                aud,
                Grant {
                    issued: start,
                    expiry: start + Duration::from_secs(lifetime - (lifetime / 10).min(120)),
                    token: ticket.into(),
                },
            );
        }
        Ok(json!({"ticket":ticket}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn match_only_the_registered_domain_or_its_children() {
        assert!(matches_endpoint(
            "http://video.example/",
            "api.video.example"
        ));
        assert!(!matches_endpoint(
            "https://video.example/",
            "notvideo.example"
        ));
        assert!(!matches_endpoint(
            "https://video.example/",
            "video.example.other"
        ));
        assert!(!matches_endpoint("file:///tmp/a", "tmp"));
    }
}
