// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-continuityd` — YuzuOS Shared Clipboard (BLE Handoff + Rapport `_companion-link._tcp` +
//! `~/haus` P2P) and 3-layer Bidirectional Focus daemon.

mod ble_handoff;
mod clipboard;
mod focus;
mod identity;
mod opack;
mod rapport;
mod rpc;

use std::path::PathBuf;
use std::sync::Arc;

use anyhow::Result;
use tokio::sync::{RwLock, broadcast};

use crate::clipboard::SharedClipboardEngine;
use crate::focus::FocusEngine;
use crate::identity::{DaemonLock, IdentityStore};
use crate::rpc::{ContinuityContext, default_socket_path, serve};

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let data_dir = IdentityStore::default_dir();
    let _lock = DaemonLock::acquire(&data_dir)?;
    let store = Arc::new(IdentityStore::open(data_dir.clone())?);
    let rapport_id = Arc::new(RwLock::new(store.load_or_create_rapport()?));

    let (events_tx, _) = broadcast::channel(256);
    let bind_addr = std::env::var("YUZU_RAPPORT_BIND").unwrap_or_else(|_| "0.0.0.0:0".into());
    let clipboard = Arc::new(
        SharedClipboardEngine::start(rapport_id.clone(), events_tx.clone(), &bind_addr).await?,
    );

    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    let msgd_socket = std::env::var("YUZU_MSGD_SOCKET")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(&runtime).join("yuzu").join("msgd.sock"));
    let focus = FocusEngine::start(store.dir(), msgd_socket, events_tx.clone(), true).await?;

    let ctx = Arc::new(ContinuityContext {
        store,
        identity: rapport_id,
        clipboard,
        focus,
        events: events_tx,
    });
    let socket_path = default_socket_path();
    serve(&socket_path, ctx).await
}
