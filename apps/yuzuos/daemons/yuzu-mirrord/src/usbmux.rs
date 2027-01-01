// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Embedded Apple USB multiplex protocol (`usbmuxd` v1 binary plist framing) with automatic
//! yield to system `/var/run/usbmuxd` when running, plus direct `/sys/bus/usb/devices` Apple
//! device (`0x05AC`) discovery and QuickTime USB video/PCM framing helpers.

use std::io::Cursor;
use std::path::Path;

use anyhow::{Context, Result, bail};
use plist::Value as PlistValue;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::UnixStream;

pub const APPLE_USB_VID: u16 = 0x05AC;
pub const USBMUXD_SOCKET_PATH: &str = "/var/run/usbmuxd";
pub const USBMUX_VERSION_PLIST: u32 = 1;
pub const USBMUX_MSG_PLIST: u32 = 8;

/// QuickTime USB streaming mux magic header (CMSampleBuffer / sync packet marker).
pub const QT_SYNC_MAGIC: [u8; 4] = *b"sync";
pub const QT_PING_MAGIC: [u8; 4] = *b"ping";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UsbMuxDevice {
    pub device_id: u32,
    pub product_id: u16,
    pub serial_number: String,
    pub connection_type: String,
    pub product_name: String,
}

/// Encodes a usbmuxd v1 plist packet: `[len: u32 LE][version: 1][msg: 8][tag: u32 LE][xml plist]`.
pub fn encode_usbmux_plist(tag: u32, payload: &PlistValue) -> Result<Vec<u8>> {
    let mut xml = Vec::new();
    payload.to_writer_xml(&mut xml)?;
    let total_len = (16 + xml.len()) as u32;
    let mut out = Vec::with_capacity(total_len as usize);
    out.extend_from_slice(&total_len.to_le_bytes());
    out.extend_from_slice(&USBMUX_VERSION_PLIST.to_le_bytes());
    out.extend_from_slice(&USBMUX_MSG_PLIST.to_le_bytes());
    out.extend_from_slice(&tag.to_le_bytes());
    out.extend_from_slice(&xml);
    Ok(out)
}

/// Decodes a usbmuxd v1 plist packet returning `(tag, plist_value)`.
pub fn decode_usbmux_plist(packet: &[u8]) -> Result<(u32, PlistValue)> {
    if packet.len() < 16 {
        bail!("usbmux packet too short ({} bytes)", packet.len());
    }
    let total_len = u32::from_le_bytes([packet[0], packet[1], packet[2], packet[3]]) as usize;
    if total_len < 16 || packet.len() < total_len {
        bail!("incomplete usbmux packet (declared {total_len}, have {})", packet.len());
    }
    let msg_type = u32::from_le_bytes([packet[8], packet[9], packet[10], packet[11]]);
    if msg_type != USBMUX_MSG_PLIST {
        bail!("unexpected usbmux message type {msg_type}");
    }
    let tag = u32::from_le_bytes([packet[12], packet[13], packet[14], packet[15]]);
    let value = PlistValue::from_reader(Cursor::new(&packet[16..total_len]))
        .context("parsing usbmux plist body")?;
    Ok((tag, value))
}

/// Builds a `ListDevices` usbmuxd request.
pub fn build_list_devices_request(tag: u32) -> Result<Vec<u8>> {
    let mut dict = plist::Dictionary::new();
    dict.insert("MessageType".into(), PlistValue::String("ListDevices".into()));
    dict.insert("ProgName".into(), PlistValue::String("yuzu-mirrord".into()));
    dict.insert("ClientVersionString".into(), PlistValue::String("0.1.0".into()));
    encode_usbmux_plist(tag, &PlistValue::Dictionary(dict))
}

/// Builds a `Connect` usbmuxd request targeting a TCP port on the USB-attached phone (port in BE).
pub fn build_connect_request(tag: u32, device_id: u32, port: u16) -> Result<Vec<u8>> {
    let mut dict = plist::Dictionary::new();
    dict.insert("MessageType".into(), PlistValue::String("Connect".into()));
    dict.insert("DeviceID".into(), PlistValue::Integer((device_id as u64).into()));
    dict.insert("PortNumber".into(), PlistValue::Integer((port.to_be() as u64).into()));
    dict.insert("ProgName".into(), PlistValue::String("yuzu-mirrord".into()));
    encode_usbmux_plist(tag, &PlistValue::Dictionary(dict))
}

/// Checks if system `usbmuxd` is already serving `/var/run/usbmuxd` (auto-yield rule).
pub fn system_usbmuxd_running() -> bool {
    Path::new(USBMUXD_SOCKET_PATH).exists()
}

/// Queries connected Apple USB devices: yields to system `/var/run/usbmuxd` when present,
/// and falls back to direct `/sys/bus/usb/devices` vendor `0x05AC` enumeration on Linux.
pub async fn discover_usb_devices() -> Vec<UsbMuxDevice> {
    if system_usbmuxd_running() {
        if let Ok(list) = query_usbmuxd_list().await {
            if !list.is_empty() {
                return list;
            }
        }
    }
    scan_sysfs_apple_usb()
}

async fn query_usbmuxd_list() -> Result<Vec<UsbMuxDevice>> {
    let mut stream = UnixStream::connect(USBMUXD_SOCKET_PATH).await?;
    let req = build_list_devices_request(1)?;
    stream.write_all(&req).await?;

    let mut hdr = [0u8; 4];
    stream.read_exact(&mut hdr).await?;
    let total_len = u32::from_le_bytes(hdr) as usize;
    if !(16..=4 * 1024 * 1024).contains(&total_len) {
        bail!("invalid usbmuxd response size {total_len}");
    }
    let mut buf = vec![0u8; total_len];
    buf[..4].copy_from_slice(&hdr);
    stream.read_exact(&mut buf[4..]).await?;
    let (_, value) = decode_usbmux_plist(&buf)?;
    let mut devices = Vec::new();
    if let Some(arr) = value.as_dictionary().and_then(|d| d.get("DeviceList")).and_then(|v| v.as_array()) {
        for item in arr {
            let Some(dict) = item.as_dictionary() else { continue };
            let Some(props) = dict.get("Properties").and_then(|v| v.as_dictionary()) else { continue };
            let device_id = props
                .get("DeviceID")
                .and_then(|v| v.as_unsigned_integer())
                .unwrap_or(0) as u32;
            let product_id = props
                .get("ProductID")
                .and_then(|v| v.as_unsigned_integer())
                .unwrap_or(0) as u16;
            let serial_number = props
                .get("SerialNumber")
                .and_then(|v| v.as_string())
                .unwrap_or("")
                .to_owned();
            let connection_type = props
                .get("ConnectionType")
                .and_then(|v| v.as_string())
                .unwrap_or("USB")
                .to_owned();
            if !serial_number.is_empty() {
                devices.push(UsbMuxDevice {
                    device_id,
                    product_id,
                    serial_number,
                    connection_type,
                    product_name: product_name_for_pid(product_id).to_owned(),
                });
            }
        }
    }
    Ok(devices)
}

/// Opens a tunneled TCP connection through usbmuxd to a port on the USB-attached phone.
pub async fn connect_usb_port(device_id: u32, port: u16) -> Result<UnixStream> {
    let mut stream = UnixStream::connect(USBMUXD_SOCKET_PATH)
        .await
        .context("connecting to usbmuxd socket")?;
    let req = build_connect_request(2, device_id, port)?;
    stream.write_all(&req).await?;
    let mut hdr = [0u8; 4];
    stream.read_exact(&mut hdr).await?;
    let total_len = u32::from_le_bytes(hdr) as usize;
    if !(16..=65536).contains(&total_len) {
        bail!("invalid usbmuxd connect reply size {total_len}");
    }
    let mut buf = vec![0u8; total_len];
    buf[..4].copy_from_slice(&hdr);
    stream.read_exact(&mut buf[4..]).await?;
    let (_, value) = decode_usbmux_plist(&buf)?;
    let number = value
        .as_dictionary()
        .and_then(|d| d.get("Number"))
        .and_then(|v| v.as_unsigned_integer())
        .unwrap_or(1);
    if number != 0 {
        bail!("usbmuxd Connect to device {device_id}:{port} refused with code {number}");
    }
    Ok(stream)
}

/// Direct Linux sysfs USB enumeration (zero dependency on external `idevice_id` binaries).
pub fn scan_sysfs_apple_usb() -> Vec<UsbMuxDevice> {
    let root = Path::new("/sys/bus/usb/devices");
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    let mut idx = 1u32;
    for entry in entries.flatten() {
        let dir = entry.path();
        let Ok(vid_raw) = std::fs::read_to_string(dir.join("idVendor")) else { continue };
        let Ok(vid) = u16::from_str_radix(vid_raw.trim(), 16) else { continue };
        if vid != APPLE_USB_VID {
            continue;
        }
        let pid = std::fs::read_to_string(dir.join("idProduct"))
            .ok()
            .and_then(|s| u16::from_str_radix(s.trim(), 16).ok())
            .unwrap_or(0);
        // Mobile iOS PIDs lie in 0x1290..=0x12AF (iPhone/iPad/iPod).
        if !(0x1290..=0x12AF).contains(&pid) {
            continue;
        }
        let serial = std::fs::read_to_string(dir.join("serial"))
            .map(|s| s.trim().to_owned())
            .unwrap_or_default();
        let product = std::fs::read_to_string(dir.join("product"))
            .map(|s| s.trim().to_owned())
            .unwrap_or_else(|_| product_name_for_pid(pid).to_owned());
        found.push(UsbMuxDevice {
            device_id: idx,
            product_id: pid,
            serial_number: if serial.is_empty() { format!("usb-{idx}") } else { serial },
            connection_type: "USB".into(),
            product_name: product,
        });
        idx += 1;
    }
    found
}

fn product_name_for_pid(pid: u16) -> &'static str {
    match pid {
        0x12a8 => "iPhone",
        0x12ab => "iPad",
        _ => "Apple Mobile Device",
    }
}

/// Validates a QuickTime USB video/PCM framing header packet.
pub fn parse_quicktime_packet_header(buf: &[u8]) -> Option<([u8; 4], usize)> {
    if buf.len() < 8 {
        return None;
    }
    let len = u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]) as usize;
    let magic = [buf[4], buf[5], buf[6], buf[7]];
    if (magic == QT_SYNC_MAGIC || magic == QT_PING_MAGIC) && len >= 8 {
        Some((magic, len))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usbmux_plist_framing_round_trips_list_and_connect() {
        let req = build_list_devices_request(42).expect("encode ListDevices");
        let (tag, val) = decode_usbmux_plist(&req).expect("decode ListDevices");
        assert_eq!(tag, 42);
        assert_eq!(
            val.as_dictionary()
                .and_then(|d| d.get("MessageType"))
                .and_then(|v| v.as_string()),
            Some("ListDevices")
        );

        let conn = build_connect_request(7, 3, 62078).expect("encode Connect");
        let (ctag, cval) = decode_usbmux_plist(&conn).expect("decode Connect");
        assert_eq!(ctag, 7);
        assert_eq!(
            cval.as_dictionary()
                .and_then(|d| d.get("PortNumber"))
                .and_then(|v| v.as_unsigned_integer()),
            Some(62078u16.to_be() as u64)
        );
    }

    #[test]
    fn quicktime_usb_packet_header_parses_sync_and_ping() {
        let mut pkt = Vec::new();
        pkt.extend_from_slice(&24u32.to_le_bytes());
        pkt.extend_from_slice(&QT_SYNC_MAGIC);
        assert_eq!(parse_quicktime_packet_header(&pkt), Some((QT_SYNC_MAGIC, 24)));
    }
}
