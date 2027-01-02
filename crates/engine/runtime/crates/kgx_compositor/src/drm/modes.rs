// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! DRM mode helpers, GPU discovery, CRTC selection, and EDID identity parsing.

use std::collections::HashSet;
use std::os::fd::AsFd as _;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use anyhow::Context as _;
use kgx_wgpu::{
    DRM_FORMAT_MOD_LINEAR, DmabufPlane, DmabufRenderTarget, DmabufTargetDesc,
    renderable_drm_modifiers,
};
use smithay::backend::allocator::dmabuf::AsDmabuf as _;
use smithay::backend::allocator::gbm::GbmBuffer;
use smithay::backend::allocator::{Buffer as _, Fourcc, Modifier, Slot};
use smithay::backend::drm::gbm::{GbmFramebuffer, framebuffer_from_bo};
use smithay::backend::drm::{DrmDevice, DrmDeviceFd, DrmSurface};
use smithay::backend::udev;
use smithay::reexports::drm::control::{
    Device as ControlDevice, Mode, ModeTypeFlags, ResourceHandles, connector, crtc,
};

use super::OutputModeInfo;

pub(crate) fn mode_pixels(mode: Mode) -> (u32, u32) {
    let (w, h) = mode.size();
    (u32::from(w), u32::from(h))
}

pub(crate) fn mode_refresh_mhz(mode: Mode) -> u32 {
    let htotal = u64::from(mode.hsync().2);
    let vtotal = u64::from(mode.vsync().2);
    if htotal == 0 || vtotal == 0 {
        return mode.vrefresh().saturating_mul(1000);
    }
    let clock_hz = u64::from(mode.clock()) * 1000;
    let mhz = (clock_hz * 1000) / (htotal * vtotal);
    u32::try_from(mhz).unwrap_or(60_000)
}

pub(crate) fn mode_to_info(mode: Mode) -> OutputModeInfo {
    let (width, height) = mode_pixels(mode);
    OutputModeInfo {
        width,
        height,
        refresh_mhz: mode_refresh_mhz(mode),
        preferred: mode.mode_type().contains(ModeTypeFlags::PREFERRED),
    }
}

/// Returns `true` for Intel compressed CCS modifiers (multi-plane aux buffers such as
/// `I915_FORMAT_MOD_Y_TILED_CCS` / Gen12+ RC/MC CCS). On Intel Gen9/Kaby Lake Mesa ANV,
/// foreign-queue transitions on CCS scanout buffers incur full-screen resolves and can leave
/// stale compressed aux tiles; single-plane `Y_TILED` / `X_TILED` / `4_TILED` scan out cleanly.
pub(crate) fn is_intel_ccs_modifier(modifier: u64) -> bool {
    const DRM_FORMAT_MOD_VENDOR_INTEL: u64 = 0x01;
    if (modifier >> 56) != DRM_FORMAT_MOD_VENDOR_INTEL {
        return false;
    }
    let code = modifier & 0x00ff_ffff_ffff_ffff;
    // Uncompressed single-plane Intel modifiers: X_TILED (1), Y_TILED (2), Yf_TILED (3), 4_TILED (9).
    !matches!(code, 1 | 2 | 3 | 9)
}

/// Returns `true` for AMD DCC modifiers (`AMD_FMT_MOD_DCC_SHIFT = 13`). Multi-plane DCC/retile
/// scanout buffers on RADV/amdgpu require foreign-queue metadata resolves; single-plane tiled
/// modifiers (e.g. `AMD_GFX9,64KB_S_X` / `64KB_S`) scan out directly without DCC hazards.
pub(crate) fn is_amd_dcc_modifier(modifier: u64) -> bool {
    const DRM_FORMAT_MOD_VENDOR_AMD: u64 = 0x02;
    (modifier >> 56) == DRM_FORMAT_MOD_VENDOR_AMD && ((modifier >> 13) & 1) != 0
}

/// Intersects Vulkan renderable modifiers with a DRM plane's supported modifiers for one format.
/// Smithay populates `plane_formats` with `(code, Invalid)` alongside explicit `IN_FORMATS`
/// entries; when explicit modifiers exist for `fourcc`, require an exact match instead of letting
/// `Invalid` wildcard unsupported modifiers (such as 64bpp AMD `64KB_D_X` on 32bpp `XR24`).
pub(crate) fn select_scanout_modifiers(
    vk_mods: &[u64],
    plane_mods: &[Modifier],
    allow_compressed: bool,
) -> Vec<Modifier> {
    let has_explicit = plane_mods.iter().any(|m| *m != Modifier::Invalid);
    let shared: Vec<Modifier> = vk_mods
        .iter()
        .copied()
        .map(Modifier::from)
        .filter(|m| {
            if has_explicit {
                plane_mods.contains(m)
            } else {
                plane_mods.contains(&Modifier::Invalid)
            }
        })
        .collect();
    if shared.is_empty() || allow_compressed {
        return shared;
    }
    let uncompressed: Vec<Modifier> = shared
        .iter()
        .copied()
        .filter(|m| {
            let raw = u64::from(*m);
            !is_intel_ccs_modifier(raw) && !is_amd_dcc_modifier(raw)
        })
        .collect();
    if uncompressed.is_empty() { shared } else { uncompressed }
}

pub(crate) fn pick_scanout_format(
    surface: &DrmSurface,
    device: &wgpu::Device,
) -> (Fourcc, wgpu::TextureFormat, Vec<Modifier>) {
    let allow_compressed = std::env::var("KGX_DRM_ALLOW_INTEL_CCS").is_ok_and(|v| v == "1")
        || std::env::var("KGX_DRM_ALLOW_COMPRESSED").is_ok_and(|v| v == "1");
    let candidates = [
        (Fourcc::Xrgb8888, wgpu::TextureFormat::Bgra8Unorm),
        (Fourcc::Argb8888, wgpu::TextureFormat::Bgra8Unorm),
        (Fourcc::Xbgr8888, wgpu::TextureFormat::Rgba8Unorm),
        (Fourcc::Abgr8888, wgpu::TextureFormat::Rgba8Unorm),
    ];
    let plane_formats = &surface.plane_info().formats;
    for (fourcc, wgpu_fmt) in candidates {
        let vk_mods = renderable_drm_modifiers(device, wgpu_fmt);
        let plane_mods: Vec<Modifier> = plane_formats
            .iter()
            .filter(|pf| pf.code == fourcc)
            .map(|pf| pf.modifier)
            .collect();
        let picked = select_scanout_modifiers(&vk_mods, &plane_mods, allow_compressed);
        if !picked.is_empty() {
            return (fourcc, wgpu_fmt, picked);
        }
    }
    (
        Fourcc::Xrgb8888,
        wgpu::TextureFormat::Bgra8Unorm,
        vec![Modifier::from(DRM_FORMAT_MOD_LINEAR)],
    )
}

pub(crate) fn set_connector_dpms(
    drm_fd: &DrmDeviceFd,
    connector: connector::Handle,
    on: bool,
) -> anyhow::Result<()> {
    let props = drm_fd.get_properties(connector)?;
    for &prop_handle in props.as_props_and_values().0 {
        if let Ok(info) = drm_fd.get_property(prop_handle)
            && info.name().to_str() == Ok("DPMS")
        {
            drm_fd.set_property(connector, prop_handle, if on { 0 } else { 3 })?;
            break;
        }
    }
    Ok(())
}

pub(crate) fn discover_gpu_path(seat: &str) -> anyhow::Result<PathBuf> {
    if let Ok(explicit) = std::env::var("KGX_DRM_DEVICE")
        && !explicit.is_empty()
    {
        return Ok(PathBuf::from(explicit));
    }
    if let Ok(Some(primary)) = udev::primary_gpu(seat) {
        return Ok(primary);
    }
    if let Ok(all) = udev::all_gpus(seat)
        && let Some(first) = all.into_iter().next()
    {
        return Ok(first);
    }
    for card in 0..8 {
        let candidate = PathBuf::from(format!("/dev/dri/card{card}"));
        if candidate.exists() {
            return Ok(candidate);
        }
    }
    anyhow::bail!("no DRM GPU device found on seat {seat:?}")
}

pub(crate) fn pick_crtc(
    device: &DrmDevice,
    resources: &ResourceHandles,
    conn: &connector::Info,
    used: &HashSet<crtc::Handle>,
) -> Option<crtc::Handle> {
    if let Some(enc) = conn.current_encoder().and_then(|e| device.get_encoder(e).ok())
        && let Some(crtc) = enc.crtc()
        && !used.contains(&crtc)
    {
        return Some(crtc);
    }
    for &enc_handle in conn.encoders() {
        let Ok(enc) = device.get_encoder(enc_handle) else {
            continue;
        };
        for crtc in resources.filter_crtcs(enc.possible_crtcs()) {
            if !used.contains(&crtc) {
                return Some(crtc);
            }
        }
    }
    None
}

pub(crate) fn pick_matching_mode(
    modes: &[Mode],
    width: u32,
    height: u32,
    refresh_mhz: Option<u32>,
) -> Option<Mode> {
    let matching: Vec<Mode> = modes
        .iter()
        .copied()
        .filter(|m| mode_pixels(*m) == (width, height))
        .collect();
    if matching.is_empty() {
        return None;
    }
    if let Some(wanted) = refresh_mhz {
        matching
            .into_iter()
            .min_by_key(|m| mode_refresh_mhz(*m).abs_diff(wanted))
    } else {
        matching.into_iter().max_by_key(|m| mode_refresh_mhz(*m))
    }
}

pub(crate) fn connector_name(info: &connector::Info) -> String {
    format!("{}-{}", info.interface().as_str(), info.interface_id())
}

pub(crate) fn is_internal_panel(name: &str) -> bool {
    name.starts_with("eDP-") || name.starts_with("LVDS-") || name.starts_with("DSI-")
}

/// Reads initial laptop lid state from Linux ACPI (`/proc/acpi/button/lid/*/state`) so booting
/// in clamshell mode disables the internal panel before the first frame is laid out.
pub(crate) fn read_initial_lid_closed() -> bool {
    let Ok(entries) = std::fs::read_dir("/proc/acpi/button/lid") else {
        return false;
    };
    for entry in entries.flatten() {
        if let Ok(state) = std::fs::read_to_string(entry.path().join("state"))
            && state.to_ascii_lowercase().contains("closed")
        {
            return true;
        }
    }
    false
}

/// Normalizes `(x, y, width, height, active)` output rects so active displays start at `(0, 0)`
/// and never overlap after a lid-close/open transition or connector hot-unplug.
pub(crate) fn normalize_active_output_positions(rects: &mut [(i32, i32, i32, i32, bool)]) -> bool {
    let active: Vec<usize> = rects
        .iter()
        .enumerate()
        .filter_map(|(i, &(_, _, w, h, on))| (on && w > 0 && h > 0).then_some(i))
        .collect();
    if active.is_empty() {
        return false;
    }
    let has_overlap = active.iter().enumerate().any(|(idx, &i)| {
        let (ax, ay, aw, ah, _) = rects[i];
        active[idx + 1..].iter().any(|&j| {
            let (bx, by, bw, bh, _) = rects[j];
            ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
        })
    });
    let mut changed = false;
    if has_overlap {
        let mut cursor_x = 0i32;
        for &i in &active {
            let (x, y, w, _, _) = rects[i];
            if x != cursor_x || y != 0 {
                rects[i].0 = cursor_x;
                rects[i].1 = 0;
                changed = true;
            }
            cursor_x += w;
        }
        return changed;
    }
    let min_x = active.iter().map(|&i| rects[i].0).min().unwrap_or(0);
    let min_y = active.iter().map(|&i| rects[i].1).min().unwrap_or(0);
    if min_x != 0 || min_y != 0 {
        for &i in &active {
            rects[i].0 -= min_x;
            rects[i].1 -= min_y;
        }
        changed = true;
    }
    changed
}

/// Best-effort EDID manufacturer + monitor name + serial extraction from the DRM `EDID` blob.
pub(crate) fn read_edid_identity(
    drm_fd: &DrmDeviceFd,
    conn: connector::Handle,
    fallback: &str,
) -> (String, String, String) {
    let Ok(props) = drm_fd.get_properties(conn) else {
        return ("Unknown".into(), fallback.into(), String::new());
    };
    let mut edid_bytes: Option<Vec<u8>> = None;
    let (handles, values) = props.as_props_and_values();
    for (&handle, &value) in handles.iter().zip(values.iter()) {
        if let Ok(info) = drm_fd.get_property(handle)
            && info.name().to_str() == Ok("EDID")
            && value != 0
            && let Ok(blob) = drm_fd.get_property_blob(value)
        {
            edid_bytes = Some(blob);
            break;
        }
    }
    let Some(edid) = edid_bytes.filter(|b| b.len() >= 128) else {
        return ("Unknown".into(), fallback.into(), String::new());
    };
    let mfg_raw = u16::from_be_bytes([edid[8], edid[9]]);
    let c1 = (((mfg_raw >> 10) & 0x1f) as u8 + b'@') as char;
    let c2 = (((mfg_raw >> 5) & 0x1f) as u8 + b'@') as char;
    let c3 = ((mfg_raw & 0x1f) as u8 + b'@') as char;
    let make = format!("{c1}{c2}{c3}");
    let mut model = String::new();
    let mut serial = String::new();
    for offset in [54usize, 72, 90, 108] {
        let block = &edid[offset..offset + 18];
        if block[0] == 0 && block[1] == 0 && block[2] == 0 {
            let text = String::from_utf8_lossy(&block[5..18])
                .trim_end_matches(['\n', '\r', ' ', '\0'])
                .trim()
                .to_owned();
            match block[3] {
                0xFC if model.is_empty() => model = text,
                0xFF if serial.is_empty() => serial = text,
                _ => {}
            }
        }
    }
    if model.is_empty() {
        model = fallback.to_owned();
    }
    (make, model, serial)
}

/// Cached per-swapchain-slot DRM framebuffer + zero-copy Vulkan render target.
pub(crate) struct SlotResources {
    pub(crate) fb: GbmFramebuffer,
    pub(crate) target: DmabufRenderTarget,
}

pub(crate) fn ensure_slot_resources<'a>(
    slot: &'a Slot<GbmBuffer>,
    drm_fd: &DrmDeviceFd,
    device: &Arc<wgpu::Device>,
    queue: &Arc<wgpu::Queue>,
    format: wgpu::TextureFormat,
) -> anyhow::Result<&'a SlotResources> {
    if slot.userdata().get::<SlotResources>().is_none() {
        let fb = framebuffer_from_bo(drm_fd, slot, true)
            .context("creating DRM framebuffer for GBM swapchain slot")?;
        let dmabuf = slot.export().context("exporting GBM swapchain buffer to dma-buf")?;
        let fds: Vec<_> = dmabuf.handles().collect();
        let planes: Vec<DmabufPlane<'_>> = fds
            .iter()
            .zip(dmabuf.offsets().zip(dmabuf.strides()))
            .map(|(fd, (offset, stride))| DmabufPlane {
                fd: fd.as_fd(),
                offset,
                stride,
            })
            .collect();
        let target = DmabufRenderTarget::import(
            device,
            queue,
            DmabufTargetDesc {
                width: dmabuf.size().w as u32,
                height: dmabuf.size().h as u32,
                format,
                modifier: u64::from(dmabuf.format().modifier),
                planes: &planes,
            },
        )?;
        slot.userdata().insert_if_missing(|| SlotResources { fb, target });
    }
    slot.userdata()
        .get::<SlotResources>()
        .context("slot resources missing after insertion")
}

/// Optional 5-second DRM pacing telemetry (`KGX_DRM_STATS=1`) plus always-on rolling GPU
/// queue latency EMA for adaptive background-window frame pacing under overload.
pub(crate) struct DrmStats {
    enabled: bool,
    window_start: Instant,
    presents: u32,
    cursor_flips: u32,
    cursor_moves: u32,
    vblanks: u32,
    fence_presents: u32,
    present_errors: u32,
    render_us_total: u64,
    gpu_us_total: Arc<AtomicU64>,
    gpu_done_count: Arc<AtomicU32>,
    gpu_ema_us: Arc<AtomicU64>,
    pressure: u8,
    last_scene: [usize; 6],
    last_detail: String,
    bd_passes: u64,
    bd_hits: u64,
}

impl DrmStats {
    pub(crate) fn from_env() -> Self {
        Self {
            enabled: std::env::var("KGX_DRM_STATS").is_ok_and(|v| v == "1"),
            window_start: Instant::now(),
            presents: 0, cursor_flips: 0, cursor_moves: 0, vblanks: 0,
            fence_presents: 0, present_errors: 0, render_us_total: 0,
            gpu_us_total: Arc::new(AtomicU64::new(0)),
            gpu_done_count: Arc::new(AtomicU32::new(0)),
            gpu_ema_us: Arc::new(AtomicU64::new(0)),
            pressure: 0,
            last_scene: [0; 6],
            last_detail: String::new(),
            bd_passes: 0,
            bd_hits: 0,
        }
    }

    pub(crate) fn gpu_timer_callback(&self) -> Option<Box<dyn FnOnce() + Send>> {
        let started = Instant::now();
        let track_stats = self.enabled;
        let total = Arc::clone(&self.gpu_us_total);
        let count = Arc::clone(&self.gpu_done_count);
        let ema = Arc::clone(&self.gpu_ema_us);
        Some(Box::new(move || {
            let us = started.elapsed().as_micros() as u64;
            let prev = ema.load(Ordering::Relaxed);
            let next = if prev == 0 { us } else { (prev * 7 + us) / 8 };
            ema.store(next, Ordering::Relaxed);
            if track_stats {
                total.fetch_add(us, Ordering::Relaxed);
                count.fetch_add(1, Ordering::Relaxed);
            }
        }))
    }

    /// Computes rolling frame-budget pressure (`0` normal, `1` busy, `2` heavy) with hysteresis.
    pub(crate) fn update_pressure(&mut self) -> u8 {
        let ema_us = self.gpu_ema_us.load(Ordering::Relaxed);
        self.pressure = next_pressure_level(self.pressure, ema_us);
        self.pressure
    }

    pub(crate) fn record_present(
        &mut self,
        render_us: u64,
        used_fence: bool,
        scene: &kgx::Scene,
    ) {
        if !self.enabled {
            return;
        }
        self.presents += 1;
        self.render_us_total += render_us;
        if used_fence {
            self.fence_presents += 1;
        }
        let (bp, bh) = kgx::take_backdrop_stats();
        self.bd_passes += bp;
        self.bd_hits += bh;
        self.last_scene = [
            scene.quads.len(),
            scene.shadows.len(),
            scene.backdrops.len(),
            scene.shaders.len(),
            scene.effects.len(),
            scene.surfaces.len(),
        ];
        if self.presents == 1 {
            let mut fx_clip = 0; let mut fx_fade = 0; let mut fx_xf = 0; let mut fx_blur = 0; let mut fx_nonempty = 0;
            let mut fx_list: Vec<String> = Vec::new();
            for e in &scene.effects {
                if e.end > e.start + 1 {
                    fx_nonempty += 1;
                    let kind = if e.filter.blurs() { "B" } else if e.filter.transforms() { "X" } else if e.filter.is_corner_clip_only() { "C" } else { "F" };
                    let sz = e.source_bounds.size;
                    if sz.width.0 >= 150.0 || sz.height.0 >= 150.0 {
                        fx_list.push(format!(
                            "{kind}:{}x{}@{},{}",
                            sz.width.0 as i32,
                            sz.height.0 as i32,
                            e.source_bounds.origin.x.0 as i32,
                            e.source_bounds.origin.y.0 as i32
                        ));
                    }
                }
                if e.filter.is_corner_clip_only() { fx_clip += 1; }
                if e.filter.fade_top > 0.0 || e.filter.fade_bottom > 0.0 || e.filter.fade_left > 0.0 || e.filter.fade_right > 0.0 { fx_fade += 1; }
                if e.filter.transforms() { fx_xf += 1; }
                if e.filter.blurs() { fx_blur += 1; }
            }
            let sf_ver = scene.surfaces.iter().filter(|s| s.version.is_some()).count();
            let sh_t = scene.shaders.iter().filter(|s| s.time != 0.0).count();
            let sh_bd = scene.shaders.iter().filter(|s| s.flags & kgx::SHADER_FLAG_SAMPLES_BACKDROP != 0).count();
            let bd_list: Vec<String> = scene.backdrops.iter().map(|b| format!("{}x{}@{:.0}", b.bounds.size.width.0 as i32, b.bounds.size.height.0 as i32, b.blur)).collect();
            self.last_detail = format!("fx(ne={fx_nonempty},clip={fx_clip},fade={fx_fade},xf={fx_xf},blur={fx_blur},big=[{}]) sf_ver={sf_ver}/{} sh(t={sh_t},bd={sh_bd}) bd=[{}]", fx_list.join(","), scene.surfaces.len(), bd_list.join(","));
        }
        self.maybe_report();
    }

    pub(crate) fn record_cursor_flip(&mut self) {
        if self.enabled {
            self.cursor_flips += 1;
            self.maybe_report();
        }
    }

    pub(crate) fn record_cursor_move(&mut self) {
        if self.enabled {
            self.cursor_moves += 1;
            self.maybe_report();
        }
    }

    pub(crate) fn record_vblank(&mut self) {
        if self.enabled {
            self.vblanks += 1;
            self.maybe_report();
        }
    }

    pub(crate) fn record_error(&mut self) {
        if self.enabled {
            self.present_errors += 1;
            self.maybe_report();
        }
    }

    fn maybe_report(&mut self) {
        let elapsed = self.window_start.elapsed();
        if elapsed < Duration::from_secs(5) {
            return;
        }
        let secs = elapsed.as_secs_f64().max(0.001);
        let avg_cpu_ms = if self.presents > 0 {
            (self.render_us_total as f64 / f64::from(self.presents)) / 1000.0
        } else {
            0.0
        };
        let gpu_n = self.gpu_done_count.swap(0, Ordering::Relaxed);
        let gpu_us = self.gpu_us_total.swap(0, Ordering::Relaxed);
        let avg_gpu_ms = if gpu_n > 0 {
            (gpu_us as f64 / f64::from(gpu_n)) / 1000.0
        } else {
            0.0
        };
        let [q, sh, bd, sc, fx, sf] = self.last_scene;
        eprintln!(
            "[kgx-drm] {:.1}s: presents={} ({:.1} fps, cpu={:.2}ms, gpu={:.2}ms, p={}, sync_fd={}/{}), cursor(async={}, flip={}), vblanks={} ({:.1} Hz), scene(q={q},sh={sh},bd={bd},wgsl={sc},fx={fx},sf={sf}), bd_cache(pass={},hit={}), err={} | {}",
            secs,
            self.presents,
            f64::from(self.presents) / secs,
            avg_cpu_ms,
            avg_gpu_ms,
            self.pressure,
            self.fence_presents,
            self.presents,
            self.cursor_moves,
            self.cursor_flips,
            self.vblanks,
            f64::from(self.vblanks) / secs,
            self.bd_passes,
            self.bd_hits,
            self.present_errors,
            self.last_detail,
        );
        self.window_start = Instant::now();
        self.presents = 0; self.cursor_flips = 0; self.cursor_moves = 0; self.vblanks = 0;
        self.fence_presents = 0; self.present_errors = 0; self.render_us_total = 0;
        self.bd_passes = 0; self.bd_hits = 0;
    }
}

/// Hysteretic pressure classifier from smoothed GPU queue latency in microseconds.
pub(crate) fn next_pressure_level(current: u8, ema_us: u64) -> u8 {
    match current {
        0 if ema_us >= 36_000 => 2,
        0 if ema_us >= 22_000 => 1,
        1 if ema_us >= 36_000 => 2,
        1 if ema_us < 16_000 => 0,
        2 if ema_us < 16_000 => 0,
        2 if ema_us < 28_000 => 1,
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        is_amd_dcc_modifier, is_intel_ccs_modifier, next_pressure_level,
        normalize_active_output_positions, select_scanout_modifiers,
    };
    use smithay::backend::allocator::Modifier;

    #[test]
    fn pressure_classifier_uses_hysteresis() {
        assert_eq!(next_pressure_level(0, 12_000), 0);
        assert_eq!(next_pressure_level(0, 24_000), 1);
        assert_eq!(next_pressure_level(1, 19_000), 1);
        assert_eq!(next_pressure_level(1, 15_000), 0);
        assert_eq!(next_pressure_level(1, 38_000), 2);
        assert_eq!(next_pressure_level(2, 30_000), 2);
        assert_eq!(next_pressure_level(2, 26_000), 1);
    }

    #[test]
    fn filters_intel_ccs_and_amd_dcc_modifiers() {
        assert!(!is_intel_ccs_modifier(0)); // LINEAR
        assert!(!is_intel_ccs_modifier(0x0100_0000_0000_0001)); // X_TILED
        assert!(!is_intel_ccs_modifier(0x0100_0000_0000_0002)); // Y_TILED
        assert!(!is_intel_ccs_modifier(0x0100_0000_0000_0003)); // Yf_TILED
        assert!(!is_intel_ccs_modifier(0x0100_0000_0000_0009)); // 4_TILED
        assert!(is_intel_ccs_modifier(0x0100_0000_0000_0004)); // Y_TILED_CCS
        assert!(is_intel_ccs_modifier(0x0100_0000_0000_0005)); // Yf_TILED_CCS
        assert!(is_intel_ccs_modifier(0x0100_0000_0000_0006)); // GEN12_RC_CCS
        assert!(is_intel_ccs_modifier(0x0100_0000_0000_0008)); // GEN12_RC_CCS_CC
        assert!(!is_intel_ccs_modifier(0x0200_0004_4041_ba01)); // AMD GFX9 DCC
        assert!(is_amd_dcc_modifier(0x0200_0000_0041_3901)); // AMD GFX9 64KB_S_X DCC
        assert!(is_amd_dcc_modifier(0x0200_0004_4041_7901)); // AMD GFX9 64KB_S_X DCC_RETILE
        assert!(is_amd_dcc_modifier(0x0200_0004_4041_ba01)); // AMD GFX9 64KB_D_X DCC
        assert!(!is_amd_dcc_modifier(0x0200_0000_0040_1901)); // AMD GFX9 64KB_S_X uncompressed
        assert!(!is_amd_dcc_modifier(0x0200_0000_0000_0901)); // AMD GFX9 64KB_S uncompressed
        assert!(!is_amd_dcc_modifier(0)); // LINEAR
    }

    #[test]
    fn explicit_in_formats_reject_unsupported_modifiers_despite_invalid_entry() {
        let unsupported_64bpp = 0x0200_0004_4041_ba01u64;
        let amd_dcc = 0x0200_0000_0041_3901u64;
        let amd_tiled = 0x0200_0000_0040_1901u64;
        let vk_mods = [unsupported_64bpp, amd_dcc, amd_tiled, 0];
        let plane_mods = [
            Modifier::Invalid,
            Modifier::from(amd_dcc),
            Modifier::from(amd_tiled),
            Modifier::Linear,
        ];
        let picked = select_scanout_modifiers(&vk_mods, &plane_mods, false);
        assert_eq!(picked, vec![Modifier::from(amd_tiled), Modifier::Linear]);
        let with_dcc = select_scanout_modifiers(&vk_mods, &plane_mods, true);
        assert_eq!(
            with_dcc,
            vec![Modifier::from(amd_dcc), Modifier::from(amd_tiled), Modifier::Linear]
        );
        // Legacy driver with only Modifier::Invalid still accepts vk_mods.
        let legacy_picked = select_scanout_modifiers(&[amd_tiled, 0], &[Modifier::Invalid], false);
        assert_eq!(legacy_picked, vec![Modifier::from(amd_tiled), Modifier::Linear]);
    }

    #[test]
    fn clamshell_origin_normalization_and_reopen_repack() {
        // Lid closed: eDP-1 disabled at (0,0), HDMI-A-1 shifts from (1280,0) -> (0,0).
        let mut rects = [(0, 0, 1280, 720, false), (1280, 0, 1920, 1080, true)];
        assert!(normalize_active_output_positions(&mut rects));
        assert_eq!(rects[1], (0, 0, 1920, 1080, true));
        assert!(!normalize_active_output_positions(&mut rects));

        // Lid reopened: eDP-1 re-enables at (0,0) overlapping HDMI-A-1 (0,0) -> packed cleanly.
        rects[0].4 = true;
        assert!(normalize_active_output_positions(&mut rects));
        assert_eq!(rects[0], (0, 0, 1280, 720, true));
        assert_eq!(rects[1], (1280, 0, 1920, 1080, true));

        // Custom non-overlapping vertical stack stays preserved when already at origin.
        let mut stacked = [(0, 0, 1920, 1080, true), (0, 1080, 1280, 720, true)];
        assert!(!normalize_active_output_positions(&mut stacked));
    }
}
