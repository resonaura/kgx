// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-mirrord` — Embedded YuzuOS Phone Mirror daemon combining:
//! - Tier 1: CoreDevice RSD over USB & Wi-Fi (`DisplayService` + `UniversalHIDService`)
//! - Tier 2: USB QuickTime capture / AirPlay Mirroring receiver + BlueZ BLE HID (HOGP)
//! - Tier 3: Optional USB ESP32-S3 5-finger HID digitizer + direct Unicode bridge
//! - Hardware VA-API / Quick Sync video decode + named PipeWire `Phone Mirror` audio stream

mod airplay;
mod backend;
mod ble_hid;
mod coredevice;
mod esp32_hid;
mod media;
mod rpc;
mod usbmux;

use std::fs::{File, OpenOptions};
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};

use crate::coredevice::PairingStore;
use crate::rpc::{MirrorController, default_socket_path, serve};

struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    fn acquire(dir: &Path) -> Result<Self> {
        let path = dir.join("mirrord.lock");
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-mirrord already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let store = PairingStore::open(PairingStore::default_dir())?;
    let _lock = DaemonLock::acquire(store.dir())?;
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    let continuity_sock = std::env::var("YUZU_CONTINUITYD_SOCKET")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(&runtime).join("yuzu").join("continuityd.sock"));

    let ctrl = MirrorController::start(store, continuity_sock).await?;
    let socket_path = default_socket_path();
    serve(&socket_path, ctrl).await
}
