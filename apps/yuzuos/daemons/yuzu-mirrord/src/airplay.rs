// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Supervise the system AirPlay receiver. Only the receiving process publishes DNS-SD.

use crate::backend::{InputEvent, MirrorBackend, MirrorDevice, Orientation, TransportMode};
use crate::ble_hid::BleHidPeripheral;
use anyhow::Result;
use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::RwLock;

// The player owns DNS-SD, session negotiation, audio and a Wayland surface. Frames never
// pass through the shell's JSON event stream. Keep client details and PINs out of logs.
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;
use tokio::sync::watch;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Availability {
    Off,
    Ready,
    Failed,
}

pub const PORT: u16 = 7001;
const BASE: &str = "7000";

fn player(name: &str) -> Command {
    // UxPlay writes the challenge to its console. Flush the pipe before the client times out.
    #[cfg(target_os = "linux")]
    let mut command = {
        let mut line_buffered = Command::new("stdbuf");
        line_buffered.args(["-oL", "uxplay"]);
        line_buffered
    };
    #[cfg(not(target_os = "linux"))]
    let mut command = Command::new("uxplay");
    command.args(["-n", name, "-nh", "-pin", "-p", BASE, "-nofreeze"]);
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        command.args(["-vs", "waylandsink"]);
    }
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(target_os = "linux")]
    {
        let parent = std::process::id();
        // SAFETY: only async-signal-safe system calls between fork and exec. A daemon
        // killed by the session manager cannot leave behind a second receiver.
        unsafe {
            command.pre_exec(move || {
                if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                if libc::getppid() as u32 != parent {
                    return Err(std::io::ErrorKind::Interrupted.into());
                }
                Ok(())
            });
        }
    }
    command
}

fn challenge(line: &[u8]) -> Option<&str> {
    let line = std::str::from_utf8(line).ok()?.trim();
    let pin = line
        .strip_prefix("*** CLIENT MUST NOW ENTER PIN = \"")?
        .strip_suffix("\" AS AIRPLAY PASSWORD")?;
    (pin.len() == 4 && pin.bytes().all(|d| d.is_ascii_digit())).then_some(pin)
}

#[cfg(target_os = "linux")]
async fn show_challenge(pin: &str) -> Result<()> {
    use std::collections::HashMap;
    use zbus::{Connection, Proxy, fdo::DBusProxy, zvariant::Value};

    const NAME: &str = "org.freedesktop.Notifications";
    let bus = Connection::session().await?;
    // Close only on the same shell instance. Numeric notification IDs restart at login.
    let owner = DBusProxy::new(&bus)
        .await?
        .get_name_owner(NAME.try_into()?)
        .await?;
    let proxy = Proxy::new(&bus, owner, "/org/freedesktop/Notifications", NAME).await?;
    let hints = HashMap::from([
        ("transient", Value::from(true)),
        ("urgency", Value::from(2u8)),
    ]);
    let id: u32 = proxy
        .call(
            "Notify",
            &(
                "Phone Mirror",
                0u32,
                "",
                "AirPlay",
                pin,
                Vec::<&str>::new(),
                hints,
                45000i32,
            ),
        )
        .await?;
    tokio::time::sleep(Duration::from_secs(45)).await;
    proxy.call::<_, _, ()>("CloseNotification", &(id,)).await?;
    Ok(())
}

fn drain(output: impl tokio::io::AsyncRead + Unpin + Send + 'static) {
    use tokio::io::{AsyncBufReadExt, BufReader};
    tokio::spawn(async move {
        let mut lines = BufReader::new(output).split(b'\n');
        while let Ok(Some(line)) = lines.next_segment().await {
            #[cfg(target_os = "linux")]
            if let Some(pin) = challenge(&line) {
                let pin = pin.to_owned();
                tokio::spawn(async move {
                    if show_challenge(&pin).await.is_err() {
                        log::warn!("AirPlay challenge notification unavailable");
                    }
                });
            }
        }
    });
}

// Check the local registration, not a similarly named device on someone else's network.
async fn advertised() -> bool {
    let browse = Command::new("avahi-browse")
        .args(["-crpt", "_airplay._tcp"])
        .kill_on_drop(true)
        .output();
    let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(3), browse).await else {
        return false;
    };
    String::from_utf8_lossy(&out.stdout).lines().any(|line| {
        line.starts_with("=;lo;")
            && line.split(';').nth(8).and_then(|s| s.parse().ok()) == Some(PORT)
    })
}

pub fn supervise(name: String) -> (watch::Sender<bool>, watch::Receiver<Availability>) {
    let (enable, mut enabled) = watch::channel(true);
    let (tx, rx) = watch::channel(Availability::Off);
    tokio::spawn(async move {
        let mut backoff = 1;
        loop {
            if !*enabled.borrow_and_update() {
                tx.send_replace(Availability::Off);
                if enabled.changed().await.is_err() {
                    break;
                }
                continue;
            }
            if let Ok(mut child) = player(&name).spawn() {
                if let Some(out) = child.stdout.take() {
                    drain(out);
                }
                if let Some(err) = child.stderr.take() {
                    drain(err);
                }
                let mut misses = 0;
                let mut wait = 2;
                loop {
                    tokio::select! {
                        _ = child.wait() => break,
                        changed = enabled.changed() => {
                            let _ = child.kill().await;
                            if changed.is_err() { return; }
                            break;
                        }
                        _ = tokio::time::sleep(Duration::from_secs(wait)) => {
                            if advertised().await {
                                if *tx.borrow() != Availability::Ready {
                                    tx.send_replace(Availability::Ready);
                                }
                                misses = 0;
                                backoff = 1;
                                wait = 30;
                            } else {
                                misses += 1;
                                if misses >= 3 {
                                    let _ = child.kill().await;
                                    break;
                                }
                                wait = 2;
                            }
                        }
                    }
                }
            }
            if !*enabled.borrow() {
                continue;
            }
            tx.send_replace(Availability::Failed);
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(backoff)) => {}
                changed = enabled.changed() => if changed.is_err() { break; },
            }
            backoff = (backoff * 2).min(30);
        }
    });
    (enable, rx)
}

/// Tier 2 combined backend: pairs USB QuickTime capture or AirPlay Mirroring video with
/// embedded BlueZ BLE HID (Mouse + Keyboard) input.
pub struct Tier2FallbackBackend {
    mode: TransportMode,
    ble_hid: Arc<RwLock<BleHidPeripheral>>,
}

impl Tier2FallbackBackend {
    pub fn new(mode: TransportMode, ble_hid: Arc<RwLock<BleHidPeripheral>>) -> Self {
        Self { mode, ble_hid }
    }
}

#[async_trait]
impl MirrorBackend for Tier2FallbackBackend {
    fn transport(&self) -> TransportMode {
        self.mode
    }

    fn supports_multitouch(&self) -> bool {
        false
    }

    async fn connect(&mut self, _device: &MirrorDevice) -> Result<()> {
        self.ble_hid.write().await.start_advertising().await?;
        Ok(())
    }

    async fn send_input(&mut self, event: &InputEvent) -> Result<()> {
        self.ble_hid.write().await.handle_input(event).await
    }

    async fn set_orientation(&mut self, _orientation: Orientation) -> Result<()> {
        Ok(())
    }

    async fn disconnect(&mut self) -> Result<()> {
        // Always pause/tear down BLE HID advertising on disconnect so AirPods & Continuity stay healthy.
        self.ble_hid.write().await.stop_advertising().await;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use ed25519_dalek::SigningKey;
    use rand::rngs::OsRng;
    /// AirPlay Mirroring feature flags: Video + Screen + Audio + H.264 + BT.709 1080p60 + Unified.
    pub const AIRPLAY_FEATURES_HEX: &str = "0x5A7FFFF7,0x1E";

    #[derive(Clone, Debug)]
    pub struct AirPlayAdvertConfig {
        pub display_name: String,
        pub device_id: String,
        pub port: u16,
        pub public_key_hex: String,
    }

    impl AirPlayAdvertConfig {
        pub fn generate(display_name: String, port: u16) -> Self {
            let key = SigningKey::generate(&mut OsRng);
            let pub_bytes = key.verifying_key().to_bytes();
            let device_id = format!(
                "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                pub_bytes[0] | 0x02,
                pub_bytes[1],
                pub_bytes[2],
                pub_bytes[3],
                pub_bytes[4],
                pub_bytes[5]
            );
            Self {
                display_name,
                device_id,
                port,
                public_key_hex: hex::encode(pub_bytes),
            }
        }

        pub fn airplay_txt_records(&self) -> Vec<String> {
            vec![
                format!("deviceid={}", self.device_id),
                format!("features={AIRPLAY_FEATURES_HEX}"),
                "flags=0x4".into(),
                "model=YuzuOS1,1".into(),
                format!("pk={}", self.public_key_hex),
                "pi=2e388006-13ba-4041-9a67-25dd4a43d536".into(),
                "srcvers=220.68".into(),
                "vv=2".into(),
            ]
        }
    }

    /// Parses an AirPlay Mirroring 128-byte binary stream packet header (`payload_size`, `payload_type`, `pts_ns`).
    pub fn parse_airplay_mirror_header(hdr: &[u8; 128]) -> (usize, u16, u64) {
        let payload_size = u32::from_le_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]) as usize;
        let payload_type = u16::from_le_bytes([hdr[4], hdr[5]]);
        let pts_ns = u64::from_le_bytes([
            hdr[8], hdr[9], hdr[10], hdr[11], hdr[12], hdr[13], hdr[14], hdr[15],
        ]);
        (payload_size, payload_type, pts_ns)
    }

    #[test]
    fn accepts_only_the_receivers_exact_challenge() {
        let line = b"*** CLIENT MUST NOW ENTER PIN = \"0123\" AS AIRPLAY PASSWORD";
        assert_eq!(super::challenge(line), Some("0123"));
        assert_eq!(super::challenge(b"device = 1234"), None);
        assert_eq!(
            super::challenge(&[b"device ".as_slice(), line].concat()),
            None
        );
        let mut malformed = *line;
        malformed[33] = b'x';
        assert_eq!(super::challenge(&malformed), None);
    }

    #[test]
    fn receiver_requires_pin_and_keeps_name_as_one_arg() {
        let cmd = player("Study Room");
        let args: Vec<_> = cmd.as_std().get_args().collect();
        assert!(args.contains(&std::ffi::OsStr::new("-pin")));
        assert!(args.windows(2).any(|pair| pair == ["-n", "Study Room"]));
        assert_eq!(PORT, BASE.parse::<u16>().unwrap() + 1);
    }

    #[test]
    fn airplay_advert_generates_valid_bt709_txt_and_parses_mirror_header() {
        let cfg = AirPlayAdvertConfig::generate("YuzuOS".into(), 7000);
        let txt = cfg.airplay_txt_records();
        assert!(
            txt.iter()
                .any(|t| t == &format!("features={AIRPLAY_FEATURES_HEX}"))
        );
        assert!(txt.iter().any(|t| t.starts_with("pk=")));

        let mut hdr = [0u8; 128];
        hdr[0..4].copy_from_slice(&4096u32.to_le_bytes());
        hdr[4..6].copy_from_slice(&0u16.to_le_bytes());
        hdr[8..16].copy_from_slice(&1_234_000_000u64.to_le_bytes());
        assert_eq!(parse_airplay_mirror_header(&hdr), (4096, 0, 1_234_000_000));
    }
}
