/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::path::{Path, PathBuf};

/// Options controlling legacy-safe font discovery without Vista+ `SHGetKnownFolderPath`.
#[derive(Debug, Clone)]
pub struct LegacyFontOptions {
    pub system_font_fallback: String,
    pub extra_font_dirs: Vec<PathBuf>,
    pub include_windows_fonts_dir: bool,
    pub locale: String,
}

impl Default for LegacyFontOptions {
    fn default() -> Self {
        Self {
            system_font_fallback: "IBM Plex Sans".to_string(),
            extra_font_dirs: Vec::new(),
            include_windows_fonts_dir: true,
            locale: "en-US".to_string(),
        }
    }
}

/// Returns `%WINDIR%\Fonts` using Win95 RTM-safe `GetWindowsDirectoryA` under `target-win95`
/// or NT 4.0 / Win2000 / WinXP-safe `GetWindowsDirectoryW` otherwise (avoiding Vista+
/// `SHGetKnownFolderPath`).
#[cfg(all(target_os = "windows", feature = "target-win95"))]
pub fn windows_system_fonts_dir() -> Option<PathBuf> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetWindowsDirectoryA(lp_buffer: *mut u8, u_size: u32) -> u32;
        fn MultiByteToWideChar(
            code_page: u32,
            flags: u32,
            src: *const u8,
            src_len: i32,
            dst: *mut u16,
            dst_len: i32,
        ) -> i32;
    }

    let mut buf = [0u8; 260];
    let len = unsafe { GetWindowsDirectoryA(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    if len == 0 || len >= buf.len() {
        return None;
    }
    let mut wide = vec![0u16; len + 1];
    let wlen = unsafe {
        MultiByteToWideChar(
            0, // CP_ACP
            0,
            buf.as_ptr(),
            len as i32,
            wide.as_mut_ptr(),
            wide.len() as i32,
        )
    };
    let windir = if wlen > 0 {
        String::from_utf16_lossy(&wide[..wlen as usize])
    } else {
        String::from_utf8_lossy(&buf[..len]).into_owned()
    };
    Some(PathBuf::from(windir).join("Fonts"))
}

#[cfg(all(target_os = "windows", not(feature = "target-win95")))]
pub fn windows_system_fonts_dir() -> Option<PathBuf> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::System::SystemInformation::GetWindowsDirectoryW;

    let mut buf = [0u16; 260];
    let len = unsafe { GetWindowsDirectoryW(Some(&mut buf)) } as usize;
    if len == 0 {
        return None;
    }
    let slice = if len < buf.len() {
        &buf[..len]
    } else {
        let mut larger = vec![0u16; len + 1];
        let actual = unsafe { GetWindowsDirectoryW(Some(&mut larger)) } as usize;
        if actual == 0 || actual >= larger.len() {
            return None;
        }
        return Some(PathBuf::from(OsString::from_wide(&larger[..actual])).join("Fonts"));
    };

    Some(PathBuf::from(OsString::from_wide(slice)).join("Fonts"))
}

#[cfg(not(target_os = "windows"))]
pub fn windows_system_fonts_dir() -> Option<PathBuf> {
    None
}

/// Populates a fresh `fontdb::Database` from explicit directories without invoking
/// `fontdb::Database::load_system_fonts()` (which imports Vista+ `SHGetKnownFolderPath`
/// on Windows).
pub(crate) fn build_legacy_font_db(options: &LegacyFontOptions) -> cosmic_text::fontdb::Database {
    let mut db = cosmic_text::fontdb::Database::new();

    // Load bundled application fonts first so Haus typography (IBM Plex Sans / Inter /
    // Lilex Mono / Twemoji COLR) takes precedence over dated XP system fonts.
    for dir in &options.extra_font_dirs {
        load_dir_if_exists(&mut db, dir);
    }

    if options.include_windows_fonts_dir {
        if let Some(sys_fonts) = windows_system_fonts_dir() {
            load_dir_if_exists(&mut db, &sys_fonts);
        }
    }

    db.set_sans_serif_family(
        resolve_fallback_family(
            &db,
            &[
                options.system_font_fallback.as_str(),
                "Segoe UI",
                "Tahoma",
                "MS Sans Serif",
                "Arial",
                "Helvetica",
                "DejaVu Sans",
                "Liberation Sans",
            ],
        )
        .as_deref()
        .unwrap_or(&options.system_font_fallback),
    );
    db.set_serif_family(
        resolve_fallback_family(
            &db,
            &["Georgia", "Times New Roman", "DejaVu Serif", "Liberation Serif"],
        )
        .as_deref()
        .unwrap_or("Georgia"),
    );
    db.set_monospace_family(
        resolve_fallback_family(
            &db,
            &[
                "Lilex",
                "Consolas",
                "Lucida Console",
                "Courier New",
                "DejaVu Sans Mono",
                "Liberation Mono",
            ],
        )
        .as_deref()
        .unwrap_or("Lilex"),
    );
    db
}

/// Picks the first family from `preferred` that is actually loaded in `db` (case-insensitive),
/// or falls back to the first loaded face's family if none of the preferred names exist.
pub fn resolve_fallback_family(
    db: &cosmic_text::fontdb::Database,
    preferred: &[&str],
) -> Option<String> {
    for candidate in preferred {
        for face in db.faces() {
            for (family, _) in &face.families {
                if family.eq_ignore_ascii_case(candidate) {
                    return Some(family.clone());
                }
            }
        }
    }
    db.faces()
        .next()
        .and_then(|face| face.families.first().map(|(family, _)| family.clone()))
}

pub(crate) fn load_dir_if_exists(db: &mut cosmic_text::fontdb::Database, dir: &Path) {
    if dir.is_dir() {
        db.load_fonts_dir(dir);
    } else {
        log::debug!("Skipping missing legacy font directory: {}", dir.display());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_font_db_loads_bundled_kgx_fonts_without_system_probe() {
        let fonts_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("assets")
            .join("fonts");
        let opts = LegacyFontOptions {
            system_font_fallback: "IBM Plex Sans".to_string(),
            extra_font_dirs: vec![fonts_root],
            include_windows_fonts_dir: false,
            locale: "en-US".to_string(),
        };
        let db = build_legacy_font_db(&opts);
        assert!(
            db.faces().count() >= 2,
            "expected bundled IBM Plex Sans / Lilex faces to load"
        );
        assert_eq!(
            resolve_fallback_family(&db, &["Missing Font", "IBM Plex Sans", "Arial"]).as_deref(),
            Some("IBM Plex Sans")
        );
        assert_eq!(
            resolve_fallback_family(&db, &["Missing Mono", "Lilex", "Courier New"]).as_deref(),
            Some("Lilex")
        );
        // When no preferred name matches, falls back to an actually loaded face instead of a missing name.
        assert!(resolve_fallback_family(&db, &["Totally Absent"]).is_some());
    }
}
