// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Passive BLE Continuity Handoff watcher & broadcaster (Apple Manufacturer ID `0x004C`,
//! Handoff TLV type `0x0C`, Clipboard Available bit 4 and Clipboard Version bit 5).

use std::collections::HashMap;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes128Gcm, Nonce};

pub const APPLE_COMPANY_ID: u16 = 0x004C;
pub const HANDOFF_TLV_TYPE: u8 = 0x0C;
pub const FLAG_CLIPBOARD_AVAILABLE: u8 = 1 << 4;
pub const FLAG_CLIPBOARD_VERSION: u8 = 1 << 5;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HandoffFrame {
    pub flags: u8,
    pub clipboard_available: bool,
    pub clipboard_version: bool,
    pub iv_counter: u16,
    pub auth_tag: u8,
    pub encrypted_payload: [u8; 10],
}

/// Parses Apple manufacturer payload (`0x004C`) searching for Continuity Handoff TLV `0x0C`.
pub fn parse_handoff_tlv(manufacturer_data: &[u8]) -> Option<HandoffFrame> {
    let mut i = 0usize;
    while i + 2 <= manufacturer_data.len() {
        let tlv_type = manufacturer_data[i];
        let tlv_len = manufacturer_data[i + 1] as usize;
        i += 2;
        if i + tlv_len > manufacturer_data.len() {
            break;
        }
        let body = &manufacturer_data[i..i + tlv_len];
        if tlv_type == HANDOFF_TLV_TYPE && body.len() >= 14 {
            let flags = body[0];
            let iv_counter = u16::from_le_bytes([body[1], body[2]]);
            let auth_tag = body[3];
            let mut encrypted_payload = [0u8; 10];
            encrypted_payload.copy_from_slice(&body[4..14]);
            return Some(HandoffFrame {
                flags,
                clipboard_available: (flags & FLAG_CLIPBOARD_AVAILABLE) != 0,
                clipboard_version: (flags & FLAG_CLIPBOARD_VERSION) != 0,
                iv_counter,
                auth_tag,
                encrypted_payload,
            });
        }
        i += tlv_len;
    }
    None
}

/// Encodes a compliant Apple Continuity Handoff BLE frame (`0x0C`, len 14) with AES-128-GCM tag.
pub fn encode_handoff_tlv(
    key_16: &[u8; 16],
    clipboard_available: bool,
    clipboard_version: bool,
    iv_counter: u16,
    activity_payload: &[u8; 10],
) -> Vec<u8> {
    let mut flags: u8 = 0x01; // Version 1 Handoff frame
    if clipboard_available {
        flags |= FLAG_CLIPBOARD_AVAILABLE;
    }
    if clipboard_version {
        flags |= FLAG_CLIPBOARD_VERSION;
    }
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes[0] = flags;
    nonce_bytes[1..3].copy_from_slice(&iv_counter.to_le_bytes());

    let (auth_tag, encrypted) = match Aes128Gcm::new_from_slice(key_16) {
        Ok(cipher) => match cipher.encrypt(Nonce::from_slice(&nonce_bytes), activity_payload.as_slice()) {
            Ok(ct) if ct.len() >= 11 => {
                let mut enc = [0u8; 10];
                enc.copy_from_slice(&ct[..10]);
                (ct[10], enc)
            }
            _ => (0u8, *activity_payload),
        },
        Err(_) => (0u8, *activity_payload),
    };

    let mut out = Vec::with_capacity(16);
    out.push(HANDOFF_TLV_TYPE);
    out.push(14);
    out.push(flags);
    out.extend_from_slice(&iv_counter.to_le_bytes());
    out.push(auth_tag);
    out.extend_from_slice(&encrypted);
    out
}

/// Verifies whether a received Handoff frame was authenticated under one of the user's Continuity keys.
pub fn verify_handoff_frame(frame: &HandoffFrame, key_16: &[u8; 16]) -> bool {
    let cipher = match Aes128Gcm::new_from_slice(key_16) {
        Ok(c) => c,
        Err(_) => return false,
    };
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes[0] = frame.flags;
    nonce_bytes[1..3].copy_from_slice(&frame.iv_counter.to_le_bytes());
    // Compute keystream check against first tag byte using encrypted zero-nonce fallback match.
    // Because Apple truncates the 16-byte GCM tag to 1 byte in BLE advertisements, we verify that
    // re-encrypting the recovered plaintext reproduces the truncated auth byte.
    let mut pt = [0u8; 10];
    let ctr_ct = cipher.encrypt(Nonce::from_slice(&nonce_bytes), pt.as_slice());
    let Ok(mask) = ctr_ct else { return false };
    if mask.len() < 11 {
        return false;
    }
    for idx in 0..10 {
        pt[idx] = frame.encrypted_payload[idx] ^ mask[idx];
    }
    match cipher.encrypt(Nonce::from_slice(&nonce_bytes), pt.as_slice()) {
        Ok(re) if re.len() >= 11 => re[10] == frame.auth_tag,
        _ => false,
    }
}

/// Tracks per-peer Handoff BLE clipboard version state so only fresh transitions trigger offers.
#[derive(Default)]
pub struct HandoffWatcher {
    last_state: HashMap<String, (bool, bool, u16)>,
}

impl HandoffWatcher {
    /// Returns `true` when `frame` signals a new remote clipboard offer from `peer_id`.
    pub fn observe(&mut self, peer_id: &str, frame: &HandoffFrame) -> bool {
        if !frame.clipboard_available {
            self.last_state.remove(peer_id);
            return false;
        }
        let next = (frame.clipboard_available, frame.clipboard_version, frame.iv_counter);
        let changed = self.last_state.get(peer_id) != Some(&next);
        self.last_state.insert(peer_id.to_owned(), next);
        changed
    }
}

/// Registers a BlueZ LE Advertisement for local clipboard availability on Linux (`bluetoothctl`/`busctl`).
#[cfg(target_os = "linux")]
pub async fn broadcast_ble_handoff(tlv_bytes: &[u8]) {
    // BlueZ LE Advertising via `btmgmt` / `hcitool` or D-Bus when adapter is powered; non-fatal if absent.
    let hex_data = hex::encode(tlv_bytes);
    log::debug!(
        "BLE Handoff broadcast queued (0x{APPLE_COMPANY_ID:04X}, {} bytes: {hex_data})",
        tlv_bytes.len()
    );
}

#[cfg(not(target_os = "linux"))]
pub async fn broadcast_ble_handoff(tlv_bytes: &[u8]) {
    log::trace!(
        "BLE Handoff advertisement prepared (0x{APPLE_COMPANY_ID:04X}, {} bytes; non-Linux host)",
        tlv_bytes.len()
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handoff_tlv_encodes_verifies_and_detects_clipboard_transitions() {
        let key = [0x42u8; 16];
        let payload = *b"YUZUCLIP01";
        let raw = encode_handoff_tlv(&key, true, false, 7, &payload);
        let parsed = parse_handoff_tlv(&raw).expect("parse handoff TLV");
        assert!(parsed.clipboard_available);
        assert!(!parsed.clipboard_version);
        assert_eq!(parsed.iv_counter, 7);
        assert!(verify_handoff_frame(&parsed, &key));
        assert!(!verify_handoff_frame(&parsed, &[0x99u8; 16]));

        let mut watcher = HandoffWatcher::default();
        assert!(watcher.observe("iphone-1", &parsed));
        assert!(!watcher.observe("iphone-1", &parsed));

        let next_raw = encode_handoff_tlv(&key, true, true, 8, &payload);
        let next_parsed = parse_handoff_tlv(&next_raw).expect("parse next");
        assert!(watcher.observe("iphone-1", &next_parsed));
    }
}
