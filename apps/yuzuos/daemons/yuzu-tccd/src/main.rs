// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-tccd` — Zero-Trust YuzuOS TCC Permissions Daemon.
//!
//! Enforces first-use user consent for EVERY app (including YuzuOS built-in system apps),
//! persists decisions in SQLite (`~/.local/share/yuzu-tccd/tcc.db`), and enforces policies
//! via Landlock LSM, Bubblewrap bind-mount isolation, live `flatpak override --user` updates,
//! and PipeWire/WirePlumber active stream cutoff.

mod db;
mod flatpak;
mod model;
mod rpc;
mod sandbox;
mod wireplumber;

use std::fs::{File, OpenOptions};
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};

use crate::db::{SYSTEM_TCC_DB_PATH, TccStore, default_user_db_path};
use crate::rpc::{TccController, default_socket_path, serve};

struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    fn acquire(dir: &Path) -> Result<Self> {
        let path = dir.join("tccd.lock");
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-tccd already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    // Optional Landlock-confined exec wrapper mode: `yuzu-tccd --exec-confined <app_id> -- <cmd...>`
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--exec-confined") {
        return exec_confined(&args[2..]);
    }

    let store = TccStore::open(default_user_db_path(), PathBuf::from(SYSTEM_TCC_DB_PATH))?;
    let _lock = DaemonLock::acquire(store.dir())?;
    let ctrl = TccController::new(store);
    let socket_path = default_socket_path();
    serve(&socket_path, ctrl).await
}

fn exec_confined(args: &[String]) -> Result<()> {
    let Some(app_id) = args.first() else {
        bail!("usage: yuzu-tccd --exec-confined <app_id> -- <command...>");
    };
    let sep = args
        .iter()
        .position(|a| a == "--")
        .ok_or_else(|| anyhow::anyhow!("missing `--` separator before command"))?;
    let cmd = &args[sep + 1..];
    if cmd.is_empty() {
        bail!("missing command after `--`");
    }
    let store = TccStore::open(default_user_db_path(), PathBuf::from(SYSTEM_TCC_DB_PATH))?;
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/tmp".into()));
    let runtime = PathBuf::from(std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".into()));
    let plan = sandbox::build_sandbox_plan(&store, app_id, cmd, &home, &runtime, None, &[], &[]);
    let _landlock_active = sandbox::apply_landlock_rules(&plan.landlock_rules);

    use std::os::unix::process::CommandExt;
    let err = std::process::Command::new(&cmd[0]).args(&cmd[1..]).exec();
    Err(err).with_context(|| format!("exec {}", cmd[0]))
}
