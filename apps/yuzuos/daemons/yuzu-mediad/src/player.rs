// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::PlaybackState;
use anyhow::{anyhow, Result};
use log::{info, warn};
use serde_json::{json, Value};
use std::path::PathBuf;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;
use tokio::process::{Child, Command};
use tokio::time::{sleep, Duration};

/// Hardware-accelerated native Linux playback controller backed by `mpv` JSON IPC
/// (`--hwdec=vaapi --vo=gpu --gpu-context=wayland` for smooth 4K HDR on Intel 2018+ Macs,
/// falling back cleanly to `--hwdec=auto` when VA-API is absent).
pub struct NativePlayerController {
    ipc_path: PathBuf,
    child: Option<Child>,
    state: PlaybackState,
}

impl NativePlayerController {
    pub fn new(runtime_dir: PathBuf) -> Self {
        Self {
            ipc_path: runtime_dir.join("mediad-mpv.sock"),
            child: None,
            state: PlaybackState {
                active: false,
                playing: false,
                url: None,
                position_sec: 0.0,
                duration_sec: 0.0,
                rate: 1.0,
                volume: 0.85,
                muted: false,
                hwdec: "vaapi".to_string(),
            },
        }
    }

    pub fn status(&self) -> PlaybackState {
        self.state.clone()
    }

    pub async fn load(
        &mut self,
        url: &str,
        start_sec: f64,
        subtitle_url: Option<&str>,
    ) -> Result<PlaybackState> {
        self.ensure_mpv().await?;
        let mut opts = format!("start={:.2}", start_sec.max(0.0));
        if let Some(sub) = subtitle_url {
            if !sub.is_empty() {
                opts.push_str(&format!(",sub-file={sub}"));
            }
        }
        let _ = self
            .send_ipc(&json!({ "command": ["loadfile", url, "replace", opts] }))
            .await;
        self.state.active = true;
        self.state.playing = true;
        self.state.url = Some(url.to_string());
        self.state.position_sec = start_sec.max(0.0);
        Ok(self.state.clone())
    }

    pub async fn command(&mut self, action: &str, value: &Value) -> Result<PlaybackState> {
        match action {
            "play" => {
                self.state.playing = true;
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "pause", false] }))
                    .await;
            }
            "pause" => {
                self.state.playing = false;
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "pause", true] }))
                    .await;
            }
            "seek" => {
                let sec = value.as_f64().unwrap_or(0.0).max(0.0);
                self.state.position_sec = sec;
                let _ = self
                    .send_ipc(&json!({ "command": ["seek", sec, "absolute"] }))
                    .await;
            }
            "rate" => {
                let r = value.as_f64().unwrap_or(1.0).clamp(0.25, 4.0);
                self.state.rate = r;
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "speed", r] }))
                    .await;
            }
            "volume" => {
                let v = value.as_f64().unwrap_or(0.85).clamp(0.0, 1.0);
                self.state.volume = v;
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "volume", v * 100.0] }))
                    .await;
            }
            "mute" => {
                let m = value.as_bool().unwrap_or(!self.state.muted);
                self.state.muted = m;
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "mute", m] }))
                    .await;
            }
            "audio_track" => {
                if let Some(aid) = value.as_str().or_else(|| value.as_i64().map(|_| "")) {
                    let arg = value.as_i64().map(Value::from).unwrap_or_else(|| Value::from(aid));
                    let _ = self
                        .send_ipc(&json!({ "command": ["set_property", "aid", arg] }))
                        .await;
                }
            }
            "subtitle_track" => {
                if value.is_null() {
                    let _ = self
                        .send_ipc(&json!({ "command": ["set_property", "sid", "no"] }))
                        .await;
                } else if let Some(url) = value.as_str() {
                    if url.starts_with("http") || url.starts_with("file://") {
                        let _ = self.send_ipc(&json!({ "command": ["sub-add", url, "select"] })).await;
                    } else {
                        let _ = self
                            .send_ipc(&json!({ "command": ["set_property", "sid", url] }))
                            .await;
                    }
                }
            }
            "subtitle_delay" => {
                let sec = value.as_f64().unwrap_or(0.0);
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "sub-delay", sec] }))
                    .await;
            }
            "subtitle_scale" => {
                let scale = value.as_f64().unwrap_or(1.0).clamp(0.5, 2.5);
                let _ = self
                    .send_ipc(&json!({ "command": ["set_property", "sub-scale", scale] }))
                    .await;
            }
            "stop" => {
                self.stop().await;
            }
            other => return Err(anyhow!("unknown player action '{other}'")),
        }
        Ok(self.state.clone())
    }

    pub async fn stop(&mut self) {
        let _ = self.send_ipc(&json!({ "command": ["quit"] })).await;
        if let Some(mut child) = self.child.take() {
            let _ = child.kill().await;
        }
        let _ = std::fs::remove_file(&self.ipc_path);
        self.state.active = false;
        self.state.playing = false;
        self.state.url = None;
    }

    async fn ensure_mpv(&mut self) -> Result<()> {
        if let Some(child) = self.child.as_mut() {
            if matches!(child.try_wait(), Ok(None)) && self.ipc_path.exists() {
                return Ok(());
            }
        }
        let _ = std::fs::remove_file(&self.ipc_path);
        let hwdec = if std::path::Path::new("/dev/dri/renderD128").exists() {
            "vaapi"
        } else {
            "auto-safe"
        };
        self.state.hwdec = hwdec.to_string();

        let child = Command::new("mpv")
            .args([
                "--idle=yes",
                "--force-window=no",
                "--keep-open=yes",
                "--osc=no",
                "--audio-client-name=YuzuOS Cinema",
                &format!("--hwdec={hwdec}"),
                "--vo=gpu",
                &format!("--input-ipc-server={}", self.ipc_path.display()),
            ])
            .spawn();

        match child {
            Ok(c) => {
                info!("yuzu-mediad: spawned mpv VA-API engine (hwdec={hwdec})");
                self.child = Some(c);
                for _ in 0..20 {
                    if self.ipc_path.exists() {
                        return Ok(());
                    }
                    sleep(Duration::from_millis(50)).await;
                }
                Ok(())
            }
            Err(e) => {
                warn!("yuzu-mediad: mpv unavailable ({e}); Web/HTML5 player handles rendering");
                Ok(())
            }
        }
    }

    async fn send_ipc(&self, payload: &Value) -> Result<Value> {
        if !self.ipc_path.exists() {
            return Ok(json!({ "error": "no_mpv_socket" }));
        }
        let mut stream = UnixStream::connect(&self.ipc_path).await?;
        let mut line = serde_json::to_string(payload)?;
        line.push('\n');
        stream.write_all(line.as_bytes()).await?;
        let mut reader = BufReader::new(stream);
        let mut resp = String::new();
        reader.read_line(&mut resp).await?;
        Ok(serde_json::from_str(&resp).unwrap_or_else(|_| json!({ "raw": resp })))
    }
}
