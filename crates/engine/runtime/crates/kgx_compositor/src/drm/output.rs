// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Per-connector DRM/KMS output (GBM swapchain, zero-copy Vulkan render target, atomic page-flip,
//! hardware cursor plane, direct scanout bypass) and virtual headless outputs for ScreenCast.

use std::os::fd::{AsFd, BorrowedFd, OwnedFd};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Context as _;
use kgx::{DevicePixels, ScaledPixels, Scene, point, size};
use kgx_wgpu::{WgpuAtlas, WgpuContext, WgpuRenderer};
use smithay::backend::allocator::{Buffer as _, Slot, Swapchain};
use smithay::backend::allocator::gbm::{GbmAllocator, GbmBuffer, GbmDevice};
use smithay::backend::drm::gbm::{GbmFramebuffer, framebuffer_from_dmabuf};
use smithay::backend::drm::{DrmDeviceFd, DrmSurface, PlaneConfig, PlaneState};
use smithay::reexports::drm::control::{Mode, connector, crtc, framebuffer, plane};
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::utils::{Logical, Rectangle, Transform};

use super::bridge::DirectScanoutCandidate;
use super::capture::CaptureManager;
use super::cursor::HardwareCursor;
use super::modes::{
    SlotResources, ensure_slot_resources, mode_pixels, mode_refresh_mhz, mode_to_info,
    pick_scanout_format, set_connector_dpms,
};
use super::{OutputInfo, OutputTransform, logical_size_of};

/// Maximum time a pending page-flip may wait for VBlank before being considered stale.
const FLIP_STALE_TIMEOUT: Duration = Duration::from_millis(1000);

/// One physical DRM connector/CRTC output with its own native resolution, scale, and swapchain.
pub(crate) struct DrmOutput {
    pub(crate) name: String,
    pub(crate) identity: String,
    pub(crate) make: String,
    pub(crate) model: String,
    pub(crate) serial: String,
    pub(crate) physical_mm: (i32, i32),
    pub(crate) connector: connector::Handle,
    pub(crate) crtc: crtc::Handle,
    pub(crate) surface: DrmSurface,
    pub(crate) cursor_plane: Option<plane::Handle>,
    pub(crate) modes: Vec<Mode>,
    pub(crate) current_mode: Mode,
    pub(crate) position: (i32, i32),
    pub(crate) scale: f64,
    pub(crate) transform: OutputTransform,
    pub(crate) dpms: bool,
    pub(crate) flip_pending: bool,
    pub(crate) cursor_shown: bool,
    flip_submitted_at: Option<Instant>,
    async_cursor: bool,
    drm_fd: DrmDeviceFd,
    gbm: GbmDevice<DrmDeviceFd>,
    device: Arc<wgpu::Device>,
    queue: Arc<wgpu::Queue>,
    format: wgpu::TextureFormat,
    swapchain: Swapchain<GbmAllocator<DrmDeviceFd>>,
    renderer: WgpuRenderer,
    active_slot: Option<Slot<GbmBuffer>>,
    pending_slot: Option<Slot<GbmBuffer>>,
    queued_flip: Option<(Slot<GbmBuffer>, Option<OwnedFd>)>,
    active_direct: Option<(GbmFramebuffer, WlBuffer)>,
    pending_direct: Option<(GbmFramebuffer, WlBuffer)>,
    readback_scratch: Arc<Vec<u8>>,
}

impl DrmOutput {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn new(
        name: String, identity: String, make: String, model: String, serial: String,
        physical_mm: (i32, i32), connector: connector::Handle, crtc: crtc::Handle,
        surface: DrmSurface, modes: Vec<Mode>, current_mode: Mode, position: (i32, i32),
        scale: f64, drm_fd: DrmDeviceFd, gbm: GbmDevice<DrmDeviceFd>,
        allocator: GbmAllocator<DrmDeviceFd>, wgpu_ctx: &WgpuContext, atlas: Arc<WgpuAtlas>,
    ) -> anyhow::Result<Self> {
        let (phys_w, phys_h) = mode_pixels(current_mode);
        let (fourcc, format, modifiers) = pick_scanout_format(&surface, &wgpu_ctx.device);
        log::info!(
            "DRM output {name}: mode {phys_w}x{phys_h}@{}mHz, scale {scale}, format {fourcc:?} ({} modifiers)",
            mode_refresh_mhz(current_mode), modifiers.len()
        );
        let swapchain = Swapchain::new(allocator, phys_w, phys_h, fourcc, modifiers);
        let dev_size = size(DevicePixels(phys_w as i32), DevicePixels(phys_h as i32));
        let renderer = WgpuRenderer::new_offscreen_with_atlas(wgpu_ctx, atlas, dev_size, format)?;
        let cursor_plane = surface.planes().cursor.first().map(|p| p.handle);

        Ok(Self {
            name, identity, make, model, serial, physical_mm, connector, crtc, surface,
            cursor_plane, modes, current_mode, position, scale,
            transform: OutputTransform::Normal, dpms: true, flip_pending: false,
            flip_submitted_at: None, async_cursor: cursor_plane.is_some(), cursor_shown: false,
            drm_fd, gbm, device: Arc::clone(&wgpu_ctx.device), queue: Arc::clone(&wgpu_ctx.queue),
            format, swapchain, renderer, active_slot: None, pending_slot: None,
            queued_flip: None, active_direct: None, pending_direct: None,
            readback_scratch: Arc::default(),
        })
    }

    pub(crate) fn physical_size(&self) -> (u32, u32) {
        mode_pixels(self.current_mode)
    }

    pub(crate) fn logical_size(&self) -> (i32, i32) {
        let (w, h) = self.physical_size();
        logical_size_of(w, h, self.scale, self.transform)
    }

    pub(crate) fn logical_rect(&self) -> Rectangle<i32, Logical> {
        Rectangle::new(self.position.into(), self.logical_size().into())
    }

    pub(crate) fn info(&self) -> OutputInfo {
        let (width, height) = self.logical_size();
        OutputInfo {
            name: self.name.clone(), identity: self.identity.clone(),
            make: self.make.clone(), model: self.model.clone(), serial: self.serial.clone(),
            physical_mm: self.physical_mm, x: self.position.0, y: self.position.1,
            width, height, scale: self.scale, transform: self.transform, dpms: self.dpms,
            virtual_output: false, current_mode: mode_to_info(self.current_mode),
            modes: self.modes.iter().copied().map(mode_to_info).collect(),
        }
    }

    pub(crate) fn set_mode(&mut self, mode: Mode) -> anyhow::Result<()> {
        if self.current_mode == mode { return Ok(()); }
        self.surface.use_mode(mode).with_context(|| format!("switching DRM mode on {}", self.name))?;
        self.current_mode = mode;
        let (w, h) = mode_pixels(mode);
        self.swapchain.resize(w, h);
        self.swapchain.reset_buffers();
        self.active_slot = None;
        self.pending_slot = None;
        self.queued_flip = None;
        self.renderer.update_drawable_size(size(DevicePixels(w as i32), DevicePixels(h as i32)));
        Ok(())
    }

    pub(crate) fn set_dpms(&mut self, on: bool) {
        if self.dpms == on {
            return;
        }
        self.dpms = on;
        if !on {
            if let Err(err) = self.surface.clear() {
                log::warn!("clearing DRM surface {} for DPMS off: {err}", self.name);
            }
            self.clear_flip_pending();
            self.cursor_shown = false;
            self.pending_slot = None;
            self.pending_direct = None;
        } else if let Err(err) = self.surface.reset_state() {
            log::warn!("resetting DRM surface {} for DPMS on: {err}", self.name);
        }
        // Best-effort legacy DPMS connector property update.
        let _ = set_connector_dpms(&self.drm_fd, self.connector, on);
    }

    pub(crate) fn can_present(&self) -> bool {
        self.dpms && (!self.flip_pending || self.queued_flip.is_none())
    }

    pub(crate) fn recover_stale_flip(&mut self, now: Instant) -> bool {
        if self.flip_pending && self.flip_submitted_at.is_some_and(|at| now.duration_since(at) >= FLIP_STALE_TIMEOUT) {
            log::warn!("DRM VBlank timed out on {}; recovering flip state", self.name);
            self.clear_flip_pending();
            return true;
        }
        false
    }

    pub(crate) fn clear_flip_pending(&mut self) {
        self.flip_pending = false;
        self.flip_submitted_at = None;
        self.queued_flip = None;
    }

    fn submit_slot_flip(
        &mut self,
        slot: Slot<GbmBuffer>,
        sync_fd: Option<&OwnedFd>,
        cursor: Option<&HardwareCursor>,
        pointer_pos: (f64, f64),
        commit_pending: bool,
    ) -> Result<(), (Slot<GbmBuffer>, anyhow::Error)> {
        let Some(primary_fb) = slot
            .userdata()
            .get::<SlotResources>()
            .map(|r| *r.fb.as_ref())
        else {
            return Err((slot, anyhow::anyhow!("missing DRM slot resources")));
        };
        let primary_fence = (!commit_pending)
            .then(|| sync_fd.map(AsFd::as_fd))
            .flatten();
        let planes = self.build_planes(primary_fb, primary_fence, cursor, pointer_pos);
        let res = if commit_pending {
            self.surface
                .commit(planes, true)
                .with_context(|| format!("atomic DRM commit on {}", self.name))
        } else {
            self.surface
                .page_flip(planes, true)
                .with_context(|| format!("atomic DRM page flip on {}", self.name))
        };
        if let Err(err) = res {
            return Err((slot, err));
        }
        if commit_pending
            && self.async_cursor
            && let Some(c) = cursor
        {
            self.update_cursor_async(c, pointer_pos, true);
        }
        self.swapchain.submitted(&slot);
        self.pending_slot = Some(slot);
        self.flip_pending = true;
        self.flip_submitted_at = Some(Instant::now());
        Ok(())
    }

    pub(crate) fn on_vblank(&mut self, cursor: Option<&HardwareCursor>, pointer_pos: (f64, f64)) {
        self.flip_pending = false;
        self.flip_submitted_at = None;
        let _ = self.device.poll(wgpu::PollType::Poll);
        if let Some(slot) = self.pending_slot.take() {
            self.active_slot = Some(slot);
            self.active_direct = None;
        } else if let Some(direct) = self.pending_direct.take() {
            self.active_direct = Some(direct);
            self.active_slot = None;
        }
        if self.dpms
            && !self.surface.commit_pending()
            && let Some((slot, sync_fd)) = self.queued_flip.take()
            && let Err((slot, err)) =
                self.submit_slot_flip(slot, sync_fd.as_ref(), cursor, pointer_pos, false)
        {
            let msg = format!("{err:#}");
            if msg.contains("Device or resource busy") {
                self.queued_flip = Some((slot, sync_fd));
                self.flip_pending = true;
                self.flip_submitted_at = Some(Instant::now());
            } else {
                log::warn!("queued DRM page flip on {}: {msg}", self.name);
            }
        }
    }

    /// Updates the hardware cursor asynchronously via `DRM_IOCTL_MODE_CURSOR`, decoupling pointer
    /// latency from GPU rendering and primary-plane atomic page-flips.
    pub(crate) fn update_cursor_async(
        &mut self,
        cursor: &HardwareCursor,
        pointer_pos: (f64, f64),
        upload_bo: bool,
    ) -> bool {
        if !self.dpms || !self.async_cursor || self.surface.commit_pending() {
            return false;
        }
        match cursor.sync_crtc_async(
            &self.drm_fd,
            self.crtc,
            self.logical_rect(),
            self.scale,
            pointer_pos,
            self.cursor_shown,
            upload_bo,
        ) {
            Ok(shown) => {
                self.cursor_shown = shown;
                true
            }
            Err(err) => {
                log::info!("async DRM cursor unavailable on {} ({err}); using atomic plane", self.name);
                self.async_cursor = false;
                false
            }
        }
    }

    /// Renders `scene` into this output's GBM swapchain (or bypasses compositing via direct
    /// scanout) and submits an atomic KMS commit / page-flip. Returns `(presented, used_sync_fd)`.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn present(
        &mut self,
        scene: &Scene,
        scene_scale: f64,
        cursor: Option<&HardwareCursor>,
        pointer_pos: (f64, f64),
        scanout: Option<DirectScanoutCandidate>,
        captures: &mut CaptureManager,
        gpu_done_cb: Option<Box<dyn FnOnce() + Send>>,
    ) -> anyhow::Result<(bool, bool)> {
        if !self.dpms || (self.flip_pending && self.queued_flip.is_some()) {
            return Ok((false, false));
        }
        let _ = self.device.poll(wgpu::PollType::Poll);
        let now = Instant::now();
        let needs_capture = captures.needs_frame(&self.name, now);
        let (phys_w, phys_h) = self.physical_size();

        // Direct scanout fast-path: zero GPU compositing for unobstructed opaque fullscreen clients.
        if !self.flip_pending
            && !needs_capture
            && let Some(candidate) = scanout
            && self.try_direct_scanout(candidate, cursor, pointer_pos)?
        {
            return Ok((true, false));
        }

        let Some(slot) = self
            .swapchain
            .acquire()
            .with_context(|| format!("acquiring GBM swapchain slot on {}", self.name))?
        else {
            return Ok((false, false));
        };

        let slot_res = ensure_slot_resources(
            &slot,
            &self.drm_fd,
            &self.device,
            &self.queue,
            self.format,
        )?;
        let dev_size = size(DevicePixels(phys_w as i32), DevicePixels(phys_h as i32));
        let origin_x = self.position.0 as f32 * scene_scale as f32;
        let origin_y = self.position.1 as f32 * scene_scale as f32;
        let ratio = (self.scale / scene_scale) as f32;
        let identity_view =
            origin_x.abs() < 0.5 && origin_y.abs() < 0.5 && (ratio - 1.0).abs() < 1e-4;
        let projected = (!identity_view).then(|| {
            scene.project_viewport(
                point(ScaledPixels(origin_x), ScaledPixels(origin_y)),
                ratio,
                size(ScaledPixels(phys_w as f32), ScaledPixels(phys_h as f32)),
            )
        });
        let render_scene = projected.as_ref().unwrap_or(scene);

        let (release, sync_fd) = if !needs_capture {
            self.renderer
                .render_to_dmabuf(render_scene, &slot_res.target, dev_size, gpu_done_cb)?
        } else {
            slot_res.target.acquire_from_foreign()?;
            self.renderer
                .render_to_texture(render_scene, slot_res.target.texture(), dev_size)?;
            let needed = (phys_w * phys_h * 4) as usize;
            if let Err(err) = self.renderer.read_texture_to_pixels(
                slot_res.target.texture(),
                dev_size,
                super::capture::room(&mut self.readback_scratch, needed),
            ) {
                log::warn!("capture readback on {}: {err:#}", self.name);
            } else {
                let stamp = cursor.and_then(|one| one.stamp(self.position, self.scale, pointer_pos));
                captures.submit_frame(&self.name, phys_w, phys_h, &mut self.readback_scratch, stamp);
            }
            slot_res.target.release_to_foreign_with_fence(true)?
        };

        let commit_pending = self.surface.commit_pending();
        let use_explicit_fence = !commit_pending && !self.surface.is_legacy() && sync_fd.is_some();
        if !use_explicit_fence {
            self.device
                .poll(wgpu::PollType::Wait {
                    submission_index: Some(release),
                    timeout: None,
                })
                .map_err(|err| anyhow::anyhow!("waiting for DRM frame submission: {err:?}"))?;
        }

        if self.flip_pending {
            // Pipeline 1 frame ahead into a free swapchain slot so CPU+GPU overlap KMS VBlank wait.
            let queued_fence = use_explicit_fence.then_some(sync_fd).flatten();
            self.queued_flip = Some((slot, queued_fence));
            return Ok((true, use_explicit_fence));
        }

        let fence = use_explicit_fence.then_some(sync_fd).flatten();
        if let Err((slot, err)) =
            self.submit_slot_flip(slot, fence.as_ref(), cursor, pointer_pos, commit_pending)
        {
            let msg = format!("{err:#}");
            if msg.contains("Device or resource busy") {
                self.queued_flip = Some((slot, fence));
                self.flip_pending = true;
                self.flip_submitted_at = Some(Instant::now());
                return Ok((false, false));
            }
            return Err(err);
        }
        Ok((true, use_explicit_fence))
    }

    /// Submits a VBlank-tracked atomic cursor plane flip only when async `DRM_IOCTL_MODE_CURSOR`
    /// is unavailable on this output.
    pub(crate) fn present_cursor_only(
        &mut self,
        cursor: &HardwareCursor,
        pointer_pos: (f64, f64),
    ) -> bool {
        if self.async_cursor && self.update_cursor_async(cursor, pointer_pos, false) {
            return false;
        }
        if !self.dpms || self.flip_pending || self.surface.commit_pending() {
            return false;
        }
        let primary_fb: Option<framebuffer::Handle> = self
            .active_slot
            .as_ref()
            .and_then(|s| s.userdata().get::<SlotResources>().map(|r| *r.fb.as_ref()))
            .or_else(|| self.active_direct.as_ref().map(|(fb, _)| *fb.as_ref()));
        let Some(primary_fb) = primary_fb else { return false };
        let planes = self.build_planes(primary_fb, None, Some(cursor), pointer_pos);
        match self.surface.page_flip(planes, true) {
            Ok(()) => {
                self.flip_pending = true;
                self.flip_submitted_at = Some(Instant::now());
                true
            }
            Err(err) => {
                log::debug!("hardware cursor plane flip on {}: {err}", self.name);
                false
            }
        }
    }

    fn try_direct_scanout(
        &mut self,
        candidate: DirectScanoutCandidate,
        cursor: Option<&HardwareCursor>,
        pointer_pos: (f64, f64),
    ) -> anyhow::Result<bool> {
        if self.surface.commit_pending() || self.surface.is_legacy() {
            return Ok(false);
        }
        let (phys_w, phys_h) = self.physical_size();
        let buf_size = candidate.dmabuf.size();
        if buf_size.w as u32 != phys_w || buf_size.h as u32 != phys_h {
            return Ok(false);
        }
        let Ok(fb) = framebuffer_from_dmabuf(&self.drm_fd, &self.gbm, &candidate.dmabuf, true, false)
        else {
            return Ok(false);
        };
        let planes = self.build_planes(*fb.as_ref(), None, cursor, pointer_pos);
        if self.surface.test_state(planes.clone(), false).is_err() {
            return Ok(false);
        }
        if self.surface.page_flip(planes, true).is_err() {
            return Ok(false);
        }
        self.pending_direct = Some((fb, candidate.wl_buffer));
        self.flip_pending = true;
        self.flip_submitted_at = Some(Instant::now());
        Ok(true)
    }

    fn build_planes<'a>(
        &self,
        primary_fb: framebuffer::Handle,
        primary_fence: Option<BorrowedFd<'a>>,
        cursor: Option<&HardwareCursor>,
        pointer_pos: (f64, f64),
    ) -> Vec<PlaneState<'a>> {
        let (phys_w, phys_h) = self.physical_size();
        let mut planes = Vec::with_capacity(2);
        planes.push(PlaneState {
            handle: self.surface.plane(),
            config: Some(PlaneConfig {
                src: Rectangle::from_size((f64::from(phys_w), f64::from(phys_h)).into()),
                dst: Rectangle::from_size((phys_w as i32, phys_h as i32).into()),
                transform: Transform::Normal,
                alpha: 1.0,
                damage_clips: None,
                fb: primary_fb,
                fence: primary_fence,
            }),
        });
        if !self.async_cursor
            && let Some(cursor_handle) = self.cursor_plane
        {
            let area = self.logical_rect();
            let inside = pointer_pos.0 >= f64::from(area.loc.x)
                && pointer_pos.1 >= f64::from(area.loc.y)
                && pointer_pos.0 < f64::from(area.loc.x + area.size.w)
                && pointer_pos.1 < f64::from(area.loc.y + area.size.h);
            let config = cursor.and_then(|c| {
                let fb = inside.then(|| c.fb_handle()).flatten()?;
                let (cw, ch) = c.size();
                let (hx, hy) = c.hotspot();
                let lx = ((pointer_pos.0 - f64::from(area.loc.x)) * self.scale).round() as i32 - hx;
                let ly = ((pointer_pos.1 - f64::from(area.loc.y)) * self.scale).round() as i32 - hy;
                Some(PlaneConfig {
                    src: Rectangle::from_size((f64::from(cw), f64::from(ch)).into()),
                    dst: Rectangle::new((lx, ly).into(), (cw as i32, ch as i32).into()),
                    transform: Transform::Normal,
                    alpha: 1.0,
                    damage_clips: None,
                    fb,
                    fence: None,
                })
            });
            planes.push(PlaneState {
                handle: cursor_handle,
                config,
            });
        }
        planes
    }
}
