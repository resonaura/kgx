// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Native Bluetooth MAP (Message Access Profile) SMS bridge via BlueZ `obexd` D-Bus API
//! (`org.bluez.obex.Client1` / `org.bluez.obex.MessageAccess1`) + bMessage v1.0 codec.

use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};

use crate::store::normalize_handle;

pub const MAP_MAS_UUID: &str = "00001132-0000-1000-8000-00805f9b34fb";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct BluetoothSmsStatus {
    pub available: bool,
    pub connected: bool,
    pub device_name: String,
    pub device_address: String,
    pub session_path: Option<String>,
    pub mns_active: bool,
    pub error: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ParsedBMessage {
    pub folder: String,
    pub sender: String,
    pub recipient: String,
    pub body: String,
}

/// Encodes an outbound SMS payload in Bluetooth MAP bMessage v1.0 format for `PushMessage`.
pub fn encode_bmessage(recipient_phone: &str, text: &str) -> String {
    let e164 = normalize_handle(recipient_phone);
    let body_bytes = text.as_bytes();
    let msg_len = body_bytes.len() + "BEGIN:MSG\r\n\r\nEND:MSG\r\n".len();
    format!(
        "BEGIN:BMSG\r\nVERSION:1.0\r\nSTATUS:UNREAD\r\nTYPE:SMS_GSM\r\nFOLDER:telecom/msg/outbox\r\nBEGIN:BENV\r\nBEGIN:VCARD\r\nVERSION:2.1\r\nTEL:{e164}\r\nEND:VCARD\r\nBEGIN:BBODY\r\nCHARSET:UTF-8\r\nLENGTH:{msg_len}\r\nBEGIN:MSG\r\n{text}\r\nEND:MSG\r\nEND:BBODY\r\nEND:BENV\r\nEND:BMSG\r\n"
    )
}

/// Parses a Bluetooth MAP bMessage v1.0 payload from inbox/outbox sync or MNS push notifications.
pub fn parse_bmessage(raw: &str) -> Option<ParsedBMessage> {
    let mut folder = String::new();
    let mut sender = String::new();
    let mut recipient = String::new();
    let mut in_benv = false;
    let mut in_msg = false;
    let mut body_lines = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim_end_matches('\r');
        if trimmed == "BEGIN:MSG" {
            in_msg = true;
            continue;
        }
        if trimmed == "END:MSG" {
            in_msg = false;
            continue;
        }
        if in_msg {
            body_lines.push(trimmed);
            continue;
        }
        if trimmed == "BEGIN:BENV" {
            in_benv = true;
            continue;
        }
        if let Some(f) = trimmed.strip_prefix("FOLDER:") {
            folder = f.trim().to_owned();
        } else if let Some(tel) = trimmed.strip_prefix("TEL:") {
            let norm = normalize_handle(tel);
            if in_benv {
                if recipient.is_empty() {
                    recipient = norm;
                }
            } else if sender.is_empty() {
                sender = norm;
            }
        }
    }
    let body = body_lines.join("\n");
    if sender.is_empty() && recipient.is_empty() {
        return None;
    }
    Some(ParsedBMessage {
        folder,
        sender,
        recipient,
        body,
    })
}

/// Native BlueZ `obexd` MAP SMS client (compiled with `zbus` on Linux).
pub struct BluetoothMapBridge {
    status: tokio::sync::RwLock<BluetoothSmsStatus>,
}

impl BluetoothMapBridge {
    pub fn new() -> Self {
        Self {
            status: tokio::sync::RwLock::new(BluetoothSmsStatus::default()),
        }
    }

    pub async fn status(&self) -> BluetoothSmsStatus {
        self.status.read().await.clone()
    }

    #[cfg(target_os = "linux")]
    pub async fn probe_and_connect(&self) -> BluetoothSmsStatus {
        match linux_map::connect_first_map_phone().await {
            Ok(Some((name, addr, session_path))) => {
                let st = BluetoothSmsStatus {
                    available: true,
                    connected: true,
                    device_name: name,
                    device_address: addr,
                    session_path: Some(session_path),
                    mns_active: true,
                    error: None,
                };
                *self.status.write().await = st.clone();
                st
            }
            Ok(None) => {
                let st = BluetoothSmsStatus {
                    available: false,
                    connected: false,
                    device_name: String::new(),
                    device_address: String::new(),
                    session_path: None,
                    mns_active: false,
                    error: Some("No paired Bluetooth phone advertising MAP (00001132)".into()),
                };
                *self.status.write().await = st.clone();
                st
            }
            Err(err) => {
                let st = BluetoothSmsStatus {
                    available: false,
                    connected: false,
                    error: Some(err.to_string()),
                    ..Default::default()
                };
                *self.status.write().await = st.clone();
                st
            }
        }
    }

    #[cfg(not(target_os = "linux"))]
    pub async fn probe_and_connect(&self) -> BluetoothSmsStatus {
        let st = BluetoothSmsStatus {
            available: false,
            connected: false,
            error: Some("BlueZ obexd MAP is only available on Linux".into()),
            ..Default::default()
        };
        *self.status.write().await = st.clone();
        st
    }

    #[cfg(target_os = "linux")]
    pub async fn send_sms(&self, recipient_phone: &str, text: &str) -> Result<()> {
        let mut st = self.status.read().await.clone();
        if !st.connected || st.session_path.is_none() {
            st = self.probe_and_connect().await;
        }
        let Some(session_path) = st.session_path else {
            bail!(st.error.unwrap_or_else(|| "Bluetooth MAP SMS phone is not paired".into()));
        };
        let bmsg = encode_bmessage(recipient_phone, text);
        linux_map::push_bmessage(&session_path, &bmsg).await
    }

    #[cfg(not(target_os = "linux"))]
    pub async fn send_sms(&self, _recipient_phone: &str, _text: &str) -> Result<()> {
        bail!("Bluetooth MAP SMS requires Linux BlueZ obexd")
    }
}

#[cfg(target_os = "linux")]
mod linux_map {
    use std::collections::HashMap;
    use std::os::unix::fs::OpenOptionsExt;

    use anyhow::{Context, Result};
    use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};
    use zbus::{Connection, Proxy};

    use super::MAP_MAS_UUID;

    type ManagedObjects = HashMap<OwnedObjectPath, HashMap<String, HashMap<String, OwnedValue>>>;

    pub async fn connect_first_map_phone() -> Result<Option<(String, String, String)>> {
        let sys = Connection::system().await.context("connecting to system D-Bus")?;
        let om = Proxy::new(&sys, "org.bluez", "/", "org.freedesktop.DBus.ObjectManager").await?;
        let objects: ManagedObjects = om.call("GetManagedObjects", &()).await?;

        let mut picked: Option<(String, String)> = None;
        for (_path, ifaces) in objects {
            let Some(dev) = ifaces.get("org.bluez.Device1") else { continue };
            let paired = dev
                .get("Paired")
                .and_then(|v| v.downcast_ref::<bool>().ok())
                .unwrap_or(false);
            if !paired {
                continue;
            }
            let uuids: Vec<String> = dev
                .get("UUIDs")
                .and_then(|v| v.try_clone().ok())
                .and_then(|v| Vec::<String>::try_from(v).ok())
                .unwrap_or_default();
            if !uuids.iter().any(|u| u.eq_ignore_ascii_case(MAP_MAS_UUID)) {
                continue;
            }
            let addr = dev
                .get("Address")
                .and_then(|v| v.downcast_ref::<&str>().ok().map(str::to_owned))
                .unwrap_or_default();
            let name = dev
                .get("Alias")
                .or_else(|| dev.get("Name"))
                .and_then(|v| v.downcast_ref::<&str>().ok().map(str::to_owned))
                .unwrap_or_else(|| addr.clone());
            if !addr.is_empty() {
                picked = Some((name, addr));
                break;
            }
        }
        let Some((name, addr)) = picked else {
            return Ok(None);
        };

        let sess = Connection::session().await.context("connecting to session D-Bus")?;
        let client = Proxy::new(&sess, "org.bluez.obex", "/org/bluez/obex", "org.bluez.obex.Client1").await?;
        let mut args: HashMap<&str, Value<'_>> = HashMap::new();
        args.insert("Target", Value::from("map"));
        let session_path: OwnedObjectPath = client.call("CreateSession", &(addr.as_str(), args)).await?;
        Ok(Some((name, addr, session_path.to_string())))
    }

    pub async fn push_bmessage(session_path: &str, bmessage: &str) -> Result<()> {
        let tmp = std::env::temp_dir().join(format!("yuzu-sms-{}.bmsg", uuid::Uuid::new_v4()));
        {
            use std::io::Write;
            let mut f = std::fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .mode(0o600)
                .open(&tmp)?;
            f.write_all(bmessage.as_bytes())?;
        }
        let sess = Connection::session().await?;
        let map = Proxy::new(&sess, "org.bluez.obex", session_path, "org.bluez.obex.MessageAccess1").await?;
        let args: HashMap<&str, Value<'_>> = HashMap::new();
        let res: Result<(OwnedObjectPath, HashMap<String, OwnedValue>), _> = map
            .call("PushMessage", &(tmp.to_string_lossy().as_ref(), "telecom/msg/outbox", args))
            .await;
        let _ = std::fs::remove_file(&tmp);
        res.map(|_| ()).map_err(Into::into)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bmessage_round_trip_preserves_e164_and_utf8_body() {
        assert_eq!(MAP_MAS_UUID.len(), 36);
        let encoded = encode_bmessage("(604) 555-0192", "Hey from YuzuOS SMS!");
        assert!(encoded.contains("TEL:+16045550192"));
        let parsed = parse_bmessage(&encoded).expect("parse bMessage");
        assert_eq!(parsed.recipient, "+16045550192");
        assert_eq!(parsed.body, "Hey from YuzuOS SMS!");
        assert_eq!(parsed.folder, "telecom/msg/outbox");
    }
}
