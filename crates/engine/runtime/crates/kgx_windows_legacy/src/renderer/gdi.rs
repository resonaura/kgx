/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

#[cfg(target_os = "windows")]
use windows::Win32::{
    Foundation::{COLORREF, HWND, RECT},
    Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BITSPIXEL, BitBlt, CreateCompatibleDC,
        CreateDIBSection, CreatePalette, CreateSolidBrush, DIB_RGB_COLORS, DeleteDC, DeleteObject,
        FillRect, GetDC, GetDeviceCaps, HBITMAP, HDC, HGDIOBJ, HPALETTE, LOGPALETTE, PALETTEENTRY,
        RGBQUAD, RealizePalette, ReleaseDC, SRCCOPY, SelectObject, SelectPalette,
    },
    UI::WindowsAndMessaging::GetClientRect,
};

#[cfg(target_os = "windows")]
use kgx_soft::{
    DirtyRect,
    pal8::{WIN95_PALETTE_RGB, dib8_stride, dither_part_to_pal8},
};

#[cfg(target_os = "windows")]
#[repr(C)]
struct BitmapInfo256 {
    header: BITMAPINFOHEADER,
    colors: [RGBQUAD; 256],
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct LogPalette256 {
    version: u16,
    num_entries: u16,
    entries: [PALETTEENTRY; 256],
}

/// Win32 GDI top-down DIB section presenter (`1 HBITMAP` + `1 HDC` per window on 16/24/32bpp;
/// automatically switches to a 256-color halftone DIB + 4x4 Ordered Bayer dithering + `HPALETTE`
/// on 8-bit palettized Windows 95 / SVGA displays).
/// Compatible with every Windows 9x / NT version from Windows 95 RTM onward.
#[cfg(target_os = "windows")]
pub struct GdiPresenter {
    hwnd: HWND,
    mem_dc: HDC,
    bitmap: HBITMAP,
    old_obj: HGDIOBJ,
    palette: HPALETTE,
    bits: *mut u8,
    width: u32,
    height: u32,
    palettized_8bpp: bool,
    has_frame: bool,
}

#[cfg(target_os = "windows")]
impl GdiPresenter {
    pub fn new(hwnd: HWND) -> Self {
        Self {
            hwnd,
            mem_dc: HDC::default(),
            bitmap: HBITMAP::default(),
            old_obj: HGDIOBJ::default(),
            palette: HPALETTE::default(),
            bits: std::ptr::null_mut(),
            width: 0,
            height: 0,
            palettized_8bpp: false,
            has_frame: false,
        }
    }

    fn ensure_surface(&mut self, width: u32, height: u32) -> bool {
        if width == 0 || height == 0 {
            return false;
        }

        let want_8bpp = unsafe {
            let dc = GetDC(Some(self.hwnd));
            if dc.is_invalid() {
                false
            } else {
                let bpp = GetDeviceCaps(Some(dc), BITSPIXEL);
                ReleaseDC(Some(self.hwnd), dc);
                bpp > 0 && bpp <= 8
            }
        };

        if self.width == width
            && self.height == height
            && self.palettized_8bpp == want_8bpp
            && !self.bits.is_null()
        {
            return true;
        }

        self.release_surface();

        unsafe {
            let screen_dc = GetDC(Some(self.hwnd));
            if screen_dc.is_invalid() {
                return false;
            }
            let mem_dc = CreateCompatibleDC(Some(screen_dc));
            if mem_dc.is_invalid() {
                ReleaseDC(Some(self.hwnd), screen_dc);
                return false;
            }

            let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
            let (bitmap, palette) = if want_8bpp {
                let mut bmi256 = BitmapInfo256 {
                    header: BITMAPINFOHEADER {
                        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                        biWidth: width as i32,
                        biHeight: -(height as i32),
                        biPlanes: 1,
                        biBitCount: 8,
                        biCompression: BI_RGB.0,
                        biClrUsed: 256,
                        biClrImportant: 256,
                        ..Default::default()
                    },
                    colors: [RGBQUAD::default(); 256],
                };
                let mut logpal = LogPalette256 {
                    version: 0x0300,
                    num_entries: 256,
                    entries: [PALETTEENTRY::default(); 256],
                };
                for (idx, [r, g, b]) in WIN95_PALETTE_RGB.iter().enumerate() {
                    bmi256.colors[idx] = RGBQUAD {
                        rgbBlue: *b,
                        rgbGreen: *g,
                        rgbRed: *r,
                        rgbReserved: 0,
                    };
                    logpal.entries[idx] = PALETTEENTRY {
                        peRed: *r,
                        peGreen: *g,
                        peBlue: *b,
                        peFlags: 0,
                    };
                }
                let bmp = match CreateDIBSection(
                    Some(mem_dc),
                    (&bmi256 as *const BitmapInfo256).cast::<BITMAPINFO>(),
                    DIB_RGB_COLORS,
                    &mut bits,
                    None,
                    0,
                ) {
                    Ok(bmp) => bmp,
                    Err(_) => {
                        let _ = DeleteDC(mem_dc);
                        ReleaseDC(Some(self.hwnd), screen_dc);
                        return false;
                    }
                };
                let pal = CreatePalette((&logpal as *const LogPalette256).cast::<LOGPALETTE>());
                (bmp, pal)
            } else {
                let bmi = BITMAPINFO {
                    bmiHeader: BITMAPINFOHEADER {
                        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                        biWidth: width as i32,
                        // Negative height selects a top-down DIB matching KGX's Y-down coordinates.
                        biHeight: -(height as i32),
                        biPlanes: 1,
                        biBitCount: 32,
                        biCompression: BI_RGB.0,
                        ..Default::default()
                    },
                    ..Default::default()
                };
                let bmp = match CreateDIBSection(
                    Some(mem_dc),
                    &bmi,
                    DIB_RGB_COLORS,
                    &mut bits,
                    None,
                    0,
                ) {
                    Ok(bmp) => bmp,
                    Err(_) => {
                        let _ = DeleteDC(mem_dc);
                        ReleaseDC(Some(self.hwnd), screen_dc);
                        return false;
                    }
                };
                (bmp, HPALETTE::default())
            };

            let old_obj = SelectObject(mem_dc, HGDIOBJ(bitmap.0));
            ReleaseDC(Some(self.hwnd), screen_dc);

            self.mem_dc = mem_dc;
            self.bitmap = bitmap;
            self.old_obj = old_obj;
            self.palette = palette;
            self.bits = bits.cast::<u8>();
            self.width = width;
            self.height = height;
            self.palettized_8bpp = want_8bpp;
            true
        }
    }

    pub fn has_frame(&self) -> bool {
        self.has_frame
    }

    /// Uploads the `damage` of a BGRA8 framebuffer and blits it onto the target HWND. A supplied
    /// paint HDC gets the whole frame, clipped to the part the system lost.
    pub fn present(
        &mut self,
        bgra: &[u8],
        width: u32,
        height: u32,
        damage: &[DirtyRect],
        target_hdc: Option<HDC>,
    ) {
        if !self.ensure_surface(width, height) {
            return;
        }
        let row = width as usize * 4;
        let byte_len = row * height as usize;
        if bgra.len() < byte_len || self.bits.is_null() {
            return;
        }
        let whole = [DirtyRect { x: 0, y: 0, width, height }];
        // A new surface shows nothing yet.
        let damage = if self.has_frame { damage } else { &whole };
        for part in damage {
            if self.palettized_8bpp {
                let stride = dib8_stride(width);
                // SAFETY: `ensure_surface` made a DIB of this stride and height at `bits`.
                let dst = unsafe {
                    std::slice::from_raw_parts_mut(self.bits, stride * height as usize)
                };
                dither_part_to_pal8(bgra, width, height, *part, dst, stride);
                continue;
            }
            // SAFETY: `ensure_surface` made a DIB of `byte_len` bytes at `bits`.
            let dst = unsafe { std::slice::from_raw_parts_mut(self.bits, byte_len) };
            for y in part.y..(part.y + part.height).min(height) {
                let start = y as usize * row;
                let end = (part.x + part.width).min(width) as usize * 4;
                let bytes = start + part.x as usize * 4..start + end;
                dst[bytes.clone()].copy_from_slice(&bgra[bytes]);
            }
        }
        self.has_frame = true;
        // The paint HDC only reaches what the system asks for, and damage can lie outside of it.
        self.blit_surface(None, damage);
        if target_hdc.is_some() {
            self.blit_surface(target_hdc, &whole);
        }
    }

    /// Re-blits the last uploaded DIB surface directly (zero memcpy / zero 8bpp re-dither).
    /// Before the first frame finishes rendering, fills the client rect with Haus dark background.
    pub fn present_cached(&mut self, target_hdc: Option<HDC>) {
        if self.has_frame && !self.mem_dc.is_invalid() && self.width > 0 && self.height > 0 {
            let whole = DirtyRect { x: 0, y: 0, width: self.width, height: self.height };
            self.blit_surface(target_hdc, &[whole]);
            return;
        }
        unsafe {
            let (hdc, must_release) = match target_hdc {
                Some(hdc) => (hdc, false),
                None => (GetDC(Some(self.hwnd)), true),
            };
            if !hdc.is_invalid() {
                let mut rect = RECT::default();
                if GetClientRect(self.hwnd, &mut rect).is_ok() {
                    let brush = CreateSolidBrush(COLORREF(0x0010_1214));
                    if !brush.is_invalid() {
                        let _ = FillRect(hdc, &rect, brush);
                        let _ = DeleteObject(HGDIOBJ(brush.0));
                    }
                }
                if must_release {
                    ReleaseDC(Some(self.hwnd), hdc);
                }
            }
        }
    }

    fn blit_surface(&self, target_hdc: Option<HDC>, parts: &[DirtyRect]) {
        unsafe {
            let (hdc, must_release) = match target_hdc {
                Some(hdc) => (hdc, false),
                None => (GetDC(Some(self.hwnd)), true),
            };
            if !hdc.is_invalid() {
                let old_pal = if self.palettized_8bpp && !self.palette.is_invalid() {
                    let prev = SelectPalette(hdc, self.palette, false);
                    RealizePalette(hdc);
                    Some(prev)
                } else {
                    None
                };
                for part in parts {
                    let (x, y) = (part.x as i32, part.y as i32);
                    let _ = BitBlt(
                        hdc,
                        x,
                        y,
                        part.width as i32,
                        part.height as i32,
                        Some(self.mem_dc),
                        x,
                        y,
                        SRCCOPY,
                    );
                }
                if let Some(prev) = old_pal {
                    if !prev.is_invalid() {
                        SelectPalette(hdc, prev, false);
                    }
                }
                if must_release {
                    ReleaseDC(Some(self.hwnd), hdc);
                }
            }
        }
    }

    fn release_surface(&mut self) {
        unsafe {
            if !self.mem_dc.is_invalid() {
                if !self.old_obj.is_invalid() {
                    SelectObject(self.mem_dc, self.old_obj);
                    self.old_obj = HGDIOBJ::default();
                }
                let _ = DeleteDC(self.mem_dc);
                self.mem_dc = HDC::default();
            }
            if !self.bitmap.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(self.bitmap.0));
                self.bitmap = HBITMAP::default();
            }
            if !self.palette.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(self.palette.0));
                self.palette = HPALETTE::default();
            }
        }
        self.bits = std::ptr::null_mut();
        self.width = 0;
        self.height = 0;
        self.palettized_8bpp = false;
        self.has_frame = false;
    }
}

#[cfg(target_os = "windows")]
impl Drop for GdiPresenter {
    fn drop(&mut self) {
        self.release_surface();
    }
}

/// Complete Tier-3 renderer combining the CPU rasterizer (`SoftwareRenderer`)
/// with the Win32 GDI `CreateDIBSection` + `BitBlt` presenter (`GdiPresenter`).
#[cfg(target_os = "windows")]
pub struct SoftGdiRenderer {
    software: kgx_soft::SoftwareRenderer,
    presenter: GdiPresenter,
}

#[cfg(target_os = "windows")]
impl SoftGdiRenderer {
    pub fn new(hwnd: HWND) -> Self {
        Self {
            software: kgx_soft::SoftwareRenderer::new(),
            presenter: GdiPresenter::new(hwnd),
        }
    }

    pub fn draw_and_present(&mut self, scene: &kgx::Scene, target_hdc: Option<HDC>) {
        let damage = self.software.draw_changes(scene);
        if !damage.is_empty() || !self.presenter.has_frame() {
            self.presenter.present(
                self.software.framebuffer_bgra(),
                self.software.width(),
                self.software.height(),
                &damage,
                target_hdc,
            );
        } else if target_hdc.is_some() {
            self.presenter.present_cached(target_hdc);
        }
    }

    pub fn present_cached(&mut self, target_hdc: Option<HDC>) {
        self.presenter.present_cached(target_hdc);
    }
}

#[cfg(target_os = "windows")]
impl crate::renderer::LegacyRenderer for SoftGdiRenderer {
    fn backend_kind(&self) -> crate::renderer::LegacyBackendKind {
        crate::renderer::LegacyBackendKind::SoftGdi
    }

    fn sprite_atlas(&self) -> std::sync::Arc<dyn kgx::PlatformAtlas> {
        self.software.sprite_atlas()
    }

    fn resize(&mut self, size: kgx::Size<kgx::DevicePixels>) {
        self.software.resize(size);
    }

    fn draw(&mut self, scene: &kgx::Scene) {
        self.draw_and_present(scene, None);
    }

    fn is_subpixel_rendering_supported(&self) -> bool {
        true
    }

    fn gpu_specs(&self) -> kgx::GpuSpecs {
        kgx::GpuSpecs {
            is_software_emulated: true,
            device_name: "Haus kgx_soft CPU Rasterizer (GDI)".to_string(),
            driver_name: "Win32 GDI BitBlt".to_string(),
            driver_info: if cfg!(feature = "target-win95") {
                "Win95 RTM+ Software Backend (GDI)".to_string()
            } else {
                "NT 5.0+ Software Backend".to_string()
            },
        }
    }
}
