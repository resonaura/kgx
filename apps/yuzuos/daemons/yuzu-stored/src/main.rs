// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-stored` — YuzuOS Multi-Distro Safe Package Engine & System Software Update Daemon.

mod backends;
mod bundles;
mod db;
mod distro;
mod flathub;
mod model;
mod os_updates;
mod rpc;
mod yuzu_repo;

use std::fs::{File, OpenOptions};
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::io::AsRawFd;
use std::path::Path;
use std::sync::Arc;

use anyhow::{Context, Result, bail};

use crate::db::{StoreDb, default_data_dir};
use crate::rpc::{StoreController, default_socket_path, default_tccd_socket, serve};

struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    fn acquire(dir: &Path) -> Result<Self> {
        let path = dir.join("stored.lock");
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-stored already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let db = Arc::new(StoreDb::open(default_data_dir().join("store.db"))?);
    let _lock = DaemonLock::acquire(db.dir())?;
    let ctrl = StoreController::new(db, default_tccd_socket());
    let socket_path = default_socket_path();
    serve(&socket_path, ctrl).await
}
