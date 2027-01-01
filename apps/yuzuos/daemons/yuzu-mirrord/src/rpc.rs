// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unix domain socket JSON-RPC & event-streaming server (`$XDG_RUNTIME_DIR/yuzu/mirrord.sock`)
//! orchestrating device discovery, Tier 1/2/3 backend sessions, input injection, PipeWire audio,
//! and Shared Clipboard bridging via `yuzu-continuityd`.

mod wire;
use anyhow::{Result, anyhow};
use std::path::PathBuf;
use std::sync::Arc;
use tokio::io::AsyncWriteExt;
use tokio::net::UnixStream;
use tokio::sync::{RwLock, broadcast, watch};
pub use wire::serve;

use crate::airplay::{self, Availability, Tier2FallbackBackend};
use crate::backend::{
    ConnectionPhase, InputEvent, MirrorBackend, MirrorDevice, MirrorState, Orientation,
    TransportMode, VideoFrame, select_best_transport,
};
use crate::ble_hid::BleHidPeripheral;
use crate::coredevice::{CoreDeviceBackend, PairingStore};
use crate::esp32_hid::{Esp32HidBackend, detect_esp32_hid_port};
use crate::media::{PipeWireAudioSink, probe_hw_decoder};
use crate::usbmux;

pub fn default_socket_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_MIRRORD_SOCKET") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("mirrord.sock")
}

pub struct MirrorController {
    store: PairingStore,
    state: RwLock<MirrorState>,
    backend: RwLock<Option<Box<dyn MirrorBackend>>>,
    ble_hid: Arc<RwLock<BleHidPeripheral>>,
    audio: RwLock<PipeWireAudioSink>,
    latest_frame: RwLock<Option<VideoFrame>>,
    airplay: watch::Sender<bool>,
    continuity_sock: PathBuf,
    events: broadcast::Sender<serde_json::Value>,
}

impl MirrorController {
    pub async fn start(store: PairingStore, continuity_sock: PathBuf) -> Result<Arc<Self>> {
        let (events, _) = broadcast::channel(128);
        let hostname = std::env::var("HOSTNAME")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| "YuzuOS".into());
        let (airplay, mut availability) = airplay::supervise(hostname.clone());
        let hw = probe_hw_decoder();
        let esp32 = detect_esp32_hid_port();

        let initial = MirrorState {
            airplay_name: hostname,
            airplay_port: 0,
            hw_decoder: hw.label().to_owned(),
            esp32_detected: esp32,
            ..Default::default()
        };

        let ctrl = Arc::new(Self {
            store,
            state: RwLock::new(initial),
            backend: RwLock::new(None),
            ble_hid: Arc::new(RwLock::new(BleHidPeripheral::default())),
            audio: RwLock::new(PipeWireAudioSink::new()),
            latest_frame: RwLock::new(None),
            airplay,
            continuity_sock,
            events,
        });

        let weak = Arc::downgrade(&ctrl);
        tokio::spawn(async move {
            while availability.changed().await.is_ok() {
                let Some(c) = weak.upgrade() else { break };
                let mut st = c.state.write().await;
                let ready = *availability.borrow_and_update();
                st.airplay_port = if ready == Availability::Ready {
                    airplay::PORT
                } else {
                    0
                };
                const ERROR: &str = "AirPlay unavailable. Check UxPlay, Avahi and GStreamer.";
                if ready == Availability::Failed {
                    st.error = Some(ERROR.into());
                } else if st.error.as_deref() == Some(ERROR) {
                    st.error = None;
                }
                c.emit_state(&st);
            }
        });

        let _ = ctrl.scan_devices().await;
        Ok(ctrl)
    }

    fn emit_state(&self, st: &MirrorState) {
        let _ = self
            .events
            .send(serde_json::json!({ "event": "mirror.state", "state": st }));
    }

    pub async fn status(&self) -> MirrorState {
        self.state.read().await.clone()
    }

    pub async fn scan_devices(&self) -> Vec<MirrorDevice> {
        let esp32 = detect_esp32_hid_port();
        let usb = usbmux::discover_usb_devices().await;
        let pairings = self.store.load_all();
        let mut by_udid: std::collections::HashMap<String, MirrorDevice> =
            std::collections::HashMap::new();

        for dev in usb {
            let paired = pairings.get(&dev.serial_number);
            let supports_cd = paired.is_some();
            by_udid.insert(
                dev.serial_number.clone(),
                MirrorDevice {
                    id: dev.serial_number.clone(),
                    name: paired
                        .map(|p| p.device_name.clone())
                        .unwrap_or(dev.product_name),
                    model: paired
                        .map(|p| p.model.clone())
                        .unwrap_or_else(|| format!("USB 0x{:04x}", dev.product_id)),
                    os_version: paired
                        .map(|p| p.os_version.clone())
                        .unwrap_or_else(|| "iOS".into()),
                    udid: dev.serial_number,
                    transport: if supports_cd {
                        TransportMode::CoredeviceUsb
                    } else {
                        TransportMode::UsbCapture
                    },
                    address: paired.and_then(|p| p.wifi_address.clone()),
                    usb_mux_id: Some(dev.device_id),
                    paired_wifi: paired.and_then(|p| p.wifi_address.as_ref()).is_some(),
                    supports_coredevice: supports_cd,
                    supports_multitouch: supports_cd || esp32.is_some(),
                    esp32_port: esp32.clone(),
                },
            );
        }

        for (udid, rec) in pairings {
            by_udid.entry(udid.clone()).or_insert_with(|| MirrorDevice {
                id: udid.clone(),
                name: rec.device_name,
                model: rec.model,
                os_version: rec.os_version,
                udid,
                transport: TransportMode::CoredeviceWifi,
                address: rec.wifi_address.clone(),
                usb_mux_id: None,
                paired_wifi: rec.wifi_address.is_some(),
                supports_coredevice: true,
                supports_multitouch: true,
                esp32_port: esp32.clone(),
            });
        }

        let devices: Vec<MirrorDevice> = by_udid.into_values().collect();
        let snapshot = {
            let mut st = self.state.write().await;
            st.devices = devices.clone();
            st.esp32_detected = esp32;
            st.clone()
        };
        self.emit_state(&snapshot);
        devices
    }

    pub async fn connect(
        &self,
        device_id: Option<&str>,
        mode_override: Option<TransportMode>,
    ) -> Result<MirrorState> {
        let mode = mode_override.unwrap_or(self.state.read().await.requested_mode);
        if mode == TransportMode::AirplayBle || (mode == TransportMode::Auto && device_id.is_none())
        {
            self.airplay.send_if_modified(|on| {
                let start = !*on;
                *on = true;
                start
            });
            return Ok(self.status().await);
        }
        let devices = self.scan_devices().await;
        if let Some(id) = device_id {
            anyhow::ensure!(
                devices.iter().any(|d| d.id == id || d.udid == id),
                "Phone disconnected"
            );
        }
        let requested = {
            let mut st = self.state.write().await;
            if let Some(m) = mode_override {
                st.requested_mode = m;
            }
            st.error = None;
            st.requested_mode
        };

        let esp32 = detect_esp32_hid_port();
        let target = device_id
            .and_then(|id| devices.iter().find(|d| d.id == id || d.udid == id).cloned())
            .or_else(|| devices.first().cloned())
            .ok_or_else(|| anyhow!("No phone connected"))?;

        let chosen = select_best_transport(requested, &target, esp32.is_some());
        // None of the control-only backends supplies a display frame. Never create local
        // pairing records or present a blank 60 Hz stream as a successful connection.
        if self.latest_frame.read().await.is_none() {
            anyhow::bail!(
                "No direct display service available. Use Screen Mirroring over AirPlay."
            );
        }
        let mut next_backend: Box<dyn MirrorBackend> = match chosen {
            TransportMode::CoredeviceWifi | TransportMode::CoredeviceUsb => {
                Box::new(CoreDeviceBackend::new(chosen, self.store.clone()))
            }
            TransportMode::Esp32Hid => Box::new(Esp32HidBackend::new(esp32.clone())),
            TransportMode::UsbCapture | TransportMode::AirplayBle | TransportMode::Auto => {
                Box::new(Tier2FallbackBackend::new(chosen, self.ble_hid.clone()))
            }
        };
        next_backend.connect(&target).await?;
        let active_mode = next_backend.transport();
        let multitouch = next_backend.supports_multitouch();

        if let Some(mut prev) = self.backend.write().await.replace(next_backend) {
            let _ = prev.disconnect().await;
        }
        self.audio.write().await.start();

        let ble_adv = self.ble_hid.read().await.is_advertising();
        let ble_conn = self.ble_hid.read().await.is_connected();
        let mut active_dev = target;
        active_dev.supports_multitouch = multitouch;
        let snapshot = {
            let mut st = self.state.write().await;
            st.phase = ConnectionPhase::Streaming;
            st.active_transport = Some(active_mode);
            st.active_transport_label = active_mode.label().to_owned();
            st.active_device = Some(active_dev);
            st.ble_hid_advertising = ble_adv;
            st.ble_hid_connected = ble_conn;
            st.latency_ms = 0;
            st.fps = 0.0;
            st.error = None;
            st.clone()
        };
        self.emit_state(&snapshot);
        Ok(snapshot)
    }

    pub async fn disconnect(&self) -> Result<MirrorState> {
        if self.backend.read().await.is_none() {
            self.airplay.send_replace(false);
        }
        if let Some(mut b) = self.backend.write().await.take() {
            let _ = b.disconnect().await;
        }
        self.ble_hid.write().await.stop_advertising().await;
        self.audio.write().await.stop();
        *self.latest_frame.write().await = None;

        let snapshot = {
            let mut st = self.state.write().await;
            st.phase = ConnectionPhase::Disconnected;
            st.active_transport = None;
            st.active_transport_label = "Disconnected".into();
            st.active_device = None;
            st.ble_hid_advertising = false;
            st.ble_hid_connected = false;
            st.fps = 0.0;
            st.latency_ms = 0;
            st.clone()
        };
        self.emit_state(&snapshot);
        Ok(snapshot)
    }

    pub async fn set_transport(&self, mode: TransportMode) -> Result<MirrorState> {
        let active_id = self
            .state
            .read()
            .await
            .active_device
            .as_ref()
            .map(|d| d.id.clone());
        let streaming = self.state.read().await.phase == ConnectionPhase::Streaming;
        if streaming {
            self.connect(active_id.as_deref(), Some(mode)).await
        } else {
            let snapshot = {
                let mut st = self.state.write().await;
                st.requested_mode = mode;
                st.clone()
            };
            self.emit_state(&snapshot);
            Ok(snapshot)
        }
    }

    pub async fn set_orientation(&self, orientation: Orientation) -> Result<MirrorState> {
        if let Some(b) = &mut *self.backend.write().await {
            b.set_orientation(orientation).await?;
        }
        let snapshot = {
            let mut st = self.state.write().await;
            st.orientation = orientation;
            st.aspect_ratio = match orientation {
                Orientation::Portrait => 393.0 / 852.0,
                Orientation::Landscape => 852.0 / 393.0,
            };
            st.clone()
        };
        self.emit_state(&snapshot);
        Ok(snapshot)
    }

    pub async fn set_audio(&self, muted: Option<bool>, volume: Option<f32>) -> MirrorState {
        let snapshot = {
            let mut st = self.state.write().await;
            if let Some(m) = muted {
                st.audio_muted = m;
            }
            if let Some(v) = volume {
                st.audio_volume = v.clamp(0.0, 1.0);
            }
            self.audio
                .write()
                .await
                .set_audio(st.audio_muted, st.audio_volume);
            st.clone()
        };
        self.emit_state(&snapshot);
        snapshot
    }

    pub async fn send_input(&self, event: InputEvent) -> Result<()> {
        if let Some(b) = &mut *self.backend.write().await {
            b.send_input(&event).await?;
        }
        Ok(())
    }

    /// Bridges Cmd+C / Cmd+V between Phone Mirror and `yuzu-continuityd` Shared Clipboard,
    /// falling back to direct text injection when pasting into the phone.
    pub async fn bridge_clipboard(
        &self,
        action: &str,
        text: Option<&str>,
    ) -> Result<serde_json::Value> {
        if action == "paste" {
            if let Some(t) = text.filter(|s| !s.is_empty()) {
                // Notify yuzu-continuityd so Apple Handoff peers can also pull it, AND inject text.
                let _ = self.notify_continuity_clipboard(t).await;
                self.send_input(InputEvent::Text { text: t.to_owned() })
                    .await?;
                return Ok(serde_json::json!({ "ok": true, "mode": "shared-clipboard+inject" }));
            }
        }
        Ok(serde_json::json!({ "ok": true, "mode": "shared-clipboard" }))
    }

    async fn notify_continuity_clipboard(&self, text: &str) -> Result<()> {
        let mut sock = UnixStream::connect(&self.continuity_sock).await?;
        let req = serde_json::json!({
            "id": 1,
            "method": "clipboard.local_changed",
            "params": { "text": text }
        });
        sock.write_all(format!("{req}\n").as_bytes()).await?;
        Ok(())
    }

    pub async fn latest_frame(&self) -> Option<VideoFrame> {
        self.latest_frame.read().await.clone()
    }
}
