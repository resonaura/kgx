// SPDX-License-Identifier: Apache-2.0
use crate::jellyfin::{auth_header, fetch_playback_sources};
use crate::rpc::{req_str, MediaDaemonState};
use anyhow::{anyhow, ensure, Result};
use serde_json::{json, Value};

pub fn enabled() -> bool {
    std::env::var("YUZU_MEDIA_TESTBENCH").as_deref() == Ok("1")
}

pub async fn handle(state: &MediaDaemonState, method: &str, params: &Value) -> Result<Value> {
    let cfg = state
        .store
        .lock()
        .unwrap()
        .get_jellyfin()?
        .ok_or_else(|| anyhow!("Sign in to Jellyfin first"))?;
    let auth = auth_header(&cfg.device_id, Some(&cfg.access_token));
    if method == "diagnostics.library" {
        let data: Value = state
            .http
            .get(format!("{}/Items", cfg.server_url))
            .header("Authorization", auth)
            .query(&[
                ("userId", cfg.user_id.as_str()),
                ("recursive", "true"),
                ("includeItemTypes", "Movie,Episode"),
                ("limit", "40"),
                ("sortBy", "DateCreated"),
                ("sortOrder", "Descending"),
                ("searchTerm", params["query"].as_str().unwrap_or("")),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let items = data["Items"]
            .as_array()
            .ok_or_else(|| anyhow!("Invalid Jellyfin library"))?
            .iter()
            .map(|i| json!({"id":i["Id"],"name":i["Name"],"series":i["SeriesName"]}))
            .collect::<Vec<_>>();
        return Ok(json!({"items":items,"total":data["TotalRecordCount"]}));
    }
    let id = req_str(params, "item")?;
    ensure!(
        id.len() <= 64 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'),
        "Invalid item"
    );
    let sources = fetch_playback_sources(&state.http, &cfg, id).await?;
    let mut results = Vec::new();
    for src in sources.iter().filter(|s| s.id.starts_with("jf-direct-")) {
        results.push(json!({"quality":src.quality,"hdr":src.hdr,
            "audio":src.audio_tracks.iter().map(|a|&a.label).collect::<Vec<_>>(),
            "subs":src.subtitle_tracks.iter().map(|s|&s.label).collect::<Vec<_>>() }));
    }
    Ok(json!({"versions":results}))
}
