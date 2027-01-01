// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Clean-room Apache-2.0 Apple OPACK binary serialization codec for Rapport `_companion-link._tcp`.

use std::collections::BTreeMap;

use anyhow::{Result, anyhow, bail};

#[derive(Clone, Debug, PartialEq)]
pub enum OpackValue {
    Null,
    Bool(bool),
    Int(i64),
    Float(f64),
    String(String),
    Bytes(Vec<u8>),
    Array(Vec<OpackValue>),
    Dict(BTreeMap<String, OpackValue>),
}

impl OpackValue {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Self::String(s) => Some(s.as_str()),
            _ => None,
        }
    }

    pub fn as_i64(&self) -> Option<i64> {
        match self {
            Self::Int(n) => Some(*n),
            _ => None,
        }
    }

    pub fn as_bytes(&self) -> Option<&[u8]> {
        match self {
            Self::Bytes(b) => Some(b.as_slice()),
            _ => None,
        }
    }

    pub fn as_dict(&self) -> Option<&BTreeMap<String, OpackValue>> {
        match self {
            Self::Dict(m) => Some(m),
            _ => None,
        }
    }
}

pub fn encode(value: &OpackValue) -> Vec<u8> {
    let mut out = Vec::new();
    encode_into(value, &mut out);
    out
}

fn encode_into(value: &OpackValue, out: &mut Vec<u8>) {
    match value {
        OpackValue::Null => out.push(0x04),
        OpackValue::Bool(true) => out.push(0x01),
        OpackValue::Bool(false) => out.push(0x02),
        OpackValue::Int(n) => {
            if (0..=39).contains(n) {
                out.push(0x08 + (*n as u8));
            } else if *n >= 0 && *n <= u8::MAX as i64 {
                out.push(0x30);
                out.push(*n as u8);
            } else if *n >= 0 && *n <= u16::MAX as i64 {
                out.push(0x31);
                out.extend_from_slice(&(*n as u16).to_le_bytes());
            } else if *n >= 0 && *n <= u32::MAX as i64 {
                out.push(0x32);
                out.extend_from_slice(&(*n as u32).to_le_bytes());
            } else {
                out.push(0x33);
                out.extend_from_slice(&n.to_le_bytes());
            }
        }
        OpackValue::Float(f) => {
            out.push(0x36);
            out.extend_from_slice(&f.to_le_bytes());
        }
        OpackValue::String(s) => {
            let bytes = s.as_bytes();
            encode_len_tag(0x40, 0x60, bytes.len(), out);
            out.extend_from_slice(bytes);
        }
        OpackValue::Bytes(b) => {
            encode_len_tag(0x70, 0x90, b.len(), out);
            out.extend_from_slice(b);
        }
        OpackValue::Array(items) => {
            if items.len() < 15 {
                out.push(0xD0 + items.len() as u8);
                for item in items {
                    encode_into(item, out);
                }
            } else {
                out.push(0xDF);
                for item in items {
                    encode_into(item, out);
                }
                out.push(0x03);
            }
        }
        OpackValue::Dict(map) => {
            if map.len() < 15 {
                out.push(0xE0 + map.len() as u8);
                for (k, v) in map {
                    encode_into(&OpackValue::String(k.clone()), out);
                    encode_into(v, out);
                }
            } else {
                out.push(0xEF);
                for (k, v) in map {
                    encode_into(&OpackValue::String(k.clone()), out);
                    encode_into(v, out);
                }
                out.push(0x03);
            }
        }
    }
}

fn encode_len_tag(base: u8, ext_base: u8, len: usize, out: &mut Vec<u8>) {
    if len <= 0x20 {
        out.push(base + len as u8);
    } else if len <= u8::MAX as usize {
        out.push(ext_base + 1);
        out.push(len as u8);
    } else if len <= u16::MAX as usize {
        out.push(ext_base + 2);
        out.extend_from_slice(&(len as u16).to_le_bytes());
    } else {
        out.push(ext_base + 3);
        out.extend_from_slice(&(len as u32).to_le_bytes());
    }
}

pub fn decode(input: &[u8]) -> Result<OpackValue> {
    let mut pos = 0usize;
    let mut table = Vec::<OpackValue>::new();
    decode_at(input, &mut pos, &mut table, 0)
}

fn decode_at(
    buf: &[u8],
    pos: &mut usize,
    table: &mut Vec<OpackValue>,
    depth: usize,
) -> Result<OpackValue> {
    if depth > 64 {
        bail!("OPACK nesting depth exceeded");
    }
    let tag = *buf.get(*pos).ok_or_else(|| anyhow!("unexpected EOF in OPACK"))?;
    *pos += 1;

    match tag {
        0x01 => Ok(OpackValue::Bool(true)),
        0x02 => Ok(OpackValue::Bool(false)),
        0x04 => Ok(OpackValue::Null),
        0x08..=0x2F => Ok(OpackValue::Int((tag - 0x08) as i64)),
        0x30 => Ok(OpackValue::Int(read_exact(buf, pos, 1)?[0] as i64)),
        0x31 => {
            let b = read_exact(buf, pos, 2)?;
            Ok(OpackValue::Int(u16::from_le_bytes([b[0], b[1]]) as i64))
        }
        0x32 => {
            let b = read_exact(buf, pos, 4)?;
            Ok(OpackValue::Int(
                u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as i64,
            ))
        }
        0x33 => {
            let b = read_exact(buf, pos, 8)?;
            Ok(OpackValue::Int(i64::from_le_bytes(b.try_into()?)))
        }
        0x35 => {
            let b = read_exact(buf, pos, 4)?;
            Ok(OpackValue::Float(f32::from_le_bytes(b.try_into()?) as f64))
        }
        0x36 => {
            let b = read_exact(buf, pos, 8)?;
            Ok(OpackValue::Float(f64::from_le_bytes(b.try_into()?)))
        }
        0x40..=0x60 => {
            let len = (tag - 0x40) as usize;
            let raw = read_exact(buf, pos, len)?;
            let val = OpackValue::String(String::from_utf8(raw.to_vec())?);
            table.push(val.clone());
            Ok(val)
        }
        0x61..=0x64 => {
            let len = read_ext_len(buf, pos, tag - 0x60)?;
            let raw = read_exact(buf, pos, len)?;
            let val = OpackValue::String(String::from_utf8(raw.to_vec())?);
            table.push(val.clone());
            Ok(val)
        }
        0x70..=0x90 => {
            let len = (tag - 0x70) as usize;
            let raw = read_exact(buf, pos, len)?.to_vec();
            let val = OpackValue::Bytes(raw);
            table.push(val.clone());
            Ok(val)
        }
        0x91..=0x94 => {
            let len = read_ext_len(buf, pos, tag - 0x90)?;
            let raw = read_exact(buf, pos, len)?.to_vec();
            let val = OpackValue::Bytes(raw);
            table.push(val.clone());
            Ok(val)
        }
        0xA0..=0xC0 => {
            let idx = (tag - 0xA0) as usize;
            table
                .get(idx)
                .cloned()
                .ok_or_else(|| anyhow!("invalid OPACK back-ref {idx}"))
        }
        0xC1..=0xC4 => {
            let idx = read_ext_len(buf, pos, tag - 0xC0)?;
            table
                .get(idx)
                .cloned()
                .ok_or_else(|| anyhow!("invalid OPACK extended back-ref {idx}"))
        }
        0xD0..=0xDE => {
            let count = (tag - 0xD0) as usize;
            let mut items = Vec::with_capacity(count);
            for _ in 0..count {
                items.push(decode_at(buf, pos, table, depth + 1)?);
            }
            Ok(OpackValue::Array(items))
        }
        0xDF => {
            let mut items = Vec::new();
            while buf.get(*pos) != Some(&0x03) {
                items.push(decode_at(buf, pos, table, depth + 1)?);
            }
            *pos += 1;
            Ok(OpackValue::Array(items))
        }
        0xE0..=0xEE => {
            let count = (tag - 0xE0) as usize;
            let mut map = BTreeMap::new();
            for _ in 0..count {
                let k = decode_key(buf, pos, table, depth + 1)?;
                let v = decode_at(buf, pos, table, depth + 1)?;
                map.insert(k, v);
            }
            Ok(OpackValue::Dict(map))
        }
        0xEF => {
            let mut map = BTreeMap::new();
            while buf.get(*pos) != Some(&0x03) {
                let k = decode_key(buf, pos, table, depth + 1)?;
                let v = decode_at(buf, pos, table, depth + 1)?;
                map.insert(k, v);
            }
            *pos += 1;
            Ok(OpackValue::Dict(map))
        }
        other => bail!("unsupported OPACK tag 0x{other:02x}"),
    }
}

fn decode_key(
    buf: &[u8],
    pos: &mut usize,
    table: &mut Vec<OpackValue>,
    depth: usize,
) -> Result<String> {
    match decode_at(buf, pos, table, depth)? {
        OpackValue::String(s) => Ok(s),
        OpackValue::Int(n) => Ok(n.to_string()),
        other => bail!("OPACK dict key must be string or int, got {other:?}"),
    }
}

fn read_exact<'a>(buf: &'a [u8], pos: &mut usize, len: usize) -> Result<&'a [u8]> {
    let end = pos.checked_add(len).ok_or_else(|| anyhow!("OPACK length overflow"))?;
    let slice = buf.get(*pos..end).ok_or_else(|| anyhow!("truncated OPACK payload"))?;
    *pos = end;
    Ok(slice)
}

fn read_ext_len(buf: &[u8], pos: &mut usize, width: u8) -> Result<usize> {
    match width {
        1 => Ok(read_exact(buf, pos, 1)?[0] as usize),
        2 => {
            let b = read_exact(buf, pos, 2)?;
            Ok(u16::from_le_bytes([b[0], b[1]]) as usize)
        }
        3 => {
            let b = read_exact(buf, pos, 4)?;
            Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
        }
        4 => {
            let b = read_exact(buf, pos, 8)?;
            Ok(u64::from_le_bytes(b.try_into()?) as usize)
        }
        _ => bail!("invalid OPACK length width {width}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_handoff_payload_request_dict() {
        let mut dict = BTreeMap::new();
        dict.insert("_i".into(), OpackValue::String("com.apple.handoff.payload-request".into()));
        dict.insert("_t".into(), OpackValue::Int(2));
        dict.insert("dataSize".into(), OpackValue::Int(131_072));
        dict.insert("uti".into(), OpackValue::String("public.utf8-plain-text".into()));
        dict.insert("payload".into(), OpackValue::Bytes(vec![1, 2, 3, 4, 5]));
        dict.insert("ok".into(), OpackValue::Bool(true));
        let encoded = encode(&OpackValue::Dict(dict.clone()));
        let decoded = decode(&encoded).expect("decode OPACK");
        assert_eq!(decoded, OpackValue::Dict(dict));
    }
}
