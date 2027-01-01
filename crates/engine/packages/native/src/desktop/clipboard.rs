// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Serializable clipboard state and base64 codecs for `@kgx/compositor` IPC.

use kgx_compositor::{ClipboardKind, ClipboardSnapshot};
use serde::Serialize;

const MAX_JSON_TEXT_BYTES: usize = 64 * 1024;
const MAX_JSON_IMAGE_BYTES: usize = 1024 * 1024;
const MAX_JSON_FILES: usize = 64;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ClipboardState {
    sequence: u64,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    files: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_png_base64: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    mime_types: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_app: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    remote: bool,
}

impl From<ClipboardSnapshot> for ClipboardState {
    fn from(snap: ClipboardSnapshot) -> Self {
        let kind = match snap.kind {
            ClipboardKind::Text => "text",
            ClipboardKind::Files => "files",
            ClipboardKind::Image => "image",
        };
        let text = snap.text.map(|s| truncate_utf8(&s, MAX_JSON_TEXT_BYTES));
        let files = snap.files.into_iter().take(MAX_JSON_FILES).collect();
        let image_png_base64 = snap
            .image_png
            .filter(|b| !b.is_empty() && b.len() <= MAX_JSON_IMAGE_BYTES)
            .map(|b| encode_base64(&b));
        Self {
            sequence: snap.sequence,
            kind,
            text,
            files,
            image_png_base64,
            mime_types: snap.mime_types,
            source_app: snap.source_app,
            remote: snap.remote,
        }
    }
}

fn truncate_utf8(input: &str, max_bytes: usize) -> String {
    if input.len() <= max_bytes {
        return input.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !input.is_char_boundary(end) {
        end -= 1;
    }
    input[..end].to_string()
}

pub(super) fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = chunk.get(1).copied().map(u32::from).unwrap_or(0);
        let b2 = chunk.get(2).copied().map(u32::from).unwrap_or(0);
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub(super) fn decode_base64(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity((input.len() / 4) * 3);
    let mut buf = 0u32;
    let mut bits = 0u8;
    for byte in input.bytes() {
        if byte.is_ascii_whitespace() {
            continue;
        }
        if byte == b'=' {
            break;
        }
        let val = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        buf = (buf << 6) | u32::from(val);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    Some(out)
}
