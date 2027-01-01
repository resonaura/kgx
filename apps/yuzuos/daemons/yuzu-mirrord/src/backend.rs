// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unified `MirrorBackend` trait, transport selection (`Auto` with manual override),
//! multi-touch/keyboard/hardware-key input types, and live session telemetry.

use anyhow::Result;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum TransportMode {
    #[default]
    Auto,
    CoredeviceWifi,
    CoredeviceUsb,
    UsbCapture,
    AirplayBle,
    Esp32Hid,
}

impl TransportMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Auto => "Auto",
            Self::CoredeviceWifi => "Wi-Fi CoreDevice",
            Self::CoredeviceUsb => "USB CoreDevice",
            Self::UsbCapture => "USB Video + BLE",
            Self::AirplayBle => "AirPlay + BLE",
            Self::Esp32Hid => "ESP32-S3 Multi-Touch",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Orientation {
    #[default]
    Portrait,
    Landscape,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ConnectionPhase {
    #[default]
    Disconnected,
    Discovering,
    Pairing,
    Connecting,
    Streaming,
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MirrorDevice {
    pub id: String,
    pub name: String,
    pub model: String,
    pub os_version: String,
    pub udid: String,
    pub transport: TransportMode,
    pub address: Option<String>,
    pub usb_mux_id: Option<u32>,
    pub paired_wifi: bool,
    pub supports_coredevice: bool,
    pub supports_multitouch: bool,
    pub esp32_port: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct VideoFrame {
    pub seq: u64,
    pub width: u32,
    pub height: u32,
    pub orientation: Orientation,
    pub pts_ms: u64,
    pub fps: f32,
    pub codec: String,
    pub hw_accel: String,
    /// Base64-encoded BGRA/RGBA or PNG/JPEG frame payload for IPC transport.
    pub format: String,
    pub data_b64: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum InputEvent {
    Tap {
        x: f32,
        y: f32,
    },
    PointerDown {
        x: f32,
        y: f32,
        pointer_id: u8,
    },
    PointerMove {
        x: f32,
        y: f32,
        pointer_id: u8,
    },
    PointerUp {
        x: f32,
        y: f32,
        pointer_id: u8,
    },
    Scroll {
        x: f32,
        y: f32,
        dx: f32,
        dy: f32,
        momentum: bool,
    },
    Pinch {
        x: f32,
        y: f32,
        scale: f32,
    },
    Key {
        code: String,
        text: Option<String>,
        down: bool,
        meta: bool,
        ctrl: bool,
        alt: bool,
        shift: bool,
    },
    Text {
        text: String,
    },
    Hardware {
        button: HardwareButton,
    },
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum HardwareButton {
    Home,
    AppSwitcher,
    Spotlight,
    Lock,
    Wake,
    VolumeUp,
    VolumeDown,
    MuteSwitch,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MirrorState {
    pub phase: ConnectionPhase,
    pub requested_mode: TransportMode,
    pub active_transport: Option<TransportMode>,
    pub active_transport_label: String,
    pub active_device: Option<MirrorDevice>,
    pub devices: Vec<MirrorDevice>,
    pub orientation: Orientation,
    pub aspect_ratio: f32,
    pub audio_muted: bool,
    pub audio_volume: f32,
    pub audio_sink: String,
    pub hw_decoder: String,
    pub ble_hid_advertising: bool,
    pub ble_hid_connected: bool,
    pub airplay_name: String,
    pub airplay_port: u16,
    pub esp32_detected: Option<String>,
    pub latency_ms: u32,
    pub fps: f32,
    pub error: Option<String>,
}

impl Default for MirrorState {
    fn default() -> Self {
        Self {
            phase: ConnectionPhase::Disconnected,
            requested_mode: TransportMode::Auto,
            active_transport: None,
            active_transport_label: "Disconnected".into(),
            active_device: None,
            devices: Vec::new(),
            orientation: Orientation::Portrait,
            aspect_ratio: 393.0 / 852.0,
            audio_muted: false,
            audio_volume: 0.85,
            audio_sink: "Phone Mirror".into(),
            hw_decoder: "auto".into(),
            ble_hid_advertising: false,
            ble_hid_connected: false,
            airplay_name: "YuzuOS".into(),
            airplay_port: 7000,
            esp32_detected: None,
            latency_ms: 0,
            fps: 0.0,
            error: None,
        }
    }
}

/// Automatically selects the highest-capability available transport for a discovered device.
pub fn select_best_transport(
    requested: TransportMode,
    device: &MirrorDevice,
    esp32_present: bool,
) -> TransportMode {
    if requested != TransportMode::Auto {
        return requested;
    }
    if device.supports_coredevice {
        if device.paired_wifi && device.address.is_some() && device.usb_mux_id.is_none() {
            return TransportMode::CoredeviceWifi;
        }
        if device.usb_mux_id.is_some() {
            return TransportMode::CoredeviceUsb;
        }
        if device.paired_wifi && device.address.is_some() {
            return TransportMode::CoredeviceWifi;
        }
    }
    if esp32_present || device.esp32_port.is_some() {
        return TransportMode::Esp32Hid;
    }
    if device.usb_mux_id.is_some() {
        return TransportMode::UsbCapture;
    }
    TransportMode::AirplayBle
}

/// Unified backend interface implemented by Tier 1 (CoreDevice), Tier 2 (USB/AirPlay + BLE HID),
/// and Tier 3 (ESP32-S3 HID bridge).
#[async_trait]
pub trait MirrorBackend: Send + Sync {
    fn transport(&self) -> TransportMode;
    fn supports_multitouch(&self) -> bool;
    async fn connect(&mut self, device: &MirrorDevice) -> Result<()>;
    async fn send_input(&mut self, event: &InputEvent) -> Result<()>;
    async fn set_orientation(&mut self, orientation: Orientation) -> Result<()>;
    async fn disconnect(&mut self) -> Result<()>;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_device(coredevice: bool, usb: bool, wifi_paired: bool) -> MirrorDevice {
        MirrorDevice {
            id: "dev-1".into(),
            name: "Phone".into(),
            model: "Phone16,2".into(),
            os_version: if coredevice { "27.0" } else { "18.3" }.into(),
            udid: "00008130-0011223344556677".into(),
            transport: TransportMode::Auto,
            address: if wifi_paired { Some("192.168.4.88".into()) } else { None },
            usb_mux_id: if usb { Some(1) } else { None },
            paired_wifi: wifi_paired,
            supports_coredevice: coredevice,
            supports_multitouch: coredevice,
            esp32_port: None,
        }
    }

    #[test]
    fn auto_transport_selects_highest_tier_correctly() {
        assert_eq!(
            select_best_transport(TransportMode::Auto, &sample_device(true, false, true), false),
            TransportMode::CoredeviceWifi
        );
        assert_eq!(
            select_best_transport(TransportMode::Auto, &sample_device(true, true, true), false),
            TransportMode::CoredeviceUsb
        );
        assert_eq!(
            select_best_transport(TransportMode::Auto, &sample_device(false, true, false), false),
            TransportMode::UsbCapture
        );
        assert_eq!(
            select_best_transport(TransportMode::Auto, &sample_device(false, false, false), false),
            TransportMode::AirplayBle
        );
        assert_eq!(
            select_best_transport(TransportMode::Auto, &sample_device(false, true, false), true),
            TransportMode::Esp32Hid
        );
        assert_eq!(
            select_best_transport(TransportMode::AirplayBle, &sample_device(true, true, true), false),
            TransportMode::AirplayBle
        );
    }
}
