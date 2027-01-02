// SPDX-License-Identifier: Apache-2.0
//! Lampa keeps a finite list in its manifest. Never accept a credential destination from a response.
use anyhow::{ensure, Result};
use reqwest::Client;
use serde_json::Value;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use uuid::Uuid;

pub const HOSTS: [&str; 4] = ["cub.best", "cub.black", "durex.monster", "cubnotrip.top"];
const TTL: Duration = Duration::from_secs(900);

#[derive(Default)]
pub struct Mirrors(Mutex<Option<(Instant, &'static str)>>);

async fn echo(http: &Client, host: &str, size: usize) -> bool {
    let mut text = Uuid::new_v4()
        .simple()
        .to_string()
        .repeat(size.div_ceil(32));
    text.truncate(size);
    let Ok(mut response) = http
        .post(format!("https://{host}/api/checker"))
        .timeout(Duration::from_secs(3))
        .form(&[("data", &text)])
        .send()
        .await
    else {
        return false;
    };
    if !response.status().is_success() {
        return false;
    }
    let mut rest = text.as_bytes();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) if rest.starts_with(&chunk) => rest = &rest[chunk.len()..],
            Ok(None) => return rest.is_empty(),
            _ => return false,
        }
    }
}

async fn catalog(http: &Client, host: &str) -> bool {
    let Ok(response) = http
        .get(format!(
            "https://tmdb.{host}/?sort=releases&results=20&page=1"
        ))
        .timeout(Duration::from_secs(3))
        .send()
        .await
    else {
        return false;
    };
    if !response.status().is_success() {
        return false;
    }
    response
        .json::<Value>()
        .await
        .is_ok_and(|data| data["results"].is_array())
}

async fn score(http: &Client, host: &str) -> u8 {
    if !echo(http, host, 32).await {
        return 0;
    }
    let (full, items) = tokio::join!(echo(http, host, 96000), catalog(http, host));
    1 + 2 * u8::from(full) + u8::from(items)
}

pub fn validate(host: &str) -> Result<()> {
    ensure!(HOSTS.contains(&host), "Unknown CUB mirror");
    Ok(())
}

impl Mirrors {
    // Probe on demand, never on an idle desktop. Coalesce concurrent requests.
    pub async fn select(&self, http: &Client, pinned: Option<&str>) -> Result<String> {
        if let Some(host) = pinned {
            validate(host)?;
            return Ok(format!("https://{host}/api"));
        }
        let mut cache = self.0.lock().await;
        if let Some((time, host)) = *cache {
            if time.elapsed() < TTL {
                return Ok(format!("https://{host}/api"));
            }
        }
        let mut tasks = tokio::task::JoinSet::new();
        for host in HOSTS {
            let client = http.clone();
            tasks.spawn(async move { (score(&client, host).await, host) });
        }
        let mut best = (0, HOSTS[0]);
        while let Some(result) = tasks.join_next().await {
            let (rating, host) = result?;
            if rating > best.0 {
                best = (rating, host);
            }
            if rating == 4 {
                break;
            }
        }
        // Some connections block the checker but allow normal API calls.
        if best.0 > 0 {
            *cache = Some((Instant::now(), best.1));
        }
        Ok(format!("https://{}/api", best.1))
    }

    pub async fn invalidate(&self) {
        *self.0.lock().await = None;
    }
}
