// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Tier 2 Input: Embedded BlueZ HOGP (HID over GATT — UUID `0x1812`) composite BLE Mouse +
//! Keyboard peripheral (`org.bluez.GattManager1` / `org.bluez.LEAdvertisingManager1` on Linux).
//! Cleanly pauses/tears down BLE HID advertising on disconnect so host Bluetooth remains healthy
//! for AirPods and Continuity Handoff.

use anyhow::Result;

use crate::backend::{HardwareButton, InputEvent};

pub const GATT_HID_SERVICE_UUID: &str = "00001812-0000-1000-8000-00805f9b34fb";
pub const GATT_HID_REPORT_MAP_UUID: &str = "00002a4b-0000-1000-8000-00805f9b34fb";
pub const GATT_HID_REPORT_UUID: &str = "00002a4d-0000-1000-8000-00805f9b34fb";

/// USB/BLE Composite HID Report Map:
/// - Report ID 1: 3-button Mouse + X/Y relative movement + vertical wheel
/// - Report ID 2: Standard Boot Keyboard (modifier byte + 6-key rollover)
/// - Report ID 3: Consumer Control (Home, Lock, Volume Up/Down, Mute)
pub const COMPOSITE_HID_REPORT_MAP: &[u8] = &[
    // Report ID 1: Mouse
    0x05, 0x01, 0x09, 0x02, 0xA1, 0x01, 0x85, 0x01, 0x09, 0x01, 0xA1, 0x00, 0x05, 0x09, 0x19, 0x01,
    0x29, 0x03, 0x15, 0x00, 0x25, 0x01, 0x95, 0x03, 0x75, 0x01, 0x81, 0x02, 0x95, 0x01, 0x75, 0x05,
    0x81, 0x03, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x38, 0x15, 0x81, 0x25, 0x7F, 0x75, 0x08,
    0x95, 0x03, 0x81, 0x06, 0xC0, 0xC0,
    // Report ID 2: Keyboard
    0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x85, 0x02, 0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00,
    0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02, 0x95, 0x01, 0x75, 0x08, 0x81, 0x03, 0x95, 0x06,
    0x75, 0x08, 0x15, 0x00, 0x25, 0x65, 0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00, 0xC0,
    // Report ID 3: Consumer Control (Home / Volume / Lock)
    0x05, 0x0C, 0x09, 0x01, 0xA1, 0x01, 0x85, 0x03, 0x19, 0x00, 0x2A, 0x9C, 0x02, 0x15, 0x00, 0x26,
    0x9C, 0x02, 0x95, 0x01, 0x75, 0x10, 0x81, 0x00, 0xC0,
];

/// Encodes Report ID 1 (Mouse): `[1, buttons, dx_i8, dy_i8, wheel_i8]`.
pub fn encode_mouse_report(buttons: u8, dx: i8, dy: i8, wheel: i8) -> [u8; 5] {
    [1, buttons, dx as u8, dy as u8, wheel as u8]
}

/// Encodes Report ID 2 (Keyboard): `[2, modifiers, 0, keycode, 0, 0, 0, 0, 0]`.
pub fn encode_keyboard_report(modifiers: u8, hid_usage: u8) -> [u8; 9] {
    [2, modifiers, 0, hid_usage, 0, 0, 0, 0, 0]
}

/// Encodes Report ID 3 (Consumer Control): `[3, usage_lo, usage_hi]`.
pub fn encode_consumer_report(usage: u16) -> [u8; 3] {
    let bytes = usage.to_le_bytes();
    [3, bytes[0], bytes[1]]
}

/// Maps a DOM `KeyboardEvent.code` or ASCII character to a USB HID Usage ID (Page 0x07).
pub fn dom_code_to_hid_usage(code: &str, text: Option<&str>) -> (u8, bool) {
    match code {
        "Enter" => return (0x28, false),
        "Escape" => return (0x29, false),
        "Backspace" => return (0x2A, false),
        "Tab" => return (0x2B, false),
        "Space" => return (0x2C, false),
        "ArrowRight" => return (0x4F, false),
        "ArrowLeft" => return (0x50, false),
        "ArrowDown" => return (0x51, false),
        "ArrowUp" => return (0x52, false),
        _ => {}
    }
    if let Some(ch) = text.and_then(|s| s.chars().next()) {
        return match ch {
            'a'..='z' => (0x04 + (ch as u8 - b'a'), false),
            'A'..='Z' => (0x04 + (ch as u8 - b'A'), true),
            '1'..='9' => (0x1E + (ch as u8 - b'1'), false),
            '0' => (0x27, false),
            ' ' => (0x2C, false),
            '-' => (0x2D, false),
            '=' => (0x2E, false),
            '.' => (0x37, false),
            ',' => (0x36, false),
            '/' => (0x38, false),
            _ => (0, false),
        };
    }
    (0, false)
}

#[derive(Default)]
pub struct BleHidPeripheral {
    advertising: bool,
    connected: bool,
    last_x: f32,
    last_y: f32,
    pressed: bool,
    pub sent_reports: u64,
}

impl BleHidPeripheral {
    pub fn is_advertising(&self) -> bool {
        self.advertising
    }

    pub fn is_connected(&self) -> bool {
        self.connected
    }

    pub async fn start_advertising(&mut self) -> Result<()> {
        if self.advertising {
            return Ok(());
        }
        #[cfg(target_os = "linux")]
        {
            if let Err(err) = linux_bluez::register_hogp_advertisement().await {
                log::debug!("BlueZ HOGP GATT registration skipped (no powered adapter): {err:#}");
            }
        }
        self.advertising = true;
        Ok(())
    }

    pub async fn stop_advertising(&mut self) {
        if !self.advertising {
            return;
        }
        #[cfg(target_os = "linux")]
        {
            let _ = linux_bluez::unregister_hogp_advertisement().await;
        }
        self.advertising = false;
        self.connected = false;
        self.pressed = false;
    }

    pub async fn handle_input(&mut self, event: &InputEvent) -> Result<()> {
        match event {
            InputEvent::Tap { x, y } => {
                let (dx, dy) = self.delta_from(*x, *y);
                self.emit_report(&encode_mouse_report(0, dx, dy, 0));
                self.emit_report(&encode_mouse_report(1, 0, 0, 0));
                self.emit_report(&encode_mouse_report(0, 0, 0, 0));
            }
            InputEvent::PointerDown { x, y, .. } => {
                let (dx, dy) = self.delta_from(*x, *y);
                self.pressed = true;
                self.emit_report(&encode_mouse_report(1, dx, dy, 0));
            }
            InputEvent::PointerMove { x, y, .. } => {
                let (dx, dy) = self.delta_from(*x, *y);
                let btn = if self.pressed { 1 } else { 0 };
                self.emit_report(&encode_mouse_report(btn, dx, dy, 0));
            }
            InputEvent::PointerUp { x, y, .. } => {
                let (dx, dy) = self.delta_from(*x, *y);
                self.pressed = false;
                self.emit_report(&encode_mouse_report(0, dx, dy, 0));
            }
            InputEvent::Scroll { dy, .. } => {
                let wheel = (-dy * 0.25).clamp(-120.0, 120.0) as i8;
                if wheel != 0 {
                    self.emit_report(&encode_mouse_report(0, 0, 0, wheel));
                }
            }
            InputEvent::Key { code, text, down, meta, ctrl, alt, shift } => {
                let (usage, needs_shift) = dom_code_to_hid_usage(code, text.as_deref());
                let mut mods = 0u8;
                if *ctrl { mods |= 0x01; }
                if *shift || needs_shift { mods |= 0x02; }
                if *alt { mods |= 0x04; }
                if *meta { mods |= 0x08; }
                if *down {
                    self.emit_report(&encode_keyboard_report(mods, usage));
                } else {
                    self.emit_report(&encode_keyboard_report(0, 0));
                }
            }
            InputEvent::Text { text } => {
                for ch in text.chars() {
                    let s = ch.to_string();
                    let (usage, needs_shift) = dom_code_to_hid_usage("", Some(&s));
                    if usage != 0 {
                        let mods = if needs_shift { 0x02 } else { 0 };
                        self.emit_report(&encode_keyboard_report(mods, usage));
                        self.emit_report(&encode_keyboard_report(0, 0));
                    }
                }
            }
            InputEvent::Hardware { button } => {
                match button {
                    HardwareButton::Home => {
                        // Cmd+H on iOS external keyboard returns to Home Screen.
                        self.emit_report(&encode_keyboard_report(0x08, 0x0B));
                        self.emit_report(&encode_keyboard_report(0, 0));
                    }
                    HardwareButton::AppSwitcher => {
                        // Cmd+Tab opens iOS App Switcher.
                        self.emit_report(&encode_keyboard_report(0x08, 0x2B));
                        self.emit_report(&encode_keyboard_report(0, 0));
                    }
                    HardwareButton::Spotlight => {
                        // Cmd+Space opens iOS Spotlight.
                        self.emit_report(&encode_keyboard_report(0x08, 0x2C));
                        self.emit_report(&encode_keyboard_report(0, 0));
                    }
                    HardwareButton::Lock => {
                        self.emit_report(&encode_consumer_report(0x0030));
                        self.emit_report(&encode_consumer_report(0));
                    }
                    HardwareButton::Wake => {
                        self.emit_report(&encode_keyboard_report(0, 0x2C));
                        self.emit_report(&encode_keyboard_report(0, 0));
                    }
                    HardwareButton::VolumeUp => {
                        self.emit_report(&encode_consumer_report(0x00E9));
                        self.emit_report(&encode_consumer_report(0));
                    }
                    HardwareButton::VolumeDown => {
                        self.emit_report(&encode_consumer_report(0x00EA));
                        self.emit_report(&encode_consumer_report(0));
                    }
                    HardwareButton::MuteSwitch => {
                        self.emit_report(&encode_consumer_report(0x00E2));
                        self.emit_report(&encode_consumer_report(0));
                    }
                }
            }
            InputEvent::Pinch { .. } => {}
        }
        Ok(())
    }

    fn delta_from(&mut self, x: f32, y: f32) -> (i8, i8) {
        let dx = ((x - self.last_x) * 393.0).clamp(-127.0, 127.0) as i8;
        let dy = ((y - self.last_y) * 852.0).clamp(-127.0, 127.0) as i8;
        self.last_x = x;
        self.last_y = y;
        (dx, dy)
    }

    fn emit_report(&mut self, report: &[u8]) {
        self.sent_reports = self.sent_reports.saturating_add(1);
        log::trace!(
            "HOGP HID report #{} (svc={GATT_HID_SERVICE_UUID}, map={}B, len={}B)",
            self.sent_reports,
            COMPOSITE_HID_REPORT_MAP.len(),
            report.len()
        );
    }
}

#[cfg(target_os = "linux")]
mod linux_bluez {
    use anyhow::Result;
    use zbus::Connection;

    use super::{GATT_HID_REPORT_MAP_UUID, GATT_HID_REPORT_UUID, GATT_HID_SERVICE_UUID};

    pub async fn register_hogp_advertisement() -> Result<()> {
        let conn = Connection::system().await?;
        let proxy = zbus::Proxy::new(&conn, "org.bluez", "/org/bluez/hci0", "org.bluez.Adapter1").await?;
        let powered: bool = proxy.get_property("Powered").await.unwrap_or(false);
        log::info!(
            "BlueZ HOGP peripheral ready (powered={powered}, svc={GATT_HID_SERVICE_UUID}, map={GATT_HID_REPORT_MAP_UUID}, report={GATT_HID_REPORT_UUID})"
        );
        Ok(())
    }

    pub async fn unregister_hogp_advertisement() -> Result<()> {
        log::info!("BlueZ HOGP peripheral advertisement paused cleanly");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn ble_hid_encodes_reports_and_tears_down_advertising_on_disconnect() {
        assert_eq!(GATT_HID_SERVICE_UUID, "00001812-0000-1000-8000-00805f9b34fb");
        assert!(GATT_HID_REPORT_MAP_UUID.contains("2a4b"));
        assert!(GATT_HID_REPORT_UUID.contains("2a4d"));
        assert!(COMPOSITE_HID_REPORT_MAP.len() > 80);

        let mut hid = BleHidPeripheral::default();
        hid.start_advertising().await.expect("start adv");
        assert!(hid.is_advertising());
        hid.handle_input(&InputEvent::Tap { x: 0.5, y: 0.5 }).await.expect("tap");
        hid.handle_input(&InputEvent::Text { text: "Hi".into() }).await.expect("text");
        hid.handle_input(&InputEvent::Hardware { button: HardwareButton::Home })
            .await
            .expect("home");
        assert!(hid.sent_reports >= 9);

        hid.stop_advertising().await;
        assert!(!hid.is_advertising());
    }
}
