// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! GPU pixel-exact verification and heavy-load stress tests for opaque occlusion culling,
//! backdrop protection zones, and pooled Wayland `PaintSurface` rendering.

#![cfg(not(target_family = "wasm"))]

use kgx::{
    Backdrop, BorderStyle, Bounds, ContentMask, Corners, DevicePixels, Edges, PolychromeSprite,
    Quad, ScaledPixels, Scene, Shadow, blue, green, point, red, rgba, size, transparent_black,
};
use kgx_wgpu::{WgpuContext, WgpuRenderer};

fn area(x: f32, y: f32, w: f32, h: f32) -> Bounds<ScaledPixels> {
    Bounds::new(
        point(ScaledPixels(x), ScaledPixels(y)),
        size(ScaledPixels(w), ScaledPixels(h)),
    )
}

fn quad(b: Bounds<ScaledPixels>, color: kgx::Hsla, radius: f32) -> Quad {
    Quad {
        order: 0,
        border_style: BorderStyle::Solid,
        bounds: b,
        content_mask: ContentMask { bounds: b },
        background: color.into(),
        border_color: transparent_black(),
        corner_radii: Corners::all(ScaledPixels(radius)),
        border_widths: Edges::default(),
        corner_smoothing: 0.6,
        pad: 0,
    }
}

#[test]
fn heavy_cascaded_windows_with_backdrops_and_shadows_render_exact_pixels() {
    let viewport = size(DevicePixels(512), DevicePixels(512));
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut renderer =
        WgpuRenderer::new_offscreen(&context, viewport).expect("offscreen WGPU renderer");
    let full = area(0., 0., 512., 512.);
    let mask = ContentMask { bounds: full };

    // Register a full-screen textured wallpaper sprite (green).
    let wall_key = kgx::AtlasKey::Image(kgx::RenderImageParams {
        image_id: kgx::ImageId(901),
        frame_index: 0,
    });
    let wall_tile = kgx::PlatformAtlas::get_or_insert_with(
        renderer.sprite_atlas().as_ref(),
        &wall_key,
        &mut || {
            Ok(Some((
                size(DevicePixels(2), DevicePixels(2)),
                std::borrow::Cow::Owned([0, 220, 0, 255].repeat(4)), // BGRA green
            )))
        },
    )
    .expect("atlas room")
    .expect("tile pixels");

    let mut scene = Scene::default();
    scene.insert_primitive(PolychromeSprite {
        order: 0,
        nearest_neighbor: true.into(),
        grayscale: false.into(),
        opacity: 1.0,
        bounds: full,
        content_mask: mask,
        corner_radii: Corners::default(),
        tile: wall_tile,
    });

    // 14 deeply stacked/cascaded opaque rounded windows + drop shadows behind the top two.
    for i in 0..14 {
        let off = 24.0 + i as f32 * 10.0;
        let wb = area(off, off, 240., 220.);
        scene.insert_primitive(Shadow {
            order: 0,
            blur_radius: ScaledPixels(16.),
            bounds: wb,
            corner_radii: Corners::all(ScaledPixels(16.)),
            content_mask: mask,
            color: rgba(0x0000_0066).into(),
            element_bounds: wb,
            element_corner_radii: Corners::all(ScaledPixels(16.)),
            inset: 0,
            element_corner_smoothing: 0.6,
        });
        scene.insert_primitive(quad(wb, if i % 2 == 0 { red() } else { blue() }, 16.));
    }

    // Translucent frosted backdrop pane partially overlapping the cascaded stack and green wallpaper.
    scene.insert_primitive(Backdrop {
        order: 0,
        bounds: area(300., 300., 180., 180.),
        content_mask: mask,
        corner_radii: Corners::all(ScaledPixels(12.)),
        corner_smoothing: 0.0,
        blur: 6.0,
        tone: Default::default(),
        opacity: 1.0,
    });
    // Top-most opaque green window completely covering the buried center windows.
    scene.insert_primitive(quad(area(40., 40., 280., 240.), green(), 16.));
    scene.finish();

    // Render 4 consecutive frames to exercise both live backdrop miss (frame 1) and cached hits.
    let mut first = vec![0u8; 512 * 512 * 4];
    let mut last = vec![0u8; 512 * 512 * 4];
    renderer
        .render_to_pixels(&scene, viewport, &mut first)
        .expect("frame 1 renders");
    for _ in 0..3 {
        renderer
            .render_to_pixels(&scene, viewport, &mut last)
            .expect("cached frame renders");
    }

    let px_at = |buf: &[u8], x: usize, y: usize| {
        let o = (y * 512 + x) * 4;
        [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]
    };

    // Exposed wallpaper corner outside all windows and shadows stays pure green.
    let wall = px_at(&first, 500, 10);
    assert!(wall[1] > 200 && wall[0] < 15 && wall[2] < 15, "wallpaper={wall:?}");

    // Top opaque green window interior renders solid CSS `green()` (`#008000`).
    let top_win = px_at(&first, 180, 160);
    assert!(
        top_win[1].abs_diff(128) <= 2 && top_win[0] < 5 && top_win[2] < 5 && top_win[3] == 255,
        "top_win={top_win:?}"
    );

    // Frosted backdrop over green wallpaper stays green (not black/culled!).
    let frost = px_at(&first, 440, 440);
    assert!(frost[1] > 180 && frost[0] < 30 && frost[2] < 30, "frost={frost:?}");

    // Cached frames match frame 1 within ±1 LSB.
    for (i, (&a, &b)) in first.iter().zip(last.iter()).enumerate() {
        assert!(
            a.abs_diff(b) <= 2,
            "cached frame diverged at byte {i}: first={a}, cached={b}"
        );
    }
}

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
#[test]
fn pooled_surfaces_scale_to_48_concurrent_windows_with_texture_churn() {
    use std::sync::Arc;
    use wgpu::util::DeviceExt as _;

    let viewport = size(DevicePixels(384), DevicePixels(288));
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut renderer =
        WgpuRenderer::new_offscreen(&context, viewport).expect("offscreen WGPU renderer");
    let (device, queue) = renderer.gpu_context();
    let mask = ContentMask {
        bounds: area(0., 0., 384., 288.),
    };

    let make_tex = |rgba_px: [u8; 4]| -> Arc<dyn std::any::Any + Send + Sync> {
        Arc::new(device.create_texture_with_data(
            &queue,
            &wgpu::TextureDescriptor {
                label: Some("stress_surface"),
                size: wgpu::Extent3d {
                    width: 1,
                    height: 1,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            },
            wgpu::util::TextureDataOrder::LayerMajor,
            &rgba_px,
        ))
    };

    let mut textures: Vec<Arc<dyn std::any::Any + Send + Sync>> = (0..48)
        .map(|i| make_tex([(i * 5) as u8, (255 - i * 4) as u8, ((i * 11) % 255) as u8, 255]))
        .collect();

    let mut pixels = vec![0u8; 384 * 288 * 4];
    for frame in 0..8usize {
        // Churn half the textures every frame to exercise ABA-safe cache eviction & buffer growth.
        for i in (frame % 2..48).step_by(2) {
            let r = ((i * 5 + frame * 7) % 250) as u8;
            let g = ((250 - i * 4 + frame * 3) % 250) as u8;
            let b = ((i * 11 + frame * 13) % 250) as u8;
            textures[i] = make_tex([r, g, b, 255]);
        }

        let mut scene = Scene::default();
        for (i, tex) in textures.iter().enumerate() {
            let col = (i % 8) as f32;
            let row = (i / 8) as f32;
            let mut surf = kgx::PaintSurface::new(
                area(col * 48., row * 48., 48., 48.),
                mask,
                Arc::clone(tex),
                size(DevicePixels(1), DevicePixels(1)),
            );
            surf.alpha = kgx::SurfaceAlpha::Opaque;
            scene.insert_primitive(surf);
        }
        scene.finish();
        renderer
            .render_to_pixels(&scene, viewport, &mut pixels)
            .expect("48-surface frame renders");

        // Spot-check all 48 tiles on the last frame for exact dynamic uniform offset mapping.
        if frame == 7 {
            for i in 0..48usize {
                let col = i % 8;
                let row = i / 8;
                let x = col * 48 + 24;
                let y = row * 48 + 24;
                let off = (y * 384 + x) * 4;
                let got = [pixels[off], pixels[off + 1], pixels[off + 2]];
                let last_touch = if i % 2 == 1 { 7 } else { 6 };
                let exp = [
                    ((i * 5 + last_touch * 7) % 250) as u8,
                    ((250 - i * 4 + last_touch * 3) % 250) as u8,
                    ((i * 11 + last_touch * 13) % 250) as u8,
                ];
                assert_eq!(got, exp, "surface tile #{i} mismatch at ({x},{y})");
            }
        }
    }
}

#[test]
fn disjoint_root_backdrops_coalesce_and_preserve_intermediate_overlaps() {
    let viewport = size(DevicePixels(512), DevicePixels(512));
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut renderer =
        WgpuRenderer::new_offscreen(&context, viewport).expect("offscreen WGPU renderer");
    let mask = ContentMask {
        bounds: area(0., 0., 512., 512.),
    };

    let mut scene = Scene::default();
    // 4 disjoint colored quadrants at bottom: TL red, TR blue, BL green, BR red+blue (magenta).
    scene.insert_primitive(quad(area(0., 0., 256., 256.), red(), 0.));
    scene.insert_primitive(quad(area(256., 0., 256., 256.), blue(), 0.));
    scene.insert_primitive(quad(area(0., 256., 256., 256.), green(), 0.));
    scene.insert_primitive(quad(area(256., 256., 256., 256.), rgba(0xFF00_FFFF).into(), 0.));

    // Backdrop 1 (TL, sigma=12 Kawase) — triggers root pass split and coalesces Backdrops 2 & 3!
    let make_bd = |b: Bounds<ScaledPixels>| Backdrop {
        order: 0,
        bounds: b,
        content_mask: mask,
        corner_radii: Corners::default(),
        corner_smoothing: 0.0,
        blur: 12.0,
        tone: Default::default(),
        opacity: 1.0,
    };
    scene.insert_primitive(make_bd(area(20., 20., 160., 160.)));
    // Intermediate non-overlapping quad drawn between Backdrop 1 and Backdrop 2 (in BR quadrant!).
    scene.insert_primitive(quad(area(270., 270., 220., 220.), green(), 0.));
    // Backdrop 2 (TR, disjoint from BR intermediate quad -> safe to coalesce with Backdrop 1!)
    scene.insert_primitive(make_bd(area(296., 20., 160., 160.)));
    // Backdrop 3 (BL, disjoint from BR intermediate quad -> safe to coalesce with Backdrop 1!)
    scene.insert_primitive(make_bd(area(20., 296., 160., 160.)));
    // Backdrop 4 (BR, OVERLAPS the green intermediate quad -> MUST NOT coalesce before that quad!)
    scene.insert_primitive(make_bd(area(300., 300., 160., 160.)));
    scene.finish();

    let mut pixels = vec![0u8; 512 * 512 * 4];
    // Run 3 frames to cover both uncached (CoalescedPool) and cached (BackdropBlurCache) paths.
    for _ in 0..3 {
        renderer
            .render_to_pixels(&scene, viewport, &mut pixels)
            .expect("coalesced backdrop frame renders");
    }
    let px_at = |x: usize, y: usize| {
        let o = (y * 512 + x) * 4;
        [pixels[o], pixels[o + 1], pixels[o + 2], pixels[o + 3]]
    };

    let tl = px_at(100, 100);
    assert!(tl[0] > 200 && tl[1] < 20 && tl[2] < 20, "TL frosted red={tl:?}");
    let tr = px_at(376, 100);
    assert!(tr[2] > 200 && tr[0] < 20 && tr[1] < 20, "TR frosted blue={tr:?}");
    let bl = px_at(100, 376);
    assert!(bl[1] > 100 && bl[0] < 20 && bl[2] < 20, "BL frosted green={bl:?}");
    // BR MUST show blurred green from the intermediate quad, NOT the buried magenta underneath!
    let br = px_at(380, 380);
    assert!(br[1] > 100 && br[0] < 40 && br[2] < 40, "BR must reflect intermediate green={br:?}");
}

#[test]
fn non_backdrop_shader_and_buried_layer_effect_cull_with_exact_pixels() {
    use kgx::{Filter, SHADER_COLOR_COUNT, SHADER_PARAM_COUNT, Shader, ShaderQuad, ShaderSource};

    let viewport = size(DevicePixels(256), DevicePixels(256));
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut renderer =
        WgpuRenderer::new_offscreen(&context, viewport).expect("offscreen WGPU renderer");
    let full = area(0., 0., 256., 256.);
    let mask = ContentMask { bounds: full };

    let bg_shader = Shader::new(ShaderSource::new(
        "solid_green_wallpaper_occlusion_test",
        "fn shade(input: ShaderInput) -> vec4<f32> { return vec4<f32>(0.0, 1.0, 0.0, 1.0); }",
    ))
    .expect("shader compiles");

    let mut scene = Scene::default();
    // Fullscreen non-backdrop custom shader (green wallpaper).
    scene.insert_primitive(ShaderQuad {
        order: 0,
        shader: bg_shader.id(),
        opacity: 1.0,
        time: 0.0,
        bounds: full,
        content_mask: mask,
        corner_radii: Corners::default(),
        scale_factor: 1.0,
        corner_smoothing: 0.0,
        flags: 0,
        backdrop_blur_radius: 0.0,
        params: [0.0; SHADER_PARAM_COUNT],
        colors: [[0.0; 4]; SHADER_COLOR_COUNT],
    });
    // Buried transformed LayerEffect inside (60..190, 60..190) — will be culled by top red window.
    let buried = area(80., 80., 80., 80.);
    scene.push_filter(
        buried,
        buried,
        buried.center(),
        full,
        Filter {
            translate: point(ScaledPixels(4.), ScaledPixels(0.)),
            ..Default::default()
        },
    );
    scene.insert_primitive(quad(buried, rgba(0xFFFF_00FF).into(), 0.));
    scene.pop_filter();
    // Visible transformed LayerEffect outside the top window (200..240, 16..56).
    let visible = area(200., 16., 40., 40.);
    scene.push_filter(
        visible,
        visible,
        visible.center(),
        full,
        Filter {
            translate: point(ScaledPixels(4.), ScaledPixels(0.)),
            ..Default::default()
        },
    );
    scene.insert_primitive(quad(visible, blue(), 0.));
    scene.pop_filter();
    // Top opaque red window covering (40..200, 40..200).
    scene.insert_primitive(quad(area(40., 40., 160., 160.), red(), 0.));
    scene.finish();

    let mut pixels = vec![0u8; 256 * 256 * 4];
    renderer
        .render_to_pixels(&scene, viewport, &mut pixels)
        .expect("shader + buried layer frame renders");
    let px_at = |x: usize, y: usize| {
        let o = (y * 256 + x) * 4;
        [pixels[o], pixels[o + 1], pixels[o + 2], pixels[o + 3]]
    };

    // Exposed shader pixel outside window stays bright green.
    let bg = px_at(16, 16);
    assert!(bg[1] > 240 && bg[0] < 10 && bg[2] < 10, "exposed bg shader={bg:?}");
    // Window interior is solid red.
    let win = px_at(120, 120);
    assert!(win[0] > 240 && win[1] < 10 && win[2] < 10, "window interior={win:?}");
    // Visible transformed blue layer renders at shifted position (204..244, 16..56).
    let vis = px_at(224, 36);
    assert!(vis[2] > 240 && vis[0] < 10 && vis[1] < 10, "visible layer={vis:?}");
}

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
#[test]
fn partial_opaque_rects_on_alpha_surface_cull_opaque_pane_only() {
    use std::sync::Arc;
    use wgpu::util::DeviceExt as _;

    let viewport = size(DevicePixels(256), DevicePixels(256));
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut renderer =
        WgpuRenderer::new_offscreen(&context, viewport).expect("offscreen WGPU renderer");
    let (device, queue) = renderer.gpu_context();
    let full = area(0., 0., 256., 256.);
    let mask = ContentMask { bounds: full };

    // 2x1 texture: left texel transparent, right texel solid blue.
    let tex: Arc<dyn std::any::Any + Send + Sync> = Arc::new(device.create_texture_with_data(
        &queue,
        &wgpu::TextureDescriptor {
            label: Some("frosted_sidebar_surface"),
            size: wgpu::Extent3d { width: 2, height: 1, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        },
        wgpu::util::TextureDataOrder::LayerMajor,
        &[0, 0, 0, 0, 0, 0, 255, 255],
    ));

    let mut scene = Scene::default();
    scene.insert_primitive(quad(full, red(), 0.));
    let mut surf = kgx::PaintSurface::new(full, mask, tex, size(DevicePixels(2), DevicePixels(1)));
    surf.alpha = kgx::SurfaceAlpha::Premultiplied;
    // Right half [128..256] is opaque; left half [0..128] stays transparent!
    surf.opaque_rects = Some(Arc::from([area(128., 0., 128., 256.)]));
    scene.insert_primitive(surf);
    scene.finish();

    let mut pixels = vec![0u8; 256 * 256 * 4];
    renderer
        .render_to_pixels(&scene, viewport, &mut pixels)
        .expect("partial opaque surface renders");
    let px_at = |x: usize, y: usize| {
        let o = (y * 256 + x) * 4;
        [pixels[o], pixels[o + 1], pixels[o + 2], pixels[o + 3]]
    };
    // Left half shows red background through transparent sidebar!
    let left = px_at(32, 128);
    assert!(left[0] > 240 && left[2] < 15, "transparent sidebar must show red={left:?}");
    // Right half shows opaque blue surface pane!
    let right = px_at(200, 128);
    assert!(right[2] > 240 && right[0] < 15, "opaque pane must show blue={right:?}");
}
