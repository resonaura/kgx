// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Pure-Rust PE32 / PE32+ executable icon extractor (`.rsrc` `RT_GROUP_ICON` / `RT_ICON`).
//! Extracts the highest-resolution PNG or ICO icon payload from Windows `.exe` binaries
//! so YuzuOS's App Icon Compositor can wrap every Windows app in a native Liquid Glass squircle.

use std::fs;
use std::path::{Path, PathBuf};

const RT_ICON: u32 = 3;
const RT_GROUP_ICON: u32 = 14;
const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";

fn u16_le(data: &[u8], off: usize) -> Option<u16> {
    let bytes: [u8; 2] = data.get(off..off + 2)?.try_into().ok()?;
    Some(u16::from_le_bytes(bytes))
}

fn u32_le(data: &[u8], off: usize) -> Option<u32> {
    let bytes: [u8; 4] = data.get(off..off + 4)?.try_into().ok()?;
    Some(u32::from_le_bytes(bytes))
}

struct PeSection {
    virtual_address: u32,
    virtual_size: u32,
    raw_offset: u32,
    raw_size: u32,
}

fn rva_to_offset(sections: &[PeSection], rva: u32) -> Option<usize> {
    for s in sections {
        let span = s.virtual_size.max(s.raw_size);
        if rva >= s.virtual_address && rva < s.virtual_address.saturating_add(span) {
            let delta = rva - s.virtual_address;
            return s.raw_offset.checked_add(delta).map(|v| v as usize);
        }
    }
    None
}

fn read_dir_entries(rsrc: &[u8], dir_off: usize) -> Vec<(u32, bool, usize)> {
    let Some(named) = u16_le(rsrc, dir_off + 12) else {
        return Vec::new();
    };
    let Some(id_count) = u16_le(rsrc, dir_off + 14) else {
        return Vec::new();
    };
    let total = (named as usize).saturating_add(id_count as usize);
    let mut out = Vec::with_capacity(total.min(256));
    let base = dir_off + 16;
    for i in 0..total.min(256) {
        let off = base + i * 8;
        let Some(name_or_id) = u32_le(rsrc, off) else {
            break;
        };
        let Some(offset_field) = u32_le(rsrc, off + 4) else {
            break;
        };
        let is_dir = (offset_field & 0x8000_0000) != 0;
        let target = (offset_field & 0x7FFF_FFFF) as usize;
        out.push((name_or_id, is_dir, target));
    }
    out
}

fn read_leaf_data<'a>(
    pe: &'a [u8],
    sections: &[PeSection],
    rsrc: &[u8],
    entry_off: usize,
) -> Option<&'a [u8]> {
    let rva = u32_le(rsrc, entry_off)?;
    let size = u32_le(rsrc, entry_off + 4)? as usize;
    let file_off = rva_to_offset(sections, rva)?;
    pe.get(file_off..file_off.checked_add(size)?)
}

/// Extracts raw icon bytes and file extension (`"png"` or `"ico"`) from a Windows PE binary.
pub fn extract_pe_icon_bytes(pe: &[u8]) -> Option<(Vec<u8>, &'static str)> {
    if pe.len() < 64 || &pe[0..2] != b"MZ" {
        return None;
    }
    let pe_off = u32_le(pe, 0x3C)? as usize;
    if pe.get(pe_off..pe_off + 4)? != b"PE\0\0" {
        return None;
    }
    let num_sections = u16_le(pe, pe_off + 6)? as usize;
    let opt_size = u16_le(pe, pe_off + 20)? as usize;
    let opt_off = pe_off + 24;
    let magic = u16_le(pe, opt_off)?;
    let data_dir_off = match magic {
        0x010B => opt_off + 96,  // PE32
        0x020B => opt_off + 112, // PE32+
        _ => return None,
    };
    // Resource table is Data Directory index 2.
    let rsrc_rva = u32_le(pe, data_dir_off + 16)?;
    let rsrc_size = u32_le(pe, data_dir_off + 20)? as usize;
    if rsrc_rva == 0 || rsrc_size == 0 {
        return None;
    }

    let sec_table = opt_off + opt_size;
    let mut sections = Vec::with_capacity(num_sections.min(96));
    for i in 0..num_sections.min(96) {
        let off = sec_table + i * 40;
        sections.push(PeSection {
            virtual_size: u32_le(pe, off + 8)?,
            virtual_address: u32_le(pe, off + 12)?,
            raw_size: u32_le(pe, off + 16)?,
            raw_offset: u32_le(pe, off + 20)?,
        });
    }

    let rsrc_off = rva_to_offset(&sections, rsrc_rva)?;
    let rsrc = pe.get(rsrc_off..rsrc_off.checked_add(rsrc_size)?.min(pe.len()))?;

    let root = read_dir_entries(rsrc, 0);
    let mut icons_by_id: Vec<(u32, &[u8])> = Vec::new();
    let mut group_payload: Option<&[u8]> = None;

    for (kind, is_dir, off) in root {
        if !is_dir {
            continue;
        }
        if kind == RT_ICON {
            for (icon_id, is_sub, sub_off) in read_dir_entries(rsrc, off) {
                if !is_sub {
                    continue;
                }
                if let Some((_, false, leaf_off)) = read_dir_entries(rsrc, sub_off).first() {
                    if let Some(bytes) = read_leaf_data(pe, &sections, rsrc, *leaf_off) {
                        icons_by_id.push((icon_id, bytes));
                    }
                }
            }
        } else if kind == RT_GROUP_ICON && group_payload.is_none() {
            if let Some((_, true, sub_off)) = read_dir_entries(rsrc, off).first() {
                if let Some((_, false, leaf_off)) = read_dir_entries(rsrc, *sub_off).first() {
                    group_payload = read_leaf_data(pe, &sections, rsrc, *leaf_off);
                }
            }
        }
    }

    // Prefer largest embedded PNG icon (256x256 Vista+ icons are stored verbatim as PNG).
    if let Some((_, best_png)) = icons_by_id
        .iter()
        .filter(|(_, bytes)| bytes.starts_with(PNG_MAGIC))
        .max_by_key(|(_, bytes)| bytes.len())
    {
        return Some((best_png.to_vec(), "png"));
    }

    // Otherwise assemble a valid single-image `.ico` from the highest-resolution RT_GROUP_ICON entry.
    if let Some(grp) = group_payload {
        if grp.len() >= 6 {
            let count = u16_le(grp, 4).unwrap_or(0) as usize;
            let mut best: Option<(u32, &[u8], &[u8])> = None;
            for i in 0..count {
                let entry_off = 6 + i * 14;
                let Some(entry) = grp.get(entry_off..entry_off + 14) else {
                    break;
                };
                let w = if entry[0] == 0 { 256u32 } else { entry[0] as u32 };
                let h = if entry[1] == 0 { 256u32 } else { entry[1] as u32 };
                let id = u16_le(entry, 12).unwrap_or(0) as u32;
                if let Some((_, bytes)) = icons_by_id.iter().find(|(iid, _)| *iid == id) {
                    let score = w * h * 1000 + bytes.len() as u32;
                    if best.map(|(s, _, _)| score > s).unwrap_or(true) {
                        best = Some((score, entry, bytes));
                    }
                }
            }
            if let Some((_, entry, bytes)) = best {
                if bytes.starts_with(PNG_MAGIC) {
                    return Some((bytes.to_vec(), "png"));
                }
                let mut ico = Vec::with_capacity(22 + bytes.len());
                ico.extend_from_slice(&[0, 0, 1, 0, 1, 0]);
                ico.extend_from_slice(&entry[0..12]);
                ico.extend_from_slice(&22u32.to_le_bytes());
                ico.extend_from_slice(bytes);
                return Some((ico, "ico"));
            }
        }
    }

    // Fallback: largest raw RT_ICON payload.
    icons_by_id
        .into_iter()
        .max_by_key(|(_, b)| b.len())
        .map(|(_, b)| {
            if b.starts_with(PNG_MAGIC) {
                (b.to_vec(), "png")
            } else {
                (b.to_vec(), "ico")
            }
        })
}

/// Extracts and writes the PE icon for `exe_path` into `icons_dir/<slug>.<ext>`.
pub fn extract_pe_icon_to_file(exe_path: &Path, icons_dir: &Path, slug: &str) -> Option<PathBuf> {
    let data = fs::read(exe_path).ok()?;
    let (bytes, ext) = extract_pe_icon_bytes(&data)?;
    fs::create_dir_all(icons_dir).ok()?;
    let out = icons_dir.join(format!("{slug}.{ext}"));
    fs::write(&out, bytes).ok()?;
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_pe_files_safely() {
        assert!(extract_pe_icon_bytes(b"not a pe executable").is_none());
        assert!(extract_pe_icon_bytes(b"MZ").is_none());
    }
}
