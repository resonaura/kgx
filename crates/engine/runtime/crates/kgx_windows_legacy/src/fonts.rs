/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Per-process font loading and GDI system font enumeration for legacy Windows (Windows 95–XP+).
//!
//! - On Windows 2000+, probes `gdi32.dll` for `AddFontMemResourceEx` / `RemoveFontMemResourceEx`
//!   at runtime (never statically imported so Windows 95 RTM loads cleanly) and registers font
//!   bytes directly in memory.
//! - On Windows 95 / 98 / ME / NT 4.0 (where `AddFontMemResourceEx` is absent), writes a
//!   process-private temporary file (`kgx-font-<pid>-<seq>.ttf`), loads it via
//!   `AddFontResourceExA(..., FR_PRIVATE)` when present or Win95 `AddFontResourceA`, and removes
//!   both the GDI registration and the temporary file on drop.
//! - Enumerates GDI-installed system families via `EnumFontFamiliesExA` (`target-win95`) or
//!   `EnumFontFamiliesExW` (Win2000+), merged with `%WINDIR%\Fonts` in `CosmicTextSystem`.

use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static NEXT_TEMP_FONT_ID: AtomicU64 = AtomicU64::new(1);

/// Filters empty names and `@`-prefixed vertical CJK GDI aliases, then sorts and deduplicates.
pub fn normalize_font_families(raw: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut names: Vec<String> = raw
        .into_iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty() && !name.starts_with('@'))
        .collect();
    names.sort_unstable();
    names.dedup();
    names
}

/// Writes `bytes` to a newly created per-process temporary font file inside `dir`.
pub fn write_private_temp_font(bytes: &[u8], dir: &Path) -> std::io::Result<PathBuf> {
    let pid = std::process::id();
    for _ in 0..64 {
        let seq = NEXT_TEMP_FONT_ID.fetch_add(1, Ordering::Relaxed);
        let path = dir.join(format!("kgx-font-{pid}-{seq}.ttf"));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(err) = file.write_all(bytes) {
                    drop(file);
                    let _ = std::fs::remove_file(&path);
                    return Err(err);
                }
                return Ok(path);
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(err) => return Err(err),
        }
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        "could not allocate unique temporary font file",
    ))
}

/// Owned handle to a font loaded into GDI for this process; unloaded and deleted on drop.
#[derive(Debug)]
pub struct GdiPrivateFontGuard {
    kind: GdiFontHandle,
}

#[derive(Debug)]
enum GdiFontHandle {
    #[cfg(target_os = "windows")]
    Memory(usize),
    TempFile {
        path: PathBuf,
        #[cfg(target_os = "windows")]
        use_ex: bool,
    },
}

impl GdiPrivateFontGuard {
    /// Creates a guard that owns a private temporary font file and deletes it on drop.
    #[cfg(not(target_os = "windows"))]
    pub fn from_temp_file(path: PathBuf) -> Self {
        Self {
            kind: GdiFontHandle::TempFile { path },
        }
    }

    /// Loads `bytes` into GDI for this process (`AddFontMemResourceEx` on Win2000+, private temp
    /// file + `AddFontResourceExA`/`AddFontResourceA` before that).
    #[cfg(target_os = "windows")]
    pub fn load(bytes: &[u8]) -> std::io::Result<Self> {
        if let Some(handle) = win32_gdi::try_add_font_mem(bytes) {
            return Ok(Self {
                kind: GdiFontHandle::Memory(handle),
            });
        }
        let path = write_private_temp_font(bytes, &std::env::temp_dir())?;
        match win32_gdi::add_font_file(&path) {
            Ok(use_ex) => Ok(Self {
                kind: GdiFontHandle::TempFile { path, use_ex },
            }),
            Err(err) => {
                let _ = std::fs::remove_file(&path);
                Err(err)
            }
        }
    }
}

impl Drop for GdiPrivateFontGuard {
    fn drop(&mut self) {
        match &self.kind {
            #[cfg(target_os = "windows")]
            GdiFontHandle::Memory(handle) => {
                win32_gdi::remove_font_mem(*handle);
            }
            GdiFontHandle::TempFile {
                path,
                #[cfg(target_os = "windows")]
                use_ex,
            } => {
                #[cfg(target_os = "windows")]
                win32_gdi::remove_font_file(path, *use_ex);
                let _ = std::fs::remove_file(path);
            }
        }
    }
}

/// Enumerates GDI-registered font family names on legacy Windows; empty on other platforms.
pub fn enumerate_gdi_font_families() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        return normalize_font_families(win32_gdi::enum_families());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

#[cfg(target_os = "windows")]
mod win32_gdi {
    use std::ffi::{CString, c_void};
    use std::path::Path;

    use super::normalize_font_families;

    const FR_PRIVATE: u32 = 0x10;
    const DEFAULT_CHARSET: u8 = 1;

    type AddFontMemResourceExFn =
        unsafe extern "system" fn(*const c_void, u32, *mut c_void, *mut u32) -> *mut c_void;
    type RemoveFontMemResourceExFn = unsafe extern "system" fn(*mut c_void) -> i32;
    type AddFontResourceExAFn = unsafe extern "system" fn(*const i8, u32, *mut c_void) -> i32;
    type RemoveFontResourceExAFn = unsafe extern "system" fn(*const i8, u32, *mut c_void) -> i32;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetModuleHandleA(module_name: *const i8) -> *mut c_void;
        fn GetProcAddress(module: *mut c_void, proc_name: *const i8) -> *const c_void;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDC(hwnd: *mut c_void) -> *mut c_void;
        fn ReleaseDC(hwnd: *mut c_void, hdc: *mut c_void) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn AddFontResourceA(filename: *const i8) -> i32;
        fn RemoveFontResourceA(filename: *const i8) -> i32;
        #[cfg(feature = "target-win95")]
        fn EnumFontFamiliesExA(
            hdc: *mut c_void,
            logfont: *const LogFontA,
            proc: unsafe extern "system" fn(*const LogFontA, *const c_void, u32, isize) -> i32,
            lparam: isize,
            flags: u32,
        ) -> i32;
        #[cfg(not(feature = "target-win95"))]
        fn EnumFontFamiliesExW(
            hdc: *mut c_void,
            logfont: *const LogFontW,
            proc: unsafe extern "system" fn(*const LogFontW, *const c_void, u32, isize) -> i32,
            lparam: isize,
            flags: u32,
        ) -> i32;
    }

    #[cfg(feature = "target-win95")]
    #[repr(C)]
    struct LogFontA {
        lf_height: i32,
        lf_width: i32,
        lf_escapement: i32,
        lf_orientation: i32,
        lf_weight: i32,
        lf_italic: u8,
        lf_underline: u8,
        lf_strike_out: u8,
        lf_char_set: u8,
        lf_out_precision: u8,
        lf_clip_precision: u8,
        lf_quality: u8,
        lf_pitch_and_family: u8,
        lf_face_name: [u8; 32],
    }

    #[cfg(not(feature = "target-win95"))]
    #[repr(C)]
    struct LogFontW {
        lf_height: i32,
        lf_width: i32,
        lf_escapement: i32,
        lf_orientation: i32,
        lf_weight: i32,
        lf_italic: u8,
        lf_underline: u8,
        lf_strike_out: u8,
        lf_char_set: u8,
        lf_out_precision: u8,
        lf_clip_precision: u8,
        lf_quality: u8,
        lf_pitch_and_family: u8,
        lf_face_name: [u16; 32],
    }

    unsafe fn gdi_proc(name: &[u8]) -> Option<*const c_void> {
        let gdi = unsafe { GetModuleHandleA(c"gdi32.dll".as_ptr()) };
        if gdi.is_null() {
            return None;
        }
        let ptr = unsafe { GetProcAddress(gdi, name.as_ptr().cast()) };
        if ptr.is_null() { None } else { Some(ptr) }
    }

    pub(super) fn try_add_font_mem(bytes: &[u8]) -> Option<usize> {
        if bytes.is_empty() || bytes.len() > u32::MAX as usize {
            return None;
        }
        let proc = unsafe { gdi_proc(b"AddFontMemResourceEx\0") }?;
        let add_fn: AddFontMemResourceExFn = unsafe { std::mem::transmute(proc) };
        let mut count: u32 = 0;
        let handle = unsafe {
            add_fn(
                bytes.as_ptr().cast(),
                bytes.len() as u32,
                std::ptr::null_mut(),
                &mut count,
            )
        };
        if handle.is_null() || count == 0 {
            None
        } else {
            Some(handle as usize)
        }
    }

    pub(super) fn remove_font_mem(handle: usize) {
        if let Some(proc) = unsafe { gdi_proc(b"RemoveFontMemResourceEx\0") } {
            let remove_fn: RemoveFontMemResourceExFn = unsafe { std::mem::transmute(proc) };
            unsafe {
                let _ = remove_fn(handle as *mut c_void);
            }
        }
    }

    fn path_cstring(path: &Path) -> std::io::Result<CString> {
        let text = path.to_string_lossy();
        CString::new(text.as_bytes()).map_err(|_| {
            std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "font path contains NUL byte",
            )
        })
    }

    pub(super) fn add_font_file(path: &Path) -> std::io::Result<bool> {
        let cpath = path_cstring(path)?;
        if let Some(proc) = unsafe { gdi_proc(b"AddFontResourceExA\0") } {
            let add_ex: AddFontResourceExAFn = unsafe { std::mem::transmute(proc) };
            let added = unsafe { add_ex(cpath.as_ptr(), FR_PRIVATE, std::ptr::null_mut()) };
            if added > 0 {
                return Ok(true);
            }
        }
        let added = unsafe { AddFontResourceA(cpath.as_ptr()) };
        if added > 0 {
            Ok(false)
        } else {
            Err(std::io::Error::other("GDI AddFontResourceA failed"))
        }
    }

    pub(super) fn remove_font_file(path: &Path, use_ex: bool) {
        let Ok(cpath) = path_cstring(path) else {
            return;
        };
        if use_ex {
            if let Some(proc) = unsafe { gdi_proc(b"RemoveFontResourceExA\0") } {
                let remove_ex: RemoveFontResourceExAFn = unsafe { std::mem::transmute(proc) };
                unsafe {
                    let _ = remove_ex(cpath.as_ptr(), FR_PRIVATE, std::ptr::null_mut());
                }
                return;
            }
        }
        unsafe {
            let _ = RemoveFontResourceA(cpath.as_ptr());
        }
    }

    pub(super) fn enum_families() -> Vec<String> {
        let hdc = unsafe { GetDC(std::ptr::null_mut()) };
        if hdc.is_null() {
            return Vec::new();
        }
        let mut names = Vec::<String>::new();
        #[cfg(feature = "target-win95")]
        {
            unsafe extern "system" fn cb(
                lf: *const LogFontA,
                _tm: *const c_void,
                _font_type: u32,
                lparam: isize,
            ) -> i32 {
                if !lf.is_null() && lparam != 0 {
                    let raw = unsafe { &(*lf).lf_face_name };
                    let len = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
                    let text = String::from_utf8_lossy(&raw[..len]).into_owned();
                    let out = unsafe { &mut *(lparam as *mut Vec<String>) };
                    out.push(text);
                }
                1
            }
            let query = LogFontA {
                lf_height: 0,
                lf_width: 0,
                lf_escapement: 0,
                lf_orientation: 0,
                lf_weight: 0,
                lf_italic: 0,
                lf_underline: 0,
                lf_strike_out: 0,
                lf_char_set: DEFAULT_CHARSET,
                lf_out_precision: 0,
                lf_clip_precision: 0,
                lf_quality: 0,
                lf_pitch_and_family: 0,
                lf_face_name: [0; 32],
            };
            unsafe {
                EnumFontFamiliesExA(hdc, &query, cb, (&mut names as *mut Vec<String>) as isize, 0);
            }
        }
        #[cfg(not(feature = "target-win95"))]
        {
            unsafe extern "system" fn cb(
                lf: *const LogFontW,
                _tm: *const c_void,
                _font_type: u32,
                lparam: isize,
            ) -> i32 {
                if !lf.is_null() && lparam != 0 {
                    let raw = unsafe { &(*lf).lf_face_name };
                    let len = raw.iter().position(|&u| u == 0).unwrap_or(raw.len());
                    let text = String::from_utf16_lossy(&raw[..len]);
                    let out = unsafe { &mut *(lparam as *mut Vec<String>) };
                    out.push(text);
                }
                1
            }
            let query = LogFontW {
                lf_height: 0,
                lf_width: 0,
                lf_escapement: 0,
                lf_orientation: 0,
                lf_weight: 0,
                lf_italic: 0,
                lf_underline: 0,
                lf_strike_out: 0,
                lf_char_set: DEFAULT_CHARSET,
                lf_out_precision: 0,
                lf_clip_precision: 0,
                lf_quality: 0,
                lf_pitch_and_family: 0,
                lf_face_name: [0; 32],
            };
            unsafe {
                EnumFontFamiliesExW(hdc, &query, cb, (&mut names as *mut Vec<String>) as isize, 0);
            }
        }
        unsafe {
            let _ = ReleaseDC(std::ptr::null_mut(), hdc);
        }
        normalize_font_families(names)
    }
}

pub struct LegacyTextSystem {
    inner: kgx_cosmic_text::CosmicTextSystem,
    #[cfg(target_os = "windows")]
    gdi_guards: parking_lot::Mutex<Vec<GdiPrivateFontGuard>>,
}

impl LegacyTextSystem {
    pub fn new(options: &kgx_cosmic_text::LegacyFontOptions) -> Self {
        Self {
            inner: kgx_cosmic_text::CosmicTextSystem::new_legacy_windows(options),
            #[cfg(target_os = "windows")]
            gdi_guards: parking_lot::Mutex::new(Vec::new()),
        }
    }
}

impl kgx::PlatformTextSystem for LegacyTextSystem {
    fn add_fonts(&self, fonts: Vec<std::borrow::Cow<'static, [u8]>>) -> anyhow::Result<()> {
        #[cfg(target_os = "windows")]
        {
            let mut guards = self.gdi_guards.lock();
            for font in &fonts {
                match GdiPrivateFontGuard::load(font.as_ref()) {
                    Ok(guard) => guards.push(guard),
                    Err(error) => log::warn!("GDI private font registration skipped: {error}"),
                }
            }
        }
        self.inner.add_fonts(fonts)
    }

    fn all_font_names(&self) -> Vec<String> {
        let mut all = self.inner.all_font_names();
        all.extend(enumerate_gdi_font_families());
        normalize_font_families(all)
    }

    fn font_id(&self, descriptor: &kgx::Font) -> anyhow::Result<kgx::FontId> {
        self.inner.font_id(descriptor)
    }

    fn prewarm_fonts(&self, font_ids: &[kgx::FontId]) {
        self.inner.prewarm_fonts(font_ids);
    }

    fn font_metrics(&self, font_id: kgx::FontId) -> kgx::FontMetrics {
        self.inner.font_metrics(font_id)
    }

    fn typographic_bounds(
        &self,
        font_id: kgx::FontId,
        glyph_id: kgx::GlyphId,
    ) -> anyhow::Result<kgx::Bounds<f32>> {
        self.inner.typographic_bounds(font_id, glyph_id)
    }

    fn advance(&self, font_id: kgx::FontId, glyph_id: kgx::GlyphId) -> anyhow::Result<kgx::Size<f32>> {
        self.inner.advance(font_id, glyph_id)
    }

    fn glyph_for_char(&self, font_id: kgx::FontId, ch: char) -> Option<kgx::GlyphId> {
        self.inner.glyph_for_char(font_id, ch)
    }

    fn glyph_raster_bounds(&self, params: &kgx::RenderGlyphParams) -> anyhow::Result<kgx::Bounds<kgx::DevicePixels>> {
        self.inner.glyph_raster_bounds(params)
    }

    fn rasterize_glyph(
        &self,
        params: &kgx::RenderGlyphParams,
        raster_bounds: kgx::Bounds<kgx::DevicePixels>,
    ) -> anyhow::Result<(kgx::Size<kgx::DevicePixels>, Vec<u8>)> {
        self.inner.rasterize_glyph(params, raster_bounds)
    }

    fn layout_line(
        &self,
        text: &str,
        font_size: kgx::Pixels,
        runs: &[kgx::FontRun],
    ) -> kgx::LineLayout {
        self.inner.layout_line(text, font_size, runs)
    }

    fn recommended_rendering_mode(&self, font_id: kgx::FontId, font_size: kgx::Pixels) -> kgx::TextRenderingMode {
        self.inner.recommended_rendering_mode(font_id, font_size)
    }

    fn glyph_dilation_for_color(&self, color: kgx::Hsla) -> u8 {
        self.inner.glyph_dilation_for_color(color)
    }
}
