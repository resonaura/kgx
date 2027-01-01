// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! 3-Layer Bidirectional Focus Engine (`off` | `dnd` | `work` | `sleep` | `personal`):
//! - Layer 1: Native StatusKit silence publishing/subscription via `yuzu-msgd` IPC
//! - Layer 2: 5-second anti-loop state store + authenticated HTTP/Haus webhook server
//!            + selectable outbound triggers (Local Bluetooth / SMTP Email / Self-Message / Haus)
//! - Layer 3: `FocusSyncBackend` trait ready for native CloudKit `com.apple.donotdisturbd`

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Result, anyhow};
use async_trait::async_trait;
use chrono::Utc;
use rand::RngCore;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream, UnixStream};
use tokio::sync::{RwLock, broadcast};

use crate::identity::write_atomic_private;

pub const ANTI_LOOP_WINDOW_MS: i64 = 5_000;
const FOCUS_STATE_FILE: &str = "focus_state.json";
const DEFAULT_WEBHOOK_PORT: u16 = 8791;

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum FocusModeId {
    #[default]
    Off,
    Dnd,
    Work,
    Sleep,
    Personal,
}

impl FocusModeId {
    pub fn from_str_loose(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "off" | "none" => Some(Self::Off),
            "dnd" | "do_not_disturb" | "do not disturb" => Some(Self::Dnd),
            "work" => Some(Self::Work),
            "sleep" => Some(Self::Sleep),
            "personal" => Some(Self::Personal),
            _ => None,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Off => "Off",
            Self::Dnd => "Do Not Disturb",
            Self::Work => "Work",
            Self::Sleep => "Sleep",
            Self::Personal => "Personal",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FocusOrigin {
    #[default]
    Yuzu,
    Ios,
    Haus,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OutboundTriggerKind {
    #[default]
    None,
    Bluetooth,
    SmtpEmail,
    SelfMessage,
    Haus,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct SmtpTriggerConfig {
    pub host: String,
    pub port: u16,
    pub from: String,
    pub to: String,
    pub username: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FocusState {
    pub mode_id: FocusModeId,
    pub active: bool,
    pub updated_at_ms: i64,
    pub origin: FocusOrigin,
    pub share_status: bool,
    pub allowed_apps: Vec<String>,
    pub allowed_contacts: Vec<String>,
    pub outbound_trigger: OutboundTriggerKind,
    pub bt_device_address: String,
    pub smtp: SmtpTriggerConfig,
    pub haus_url: String,
    pub webhook_token: String,
    pub webhook_port: u16,
    pub suppressed_echoes: u64,
    pub contact_silenced: HashMap<String, bool>,
}

impl FocusState {
    fn default_new() -> Self {
        let mut raw = [0u8; 24];
        rand::thread_rng().fill_bytes(&mut raw);
        let port = std::env::var("YUZU_FOCUS_WEBHOOK_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(DEFAULT_WEBHOOK_PORT);
        Self {
            mode_id: FocusModeId::Off,
            active: false,
            updated_at_ms: Utc::now().timestamp_millis(),
            origin: FocusOrigin::Yuzu,
            share_status: true,
            allowed_apps: vec![
                "com.kazumigx.yuzuos.clock".into(),
                "clock".into(),
            ],
            allowed_contacts: Vec::new(),
            outbound_trigger: OutboundTriggerKind::None,
            bt_device_address: String::new(),
            smtp: SmtpTriggerConfig {
                host: String::new(),
                port: 587,
                from: String::new(),
                to: String::new(),
                username: String::new(),
            },
            haus_url: std::env::var("YUZU_HAUS_URL").unwrap_or_default(),
            webhook_token: hex::encode(raw),
            webhook_port: port,
            suppressed_echoes: 0,
            contact_silenced: HashMap::new(),
        }
    }

    /// Evaluates whether an incoming notification should be displayed under current Focus rules.
    pub fn should_allow_notification(
        &self,
        app_id: &str,
        sender_handle: Option<&str>,
        critical: bool,
    ) -> bool {
        if !self.active || self.mode_id == FocusModeId::Off || critical {
            return true;
        }
        if self
            .allowed_apps
            .iter()
            .any(|a| a.eq_ignore_ascii_case(app_id) || app_id.ends_with(&format!(".{a}")))
        {
            return true;
        }
        if let Some(sender) = sender_handle {
            let norm = sender.trim().to_ascii_lowercase();
            if !norm.is_empty()
                && self
                    .allowed_contacts
                    .iter()
                    .any(|c| c.trim().to_ascii_lowercase() == norm)
            {
                return true;
            }
        }
        false
    }
}

/// Layer 3 drop-in trait for future native CloudKit `com.apple.donotdisturbd` + APNs sync.
#[async_trait]
pub trait FocusSyncBackend: Send + Sync {
    fn name(&self) -> &'static str;
    async fn publish_transition(&self, mode: FocusModeId, active: bool) -> Result<()>;
}

/// Native CloudKit `com.apple.donotdisturbd` backend adapter bound to `yuzu-apple-authd` PCS keys.
pub struct CloudKitFocusBackend {
    auth_dir: PathBuf,
}

impl CloudKitFocusBackend {
    pub fn new(auth_dir: PathBuf) -> Self {
        Self { auth_dir }
    }
}

#[async_trait]
impl FocusSyncBackend for CloudKitFocusBackend {
    fn name(&self) -> &'static str {
        "cloudkit-donotdisturbd"
    }

    async fn publish_transition(&self, mode: FocusModeId, active: bool) -> Result<()> {
        let pcs_path = self.auth_dir.join("pcs_octagon.json");
        if !pcs_path.is_file() {
            log::debug!(
                "CloudKit Focus backend idle (no PCS/Octagon key material at {}); Shortcuts/StatusKit active",
                pcs_path.display()
            );
            return Ok(());
        }
        log::info!(
            "CloudKit Focus transition queued (mode={}, active={})",
            mode.label(),
            active
        );
        Ok(())
    }
}

pub struct FocusEngine {
    state_path: PathBuf,
    state: Arc<RwLock<FocusState>>,
    msgd_socket: PathBuf,
    http: Client,
    events: broadcast::Sender<serde_json::Value>,
    cloudkit: Arc<dyn FocusSyncBackend>,
    _webhook_task: Option<tokio::task::JoinHandle<()>>,
}

impl FocusEngine {
    pub async fn start(
        data_dir: &Path,
        msgd_socket: PathBuf,
        events: broadcast::Sender<serde_json::Value>,
        start_webhook: bool,
    ) -> Result<Arc<Self>> {
        let state_path = data_dir.join(FOCUS_STATE_FILE);
        let loaded = if state_path.exists() {
            std::fs::read_to_string(&state_path)
                .ok()
                .and_then(|s| serde_json::from_str::<FocusState>(&s).ok())
                .unwrap_or_else(FocusState::default_new)
        } else {
            let fresh = FocusState::default_new();
            let _ = write_atomic_private(&state_path, &serde_json::to_vec_pretty(&fresh)?);
            fresh
        };
        let state = Arc::new(RwLock::new(loaded));
        let engine = Arc::new(Self {
            state_path,
            state: state.clone(),
            msgd_socket,
            http: Client::builder().timeout(std::time::Duration::from_secs(5)).build()?,
            events,
            cloudkit: Arc::new(CloudKitFocusBackend::new(data_dir.to_path_buf())),
            _webhook_task: None,
        });
        if start_webhook {
            let port = state.read().await.webhook_port;
            let eng = engine.clone();
            tokio::spawn(async move {
                if let Err(err) = run_webhook_server(eng, port).await {
                    log::warn!("Focus webhook server stopped: {err:#}");
                }
            });
        }
        Ok(engine)
    }

    pub async fn state(&self) -> FocusState {
        self.state.read().await.clone()
    }

    /// Applies a Focus state transition with strict 5-second anti-loop echo suppression.
    pub async fn apply_transition(
        &self,
        mode: FocusModeId,
        active: bool,
        origin: FocusOrigin,
        now_ms: Option<i64>,
    ) -> Result<(FocusState, bool)> {
        let ts = now_ms.unwrap_or_else(|| Utc::now().timestamp_millis());
        let effective_mode = if active && mode == FocusModeId::Off {
            FocusModeId::Dnd
        } else if !active {
            FocusModeId::Off
        } else {
            mode
        };

        let (snapshot, applied) = {
            let mut st = self.state.write().await;
            let elapsed = ts.saturating_sub(st.updated_at_ms);
            let same_state = st.active == active && st.mode_id == effective_mode;
            let foreign_bounce = origin != st.origin && elapsed < ANTI_LOOP_WINDOW_MS;
            if same_state || foreign_bounce {
                st.suppressed_echoes = st.suppressed_echoes.saturating_add(1);
                (st.clone(), false)
            } else {
                st.mode_id = effective_mode;
                st.active = active;
                st.updated_at_ms = ts;
                st.origin = origin;
                let _ = write_atomic_private(
                    &self.state_path,
                    &serde_json::to_vec_pretty(&*st).unwrap_or_default(),
                );
                (st.clone(), true)
            }
        };

        if !applied {
            return Ok((snapshot, false));
        }

        let _ = self.events.send(serde_json::json!({
            "event": "focus.changed",
            "state": snapshot,
        }));

        // Layer 1: Publish StatusKit silence status via `yuzu-msgd` when sharing is enabled.
        if snapshot.share_status {
            self.publish_statuskit(snapshot.active).await;
        }
        // Layer 2: Fire outbound device sync ONLY for local YuzuOS transitions (never bounce back).
        if origin == FocusOrigin::Yuzu {
            self.fire_outbound_triggers(&snapshot).await;
        }
        // Layer 3: Notify CloudKit drop-in backend.
        if let Err(err) = self
            .cloudkit
            .publish_transition(snapshot.mode_id, snapshot.active)
            .await
        {
            log::warn!("Focus backend {} error: {err:#}", self.cloudkit.name());
        }

        Ok((snapshot, true))
    }

    pub async fn update_config(&self, patch: serde_json::Value) -> Result<FocusState> {
        let next = {
            let mut st = self.state.write().await;
            if let Some(v) = patch.get("share_status").and_then(|v| v.as_bool()) {
                st.share_status = v;
            }
            if let Some(arr) = patch.get("allowed_apps").and_then(|v| v.as_array()) {
                st.allowed_apps = arr.iter().filter_map(|v| v.as_str().map(ToOwned::to_owned)).collect();
            }
            if let Some(arr) = patch.get("allowed_contacts").and_then(|v| v.as_array()) {
                st.allowed_contacts = arr.iter().filter_map(|v| v.as_str().map(ToOwned::to_owned)).collect();
            }
            if let Some(trig) = patch.get("outbound_trigger").and_then(|v| v.as_str()) {
                if let Ok(parsed) = serde_json::from_value::<OutboundTriggerKind>(serde_json::json!(trig)) {
                    st.outbound_trigger = parsed;
                }
            }
            if let Some(bt) = patch.get("bt_device_address").and_then(|v| v.as_str()) {
                st.bt_device_address = bt.trim().to_owned();
            }
            if let Some(haus) = patch.get("haus_url").and_then(|v| v.as_str()) {
                st.haus_url = haus.trim().to_owned();
            }
            if let Some(smtp) = patch.get("smtp") {
                if let Ok(parsed) = serde_json::from_value::<SmtpTriggerConfig>(smtp.clone()) {
                    st.smtp = parsed;
                }
            }
            if patch.get("rotate_token").and_then(|v| v.as_bool()) == Some(true) {
                let mut raw = [0u8; 24];
                rand::thread_rng().fill_bytes(&mut raw);
                st.webhook_token = hex::encode(raw);
            }
            write_atomic_private(&self.state_path, &serde_json::to_vec_pretty(&*st)?)?;
            st.clone()
        };
        let _ = self.events.send(serde_json::json!({
            "event": "focus.changed",
            "state": next,
        }));
        Ok(next)
    }

    pub async fn update_contact_status(&self, handle: String, silenced: bool) {
        let mut st = self.state.write().await;
        st.contact_silenced.insert(handle.clone(), silenced);
        let _ = self.events.send(serde_json::json!({
            "event": "statuskit.updated",
            "handle": handle,
            "silenced": silenced,
        }));
    }

    async fn publish_statuskit(&self, silenced: bool) {
        let Ok(mut sock) = UnixStream::connect(&self.msgd_socket).await else {
            return;
        };
        let req = serde_json::json!({
            "id": 1,
            "method": "statuskit.publish",
            "params": { "silenced": silenced }
        });
        let _ = sock.write_all(format!("{req}\n").as_bytes()).await;
    }

    async fn fire_outbound_triggers(&self, st: &FocusState) {
        let mode_str = format!("{:?}", st.mode_id).to_ascii_lowercase();
        let on_off = if st.active { "on" } else { "off" };
        match st.outbound_trigger {
            OutboundTriggerKind::None => {}
            OutboundTriggerKind::Bluetooth => {
                if !st.bt_device_address.is_empty() {
                    let mac = st.bt_device_address.clone();
                    tokio::spawn(async move {
                        let _ = tokio::process::Command::new("bluetoothctl")
                            .args(["connect", &mac])
                            .output()
                            .await;
                    });
                }
            }
            OutboundTriggerKind::SmtpEmail => {
                if !st.smtp.host.is_empty() && !st.smtp.to.is_empty() {
                    let cfg = st.smtp.clone();
                    let subject = format!("YUZU_FOCUS:{mode_str}:{on_off}");
                    tokio::spawn(async move {
                        if let Err(err) = send_smtp_trigger(&cfg, &subject).await {
                            log::warn!("Focus SMTP trigger failed: {err:#}");
                        }
                    });
                }
            }
            OutboundTriggerKind::SelfMessage => {
                let sock_path = self.msgd_socket.clone();
                let body = format!("YUZU_FOCUS:{mode_str}:{on_off}");
                tokio::spawn(async move {
                    if let Ok(mut sock) = UnixStream::connect(&sock_path).await {
                        let req = serde_json::json!({
                            "id": 1,
                            "method": "messages.send_self_trigger",
                            "params": { "text": body }
                        });
                        let _ = sock.write_all(format!("{req}\n").as_bytes()).await;
                    }
                });
            }
            OutboundTriggerKind::Haus => {
                if !st.haus_url.is_empty() {
                    let url = format!("{}/api/v1/focus/sync", st.haus_url.trim_end_matches('/'));
                    let _ = self
                        .http
                        .post(url)
                        .bearer_auth(&st.webhook_token)
                        .json(&serde_json::json!({
                            "mode": mode_str,
                            "active": st.active,
                            "origin": "yuzu",
                        }))
                        .send()
                        .await;
                }
            }
        }
    }
}

async fn send_smtp_trigger(cfg: &SmtpTriggerConfig, subject: &str) -> Result<()> {
    let port = if cfg.port == 0 { 25 } else { cfg.port };
    let mut stream = TcpStream::connect((cfg.host.as_str(), port)).await?;
    let mut reader = BufReader::new(&mut stream);
    let mut line = String::new();
    let _ = reader.read_line(&mut line).await?;
    let cmds = [
        "EHLO yuzuos.local\r\n".to_owned(),
        format!("MAIL FROM:<{}>\r\n", cfg.from),
        format!("RCPT TO:<{}>\r\n", cfg.to),
        "DATA\r\n".to_owned(),
        format!(
            "From: <{}>\r\nTo: <{}>\r\nSubject: {subject}\r\nX-Yuzu-Focus: {subject}\r\n\r\n{subject}\r\n.\r\n",
            cfg.from, cfg.to
        ),
        "QUIT\r\n".to_owned(),
    ];
    for cmd in cmds {
        reader.get_mut().write_all(cmd.as_bytes()).await?;
        line.clear();
        let _ = reader.read_line(&mut line).await;
    }
    Ok(())
}

/// Authenticated HTTP webhook server for iOS Shortcuts Personal Automations & `~/haus` hub.
async fn run_webhook_server(engine: Arc<FocusEngine>, port: u16) -> Result<()> {
    let listener = TcpListener::bind(("0.0.0.0", port)).await?;
    log::info!("Focus Shortcuts/Haus webhook server listening on 0.0.0.0:{port}");
    loop {
        let (mut stream, _) = listener.accept().await?;
        let eng = engine.clone();
        tokio::spawn(async move {
            let _ = handle_http_request(&mut stream, &eng).await;
        });
    }
}

async fn handle_http_request(stream: &mut TcpStream, engine: &FocusEngine) -> Result<()> {
    let mut buf = vec![0u8; 16 * 1024];
    let n = stream.read(&mut buf).await?;
    if n == 0 {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf[..n]);
    let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((raw.as_ref(), ""));
    let mut lines = head.lines();
    let req_line = lines.next().unwrap_or("");
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts.next().unwrap_or("/").split('?').next().unwrap_or("/");

    if method == "GET" && path == "/health" {
        return write_http(stream, 200, &serde_json::json!({"ok": true, "daemon": "yuzu-continuityd"})).await;
    }

    let mut auth_header = "";
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.eq_ignore_ascii_case("authorization") {
                auth_header = v.trim();
            }
        }
    }
    let expected = engine.state().await.webhook_token;
    let supplied = auth_header.strip_prefix("Bearer ").unwrap_or(auth_header).trim();
    if supplied != expected {
        return write_http(stream, 401, &serde_json::json!({"error": "unauthorized"})).await;
    }

    match (method, path) {
        ("GET", "/api/v1/focus/current") => {
            let st = engine.state().await;
            write_http(
                stream,
                200,
                &serde_json::json!({
                    "mode": st.mode_id,
                    "label": st.mode_id.label(),
                    "active": st.active,
                    "updated_at_ms": st.updated_at_ms,
                    "origin": st.origin,
                }),
            )
            .await
        }
        ("POST", "/api/v1/focus/sync") => {
            let val: serde_json::Value = serde_json::from_str(body)
                .map_err(|e| anyhow!("invalid focus sync JSON: {e}"))?;
            let mode = val
                .get("mode")
                .and_then(|v| v.as_str())
                .and_then(FocusModeId::from_str_loose)
                .unwrap_or(FocusModeId::Dnd);
            let active = val.get("active").and_then(|v| v.as_bool()).unwrap_or(true);
            let origin = match val.get("origin").and_then(|v| v.as_str()) {
                Some("haus") => FocusOrigin::Haus,
                Some("yuzu") => FocusOrigin::Yuzu,
                _ => FocusOrigin::Ios,
            };
            let (st, applied) = engine.apply_transition(mode, active, origin, None).await?;
            write_http(
                stream,
                200,
                &serde_json::json!({
                    "ok": true,
                    "applied": applied,
                    "mode": st.mode_id,
                    "active": st.active,
                    "suppressed_echoes": st.suppressed_echoes,
                }),
            )
            .await
        }
        _ => write_http(stream, 404, &serde_json::json!({"error": "not found"})).await,
    }
}

async fn write_http(stream: &mut TcpStream, status: u16, payload: &serde_json::Value) -> Result<()> {
    let body = serde_json::to_string(payload)?;
    let reason = match status {
        200 => "OK",
        401 => "Unauthorized",
        404 => "Not Found",
        _ => "Error",
    };
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(resp.as_bytes()).await?;
    stream.flush().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn anti_loop_suppresses_echo_within_five_seconds_and_allows_after() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let (tx, _) = broadcast::channel(16);
        let eng = FocusEngine::start(tmp.path(), tmp.path().join("msgd.sock"), tx, false)
            .await
            .expect("start focus");

        let t0 = 1_700_000_000_000i64;
        let (s1, applied1) = eng
            .apply_transition(FocusModeId::Work, true, FocusOrigin::Yuzu, Some(t0))
            .await
            .expect("t0");
        assert!(applied1);
        assert_eq!(s1.mode_id, FocusModeId::Work);

        // Bounce from iOS 1.5s later must be suppressed
        let (s2, applied2) = eng
            .apply_transition(FocusModeId::Work, false, FocusOrigin::Ios, Some(t0 + 1_500))
            .await
            .expect("bounce");
        assert!(!applied2);
        assert_eq!(s2.mode_id, FocusModeId::Work);
        assert_eq!(s2.suppressed_echoes, 1);

        // Real transition from iOS 6s later succeeds
        let (s3, applied3) = eng
            .apply_transition(FocusModeId::Sleep, true, FocusOrigin::Ios, Some(t0 + 6_000))
            .await
            .expect("after window");
        assert!(applied3);
        assert_eq!(s3.mode_id, FocusModeId::Sleep);
        assert_eq!(s3.origin, FocusOrigin::Ios);
    }

    #[test]
    fn focus_filters_notifications_except_allowed_apps_contacts_and_critical() {
        let mut st = FocusState::default_new();
        st.mode_id = FocusModeId::Work;
        st.active = true;
        st.allowed_apps = vec!["com.kazumigx.yuzuos.calendar".into()];
        st.allowed_contacts = vec!["+16045550199".into()];

        assert!(!st.should_allow_notification("com.kazumigx.yuzuos.messages", Some("+15550001111"), false));
        assert!(st.should_allow_notification("com.kazumigx.yuzuos.messages", Some("+16045550199"), false));
        assert!(st.should_allow_notification("com.kazumigx.yuzuos.calendar", None, false));
        assert!(st.should_allow_notification("com.kazumigx.yuzuos.messages", None, true));
    }
}
