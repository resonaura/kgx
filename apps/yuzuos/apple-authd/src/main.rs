// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-apple-authd` — persistent native Apple Grand Slam Auth (GSA) + Local Anisette v3 daemon.

mod anisette;
mod gsa;
mod locator;
mod manager;
mod rpc;
mod srp;
mod storage;

use std::sync::Arc;

use anyhow::Result;

use crate::anisette::OmnisetteLocalAnisette;
use crate::gsa::HttpGsaClient;
use crate::locator::NativeLocatorClient;
use crate::manager::AuthManager;
use crate::rpc::{default_socket_path, serve_unix_socket};
use crate::storage::{AuthStorage, DaemonLock};

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let data_dir = AuthStorage::default_dir();
    let _lock = DaemonLock::acquire(&data_dir)?;
    let storage = Arc::new(AuthStorage::open(data_dir)?);
    let identity = storage.load_or_create_identity()?;
    log::info!(
        "yuzu-apple-authd started (device={}…, adi_provisioned={})",
        &identity.device_id[..8.min(identity.device_id.len())],
        storage.is_adi_provisioned()
    );

    let anisette = Arc::new(OmnisetteLocalAnisette::new(storage.clone(), identity));
    let gsa = Arc::new(HttpGsaClient::new()?);
    let auth = Arc::new(AuthManager::new(storage, anisette, gsa)?);
    let locator = Arc::new(NativeLocatorClient::new(auth.clone())?);

    let socket_path = default_socket_path();
    serve_unix_socket(&socket_path, auth, locator).await
}
