// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! DRM GPU device, `udev` connector hotplug, lid switch, virtual outputs, and frame orchestration.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use anyhow::Context as _;
use kgx::{CursorStyle, Scene};
use kgx_wgpu::{WgpuAtlas, WgpuContext};
use smithay::backend::allocator::gbm::{GbmAllocator, GbmBufferFlags, GbmDevice};
use smithay::backend::drm::{DrmDevice, DrmDeviceFd, DrmDeviceNotifier};
use smithay::backend::session::Session as _;
use smithay::backend::session::libseat::LibSeatSession;
use smithay::reexports::drm::control::{
    Device as ControlDevice, ModeTypeFlags, connector, crtc,
};
use smithay::reexports::rustix::fs::OFlags;
use smithay::utils::DeviceFd;

use super::bridge::{ClientCursorImage, DrmBridge};
use super::capture::CaptureManager;
use super::cursor::{CursorAppearance, HardwareCursor};
use super::modes::{
    DrmStats, connector_name, discover_gpu_path, is_internal_panel, mode_pixels,
    normalize_active_output_positions, pick_crtc, pick_matching_mode, read_edid_identity,
    read_initial_lid_closed,
};
use super::output::DrmOutput;
use super::virtual_output::VirtualOutput;
use super::{OutputConfigRequest, OutputInfo, auto_scale_for_host_output};

/// Owns the primary DRM device, GBM allocator, shared Vulkan `WgpuContext` + `WgpuAtlas`,
/// hardware cursor, physical outputs, virtual outputs, and active frame captures.
pub(crate) struct DrmBackend {
    pub(crate) device_path: PathBuf,
    pub(crate) drm_device: DrmDevice,
    pub(crate) drm_fd: DrmDeviceFd,
    pub(crate) gbm: GbmDevice<DrmDeviceFd>,
    pub(crate) wgpu: WgpuContext,
    pub(crate) atlas: Arc<WgpuAtlas>,
    pub(crate) cursor: Option<HardwareCursor>,
    pub(crate) outputs: Vec<DrmOutput>,
    pub(crate) virtual_outputs: Vec<VirtualOutput>,
    pub(crate) captures: CaptureManager,
    pub(crate) lid_closed: bool,
    pub(crate) paused: bool,
    stats: DrmStats,
    next_virtual: u32,
}

impl DrmBackend {
    pub(crate) fn open(
        session: &mut LibSeatSession,
        seat_name: &str,
    ) -> anyhow::Result<(Self, DrmDeviceNotifier)> {
        let device_path = discover_gpu_path(seat_name)?;
        log::info!("opening primary DRM device {}", device_path.display());
        let owned_fd = session
            .open(&device_path, OFlags::RDWR | OFlags::CLOEXEC)
            .map_err(|err| anyhow::anyhow!("libseat failed to open {}: {err}", device_path.display()))?;
        let drm_fd = DrmDeviceFd::new(DeviceFd::from(owned_fd));
        let dev_id = drm_fd
            .dev_id()
            .context("reading DRM device major/minor")?;
        let major = libc::major(dev_id) as i64;
        let minor = libc::minor(dev_id) as i64;

        let (drm_device, notifier) = DrmDevice::new(drm_fd.clone(), true)
            .with_context(|| format!("initializing DRM device {}", device_path.display()))?;
        let gbm = GbmDevice::new(drm_fd.clone())
            .with_context(|| format!("initializing GBM device {}", device_path.display()))?;
        let wgpu = WgpuContext::new_for_drm(major, minor)?;
        let atlas = Arc::new(WgpuAtlas::from_context(&wgpu));

        let cursor_dim = drm_device.cursor_size();
        let cursor = match HardwareCursor::new(&drm_fd, &gbm, (cursor_dim.w, cursor_dim.h), 1.0) {
            Ok(cursor) => Some(cursor),
            Err(err) => {
                log::warn!("hardware cursor unavailable, continuing without cursor plane: {err:#}");
                None
            }
        };

        let mut backend = Self {
            device_path, drm_device, drm_fd, gbm, wgpu, atlas, cursor,
            outputs: Vec::new(),
            virtual_outputs: Vec::new(),
            captures: CaptureManager::default(),
            lid_closed: read_initial_lid_closed(),
            paused: false,
            stats: DrmStats::from_env(),
            next_virtual: 1,
        };
        backend.sync_connectors()?;
        Ok((backend, notifier))
    }

    /// Re-scans all DRM connectors after startup or a `udev` hotplug event.
    pub(crate) fn sync_connectors(&mut self) -> anyhow::Result<bool> {
        if self.paused {
            return Ok(false);
        }
        let resources = self
            .drm_device
            .resource_handles()
            .context("reading DRM resource handles")?;

        let mut connected = Vec::new();
        for &conn_handle in resources.connectors() {
            let Ok(info) = self.drm_device.get_connector(conn_handle, true) else {
                continue;
            };
            if info.state() == connector::State::Connected && !info.modes().is_empty() {
                connected.push((conn_handle, info));
            }
        }

        let live_handles: HashSet<connector::Handle> =
            connected.iter().map(|(h, _)| *h).collect();
        let before = self.outputs.len();
        self.outputs.retain(|out| live_handles.contains(&out.connector));
        let mut changed = self.outputs.len() != before;

        let mut used_crtcs: HashSet<crtc::Handle> = self.outputs.iter().map(|o| o.crtc).collect();
        for (conn_handle, info) in connected {
            if self.outputs.iter().any(|o| o.connector == conn_handle) {
                continue;
            }
            let Some(crtc_handle) =
                pick_crtc(&self.drm_device, &resources, &info, &used_crtcs)
            else {
                log::warn!(
                    "no free CRTC available for connector {:?}",
                    connector_name(&info)
                );
                continue;
            };
            let modes = info.modes().to_vec();
            let preferred = modes
                .iter()
                .copied()
                .find(|m| m.mode_type().contains(ModeTypeFlags::PREFERRED))
                .unwrap_or(modes[0]);
            let surface = match self
                .drm_device
                .create_surface(crtc_handle, preferred, &[conn_handle])
            {
                Ok(surface) => surface,
                Err(err) => {
                    log::error!(
                        "creating DRM surface for {}: {err}",
                        connector_name(&info)
                    );
                    continue;
                }
            };
            let name = connector_name(&info);
            let (phys_w, phys_h) = mode_pixels(preferred);
            let (mm_w, mm_h) = info.size().unwrap_or((0, 0));
            let (make, model, serial) = read_edid_identity(&self.drm_fd, conn_handle, &name);
            let scale = auto_scale_for_host_output(&name, &make, phys_w, phys_h, mm_w, mm_h);
            let identity = match (model.is_empty(), serial.is_empty()) {
                (false, false) => format!("{make} {model} {serial}").trim().to_owned(),
                (false, true) => format!("{make} {model}").trim().to_owned(),
                _ => name.clone(),
            };
            let next_x = self.rightmost_edge();
            let allocator = GbmAllocator::new(
                self.gbm.clone(),
                GbmBufferFlags::RENDERING | GbmBufferFlags::SCANOUT,
            );
            match DrmOutput::new(
                name, identity, make, model, serial, (mm_w as i32, mm_h as i32),
                conn_handle, crtc_handle, surface, modes, preferred, (next_x, 0), scale,
                self.drm_fd.clone(), self.gbm.clone(), allocator, &self.wgpu, Arc::clone(&self.atlas),
            ) {
                Ok(output) => {
                    used_crtcs.insert(crtc_handle);
                    self.outputs.push(output);
                    changed = true;
                }
                Err(err) => log::error!("initializing DRM output: {err:#}"),
            }
        }
        self.apply_lid_policy();
        self.sync_cursor_scale();
        Ok(changed)
    }

    fn sync_cursor_scale(&mut self) {
        let (_, max_scale) = self.desktop_bounds();
        if let Some(cursor) = self.cursor.as_mut() {
            match cursor.set_scale(max_scale) {
                Ok(true) => self.outputs.iter_mut().for_each(|o| o.cursor_shown = false),
                Ok(false) => {}
                Err(err) => log::debug!("rescaling hardware cursor: {err:#}"),
            }
        }
    }

    pub(crate) fn desktop_bounds(&self) -> ((i32, i32), f64) {
        let (mut max_w, mut max_h, mut max_scale) = (0i32, 0i32, 1.0f64);
        for out in &self.outputs {
            if !out.dpms { continue; }
            let (lw, lh) = out.logical_size();
            max_w = max_w.max(out.position.0 + lw);
            max_h = max_h.max(out.position.1 + lh);
            max_scale = max_scale.max(out.scale);
        }
        for virt in &self.virtual_outputs {
            let (lw, lh) = virt.logical_size();
            max_w = max_w.max(virt.position.0 + lw);
            max_h = max_h.max(virt.position.1 + lh);
            max_scale = max_scale.max(virt.scale);
        }
        ((max_w.max(640), max_h.max(480)), max_scale)
    }

    pub(crate) fn output_infos(&self) -> Vec<OutputInfo> {
        let mut list: Vec<_> = self.outputs.iter().map(DrmOutput::info).collect();
        list.extend(self.virtual_outputs.iter().map(VirtualOutput::info));
        list
    }

    pub(crate) fn configure_output(&mut self, req: OutputConfigRequest) -> anyhow::Result<bool> {
        if let Some(out) = self.outputs.iter_mut().find(|o| o.name == req.name) {
            if let Some(dpms) = req.dpms { out.set_dpms(dpms); }
            if let (Some(w), Some(h)) = (req.width, req.height) {
                match pick_matching_mode(&out.modes, w, h, req.refresh_mhz) {
                    Some(mode) => out.set_mode(mode)?,
                    None => log::warn!("requested mode {w}x{h} not supported on {}", out.name),
                }
            }
            if let Some(scale) = req.scale { out.scale = scale.clamp(0.5, 8.0); }
            if let Some(transform) = req.transform { out.transform = transform; }
            if let (Some(x), Some(y)) = (req.x, req.y) { out.position = (x, y); }
            if req.dpms.is_some() { self.normalize_active_layout(); }
            if req.scale.is_some() || req.dpms.is_some() { self.sync_cursor_scale(); }
            return Ok(true);
        }
        if let Some(virt) = self.virtual_outputs.iter_mut().find(|o| o.name == req.name) {
            if let Some(scale) = req.scale { virt.scale = scale.clamp(0.5, 8.0); }
            if let Some(transform) = req.transform { virt.transform = transform; }
            if let (Some(x), Some(y)) = (req.x, req.y) { virt.position = (x, y); }
            return Ok(true);
        }
        Ok(false)
    }

    pub(crate) fn create_virtual_output(
        &mut self,
        requested_id: &str,
        width: u32,
        height: u32,
        refresh_mhz: u32,
    ) -> anyhow::Result<String> {
        let name = if requested_id.is_empty() {
            let n = self.next_virtual;
            self.next_virtual += 1;
            format!("VIRTUAL-{n}")
        } else {
            requested_id.to_owned()
        };
        if self.virtual_outputs.iter().any(|o| o.name == name) {
            return Ok(name);
        }
        let pos = (self.rightmost_edge(), 0);
        let virt = VirtualOutput::new(
            name.clone(),
            width.clamp(320, 7680),
            height.clamp(240, 4320),
            refresh_mhz.clamp(15_000, 240_000),
            pos,
            &self.wgpu,
            Arc::clone(&self.atlas),
        )?;
        self.virtual_outputs.push(virt);
        Ok(name)
    }

    pub(crate) fn remove_virtual_output(&mut self, name: &str) -> bool {
        let before = self.virtual_outputs.len();
        self.virtual_outputs.retain(|o| o.name != name);
        self.virtual_outputs.len() != before
    }

    pub(crate) fn start_capture(
        &mut self,
        id: String,
        output: String,
        fps: u32,
        pointer: bool,
    ) -> anyhow::Result<()> {
        let dims = self
            .outputs
            .iter()
            .find(|o| o.name == output)
            .map(DrmOutput::physical_size)
            .or_else(|| self.virtual_outputs.iter().find(|o| o.name == output).map(|v| (v.width, v.height)))
            .with_context(|| format!("unknown output for capture: {output}"))?;
        self.captures
            .start(id, output, dims.0, dims.1, fps, wgpu::TextureFormat::Bgra8Unorm, pointer)?;
        Ok(())
    }

    pub(crate) fn set_lid_closed(&mut self, closed: bool) {
        self.lid_closed = closed;
        self.apply_lid_policy();
        self.sync_cursor_scale();
    }

    fn apply_lid_policy(&mut self) {
        let has_external = self.outputs.iter().any(|o| !is_internal_panel(&o.name));
        for out in &mut self.outputs {
            if is_internal_panel(&out.name) {
                let should_be_on = !(self.lid_closed && has_external);
                out.set_dpms(should_be_on);
            }
        }
        self.normalize_active_layout();
    }

    fn normalize_active_layout(&mut self) {
        let phys_len = self.outputs.len();
        let mut rects: Vec<(i32, i32, i32, i32, bool)> = self
            .outputs
            .iter()
            .map(|o| {
                let (w, h) = o.logical_size();
                (o.position.0, o.position.1, w, h, o.dpms)
            })
            .chain(self.virtual_outputs.iter().map(|v| {
                let (w, h) = v.logical_size();
                (v.position.0, v.position.1, w, h, true)
            }))
            .collect();
        if normalize_active_output_positions(&mut rects) {
            for (out, &(x, y, _, _, _)) in self.outputs.iter_mut().zip(rects.iter()) {
                out.position = (x, y);
            }
            for (virt, &(x, y, _, _, _)) in self.virtual_outputs.iter_mut().zip(rects[phys_len..].iter()) {
                virt.position = (x, y);
            }
        }
    }

    pub(crate) fn pause(&mut self) {
        self.paused = true;
        self.drm_device.pause();
        for out in &mut self.outputs {
            out.clear_flip_pending();
        }
    }

    pub(crate) fn resume(&mut self) -> anyhow::Result<()> {
        self.paused = false;
        log::info!("reactivating DRM device {}", self.device_path.display());
        self.drm_device
            .activate(false)
            .context("reactivating DRM device after VT switch")?;
        for out in &mut self.outputs {
            out.clear_flip_pending();
            out.cursor_shown = false;
            let _ = out.surface.reset_state();
        }
        let _ = self.sync_connectors();
        Ok(())
    }

    pub(crate) fn can_present(&self) -> bool {
        !self.paused && (self.outputs.is_empty() || self.outputs.iter().any(DrmOutput::can_present))
    }

    pub(crate) fn recover_stale_flips(&mut self) {
        let now = Instant::now();
        for out in &mut self.outputs {
            out.recover_stale_flip(now);
        }
    }

    pub(crate) fn on_vblank(&mut self, crtc_handle: crtc::Handle, pointer_pos: (f64, f64)) -> u8 {
        let cursor = self.cursor.as_ref();
        if let Some(out) = self.outputs.iter_mut().find(|o| o.crtc == crtc_handle) {
            out.on_vblank(cursor, pointer_pos);
            self.stats.record_vblank();
        }
        self.stats.update_pressure()
    }

    pub(crate) fn set_cursor_style(&mut self, style: CursorStyle) -> bool {
        if let Some(cursor) = self.cursor.as_mut() {
            match cursor.apply(&CursorAppearance::Styled(style)) {
                Ok(changed) => return changed,
                Err(err) => log::debug!("updating hardware cursor style: {err:#}"),
            }
        }
        false
    }

    pub(crate) fn sync_client_cursor(&mut self, client: Option<ClientCursorImage>, hidden: bool) -> bool {
        let Some(cursor) = self.cursor.as_mut() else {
            return false;
        };
        let res = if hidden {
            cursor.apply(&CursorAppearance::Hidden)
        } else if let Some(img) = client {
            cursor.apply_client(&img)
        } else {
            Ok(false)
        };
        match res {
            Ok(changed) => changed,
            Err(err) => {
                log::debug!("updating client hardware cursor: {err:#}");
                false
            }
        }
    }

    pub(crate) fn update_cursor_async(&mut self, pointer_pos: (f64, f64), upload_bo: bool) -> bool {
        let Some(cursor) = (!self.paused).then(|| self.cursor.as_ref()).flatten() else {
            return true;
        };
        let mut all_async = true;
        for out in &mut self.outputs {
            if out.dpms && !out.update_cursor_async(cursor, pointer_pos, upload_bo) {
                all_async = false;
            }
        }
        if all_async { self.stats.record_cursor_move(); }
        all_async
    }

    pub(crate) fn present_cursor_only(&mut self, pointer_pos: (f64, f64)) -> bool {
        let Some(cursor) = (!self.paused).then(|| self.cursor.as_ref()).flatten() else {
            return false;
        };
        let mut flipped = false;
        for out in &mut self.outputs {
            if out.present_cursor_only(cursor, pointer_pos) {
                flipped = true;
                self.stats.record_cursor_flip();
            }
        }
        flipped
    }

    pub(crate) fn present_all(
        &mut self,
        scene: &Scene,
        scene_scale: f64,
        pointer_pos: (f64, f64),
        bridge: &DrmBridge,
    ) {
        if self.paused {
            return;
        }
        let locked = bridge.is_locked();
        let mut lock_scene = Scene::default();
        let active_scene = if locked {
            if !bridge.paint_lock_scene(&mut lock_scene) {
                // Solid blank dark lock background if neither lock client nor shell painted.
                let ((w, h), _) = self.desktop_bounds();
                let bounds = kgx::Bounds::new(
                    kgx::Point::default(),
                    kgx::size(
                        kgx::ScaledPixels(w as f32 * scene_scale as f32),
                        kgx::ScaledPixels(h as f32 * scene_scale as f32),
                    ),
                );
                lock_scene.insert_primitive(kgx::Quad {
                    bounds,
                    content_mask: kgx::ContentMask { bounds },
                    background: kgx::rgba(0x0E12_18FF).into(),
                    ..Default::default()
                });
            }
            lock_scene.finish();
            &lock_scene
        } else {
            scene
        };

        let cursor_ref = self.cursor.as_ref();
        for out in &mut self.outputs {
            let scanout = (!locked).then(|| bridge.query_scanout(out.logical_rect())).flatten();
            let started = Instant::now();
            let gpu_cb = self.stats.gpu_timer_callback();
            match out.present(
                active_scene,
                scene_scale,
                cursor_ref,
                pointer_pos,
                scanout,
                &mut self.captures,
                gpu_cb,
            ) {
                Ok((true, used_fence)) => self.stats.record_present(
                    started.elapsed().as_micros() as u64,
                    used_fence,
                    active_scene,
                ),
                Ok((false, _)) => {}
                Err(err) => {
                    self.stats.record_error();
                    log::error!("presenting DRM frame on {}: {err:#}", out.name);
                }
            }
        }
        for virt in &mut self.virtual_outputs {
            let captures = &mut self.captures;
            if let Err(err) =
                virt.render_if_captured(active_scene, scene_scale, captures, cursor_ref, pointer_pos)
            {
                log::warn!("rendering virtual output {}: {err:#}", virt.name);
            }
        }
    }

    fn rightmost_edge(&self) -> i32 {
        self.outputs
            .iter()
            .filter(|o| o.dpms)
            .map(|o| o.position.0 + o.logical_size().0)
            .chain(self.virtual_outputs.iter().map(|v| v.position.0 + v.logical_size().0))
            .max()
            .unwrap_or(0)
    }
}
