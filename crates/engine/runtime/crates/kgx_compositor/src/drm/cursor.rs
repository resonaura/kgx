// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Hardware cursor plane buffers (`GbmBuffer` + `GbmFramebuffer`) for zero-latency pointer motion.
//!
//! Rasterizes original HiDPI vector cursors (via [`super::cursor_art`]) at the display's scale
//! factor directly into a GBM cursor buffer object (`CURSOR | WRITE`), and also supports uploading
//! custom Wayland client cursor bitmaps + hotspots.

use anyhow::Context as _;
use kgx::CursorStyle;
use smithay::backend::allocator::Fourcc;
use smithay::backend::allocator::gbm::{GbmBuffer, GbmBufferFlags, GbmDevice};
use smithay::backend::drm::DrmDeviceFd;
use smithay::backend::drm::gbm::{GbmFramebuffer, framebuffer_from_bo};
use smithay::reexports::drm::control::{Device as ControlDevice, crtc, framebuffer};
use smithay::utils::{Logical, Rectangle};

use super::bridge::ClientCursorImage;
use super::capture::Stamp;
use super::cursor_art;

/// Active hardware cursor visual state.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum CursorAppearance {
    Hidden,
    Styled(CursorStyle),
    Client {
        width: u32,
        height: u32,
        hotspot: (i32, i32),
        rgba: Vec<u8>,
    },
}

/// Hardware cursor buffer object + DRM framebuffer shared across outputs on a DRM device.
pub(crate) struct HardwareCursor {
    width: u32,
    height: u32,
    bo: GbmBuffer,
    fb: GbmFramebuffer,
    hotspot: (i32, i32),
    scale: f64,
    visible: bool,
    last: Option<CursorAppearance>,
    /// What the plane shows, for pictures of the screen: the plane itself is not part of them.
    picture: Vec<u8>,
}

impl HardwareCursor {
    pub(crate) fn new(
        drm_fd: &DrmDeviceFd,
        gbm: &GbmDevice<DrmDeviceFd>,
        cursor_size: (u32, u32),
        scale: f64,
    ) -> anyhow::Result<Self> {
        let width = cursor_size.0.clamp(64, 512);
        let height = cursor_size.1.clamp(64, 512);
        let bo_raw = gbm
            .create_buffer_object::<()>(
                width,
                height,
                Fourcc::Argb8888,
                GbmBufferFlags::CURSOR | GbmBufferFlags::WRITE,
            )
            .context("allocating GBM cursor buffer object")?;
        let bo = GbmBuffer::from_bo(bo_raw, true);
        let fb = framebuffer_from_bo(drm_fd, &bo, false)
            .context("registering DRM framebuffer for hardware cursor")?;
        let mut cursor = Self {
            width,
            height,
            bo,
            fb,
            hotspot: (0, 0),
            scale: scale.clamp(0.5, 4.0),
            visible: true,
            last: None,
            picture: Vec::new(),
        };
        cursor.apply(&CursorAppearance::Styled(CursorStyle::Arrow))?;
        Ok(cursor)
    }

    /// Updates the rasterization scale for built-in vector cursors and re-uploads if changed.
    pub(crate) fn set_scale(&mut self, scale: f64) -> anyhow::Result<bool> {
        let next = scale.clamp(0.5, 4.0);
        if (self.scale - next).abs() < 0.01 {
            return Ok(false);
        }
        self.scale = next;
        let Some(prev) = self.last.take() else {
            return Ok(false);
        };
        if matches!(prev, CursorAppearance::Styled(_)) {
            self.apply(&prev)
        } else {
            self.last = Some(prev);
            Ok(false)
        }
    }

    pub(crate) fn fb_handle(&self) -> Option<framebuffer::Handle> {
        self.visible.then_some(*self.fb.as_ref())
    }

    pub(crate) fn bo_if_visible(&self) -> Option<&GbmBuffer> {
        self.visible.then_some(&self.bo)
    }

    pub(crate) fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    /// The cursor as a part of a picture whose top left corner is at `origin`.
    pub(crate) fn stamp(
        &self,
        origin: (i32, i32),
        scale: f64,
        pointer_pos: (f64, f64),
    ) -> Option<Stamp<'_>> {
        (self.visible && !self.picture.is_empty()).then(|| Stamp {
            bgra: &self.picture,
            width: self.width as usize,
            at: (
                ((pointer_pos.0 - f64::from(origin.0)) * scale).round() as i32 - self.hotspot.0,
                ((pointer_pos.1 - f64::from(origin.1)) * scale).round() as i32 - self.hotspot.1,
            ),
        })
    }

    pub(crate) fn hotspot(&self) -> (i32, i32) {
        self.hotspot
    }

    /// Updates a CRTC's hardware cursor asynchronously via `DRM_IOCTL_MODE_CURSOR` (`set_cursor2`
    /// + `move_cursor`), decoupling pointer motion from primary-plane atomic page-flips.
    /// Returns `Ok(shown)` or `Err` if the driver rejects legacy cursor ioctls.
    #[allow(deprecated)]
    pub(crate) fn sync_crtc_async(
        &self,
        drm_fd: &DrmDeviceFd,
        crtc: crtc::Handle,
        area: Rectangle<i32, Logical>,
        scale: f64,
        pointer_pos: (f64, f64),
        was_shown: bool,
        upload_bo: bool,
    ) -> std::io::Result<bool> {
        let inside = pointer_pos.0 >= f64::from(area.loc.x)
            && pointer_pos.1 >= f64::from(area.loc.y)
            && pointer_pos.0 < f64::from(area.loc.x + area.size.w)
            && pointer_pos.1 < f64::from(area.loc.y + area.size.h);
        if let Some(bo) = inside.then(|| self.bo_if_visible()).flatten() {
            let (hx, hy) = self.hotspot;
            let lx = ((pointer_pos.0 - f64::from(area.loc.x)) * scale).round() as i32 - hx;
            let ly = ((pointer_pos.1 - f64::from(area.loc.y)) * scale).round() as i32 - hy;
            if upload_bo || !was_shown {
                drm_fd.set_cursor2(crtc, Some(bo), (hx, hy))?;
            }
            drm_fd.move_cursor(crtc, (lx, ly))?;
            Ok(true)
        } else {
            if was_shown {
                let _ = drm_fd.set_cursor2(crtc, None::<&GbmBuffer>, (0, 0));
            }
            Ok(false)
        }
    }

    pub(crate) fn apply(&mut self, appearance: &CursorAppearance) -> anyhow::Result<bool> {
        if self.last.as_ref() == Some(appearance) {
            return Ok(false);
        }
        let mut bgra = vec![0u8; (self.width * self.height * 4) as usize];
        match appearance {
            CursorAppearance::Hidden => {
                self.visible = false;
                self.hotspot = (0, 0);
            }
            CursorAppearance::Styled(CursorStyle::Hidden) => {
                self.visible = false;
                self.hotspot = (0, 0);
            }
            CursorAppearance::Styled(style) => {
                match cursor_art::render(*style, self.scale, self.width, self.height, &mut bgra)? {
                    Some(hotspot) => {
                        self.visible = true;
                        self.hotspot = hotspot;
                        self.upload(&bgra)?;
                    }
                    None => {
                        self.visible = false;
                        self.hotspot = (0, 0);
                    }
                }
            }
            CursorAppearance::Client {
                width,
                height,
                hotspot,
                rgba,
            } => {
                self.visible = true;
                self.hotspot = *hotspot;
                blit_client_rgba(*width, *height, rgba, self.width, self.height, &mut bgra);
                self.upload(&bgra)?;
            }
        }
        self.last = Some(appearance.clone());
        Ok(true)
    }

    pub(crate) fn apply_client(&mut self, client: &ClientCursorImage) -> anyhow::Result<bool> {
        self.apply(&CursorAppearance::Client {
            width: client.width,
            height: client.height,
            hotspot: client.hotspot,
            rgba: client.rgba.clone(),
        })
    }

    fn upload(&mut self, bgra: &[u8]) -> anyhow::Result<()> {
        self.picture.clear();
        self.picture.extend_from_slice(bgra);
        let stride = self.bo.stride() as usize;
        let row_bytes = (self.width * 4) as usize;
        if stride == row_bytes {
            self.bo
                .write(bgra)
                .context("writing pixels to GBM hardware cursor buffer")?;
        } else {
            let mut padded = vec![0u8; stride * self.height as usize];
            for y in 0..self.height as usize {
                let src = &bgra[y * row_bytes..(y + 1) * row_bytes];
                let dst = &mut padded[y * stride..y * stride + row_bytes];
                dst.copy_from_slice(src);
            }
            self.bo
                .write(&padded)
                .context("writing strided pixels to GBM hardware cursor buffer")?;
        }
        Ok(())
    }
}

fn blit_client_rgba(
    src_w: u32,
    src_h: u32,
    src_rgba: &[u8],
    dst_w: u32,
    dst_h: u32,
    dst_bgra: &mut [u8],
) {
    let copy_w = src_w.min(dst_w) as usize;
    let copy_h = src_h.min(dst_h) as usize;
    for y in 0..copy_h {
        for x in 0..copy_w {
            let s = (y * src_w as usize + x) * 4;
            let d = (y * dst_w as usize + x) * 4;
            if s + 3 < src_rgba.len() && d + 3 < dst_bgra.len() {
                dst_bgra[d] = src_rgba[s + 2];
                dst_bgra[d + 1] = src_rgba[s + 1];
                dst_bgra[d + 2] = src_rgba[s];
                dst_bgra[d + 3] = src_rgba[s + 3];
            }
        }
    }
}
