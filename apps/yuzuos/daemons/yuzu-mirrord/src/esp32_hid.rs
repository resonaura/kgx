// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Tier 3 (Optional Hardware Enhancement): USB ESP32-S3 HID Multi-Touch Hub implementing the
//! `apple-hid-agent` binary serial protocol:
//! - Opcode `0x0D`: Native 5-finger HID digitizer multi-touch (tap, drag, inertial scroll, pinch)
//! - Opcode `0x10`: Direct UTF-8 Unicode keyboard injection (zero AssistiveTouch cursor!)

use std::path::Path;

use anyhow::Result;
use async_trait::async_trait;
use tokio::io::AsyncWriteExt;

use crate::backend::{
    HardwareButton, InputEvent, MirrorBackend, MirrorDevice, Orientation, TransportMode,
};

pub const ESPRESSIF_USB_VID: u16 = 0x303A;
pub const ESP32_SYNC_MAGIC: [u8; 2] = [0xAA, 0x55];
pub const OPCODE_MULTITOUCH_DIGITIZER: u8 = 0x0D;
pub const OPCODE_DIRECT_UNICODE: u8 = 0x10;
pub const OPCODE_CONSUMER_KEY: u8 = 0x11;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TouchContact {
    pub contact_id: u8,
    pub tip_switch: bool,
    /// Normalized 0..=10000 coordinate space for HID absolute digitizer.
    pub x: u16,
    pub y: u16,
}

fn crc8(bytes: &[u8]) -> u8 {
    let mut crc = 0u8;
    for &b in bytes {
        crc ^= b;
        for _ in 0..8 {
            crc = if (crc & 0x80) != 0 {
                (crc << 1) ^ 0x07
            } else {
                crc << 1
            };
        }
    }
    crc
}

/// Frames a binary packet: `[0xAA, 0x55, opcode, len_lo, len_hi, payload..., crc8]`.
fn frame_packet(opcode: u8, payload: &[u8]) -> Vec<u8> {
    let len = payload.len() as u16;
    let mut out = Vec::with_capacity(6 + payload.len());
    out.extend_from_slice(&ESP32_SYNC_MAGIC);
    out.push(opcode);
    out.extend_from_slice(&len.to_le_bytes());
    out.extend_from_slice(payload);
    let check = crc8(&out[2..]);
    out.push(check);
    out
}

/// Encodes opcode `0x0D` — up to 5 simultaneous HID digitizer contacts.
pub fn encode_digitizer_frame(contacts: &[TouchContact]) -> Vec<u8> {
    let count = contacts.len().min(5);
    let mut payload = Vec::with_capacity(1 + count * 6);
    payload.push(count as u8);
    for c in &contacts[..count] {
        payload.push(c.contact_id);
        payload.push(u8::from(c.tip_switch));
        payload.extend_from_slice(&c.x.min(10_000).to_le_bytes());
        payload.extend_from_slice(&c.y.min(10_000).to_le_bytes());
    }
    frame_packet(OPCODE_MULTITOUCH_DIGITIZER, &payload)
}

/// Encodes opcode `0x10` — direct UTF-8 Unicode text injection.
pub fn encode_unicode_frame(text: &str) -> Vec<u8> {
    frame_packet(OPCODE_DIRECT_UNICODE, text.as_bytes())
}

/// Encodes opcode `0x11` — consumer/system hardware button press.
pub fn encode_hardware_frame(button: HardwareButton) -> Vec<u8> {
    let code: u8 = match button {
        HardwareButton::Home => 0x01,
        HardwareButton::AppSwitcher => 0x02,
        HardwareButton::Spotlight => 0x03,
        HardwareButton::Lock => 0x04,
        HardwareButton::Wake => 0x05,
        HardwareButton::VolumeUp => 0x06,
        HardwareButton::VolumeDown => 0x07,
        HardwareButton::MuteSwitch => 0x08,
    };
    frame_packet(OPCODE_CONSUMER_KEY, &[code])
}

/// Auto-detects an attached USB ESP32-S3 HID bridge (`/dev/ttyACM*` / `/dev/ttyUSB*` with VID `0x303A`).
pub fn detect_esp32_hid_port() -> Option<String> {
    let tty_root = Path::new("/sys/class/tty");
    let entries = std::fs::read_dir(tty_root).ok()?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.starts_with("ttyACM") && !name.starts_with("ttyUSB") {
            continue;
        }
        let dev_path = entry.path().join("device");
        let vid_candidates = [
            dev_path.join("../idVendor"),
            dev_path.join("../../idVendor"),
        ];
        for cand in vid_candidates {
            if let Ok(raw) = std::fs::read_to_string(&cand) {
                if u16::from_str_radix(raw.trim(), 16).ok() == Some(ESPRESSIF_USB_VID) {
                    return Some(format!("/dev/{name}"));
                }
            }
        }
    }
    None
}

fn norm(v: f32) -> u16 {
    (v.clamp(0.0, 1.0) * 10_000.0).round() as u16
}

pub struct Esp32HidBackend {
    port_path: Option<String>,
    file: Option<tokio::fs::File>,
}

impl Esp32HidBackend {
    pub fn new(port_path: Option<String>) -> Self {
        Self { port_path, file: None }
    }

    async fn write_frame(&mut self, frame: &[u8]) {
        if let Some(f) = &mut self.file {
            let _ = f.write_all(frame).await;
            let _ = f.flush().await;
        }
    }
}

#[async_trait]
impl MirrorBackend for Esp32HidBackend {
    fn transport(&self) -> TransportMode {
        TransportMode::Esp32Hid
    }

    fn supports_multitouch(&self) -> bool {
        true
    }

    async fn connect(&mut self, device: &MirrorDevice) -> Result<()> {
        let path = self
            .port_path
            .clone()
            .or_else(|| device.esp32_port.clone())
            .or_else(detect_esp32_hid_port);
        if let Some(p) = path {
            if let Ok(file) = tokio::fs::OpenOptions::new().write(true).open(&p).await {
                self.file = Some(file);
            }
            self.port_path = Some(p);
        }
        Ok(())
    }

    async fn send_input(&mut self, event: &InputEvent) -> Result<()> {
        match event {
            InputEvent::Tap { x, y } => {
                let down = encode_digitizer_frame(&[TouchContact {
                    contact_id: 1,
                    tip_switch: true,
                    x: norm(*x),
                    y: norm(*y),
                }]);
                let up = encode_digitizer_frame(&[TouchContact {
                    contact_id: 1,
                    tip_switch: false,
                    x: norm(*x),
                    y: norm(*y),
                }]);
                self.write_frame(&down).await;
                self.write_frame(&up).await;
            }
            InputEvent::PointerDown { x, y, pointer_id }
            | InputEvent::PointerMove { x, y, pointer_id } => {
                let f = encode_digitizer_frame(&[TouchContact {
                    contact_id: *pointer_id,
                    tip_switch: true,
                    x: norm(*x),
                    y: norm(*y),
                }]);
                self.write_frame(&f).await;
            }
            InputEvent::PointerUp { x, y, pointer_id } => {
                let f = encode_digitizer_frame(&[TouchContact {
                    contact_id: *pointer_id,
                    tip_switch: false,
                    x: norm(*x),
                    y: norm(*y),
                }]);
                self.write_frame(&f).await;
            }
            InputEvent::Pinch { x, y, scale } => {
                let spread = (0.12 * scale.clamp(0.4, 2.5)).min(0.4);
                let f = encode_digitizer_frame(&[
                    TouchContact { contact_id: 1, tip_switch: true, x: norm(*x - spread), y: norm(*y) },
                    TouchContact { contact_id: 2, tip_switch: true, x: norm(*x + spread), y: norm(*y) },
                ]);
                self.write_frame(&f).await;
            }
            InputEvent::Scroll { x, y, dx, dy, .. } => {
                let nx = (*x - dx * 0.002).clamp(0.0, 1.0);
                let ny = (*y - dy * 0.002).clamp(0.0, 1.0);
                let f = encode_digitizer_frame(&[TouchContact {
                    contact_id: 1,
                    tip_switch: true,
                    x: norm(nx),
                    y: norm(ny),
                }]);
                self.write_frame(&f).await;
            }
            InputEvent::Text { text } => {
                self.write_frame(&encode_unicode_frame(text)).await;
            }
            InputEvent::Key { text: Some(t), down: true, .. } if !t.is_empty() => {
                self.write_frame(&encode_unicode_frame(t)).await;
            }
            InputEvent::Hardware { button } => {
                self.write_frame(&encode_hardware_frame(*button)).await;
            }
            InputEvent::Key { .. } => {}
        }
        Ok(())
    }

    async fn set_orientation(&mut self, _orientation: Orientation) -> Result<()> {
        Ok(())
    }

    async fn disconnect(&mut self) -> Result<()> {
        self.file = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn esp32_protocol_encodes_5_finger_0x0d_and_unicode_0x10_with_valid_crc() {
        let f = encode_digitizer_frame(&[
            TouchContact { contact_id: 1, tip_switch: true, x: 2500, y: 5000 },
            TouchContact { contact_id: 2, tip_switch: true, x: 7500, y: 5000 },
        ]);
        assert_eq!(&f[0..2], &ESP32_SYNC_MAGIC);
        assert_eq!(f[2], OPCODE_MULTITOUCH_DIGITIZER);
        assert_eq!(f[5], 2);
        assert_eq!(crc8(&f[2..f.len() - 1]), *f.last().unwrap());

        let u = encode_unicode_frame("Привіт YuzuOS 🍊");
        assert_eq!(u[2], OPCODE_DIRECT_UNICODE);
        let len = u16::from_le_bytes([u[3], u[4]]) as usize;
        assert_eq!(&u[5..5 + len], "Привіт YuzuOS 🍊".as_bytes());
        assert_eq!(crc8(&u[2..u.len() - 1]), *u.last().unwrap());
    }
}
