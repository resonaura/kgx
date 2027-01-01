// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Owner-only (`0600`) Unix Domain Socket JSON-RPC + live event subscription server for `yuzu-continuityd`.

use std::collections::HashMap;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::{RwLock, broadcast};

use crate::clipboard::SharedClipboardEngine;
use crate::focus::{FocusEngine, FocusModeId, FocusOrigin};
use crate::identity::{IdentityStore, RapportIdentity};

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
    if let Ok(custom) = std::env::var("YUZU_CONTINUITYD_SOCKET") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("continuityd.sock")
}

pub struct ContinuityContext {
    pub store: Arc<IdentityStore>,
    pub identity: Arc<RwLock<RapportIdentity>>,
    pub clipboard: Arc<SharedClipboardEngine>,
    pub focus: Arc<FocusEngine>,
    pub events: broadcast::Sender<Value>,
}

pub async fn serve(socket_path: &Path, ctx: Arc<ContinuityContext>) -> Result<()> {
    if socket_path.exists() {
        let _ = std::fs::remove_file(socket_path);
    }
    if let Some(parent) = socket_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let listener = UnixListener::bind(socket_path)
        .with_context(|| format!("binding {}", socket_path.display()))?;
    std::fs::set_permissions(socket_path, std::fs::Permissions::from_mode(0o600))?;
    log::info!("yuzu-continuityd listening on {}", socket_path.display());

    loop {
        tokio::select! {
            accepted = listener.accept() => {
                match accepted {
                    Ok((stream, _)) => {
                        let c = ctx.clone();
                        tokio::spawn(async move {
                            if let Err(err) = handle_conn(stream, c).await {
                                log::debug!("continuityd IPC client closed: {err:#}");
                            }
                        });
                    }
                    Err(err) => log::warn!("continuityd accept error: {err}"),
                }
            }
            _ = tokio::signal::ctrl_c() => {
                log::info!("yuzu-continuityd shutting down");
                break;
            }
        }
    }
    let _ = std::fs::remove_file(socket_path);
    Ok(())
}

async fn handle_conn(stream: UnixStream, ctx: Arc<ContinuityContext>) -> Result<()> {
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
                    id: Value::Null,
                    result: None,
                    error: Some(RpcError {
                        code: -32700,
                        message: format!("invalid JSON-RPC: {err}"),
                    }),
                };
                write_half.write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes()).await?;
                continue;
            }
        };
        if req.method == "events.subscribe" {
            let ack = RpcResponse {
                id: req.id,
                result: Some(json!({ "subscribed": true })),
                error: None,
            };
            write_half.write_all(format!("{}\n", serde_json::to_string(&ack)?).as_bytes()).await?;
            write_half.flush().await?;
            let mut rx = ctx.events.subscribe();
            while let Ok(ev) = rx.recv().await {
                if write_half
                    .write_all(format!("{}\n", serde_json::to_string(&ev)?).as_bytes())
                    .await
                    .is_err()
                {
                    break;
                }
                let _ = write_half.flush().await;
            }
            return Ok(());
        }
        let id = req.id;
        let resp = match dispatch(&req.method, req.params, &ctx).await {
            Ok(result) => RpcResponse {
                id,
                result: Some(result),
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
        };
        write_half
            .write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes())
            .await?;
        write_half.flush().await?;
    }
    Ok(())
}

async fn dispatch(method: &str, params: Value, ctx: &ContinuityContext) -> Result<Value> {
    match method {
        "health" | "/health" => Ok(json!({
            "ok": true,
            "daemon": "yuzu-continuityd",
            "clipboard": ctx.clipboard.status().await,
            "focus": ctx.focus.state().await,
        })),
        "identity.status" => {
            let id = ctx.identity.read().await;
            Ok(serde_json::to_value(ctx.store.status(&id))?)
        }
        "identity.import_rapport" => {
            let raw = params
                .get("rapport_json")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow!("missing rapport_json"))?;
            let cert = params.get("certificate_pem").and_then(Value::as_str);
            let key = params.get("key_pem").and_then(Value::as_str);
            let updated = ctx.store.import_rapport(raw, cert, key)?;
            *ctx.identity.write().await = updated.clone();
            Ok(serde_json::to_value(ctx.store.status(&updated))?)
        }
        "clipboard.status" => Ok(serde_json::to_value(ctx.clipboard.status().await)?),
        "clipboard.set_enabled" => {
            let on = params.get("enabled").and_then(Value::as_bool).unwrap_or(true);
            Ok(serde_json::to_value(ctx.clipboard.set_enabled(on).await)?)
        }
        "clipboard.local_changed" => {
            let mut payloads = HashMap::new();
            if let Some(text) = params.get("text").and_then(Value::as_str) {
                payloads.insert("text/plain;charset=utf-8".into(), text.as_bytes().to_vec());
            }
            if let Some(png_b64) = params.get("image_png_base64").and_then(Value::as_str) {
                if let Ok(bytes) = B64.decode(png_b64) {
                    payloads.insert("image/png".into(), bytes);
                }
            }
            if let Some(html) = params.get("html").and_then(Value::as_str) {
                payloads.insert("text/html".into(), html.as_bytes().to_vec());
            }
            let broadcast = ctx.clipboard.handle_local_copy(payloads).await?;
            Ok(json!({ "broadcast": broadcast }))
        }
        "clipboard.ingest_ble" => {
            let peer_id = params.get("peer_id").and_then(Value::as_str).unwrap_or("peer");
            let peer_name = params.get("peer_name").and_then(Value::as_str).unwrap_or("Apple Device");
            let addr = params.get("address").and_then(Value::as_str).map(ToOwned::to_owned);
            let raw_b64 = params.get("manufacturer_b64").and_then(Value::as_str).unwrap_or("");
            let data = B64.decode(raw_b64)?;
            let offer = ctx
                .clipboard
                .ingest_ble_handoff(peer_id, peer_name, addr, &data)
                .await?;
            Ok(serde_json::to_value(offer)?)
        }
        "clipboard.remote_offer" => {
            let peer_id = params.get("peer_id").and_then(Value::as_str).unwrap_or("haus-peer").to_owned();
            let peer_name = params.get("peer_name").and_then(Value::as_str).unwrap_or("Nearby Device").to_owned();
            let transport = params.get("transport").and_then(Value::as_str).unwrap_or("haus").to_owned();
            let address = params.get("address").and_then(Value::as_str).map(ToOwned::to_owned);
            let mimes = params
                .get("mime_types")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(|v| v.as_str().map(ToOwned::to_owned)).collect())
                .unwrap_or_else(|| vec!["text/plain;charset=utf-8".into()]);
            let mut inline = HashMap::new();
            if let Some(obj) = params.get("payloads").and_then(Value::as_object) {
                for (k, v) in obj {
                    if let Some(s) = v.as_str() {
                        if let Ok(b) = B64.decode(s) {
                            inline.insert(k.clone(), b);
                        }
                    }
                }
            }
            let offer = ctx
                .clipboard
                .register_remote_offer(peer_id, peer_name, transport, mimes, address, inline)
                .await;
            Ok(serde_json::to_value(offer)?)
        }
        "clipboard.pull_remote" => {
            let offer_id = params
                .get("offer_id")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow!("missing offer_id"))?;
            let mime = params
                .get("mime")
                .and_then(Value::as_str)
                .unwrap_or("text/plain;charset=utf-8");
            let (resolved_mime, bytes) = ctx.clipboard.pull_remote(offer_id, mime).await?;
            Ok(json!({
                "mime": resolved_mime,
                "bytes_base64": B64.encode(bytes),
            }))
        }
        "focus.status" => Ok(serde_json::to_value(ctx.focus.state().await)?),
        "focus.set" => {
            let mode = params
                .get("mode")
                .and_then(Value::as_str)
                .and_then(FocusModeId::from_str_loose)
                .unwrap_or(FocusModeId::Dnd);
            let active = params.get("active").and_then(Value::as_bool).unwrap_or(mode != FocusModeId::Off);
            let origin = match params.get("origin").and_then(Value::as_str) {
                Some("ios") => FocusOrigin::Ios,
                Some("haus") => FocusOrigin::Haus,
                _ => FocusOrigin::Yuzu,
            };
            let (state, applied) = ctx.focus.apply_transition(mode, active, origin, None).await?;
            Ok(json!({ "applied": applied, "state": state }))
        }
        "focus.configure" => {
            if let Some(url) = params.get("haus_url").and_then(Value::as_str) {
                let tok = params.get("haus_token").and_then(Value::as_str).map(ToOwned::to_owned);
                ctx.clipboard.set_haus(Some(url.to_owned()), tok).await;
            }
            let next = ctx.focus.update_config(params).await?;
            Ok(serde_json::to_value(next)?)
        }
        "focus.should_allow" => {
            let app_id = params.get("app_id").and_then(Value::as_str).unwrap_or("");
            let sender = params.get("sender").and_then(Value::as_str);
            let critical = params.get("critical").and_then(Value::as_bool).unwrap_or(false);
            let allow = ctx.focus.state().await.should_allow_notification(app_id, sender, critical);
            Ok(json!({ "allow": allow }))
        }
        "focus.contact_status" => {
            let handle = params
                .get("handle")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow!("missing handle"))?
                .to_owned();
            let silenced = params.get("silenced").and_then(Value::as_bool).unwrap_or(false);
            ctx.focus.update_contact_status(handle, silenced).await;
            Ok(json!({ "ok": true }))
        }
        other => Err(anyhow!("unknown continuityd RPC method: {other}")),
    }
}
