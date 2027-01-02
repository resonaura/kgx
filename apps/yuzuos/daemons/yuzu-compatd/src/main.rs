// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-compatd` — Embedded Wine + Proton (`umu-launcher` / `GE-Proton` / Wine-Adobe 2026)
//! zero-friction Windows `.exe` / `.msi` runner & Curated App Store Recipes daemon.

mod model;
mod pe_icon;
mod recipes;
mod rpc;
mod runner;
mod runtime;

use std::fs::{File, OpenOptions};
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::io::AsRawFd;
use std::path::Path;

use anyhow::{Context, Result, bail};

use crate::rpc::{CompatController, default_socket_path, default_tccd_socket, serve};
use crate::runtime::default_compat_root;

struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    fn acquire(dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(dir)?;
        let path = dir.join("compatd.lock");
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-compatd already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let root = default_compat_root();
    let _lock = DaemonLock::acquire(&root)?;
    let ctrl = CompatController::new(root, default_tccd_socket());
    let socket_path = default_socket_path();
    serve(&socket_path, ctrl).await
}
