// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Hardware smoke test verifying real Linux Mesa GBM + Vulkan dma-buf zero-copy rendering,
//! multi-monitor `Scene::project_viewport` scaling, and read-only DRM connector enumeration.
//! Skips gracefully on headless CI environments without `/dev/dri/renderD128`.

#![cfg(all(target_os = "linux", feature = "drm-backend"))]

use std::fs::OpenOptions;
use std::os::fd::{AsFd, OwnedFd};
use std::path::Path;
use std::sync::Arc;

use kgx::{Bounds, ContentMask, DevicePixels, Quad, ScaledPixels, Scene, point, rgba, size};
use kgx_compositor::drm::auto_scale_for_output;
use kgx_wgpu::{
    DRM_FORMAT_MOD_LINEAR, DmabufPlane, DmabufRenderTarget, DmabufTargetDesc, WgpuAtlas,
    WgpuContext, WgpuRenderer, renderable_drm_modifiers,
};
use smithay::backend::allocator::dmabuf::AsDmabuf as _;
use smithay::backend::allocator::gbm::{GbmAllocator, GbmBufferFlags, GbmDevice};
use smithay::backend::allocator::{Buffer as _, Fourcc, Modifier, Swapchain};
use smithay::reexports::drm::Device as DrmBasicDevice;
use smithay::reexports::drm::control::{Device as ControlDevice, connector};
use smithay::utils::DeviceFd;

struct ReadOnlyDrmNode(std::fs::File);

impl AsFd for ReadOnlyDrmNode {
    fn as_fd(&self) -> std::os::fd::BorrowedFd<'_> {
        self.0.as_fd()
    }
}

impl DrmBasicDevice for ReadOnlyDrmNode {}
impl ControlDevice for ReadOnlyDrmNode {}

fn open_first_render_node() -> Option<(String, OwnedFd, i64, i64)> {
    for idx in 128..136 {
        let path = format!("/dev/dri/renderD{idx}");
        if !Path::new(&path).exists() {
            continue;
        }
        if let Ok(file) = OpenOptions::new().read(true).write(true).open(&path) {
            return Some((path, file.into(), 226, i64::from(idx)));
        }
    }
    None
}

#[test]
fn real_gbm_swapchain_dmabuf_vulkan_render_and_multiscale_projection() {
    let Some((render_path, owned_fd, major, minor)) = open_first_render_node() else {
        eprintln!("skipping GBM smoke test: no accessible /dev/dri/renderD* node");
        return;
    };
    eprintln!("testing real GBM + Vulkan dma-buf path on {render_path} ({major}:{minor})");

    let dev_fd = DeviceFd::from(owned_fd);
    let gbm = GbmDevice::new(dev_fd).expect("opening Mesa GbmDevice on render node");
    let wgpu_ctx =
        WgpuContext::new_for_drm(major, minor).expect("creating WgpuContext for DRM node");

    let format = wgpu::TextureFormat::Bgra8Unorm;
    let vk_mods = renderable_drm_modifiers(&wgpu_ctx.device, format);
    eprintln!(
        "RADV/Vulkan advertised {} renderable DRM modifiers for Bgra8Unorm",
        vk_mods.len()
    );
    let modifiers: Vec<Modifier> = if vk_mods.is_empty() {
        vec![Modifier::from(DRM_FORMAT_MOD_LINEAR)]
    } else {
        vk_mods.into_iter().map(Modifier::from).collect()
    };

    // Allocate a real GBM swapchain buffer using Mesa's allocator (preferring negotiated modifiers).
    let (phys_w, phys_h) = (256u32, 128u32);
    let allocator = GbmAllocator::new(gbm, GbmBufferFlags::RENDERING);
    let mut swapchain = Swapchain::new(allocator, phys_w, phys_h, Fourcc::Xrgb8888, modifiers);
    let slot = swapchain
        .acquire()
        .expect("acquiring GBM swapchain slot")
        .expect("swapchain returned None");

    let dmabuf = slot.export().expect("exporting GBM buffer as dma-buf");
    let chosen_mod = u64::from(dmabuf.format().modifier);
    eprintln!(
        "GBM allocated {}x{} {:?} modifier=0x{chosen_mod:016x} planes={}",
        dmabuf.size().w,
        dmabuf.size().h,
        dmabuf.format().code,
        dmabuf.num_planes()
    );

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
        &wgpu_ctx.device,
        &wgpu_ctx.queue,
        DmabufTargetDesc {
            width: phys_w,
            height: phys_h,
            format,
            modifier: chosen_mod,
            planes: &planes,
        },
    )
    .expect("importing real GBM dma-buf into Vulkan VkImage");

    // Simulate a dual-monitor desktop:
    // - Left output (eDP-1): logical 0..256 x 0..128 at 2.0x (scene coords 0..512 x 0..256) -> RED
    // - Right output (HDMI-A-1): logical 256..512 x 0..128 at 1.0x (scene coords 512..1024 x 0..256) -> GREEN
    let scene_scale = 2.0f32;
    let mut scene = Scene::default();
    let left_bounds = Bounds::new(
        point(ScaledPixels(0.0), ScaledPixels(0.0)),
        size(ScaledPixels(256.0 * scene_scale), ScaledPixels(128.0 * scene_scale)),
    );
    scene.insert_primitive(Quad {
        bounds: left_bounds,
        content_mask: ContentMask { bounds: left_bounds },
        background: rgba(0xE020_30FF).into(),
        ..Default::default()
    });
    let right_bounds = Bounds::new(
        point(ScaledPixels(256.0 * scene_scale), ScaledPixels(0.0)),
        size(ScaledPixels(256.0 * scene_scale), ScaledPixels(128.0 * scene_scale)),
    );
    scene.insert_primitive(Quad {
        bounds: right_bounds,
        content_mask: ContentMask { bounds: right_bounds },
        background: rgba(0x18B0_48FF).into(),
        ..Default::default()
    });
    scene.finish();

    // Project ONLY the 1x right output (ratio = 1.0 / 2.0 = 0.5) into our 256x128 GBM target.
    let projected = scene.project_viewport(
        point(ScaledPixels(256.0 * scene_scale), ScaledPixels(0.0)),
        0.5,
        size(ScaledPixels(phys_w as f32), ScaledPixels(phys_h as f32)),
    );

    let atlas = Arc::new(WgpuAtlas::from_context(&wgpu_ctx));
    let dev_size = size(DevicePixels(phys_w as i32), DevicePixels(phys_h as i32));
    let mut renderer =
        WgpuRenderer::new_offscreen_with_atlas(&wgpu_ctx, atlas, dev_size, format)
            .expect("creating WgpuRenderer with shared atlas");

    target
        .acquire_from_foreign()
        .expect("acquiring GBM image from foreign queue");
    renderer
        .render_to_texture(&projected, target.texture(), dev_size)
        .expect("rendering projected multi-monitor scene directly into GBM dma-buf");

    let mut pixels = vec![0u8; (phys_w * phys_h * 4) as usize];
    renderer
        .read_texture_to_pixels(target.texture(), dev_size, &mut pixels)
        .expect("reading pixels back from GBM render target");

    let release = target
        .release_to_foreign()
        .expect("releasing GBM image to foreign queue");
    wgpu_ctx
        .device
        .poll(wgpu::PollType::Wait {
            submission_index: Some(release),
            timeout: None,
        })
        .expect("waiting for Vulkan release submission");
    swapchain.submitted(&slot);

    // Center pixel in Bgra8Unorm must match right-output green (#18B048 -> B=0x48, G=0xB0, R=0x18).
    let cx = (phys_w / 2) as usize;
    let cy = (phys_h / 2) as usize;
    let idx = (cy * phys_w as usize + cx) * 4;
    let (b, g, r, a) = (pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3]);
    eprintln!("center pixel BGRA = [{b}, {g}, {r}, {a}] (expected approx [72, 176, 24, 255])");
    assert!(
        b.abs_diff(0x48) <= 2 && g.abs_diff(0xB0) <= 2 && r.abs_diff(0x18) <= 2 && a >= 250,
        "unexpected rendered pixel [{b}, {g}, {r}, {a}] from real GBM dma-buf target"
    );
}

#[test]
fn readonly_drm_connector_enumeration_and_auto_scale() {
    let mut found_card = false;
    for card in 0..4 {
        let path = format!("/dev/dri/card{card}");
        if !Path::new(&path).exists() {
            continue;
        }
        let Ok(file) = OpenOptions::new().read(true).open(&path) else {
            continue;
        };
        let node = ReadOnlyDrmNode(file);
        let Ok(res) = node.resource_handles() else {
            continue;
        };
        found_card = true;
        let mut connected = 0usize;
        for &handle in res.connectors() {
            if let Ok(info) = node.get_connector(handle, false)
                && info.state() == connector::State::Connected
                && !info.modes().is_empty()
            {
                let name = format!("{}-{}", info.interface().as_str(), info.interface_id());
                let (w, h) = info.modes()[0].size();
                let (mm_w, mm_h) = info.size().unwrap_or((0, 0));
                let scale = auto_scale_for_output(&name, u32::from(w), u32::from(h), mm_w, mm_h);
                eprintln!(
                    "DRM {path}: connected {name} mode={}x{} phys={}x{}mm -> auto_scale={scale}",
                    w, h, mm_w, mm_h
                );
                assert!((1.0..=3.0).contains(&scale));
                connected += 1;
            }
        }
        eprintln!("DRM {path}: {connected} connected outputs");
        break;
    }
    if !found_card {
        eprintln!("skipping DRM connector probe: no readable /dev/dri/card* node");
    }
}
