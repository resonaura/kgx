// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Headless / Vulkan dma-buf export + import + direct `WgpuRenderer::render_to_texture` smoke test.

#![cfg(target_os = "linux")]

use std::os::fd::AsFd as _;

use kgx::{Bounds, ContentMask, DevicePixels, Quad, ScaledPixels, Scene, point, rgba, size};
use kgx_wgpu::{
    DmabufPlane, DmabufRenderTarget, DmabufTargetDesc, WgpuContext, WgpuRenderer,
    dmabuf_extensions, export_dmabuf_target, renderable_drm_modifiers,
};

#[test]
fn vulkan_dmabuf_export_import_and_direct_render_roundtrip() {
    let context = WgpuContext::new_offscreen().expect("open offscreen Vulkan context");
    if dmabuf_extensions(&context.device).is_none() {
        // Software adapters without external dma-buf memory support skip gracefully.
        return;
    }

    let format = wgpu::TextureFormat::Bgra8Unorm;
    let modifiers = renderable_drm_modifiers(&context.device, format);
    assert!(
        !modifiers.is_empty(),
        "Vulkan driver with dma-buf extensions must expose at least one renderable DRM modifier"
    );

    let (width, height) = (64u32, 64u32);
    let exported = export_dmabuf_target(&context.device, &context.queue, width, height, format)
        .expect("export linear dma-buf render target");

    let planes = [DmabufPlane {
        fd: exported.fd.as_fd(),
        offset: exported.plane.offset,
        stride: exported.plane.stride,
    }];
    let imported = DmabufRenderTarget::import(
        &context.device,
        &context.queue,
        DmabufTargetDesc {
            width,
            height,
            format,
            modifier: exported.modifier,
            planes: &planes,
        },
    )
    .expect("re-import exported dma-buf as zero-copy render target");

    let dev_size = size(DevicePixels(width as i32), DevicePixels(height as i32));
    let mut renderer =
        WgpuRenderer::new_offscreen_with_format(&context, dev_size, format).expect("renderer");

    let mut scene = Scene::default();
    let bounds = Bounds::new(
        point(ScaledPixels(0.), ScaledPixels(0.)),
        size(ScaledPixels(width as f32), ScaledPixels(height as f32)),
    );
    // Solid opaque orange-red (#E85020 -> R=0xE8, G=0x50, B=0x20, A=0xFF).
    scene.insert_primitive(Quad {
        bounds,
        content_mask: ContentMask { bounds },
        background: rgba(0xE850_20FF).into(),
        ..Default::default()
    });
    scene.finish();

    let gpu_done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let gpu_done_cb = std::sync::Arc::clone(&gpu_done);
    let (submission, _sync_fd) = renderer
        .render_to_dmabuf(
            &scene,
            &imported,
            dev_size,
            Some(Box::new(move || {
                gpu_done_cb.store(true, std::sync::atomic::Ordering::Release);
            })),
        )
        .expect("single-submit render_to_dmabuf into imported dma-buf VkImage");
    context
        .device
        .poll(wgpu::PollType::Wait {
            submission_index: Some(submission),
            timeout: None,
        })
        .expect("wait for render_to_dmabuf submission");
    assert!(
        gpu_done.load(std::sync::atomic::Ordering::Acquire),
        "on_gpu_done callback must fire after render_to_dmabuf completes"
    );

    // Read pixels back from the *exported* target handle (same underlying dma-buf memory!) to
    // prove zero-copy writes landed in the shared dma-buf backing store.
    exported
        .target
        .acquire_from_foreign()
        .expect("acquire exported handle for readback");
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    renderer
        .read_texture_to_pixels(exported.target.texture(), dev_size, &mut pixels)
        .expect("read back shared dma-buf pixels");
    exported
        .target
        .release_to_foreign()
        .expect("release exported handle");

    // Bgra8Unorm stores [B, G, R, A].
    let center = ((32 * width + 32) * 4) as usize;
    let [b, g, r, a] = [
        pixels[center],
        pixels[center + 1],
        pixels[center + 2],
        pixels[center + 3],
    ];
    assert!(
        (r as i32 - 0xE8).abs() <= 2
            && (g as i32 - 0x50).abs() <= 2
            && (b as i32 - 0x20).abs() <= 2
            && a >= 253,
        "unexpected center pixel in shared dma-buf: BGRA=[{b}, {g}, {r}, {a}]"
    );
}

#[test]
fn vulkan_dmabuf_direct_sample_live_backdrop_and_shader_roundtrip() {
    use kgx::{
        Backdrop, Corners, SHADER_COLOR_COUNT, SHADER_PARAM_COUNT, SHADER_FLAG_SAMPLES_BACKDROP,
        Shader, ShaderQuad, ShaderSource,
    };

    let context = WgpuContext::new_offscreen().expect("open offscreen Vulkan context");
    if dmabuf_extensions(&context.device).is_none() {
        return;
    }

    let format = wgpu::TextureFormat::Bgra8Unorm;
    let (width, height) = (128u32, 128u32);
    let exported = export_dmabuf_target(&context.device, &context.queue, width, height, format)
        .expect("export linear dma-buf render target");
    let planes = [DmabufPlane {
        fd: exported.fd.as_fd(),
        offset: exported.plane.offset,
        stride: exported.plane.stride,
    }];
    let imported = DmabufRenderTarget::import(
        &context.device,
        &context.queue,
        DmabufTargetDesc {
            width,
            height,
            format,
            modifier: exported.modifier,
            planes: &planes,
        },
    )
    .expect("import dma-buf");

    let dev_size = size(DevicePixels(width as i32), DevicePixels(height as i32));
    let mut renderer =
        WgpuRenderer::new_offscreen_with_format(&context, dev_size, format).expect("renderer");

    let full = Bounds::new(
        point(ScaledPixels(0.), ScaledPixels(0.)),
        size(ScaledPixels(width as f32), ScaledPixels(height as f32)),
    );
    let mask = ContentMask { bounds: full };
    let swap_shader = Shader::new(
        ShaderSource::new(
            "dmabuf_direct_sample_swap_rb",
            "fn shade(input: ShaderInput) -> vec4<f32> { let c = sample_backdrop(input.uv); return vec4<f32>(c.b, c.g, c.r, 1.0); }",
        )
        .samples_backdrop(true),
    )
    .expect("shader compiles");

    let mut scene = Scene::default();
    // Solid bright red background (#FF0000).
    scene.insert_primitive(Quad {
        bounds: full,
        content_mask: mask,
        background: rgba(0xFF00_00FF).into(),
        ..Default::default()
    });
    // Left half: live Kawase frosted backdrop (samples direct scanout buffer when `can_sample()`).
    scene.insert_primitive(Backdrop {
        order: 0,
        bounds: Bounds::new(
            point(ScaledPixels(8.), ScaledPixels(8.)),
            size(ScaledPixels(48.), ScaledPixels(112.)),
        ),
        content_mask: mask,
        corner_radii: Corners::default(),
        corner_smoothing: 0.0,
        blur: 8.0,
        tone: Default::default(),
        opacity: 1.0,
    });
    // Right half: zero-blur backdrop-sampling shader swapping R<->B (red -> blue).
    scene.insert_primitive(ShaderQuad {
        order: 0,
        shader: swap_shader.id(),
        opacity: 1.0,
        time: 0.0,
        bounds: Bounds::new(
            point(ScaledPixels(72.), ScaledPixels(16.)),
            size(ScaledPixels(48.), ScaledPixels(96.)),
        ),
        content_mask: mask,
        corner_radii: Corners::default(),
        scale_factor: 1.0,
        corner_smoothing: 0.0,
        flags: SHADER_FLAG_SAMPLES_BACKDROP,
        backdrop_blur_radius: 0.0,
        params: [0.0; SHADER_PARAM_COUNT],
        colors: [[0.0; 4]; SHADER_COLOR_COUNT],
    });
    scene.finish();

    // Render 2 consecutive frames to verify layout transitions across frames (`COLOR_TARGET` <-> `GENERAL`).
    for _ in 0..2 {
        let (submission, _sync_fd) = renderer
            .render_to_dmabuf(&scene, &imported, dev_size, None)
            .expect("render_to_dmabuf with direct sampling");
        context
            .device
            .poll(wgpu::PollType::Wait {
                submission_index: Some(submission),
                timeout: None,
            })
            .expect("wait");
    }

    exported.target.acquire_from_foreign().expect("acquire");
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    renderer
        .read_texture_to_pixels(exported.target.texture(), dev_size, &mut pixels)
        .expect("readback");
    exported.target.release_to_foreign().expect("release");

    // Bgra8Unorm stores [B, G, R, A].
    let px = |x: u32, y: u32| {
        let o = ((y * width + x) * 4) as usize;
        [pixels[o], pixels[o + 1], pixels[o + 2], pixels[o + 3]]
    };
    let frosted = px(32, 64);
    assert!(frosted[2] > 220 && frosted[0] < 20 && frosted[1] < 20, "frosted red BGRA={frosted:?}");
    let swapped = px(96, 64);
    assert!(swapped[0] > 220 && swapped[2] < 20 && swapped[1] < 20, "swapped blue BGRA={swapped:?}");
}
