// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unix domain socket JSON-RPC 2.0 + streaming event server (`$XDG_RUNTIME_DIR/yuzu/tccd.sock`).

use std::collections::HashMap;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::{Mutex, broadcast, oneshot};
use uuid::Uuid;

use crate::db::TccStore;
use crate::flatpak::apply_flatpak_override;
use crate::model::{
    AuthReason, AuthValue, ClientType, PromptOutcome, PromptRequest, SetPermissionInput,
    normalize_service,
};
use crate::sandbox::{build_sandbox_plan, compute_wine_mounts};
use crate::wireplumber::{revoke_active_streams, should_revoke, sync_policy};

const PROMPT_TIMEOUT_SECS: u64 = 120;

pub fn default_socket_path() -> PathBuf {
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

struct PendingPrompt {
    request: PromptRequest,
    waiters: Vec<oneshot::Sender<PromptOutcome>>,
}

pub struct TccController {
    store: TccStore,
    pending: Mutex<HashMap<String, PendingPrompt>>,
    events: broadcast::Sender<serde_json::Value>,
}

impl TccController {
    pub fn new(store: TccStore) -> Arc<Self> {
        let (events, _) = broadcast::channel(128);
        if let Ok(entries) = store.list(None) {
            sync_policy(&entries);
        }
        Arc::new(Self {
            store,
            pending: Mutex::new(HashMap::new()),
            events,
        })
    }

    fn emit_entries_changed(&self) {
        if let Ok(entries) = self.store.list(None) {
            sync_policy(&entries);
            let _ = self
                .events
                .send(serde_json::json!({ "event": "tcc.changed", "entries": entries }));
        }
    }

    /// Zero-trust permission request: if decision is `unknown`, emits `tcc.prompt` to the shell
    /// and awaits the user's explicit consent (fails closed on timeout).
    pub async fn request_permission(
        &self,
        service: &str,
        client: &str,
        client_type: ClientType,
        app_name: String,
        usage_description: Option<String>,
        indirect_object: String,
        target_app_name: Option<String>,
    ) -> Result<PromptOutcome> {
        let canonical = normalize_service(service)
            .ok_or_else(|| anyhow!("unknown TCC service: {service}"))?;
        let current = self.store.check(canonical, client, &indirect_object, None)?;
        if current != AuthValue::Unknown {
            return Ok(PromptOutcome {
                auth_value: current,
                open_settings: false,
            });
        }

        let (tx, rx) = oneshot::channel();
        let prompt_to_emit = {
            let mut guard = self.pending.lock().await;
            // Coalesce concurrent requests for the exact same (service, client, indirect).
            if let Some(existing) = guard.values_mut().find(|p| {
                p.request.service == canonical
                    && p.request.client == client
                    && p.request.indirect_object == indirect_object
            }) {
                existing.waiters.push(tx);
                None
            } else {
                let id = format!("tccd-{}", Uuid::new_v4());
                let req = PromptRequest {
                    id: id.clone(),
                    service: canonical.to_owned(),
                    client: client.to_owned(),
                    client_type,
                    app_name,
                    usage_description,
                    indirect_object,
                    target_app_name,
                };
                guard.insert(
                    id,
                    PendingPrompt {
                        request: req.clone(),
                        waiters: vec![tx],
                    },
                );
                Some(req)
            }
        };

        if let Some(req) = prompt_to_emit {
            let _ = self
                .events
                .send(serde_json::json!({ "event": "tcc.prompt", "prompt": req }));
        }

        match tokio::time::timeout(Duration::from_secs(PROMPT_TIMEOUT_SECS), rx).await {
            Ok(Ok(outcome)) => Ok(outcome),
            _ => Ok(PromptOutcome {
                auth_value: AuthValue::Denied,
                open_settings: false,
            }),
        }
    }

    pub async fn respond_prompt(&self, prompt_id: &str, outcome: PromptOutcome) -> Result<bool> {
        let removed = {
            let mut guard = self.pending.lock().await;
            guard.remove(prompt_id)
        };
        let Some(pending) = removed else {
            return Ok(false);
        };

        let entry = self.store.upsert(&SetPermissionInput {
            service: pending.request.service.clone(),
            client: pending.request.client.clone(),
            client_type: Some(pending.request.client_type),
            auth_value: outcome.auth_value,
            auth_reason: Some(AuthReason::UserConsent),
            indirect_object: Some(pending.request.indirect_object.clone()),
            expires_at: None,
            app_name: Some(pending.request.app_name.clone()),
        })?;

        let _ = apply_flatpak_override(&entry).await;
        if should_revoke(entry.auth_value) {
            let _ = revoke_active_streams(&entry.client, &entry.service).await;
        }
        self.emit_entries_changed();

        for waiter in pending.waiters {
            let _ = waiter.send(outcome.clone());
        }
        Ok(true)
    }

    pub async fn set_permission(&self, input: SetPermissionInput) -> Result<serde_json::Value> {
        let canonical = normalize_service(&input.service)
            .ok_or_else(|| anyhow!("unknown TCC service: {}", input.service))?;
        let normalized = SetPermissionInput {
            service: canonical.to_owned(),
            ..input
        };
        let entry = self.store.upsert(&normalized)?;
        let flatpak_synced = apply_flatpak_override(&entry).await;
        if should_revoke(entry.auth_value) {
            let _ = revoke_active_streams(&entry.client, &entry.service).await;
        }
        self.emit_entries_changed();
        Ok(serde_json::json!({ "entry": entry, "flatpakSynced": flatpak_synced }))
    }

    pub async fn remove_permission(
        &self,
        service: &str,
        client: &str,
        indirect_object: &str,
    ) -> Result<bool> {
        let canonical = normalize_service(service)
            .ok_or_else(|| anyhow!("unknown TCC service: {service}"))?;
        let removed = self.store.remove(canonical, client, indirect_object)?;
        let _ = revoke_active_streams(client, canonical).await;
        self.emit_entries_changed();
        Ok(removed)
    }

    pub async fn reset(&self, service: &str, client: Option<&str>) -> Result<usize> {
        let target = if service.eq_ignore_ascii_case("all") || service.is_empty() {
            "all"
        } else {
            normalize_service(service).ok_or_else(|| anyhow!("unknown TCC service: {service}"))?
        };
        let removed = self.store.reset(target, client)?;
        for entry in &removed {
            let _ = revoke_active_streams(&entry.client, &entry.service).await;
        }
        self.emit_entries_changed();
        Ok(removed.len())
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

pub async fn serve(socket_path: &Path, ctrl: Arc<TccController>) -> Result<()> {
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
    log::info!("yuzu-tccd listening on {}", socket_path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let c = ctrl.clone();
        tokio::spawn(async move {
            if let Err(err) = handle_client(stream, c).await {
                log::debug!("yuzu-tccd IPC client ended: {err:#}");
            }
        });
    }
}

async fn handle_client(stream: UnixStream, ctrl: Arc<TccController>) -> Result<()> {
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
    ctrl: &Arc<TccController>,
) -> Result<serde_json::Value> {
    match method {
        "health" | "/health" => Ok(serde_json::json!({
            "ok": true,
            "daemon": "yuzu-tccd",
            "version": env!("CARGO_PKG_VERSION"),
            "dbPath": ctrl.store.user_path().to_string_lossy(),
            "zeroTrust": true,
        })),
        "tcc.check" => {
            let service = params
                .get("service")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing service"))?;
            let client = params
                .get("client")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing client"))?;
            let indirect = params
                .get("indirectObject")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let canonical = normalize_service(service).unwrap_or(service);
            let auth = ctrl.store.check(canonical, client, indirect, None)?;
            Ok(serde_json::json!({ "authValue": auth }))
        }
        "tcc.request" => {
            let service = params
                .get("service")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing service"))?;
            let client = params
                .get("client")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing client"))?;
            let client_type = params
                .get("clientType")
                .and_then(|v| v.as_str())
                .map(ClientType::parse)
                .unwrap_or(ClientType::BundleId);
            let app_name = params
                .get("appName")
                .and_then(|v| v.as_str())
                .unwrap_or(client)
                .to_owned();
            let usage_description = params
                .get("usageDescription")
                .and_then(|v| v.as_str())
                .map(ToOwned::to_owned);
            let indirect_object = params
                .get("indirectObject")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_owned();
            let target_app_name = params
                .get("targetAppName")
                .and_then(|v| v.as_str())
                .map(ToOwned::to_owned);
            let outcome = ctrl
                .request_permission(
                    service,
                    client,
                    client_type,
                    app_name,
                    usage_description,
                    indirect_object,
                    target_app_name,
                )
                .await?;
            Ok(serde_json::to_value(outcome)?)
        }
        "tcc.respond" => {
            let prompt_id = params
                .get("promptId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing promptId"))?;
            let auth_value = params
                .get("authValue")
                .and_then(|v| v.as_str())
                .map(AuthValue::parse)
                .unwrap_or(AuthValue::Denied);
            let open_settings = params
                .get("openSettings")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let ok = ctrl
                .respond_prompt(
                    prompt_id,
                    PromptOutcome {
                        auth_value,
                        open_settings,
                    },
                )
                .await?;
            Ok(serde_json::json!({ "ok": ok }))
        }
        "tcc.pending" => {
            let guard = ctrl.pending.lock().await;
            let list: Vec<&PromptRequest> = guard.values().map(|p| &p.request).collect();
            Ok(serde_json::json!({ "prompts": list }))
        }
        "tcc.set" => {
            let input: SetPermissionInput = serde_json::from_value(params)?;
            ctrl.set_permission(input).await
        }
        "tcc.remove" => {
            let service = params
                .get("service")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing service"))?;
            let client = params
                .get("client")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing client"))?;
            let indirect = params
                .get("indirectObject")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let removed = ctrl.remove_permission(service, client, indirect).await?;
            Ok(serde_json::json!({ "removed": removed }))
        }
        "tcc.reset" => {
            let service = params
                .get("service")
                .and_then(|v| v.as_str())
                .unwrap_or("all");
            let client = params.get("client").and_then(|v| v.as_str());
            let count = ctrl.reset(service, client).await?;
            Ok(serde_json::json!({ "resetCount": count }))
        }
        "tcc.list" => {
            let service = params
                .get("service")
                .and_then(|v| v.as_str())
                .and_then(normalize_service);
            let entries = ctrl.store.list(service)?;
            Ok(serde_json::json!({ "entries": entries }))
        }
        "tcc.pref.get" => {
            let key = params
                .get("key")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing key"))?;
            let fallback = params
                .get("fallback")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            Ok(serde_json::json!({ "value": ctrl.store.get_bool_pref(key, fallback) }))
        }
        "tcc.pref.set" => {
            let key = params
                .get("key")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing key"))?;
            let value = params
                .get("value")
                .and_then(|v| v.as_bool())
                .ok_or_else(|| anyhow!("missing value"))?;
            ctrl.store.set_bool_pref(key, value)?;
            Ok(serde_json::json!({ "ok": true }))
        }
        "tcc.wine.mounts" => {
            let client = params
                .get("client")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing client"))?;
            let home = params
                .get("home")
                .and_then(|v| v.as_str())
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/tmp".into()))
                });
            let mounts = compute_wine_mounts(&ctrl.store, client, &home);
            Ok(serde_json::json!({ "mounts": mounts }))
        }
        "tcc.sandbox.plan" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let command: Vec<String> = params
                .get("command")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let home = params
                .get("home")
                .and_then(|v| v.as_str())
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/tmp".into()))
                });
            let runtime_dir = params
                .get("runtimeDir")
                .and_then(|v| v.as_str())
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    PathBuf::from(
                        std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".into()),
                    )
                });
            let bundle_dir = params
                .get("bundleDir")
                .and_then(|v| v.as_str())
                .map(PathBuf::from);
            let ro_binds: Vec<String> = params
                .get("roBinds")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let rw_binds: Vec<String> = params
                .get("rwBinds")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let plan = build_sandbox_plan(
                &ctrl.store,
                app_id,
                &command,
                &home,
                &runtime_dir,
                bundle_dir.as_deref(),
                &ro_binds,
                &rw_binds,
            );
            Ok(serde_json::to_value(plan)?)
        }
        other => Err(anyhow!("unknown yuzu-tccd method: {other}")),
    }
}
