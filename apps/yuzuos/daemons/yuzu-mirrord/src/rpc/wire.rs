// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
use super::MirrorController;
use crate::backend::{InputEvent, Orientation, TransportMode};
use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};

#[derive(Deserialize)]
struct RpcRequest {
    id: serde_json::Value,
    method: String,
    #[serde(default)]
    params: serde_json::Value,
}

#[derive(Serialize)]
struct RpcResponse {
    id: serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<RpcError>,
}

#[derive(Serialize)]
struct RpcError {
    code: i32,
    message: String,
}

pub async fn serve(socket_path: &Path, ctrl: Arc<MirrorController>) -> Result<()> {
    if let Some(parent) = socket_path.parent() {
        std::fs::create_dir_all(parent)?;
        let _ = std::fs::set_permissions(parent, std::fs::Permissions::from_mode(0o700));
    }
    if socket_path.exists() {
        let _ = std::fs::remove_file(socket_path);
    }
    let listener = UnixListener::bind(socket_path)
        .with_context(|| format!("binding {}", socket_path.display()))?;
    let _ = std::fs::set_permissions(socket_path, std::fs::Permissions::from_mode(0o600));
    log::info!("yuzu-mirrord listening on {}", socket_path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let c = ctrl.clone();
        tokio::spawn(async move {
            if let Err(err) = handle_client(stream, c).await {
                log::debug!("yuzu-mirrord IPC client ended: {err:#}");
            }
        });
    }
}

async fn handle_client(stream: UnixStream, ctrl: Arc<MirrorController>) -> Result<()> {
    let (read_half, mut write_half) = stream.into_split();
    let mut lines = BufReader::new(read_half).lines();
    while let Some(line) = lines.next_line().await? {
        if line.trim().is_empty() {
            continue;
        }
        let req: RpcRequest = match serde_json::from_str(&line) {
            Ok(r) => r,
            Err(err) => {
                let resp = RpcResponse {
                    id: serde_json::Value::Null,
                    result: None,
                    error: Some(RpcError {
                        code: -32700,
                        message: err.to_string(),
                    }),
                };
                write_half
                    .write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes())
                    .await?;
                continue;
            }
        };

        if req.method == "events.subscribe" {
            let ack = RpcResponse {
                id: req.id,
                result: Some(serde_json::json!({ "subscribed": true })),
                error: None,
            };
            write_half
                .write_all(format!("{}\n", serde_json::to_string(&ack)?).as_bytes())
                .await?;
            let mut rx = ctrl.events.subscribe();
            loop {
                let ev = tokio::select! {
                    _ = lines.next_line() => break,
                    result = rx.recv() => match result { Ok(v) => v, Err(_) => break },
                };
                if write_half
                    .write_all(format!("{ev}\n").as_bytes())
                    .await
                    .is_err()
                {
                    break;
                }
            }
            return Ok(());
        }

        let resp = match dispatch(&req.method, req.params, &ctrl).await {
            Ok(result) => RpcResponse {
                id: req.id,
                result: Some(result),
                error: None,
            },
            Err(err) => RpcResponse {
                id: req.id,
                result: None,
                error: Some(RpcError {
                    code: -32000,
                    message: err.to_string(),
                }),
            },
        };
        write_half
            .write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes())
            .await?;
    }
    Ok(())
}

async fn dispatch(
    method: &str,
    params: serde_json::Value,
    ctrl: &Arc<MirrorController>,
) -> Result<serde_json::Value> {
    match method {
        "health" | "/health" => Ok(serde_json::json!({
            "ok": true,
            "daemon": "yuzu-mirrord",
            "version": env!("CARGO_PKG_VERSION"),
            "data_dir": ctrl.store.dir().to_string_lossy(),
        })),
        "status" => Ok(serde_json::to_value(ctrl.status().await)?),
        "devices.scan" => Ok(serde_json::json!({ "devices": ctrl.scan_devices().await })),
        "session.connect" => {
            let device_id = params.get("device_id").and_then(|v| v.as_str());
            let mode = params
                .get("mode")
                .and_then(|v| serde_json::from_value::<TransportMode>(v.clone()).ok());
            Ok(serde_json::to_value(ctrl.connect(device_id, mode).await?)?)
        }
        "session.disconnect" => Ok(serde_json::to_value(ctrl.disconnect().await?)?),
        "transport.set" => {
            let mode: TransportMode = serde_json::from_value(
                params
                    .get("mode")
                    .cloned()
                    .unwrap_or(serde_json::json!("auto")),
            )?;
            Ok(serde_json::to_value(ctrl.set_transport(mode).await?)?)
        }
        "orientation.set" => {
            let orientation: Orientation = serde_json::from_value(
                params
                    .get("orientation")
                    .cloned()
                    .unwrap_or(serde_json::json!("portrait")),
            )?;
            Ok(serde_json::to_value(
                ctrl.set_orientation(orientation).await?,
            )?)
        }
        "audio.set" => {
            let muted = params.get("muted").and_then(|v| v.as_bool());
            let volume = params
                .get("volume")
                .and_then(|v| v.as_f64())
                .map(|v| v as f32);
            Ok(serde_json::to_value(ctrl.set_audio(muted, volume).await)?)
        }
        "input.event" => {
            let event: InputEvent = serde_json::from_value(params)?;
            ctrl.send_input(event).await?;
            Ok(serde_json::json!({ "ok": true }))
        }
        "clipboard.bridge" => {
            let action = params
                .get("action")
                .and_then(|v| v.as_str())
                .unwrap_or("paste");
            let text = params.get("text").and_then(|v| v.as_str());
            ctrl.bridge_clipboard(action, text).await
        }
        "audio.pcm" => {
            let b64 = params.get("pcm_b64").and_then(|v| v.as_str()).unwrap_or("");
            if let Ok(bytes) =
                base64::Engine::decode(&base64::engine::general_purpose::STANDARD, b64)
            {
                ctrl.audio.write().await.write_pcm(&bytes).await;
            }
            Ok(serde_json::json!({ "ok": true }))
        }
        "frame.latest" => Ok(serde_json::json!({ "frame": ctrl.latest_frame().await })),
        other => Err(anyhow!("unknown yuzu-mirrord method: {other}")),
    }
}
