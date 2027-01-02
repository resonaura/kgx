// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unix domain socket JSON-RPC 2.0 + progress streaming server (`$XDG_RUNTIME_DIR/yuzu/stored.sock`).

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::{RwLock, broadcast, mpsc};

use crate::backends::{
    AppImageBackend, DistroNativeBackend, FlatpakUserBackend, YuzuRepoBackend,
};
use crate::bundles::{require_app_management_permission, scan_unified_applications};
use crate::db::StoreDb;
use crate::distro::{detect_distro, generate_nix_snippet};
use crate::flathub::{FlathubClient, summarize_ratings};
use crate::model::{
    DistroInfo, InstallProgress, OsUpdateState, PackageBackend, PackageSource, YuzuChannel,
};
use crate::os_updates::{apply_os_updates, check_os_updates};

pub fn default_socket_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_STORED_SOCKET") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("stored.sock")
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

pub struct StoreController {
    pub db: Arc<StoreDb>,
    flathub: Arc<FlathubClient>,
    flatpak: FlatpakUserBackend,
    yuzu_repo: YuzuRepoBackend,
    native: DistroNativeBackend,
    appimage: AppImageBackend,
    distro: RwLock<DistroInfo>,
    os_updates: RwLock<Option<OsUpdateState>>,
    tccd_socket: PathBuf,
    events: broadcast::Sender<serde_json::Value>,
}

impl StoreController {
    pub fn new(db: Arc<StoreDb>, tccd_socket: PathBuf) -> Arc<Self> {
        let flathub = Arc::new(FlathubClient::new());
        let (events, _) = broadcast::channel(128);
        Arc::new(Self {
            flatpak: FlatpakUserBackend::new(flathub.clone()),
            yuzu_repo: YuzuRepoBackend::new(db.clone()),
            native: DistroNativeBackend,
            appimage: AppImageBackend::new(),
            db,
            flathub,
            distro: RwLock::new(detect_distro()),
            os_updates: RwLock::new(None),
            tccd_socket,
            events,
        })
    }

    fn spawn_progress_forwarder(&self) -> mpsc::Sender<InstallProgress> {
        let (tx, mut rx) = mpsc::channel::<InstallProgress>(32);
        let events = self.events.clone();
        tokio::spawn(async move {
            while let Some(p) = rx.recv().await {
                let _ = events.send(serde_json::json!({
                    "event": "store.progress",
                    "progress": p,
                }));
            }
        });
        tx
    }

    async fn resolve_backend(&self, source: PackageSource) -> PackageSource {
        match source {
            PackageSource::Auto => {
                if self.flatpak.is_available().await {
                    PackageSource::Flatpak
                } else if self.native.is_available().await {
                    PackageSource::Native
                } else {
                    PackageSource::YuzuRepo
                }
            }
            other => other,
        }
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

pub async fn serve(socket_path: &Path, ctrl: Arc<StoreController>) -> Result<()> {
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
    log::info!("yuzu-stored listening on {}", socket_path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let c = ctrl.clone();
        tokio::spawn(async move {
            if let Err(err) = handle_client(stream, c).await {
                log::debug!("yuzu-stored IPC client ended: {err:#}");
            }
        });
    }
}

async fn handle_client(stream: UnixStream, ctrl: Arc<StoreController>) -> Result<()> {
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
    ctrl: &Arc<StoreController>,
) -> Result<serde_json::Value> {
    match method {
        "health" | "/health" => {
            let distro = ctrl.distro.read().await.clone();
            Ok(serde_json::json!({
                "ok": true,
                "daemon": "yuzu-stored",
                "version": env!("CARGO_PKG_VERSION"),
                "channel": ctrl.db.channel(),
                "backends": [
                    { "id": ctrl.flatpak.id(), "source": ctrl.flatpak.source() },
                    { "id": ctrl.yuzu_repo.id(), "source": ctrl.yuzu_repo.source() },
                    { "id": ctrl.native.id(), "source": ctrl.native.source() },
                ],
                "distro": distro,
            }))
        }
        "store.distro" => {
            let fresh = detect_distro();
            *ctrl.distro.write().await = fresh.clone();
            Ok(serde_json::to_value(fresh)?)
        }
        "store.discover" => {
            let collection = params
                .get("collection")
                .and_then(|v| v.as_str())
                .unwrap_or("popular");
            let limit = params
                .get("limit")
                .and_then(|v| v.as_u64())
                .unwrap_or(24) as usize;
            let apps = ctrl
                .flathub
                .collection(collection, limit)
                .await
                .unwrap_or_default();
            Ok(serde_json::json!({ "apps": apps }))
        }
        "store.search" => {
            let query = params.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let mut results = ctrl.flatpak.search(query).await.unwrap_or_default();
            if let Ok(yuzu_apps) = ctrl.yuzu_repo.search(query).await {
                results.extend(yuzu_apps);
            }
            if params.get("includeNative").and_then(|v| v.as_bool()).unwrap_or(false) {
                if let Ok(native_apps) = ctrl.native.search(query).await {
                    results.extend(native_apps);
                }
            }
            Ok(serde_json::json!({ "apps": results }))
        }
        "store.details" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let app = ctrl.flathub.appstream(app_id).await?;
            Ok(serde_json::to_value(app)?)
        }
        "store.reviews" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let mut reviews = ctrl.db.list_local_reviews(app_id)?;
            if let Ok(odrs) = ctrl.flathub.fetch_odrs_reviews(app_id).await {
                reviews.extend(odrs);
            }
            let summary = summarize_ratings(&reviews);
            Ok(serde_json::json!({ "reviews": reviews, "summary": summary }))
        }
        "store.review.submit" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let author = params
                .get("author")
                .and_then(|v| v.as_str())
                .unwrap_or("YuzuOS User");
            let rating = params.get("rating").and_then(|v| v.as_u64()).unwrap_or(5) as u8;
            let summary = params.get("summary").and_then(|v| v.as_str()).unwrap_or("");
            let description = params
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let version = params
                .get("version")
                .and_then(|v| v.as_str())
                .unwrap_or("Latest");
            let created =
                ctrl.db
                    .add_local_review(app_id, author, rating, summary, description, version)?;
            Ok(serde_json::to_value(created)?)
        }
        "store.installed" => {
            let mut all = ctrl.flatpak.list_installed().await.unwrap_or_default();
            let projected = scan_unified_applications();
            for item in projected {
                if !all.iter().any(|a| a.id == item.id) {
                    all.push(item);
                }
            }
            Ok(serde_json::json!({ "apps": all }))
        }
        "store.updates" => {
            let mut updates = Vec::new();
            for (id, ver) in ctrl.flatpak.list_updates().await.unwrap_or_default() {
                updates.push(serde_json::json!({
                    "appId": id,
                    "newVersion": ver,
                    "source": PackageSource::Flatpak,
                }));
            }
            for (id, ver) in ctrl.yuzu_repo.list_updates().await.unwrap_or_default() {
                updates.push(serde_json::json!({
                    "appId": id,
                    "newVersion": ver,
                    "source": PackageSource::YuzuRepo,
                }));
            }
            Ok(serde_json::json!({ "updates": updates }))
        }
        "store.install" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let caller = params
                .get("callerClient")
                .and_then(|v| v.as_str())
                .unwrap_or("com.kazumigx.yuzuos.app-store");
            let caller_name = params
                .get("callerName")
                .and_then(|v| v.as_str())
                .unwrap_or("App Store");
            require_app_management_permission(
                &ctrl.tccd_socket,
                caller,
                caller_name,
                &format!("Install “{app_id}” into Applications."),
            )
            .await?;

            let req_source: PackageSource = params
                .get("source")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or(PackageSource::Auto);
            let source = ctrl.resolve_backend(req_source).await;
            let tx = ctrl.spawn_progress_forwarder();

            let installed = match source {
                PackageSource::Flatpak => ctrl.flatpak.install(app_id, tx).await?,
                PackageSource::YuzuRepo => ctrl.yuzu_repo.install(app_id, tx).await?,
                PackageSource::Native => ctrl.native.install(app_id, tx).await?,
                PackageSource::Appimage => {
                    let url = params
                        .get("url")
                        .and_then(|v| v.as_str())
                        .ok_or_else(|| anyhow!("missing AppImage url"))?;
                    let name = params
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or(app_id);
                    ctrl.appimage.install_from_url(app_id, name, url, tx).await?
                }
                _ => ctrl.flatpak.install(app_id, tx).await?,
            };
            Ok(serde_json::to_value(installed)?)
        }
        "store.update" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            require_app_management_permission(
                &ctrl.tccd_socket,
                "com.kazumigx.yuzuos.app-store",
                "App Store",
                &format!("Update “{app_id}” in Applications."),
            )
            .await?;
            let req_source: PackageSource = params
                .get("source")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or(PackageSource::Flatpak);
            let tx = ctrl.spawn_progress_forwarder();
            let updated = match req_source {
                PackageSource::YuzuRepo => ctrl.yuzu_repo.update(app_id, tx).await?,
                PackageSource::Native => ctrl.native.update(app_id, tx).await?,
                _ => ctrl.flatpak.update(app_id, tx).await?,
            };
            Ok(serde_json::to_value(updated)?)
        }
        "store.remove" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            require_app_management_permission(
                &ctrl.tccd_socket,
                "com.kazumigx.yuzuos.app-store",
                "App Store",
                &format!("Remove “{app_id}” from Applications."),
            )
            .await?;
            let req_source: PackageSource = params
                .get("source")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or(PackageSource::Flatpak);
            match req_source {
                PackageSource::YuzuRepo => ctrl.yuzu_repo.remove(app_id).await?,
                PackageSource::Native => ctrl.native.remove(app_id).await?,
                _ => ctrl.flatpak.remove(app_id).await?,
            }
            Ok(serde_json::json!({ "removed": true }))
        }
        "store.channel.get" => Ok(serde_json::json!({
            "channel": ctrl.db.channel(),
            "repoUrl": ctrl.db.repo_url(),
        })),
        "store.channel.set" => {
            if let Some(ch) = params.get("channel").and_then(|v| v.as_str()) {
                ctrl.db.set_channel(YuzuChannel::parse(ch))?;
            }
            if let Some(url) = params.get("repoUrl").and_then(|v| v.as_str()) {
                ctrl.db.set_pref("yuzu_repo_url", url)?;
            }
            Ok(serde_json::json!({
                "channel": ctrl.db.channel(),
                "repoUrl": ctrl.db.repo_url(),
            }))
        }
        "store.nix_snippet" => {
            let app_id = params
                .get("appId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow!("missing appId"))?;
            let flatpak_id = params.get("flatpakId").and_then(|v| v.as_str());
            let nix_attr = params.get("nixAttr").and_then(|v| v.as_str());
            Ok(serde_json::to_value(generate_nix_snippet(
                app_id, flatpak_id, nix_attr,
            ))?)
        }
        "system.updates.check" => {
            let auto = ctrl
                .db
                .get_pref("os_auto_checks")
                .map(|v| v != "0")
                .unwrap_or(true);
            let state = check_os_updates(ctrl.db.channel(), auto).await;
            *ctrl.os_updates.write().await = Some(state.clone());
            let _ = ctrl
                .events
                .send(serde_json::json!({ "event": "system.updates", "state": &state }));
            Ok(serde_json::to_value(state)?)
        }
        "system.updates.install" => {
            let include_fw = params
                .get("includeFirmware")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let msg = apply_os_updates(include_fw).await?;
            let auto = ctrl
                .db
                .get_pref("os_auto_checks")
                .map(|v| v != "0")
                .unwrap_or(true);
            let fresh = check_os_updates(ctrl.db.channel(), auto).await;
            *ctrl.os_updates.write().await = Some(fresh.clone());
            Ok(serde_json::json!({ "message": msg, "state": fresh }))
        }
        "system.updates.prefs" => {
            if let Some(auto) = params.get("automaticChecks").and_then(|v| v.as_bool()) {
                ctrl.db
                    .set_pref("os_auto_checks", if auto { "1" } else { "0" })?;
            }
            if let Some(ch) = params.get("channel").and_then(|v| v.as_str()) {
                ctrl.db.set_channel(YuzuChannel::parse(ch))?;
            }
            let auto = ctrl
                .db
                .get_pref("os_auto_checks")
                .map(|v| v != "0")
                .unwrap_or(true);
            Ok(serde_json::json!({
                "automaticChecks": auto,
                "channel": ctrl.db.channel(),
            }))
        }
        other => Err(anyhow!("unknown yuzu-stored method: {other}")),
    }
}
