// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unix domain socket JSON-RPC 2.0 + event server (`$XDG_RUNTIME_DIR/yuzu/compatd.sock`).

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::{RwLock, broadcast};

use crate::model::{CompatPrefixRecord, CompatRuntimeKind};
use crate::recipes::load_all_recipes;
use crate::runner::{inspect_exe, launch_exe};
use crate::runtime::{ensure_runtime, probe_inventory};

pub fn default_socket_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_COMPATD_SOCKET") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("compatd.sock")
}

pub fn default_tccd_socket() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_TCCD_SOCKET") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("tccd.sock")
}

pub struct CompatController {
    pub root: PathBuf,
    tccd_socket: PathBuf,
    prefixes: RwLock<Vec<CompatPrefixRecord>>,
    events: broadcast::Sender<serde_json::Value>,
}

impl CompatController {
    pub fn new(root: PathBuf, tccd_socket: PathBuf) -> Arc<Self> {
        let (events, _) = broadcast::channel(64);
        let initial = load_saved_prefixes(&root);
        Arc::new(Self {
            root,
            tccd_socket,
            prefixes: RwLock::new(initial),
            events,
        })
    }

    async fn record_prefix(&self, record: CompatPrefixRecord) {
        let mut guard = self.prefixes.write().await;
        if let Some(slot) = guard.iter_mut().find(|p| p.id == record.id) {
            *slot = record.clone();
        } else {
            guard.push(record.clone());
        }
        save_prefixes(&self.root, &guard);
        let _ = self
            .events
            .send(serde_json::json!({ "event": "compat.prefix", "prefix": record }));
    }
}

fn load_saved_prefixes(root: &Path) -> Vec<CompatPrefixRecord> {
    let path = root.join("prefixes.json");
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_prefixes(root: &Path, items: &[CompatPrefixRecord]) {
    let _ = std::fs::create_dir_all(root);
    if let Ok(text) = serde_json::to_string_pretty(items) {
        let _ = std::fs::write(root.join("prefixes.json"), text);
    }
}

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

pub async fn serve(socket_path: &Path, ctrl: Arc<CompatController>) -> Result<()> {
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
    log::info!("yuzu-compatd listening on {}", socket_path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let c = ctrl.clone();
        tokio::spawn(async move {
            if let Err(err) = handle_client(stream, c).await {
                log::debug!("yuzu-compatd IPC client ended: {err:#}");
            }
        });
    }
}

async fn handle_client(stream: UnixStream, ctrl: Arc<CompatController>) -> Result<()> {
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
    ctrl: &Arc<CompatController>,
) -> Result<serde_json::Value> {
    match method {
        "health" | "/health" => Ok(serde_json::json!({
            "ok": true,
            "daemon": "yuzu-compatd",
            "version": env!("CARGO_PKG_VERSION"),
            "inventory": probe_inventory(&ctrl.root),
        })),
        "compat.inventory" => Ok(serde_json::to_value(probe_inventory(&ctrl.root))?),
        "compat.recipes" => {
            let recipes = load_all_recipes(&ctrl.root.join("recipes"));
            Ok(serde_json::json!({ "recipes": recipes }))
        }
        "compat.prefixes" => {
            let prefixes = ctrl.prefixes.read().await.clone();
            Ok(serde_json::json!({ "prefixes": prefixes }))
        }
        "compat.runtime.ensure" => {
            let kind: CompatRuntimeKind = params
                .get("runtime")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or(CompatRuntimeKind::GeProton);
            let inv = ensure_runtime(&ctrl.root, kind).await?;
            Ok(serde_json::to_value(inv)?)
        }
        "compat.exe.inspect" => {
            let exe = params
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing path"))?;
            let inspected = inspect_exe(&ctrl.root, Path::new(exe))?;
            Ok(serde_json::to_value(inspected)?)
        }
        "compat.exe.launch" => {
            let exe = params
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing path"))?;
            let recipe_id = params.get("recipeId").and_then(|v| v.as_str());
            let mode_id = params.get("modeId").and_then(|v| v.as_str());
            let recipes = load_all_recipes(&ctrl.root.join("recipes"));
            let recipe = recipe_id.and_then(|id| recipes.into_iter().find(|r| r.id == id));
            let res = launch_exe(
                &ctrl.root,
                &ctrl.tccd_socket,
                Path::new(exe),
                recipe.as_ref(),
                mode_id,
            )
            .await?;
            ctrl.record_prefix(res.prefix.clone()).await;
            Ok(serde_json::to_value(res)?)
        }
        other => Err(anyhow!("unknown yuzu-compatd method: {other}")),
    }
}
