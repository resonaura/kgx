// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Owner-only (`0600`) Unix Domain Socket newline-delimited JSON-RPC 2.0 server.

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};

use crate::locator::NativeLocatorClient;
use crate::manager::AuthManager;
use crate::storage::OfflineKeyEntry;

#[derive(Deserialize)]
struct RpcRequest {
    id: Value,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Serialize)]
struct RpcResponse {
    id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<RpcError>,
}

#[derive(Serialize)]
struct RpcError {
    code: i32,
    message: String,
}

pub fn default_socket_path() -> PathBuf {
    if let Ok(custom) = std::env::var("YUZU_APPLE_AUTHD_SOCKET") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu-apple-authd.sock")
}

pub async fn serve_unix_socket(
    socket_path: &Path,
    auth: Arc<AuthManager>,
    locator: Arc<NativeLocatorClient>,
) -> Result<()> {
    if socket_path.exists() {
        let _ = std::fs::remove_file(socket_path);
    }
    if let Some(parent) = socket_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let listener = UnixListener::bind(socket_path)
        .with_context(|| format!("binding Unix socket {}", socket_path.display()))?;
    std::fs::set_permissions(socket_path, std::fs::Permissions::from_mode(0o600))?;
    log::info!("yuzu-apple-authd listening on {}", socket_path.display());

    loop {
        tokio::select! {
            accept = listener.accept() => {
                match accept {
                    Ok((stream, _)) => {
                        let a = auth.clone();
                        let l = locator.clone();
                        tokio::spawn(async move {
                            if let Err(err) = handle_connection(stream, a, l).await {
                                log::debug!("RPC client disconnected: {err:#}");
                            }
                        });
                    }
                    Err(err) => log::warn!("Unix accept error: {err}"),
                }
            }
            _ = tokio::signal::ctrl_c() => {
                log::info!("yuzu-apple-authd shutting down");
                break;
            }
        }
    }
    let _ = std::fs::remove_file(socket_path);
    Ok(())
}

async fn handle_connection(
    stream: UnixStream,
    auth: Arc<AuthManager>,
    locator: Arc<NativeLocatorClient>,
) -> Result<()> {
    let (read_half, mut write_half) = stream.into_split();
    let mut lines = BufReader::new(read_half).lines();
    while let Some(line) = lines.next_line().await? {
        if line.trim().is_empty() {
            continue;
        }
        let resp = match serde_json::from_str::<RpcRequest>(&line) {
            Ok(req) => dispatch(req, &auth, &locator).await,
            Err(err) => RpcResponse {
                id: Value::Null,
                result: None,
                error: Some(RpcError {
                    code: -32700,
                    message: format!("invalid JSON-RPC request: {err}"),
                }),
            },
        };
        let mut out = serde_json::to_string(&resp)?;
        out.push('\n');
        write_half.write_all(out.as_bytes()).await?;
        write_half.flush().await?;
    }
    Ok(())
}

async fn dispatch(
    req: RpcRequest,
    auth: &Arc<AuthManager>,
    locator: &Arc<NativeLocatorClient>,
) -> RpcResponse {
    let id = req.id;
    match dispatch_inner(&req.method, req.params, auth, locator).await {
        Ok(val) => RpcResponse {
            id,
            result: Some(val),
            error: None,
        },
        Err(err) => RpcResponse {
            id,
            result: None,
            error: Some(RpcError {
                code: -32000,
                message: err.to_string(),
            }),
        },
    }
}

async fn dispatch_inner(
    method: &str,
    params: Value,
    auth: &Arc<AuthManager>,
    locator: &Arc<NativeLocatorClient>,
) -> Result<Value> {
    match method {
        "health" | "/health" => Ok(json!({
            "ok": true,
            "daemon": "yuzu-apple-authd",
            "status": auth.status().await,
        })),
        "auth.status" => Ok(serde_json::to_value(auth.status().await)?),
        "auth.diagnostics" => Ok(serde_json::to_value(auth.diagnostics().await)?),
        "auth.login" => {
            let apple_id = str_param(&params, "apple_id")?;
            let password = str_param(&params, "password")?;
            Ok(serde_json::to_value(auth.login(&apple_id, &password).await?)?)
        }
        "auth.send_2fa_device" => Ok(serde_json::to_value(auth.send_2fa_device().await?)?),
        "auth.send_2fa_sms" => {
            let phone_id = params
                .get("phone_id")
                .and_then(Value::as_u64)
                .ok_or_else(|| anyhow::anyhow!("missing phone_id"))? as u32;
            Ok(serde_json::to_value(auth.send_2fa_sms(phone_id).await?)?)
        }
        "auth.submit_2fa" => {
            let code = str_param(&params, "code")?;
            Ok(serde_json::to_value(auth.submit_2fa(&code).await?)?)
        }
        "auth.logout" => {
            let reset = params
                .get("reset_device_identity")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            Ok(serde_json::to_value(auth.logout(reset).await?)?)
        }
        "auth.refresh_tokens" => {
            let force = params.get("force").and_then(Value::as_bool).unwrap_or(true);
            auth.refresh_tokens_single_flight(force).await?;
            Ok(serde_json::to_value(auth.diagnostics().await)?)
        }
        "locator.devices" => Ok(json!({ "devices": locator.fetch_devices().await? })),
        "locator.people" => Ok(json!({ "people": locator.fetch_people().await? })),
        "locator.items" => Ok(json!({ "items": locator.fetch_offline_items().await? })),
        "locator.play_sound" => {
            let entity_id = str_param(&params, "entity_id")?;
            let state = locator.play_sound(&entity_id).await?;
            Ok(json!({ "state": state }))
        }
        "locator.lost_mode" => {
            let entity_id = str_param(&params, "entity_id")?;
            let active = params.get("active").and_then(Value::as_bool).unwrap_or(true);
            let phone = params.get("phone").and_then(Value::as_str);
            let message = params.get("message").and_then(Value::as_str);
            locator.set_lost_mode(&entity_id, active, phone, message).await?;
            Ok(json!({ "ok": true }))
        }
        "locator.import_key" => {
            let entry: OfflineKeyEntry = serde_json::from_value(params)?;
            let count = auth.import_offline_key(entry).await?;
            Ok(json!({ "count": count }))
        }
        "identity.status" => Ok(serde_json::to_value(auth.shared_identity_status().await)?),
        "identity.import_rapport" => {
            let raw = str_param(&params, "rapport_json")?;
            let cert = params.get("certificate_pem").and_then(Value::as_str);
            let key = params.get("key_pem").and_then(Value::as_str);
            let status = auth.import_rapport_bundle(&raw, cert, key).await?;
            Ok(serde_json::to_value(status)?)
        }
        "identity.import_hardware" => {
            let code = str_param(&params, "code")?;
            let status = auth.import_hardware_validation(&code).await?;
            Ok(serde_json::to_value(status)?)
        }
        other => Err(anyhow::anyhow!("unknown RPC method: {other}")),
    }
}

fn str_param(params: &Value, key: &str) -> Result<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .ok_or_else(|| anyhow::anyhow!("missing string parameter `{key}`"))
}
