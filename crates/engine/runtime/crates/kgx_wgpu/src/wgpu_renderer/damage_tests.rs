// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A frame that is drawn over an earlier one has the pixels of a frame that is drawn whole.

use super::*;
use kgx::{
    Backdrop, BorderStyle, ContentMask, Corners, Edges, Filter, Hsla, Quad, Shadow, hsla,
    transparent_black,
};

const SIDE: f32 = 256.;

fn area(x: f32, y: f32, w: f32, h: f32) -> Bounds<ScaledPixels> {
    Bounds::new(
        point(ScaledPixels(x), ScaledPixels(y)),
        size(ScaledPixels(w), ScaledPixels(h)),
    )
}

fn full() -> ContentMask<ScaledPixels> {
    ContentMask { bounds: area(0., 0., SIDE, SIDE) }
}

/// What a made up desktop has in it. Each number moves or colours one thing.
#[derive(Clone, Copy, Debug)]
struct Desk {
    window: (f32, f32),
    other: (f32, f32),
    clock: f32,
    dock: f32,
    faded: f32,
    raised: bool,
    many: usize,
}

fn quad(bounds: Bounds<ScaledPixels>, color: Hsla, radius: f32) -> Quad {
    Quad {
        order: 0,
        border_style: BorderStyle::Solid,
        bounds,
        content_mask: full(),
        background: color.into(),
        border_color: transparent_black(),
        corner_radii: Corners::all(ScaledPixels(radius)),
        border_widths: Edges::default(),
        corner_smoothing: 0.6,
        pad: 0,
    }
}

fn glass(bounds: Bounds<ScaledPixels>, blur: f32) -> Backdrop {
    Backdrop {
        order: 0,
        bounds,
        content_mask: full(),
        corner_radii: Corners::all(ScaledPixels(8.)),
        corner_smoothing: 0.6,
        blur,
        tone: Default::default(),
        opacity: 1.0,
    }
}

fn window(scene: &mut Scene, (x, y): (f32, f32), hue: f32) {
    let bounds = area(x, y, 90., 70.);
    scene.insert_primitive(Shadow {
        order: 0,
        blur_radius: ScaledPixels(6.),
        bounds,
        corner_radii: Corners::all(ScaledPixels(10.)),
        content_mask: full(),
        color: hsla(0., 0., 0., 0.5),
        element_bounds: bounds,
        element_corner_radii: Corners::all(ScaledPixels(10.)),
        inset: 0,
        element_corner_smoothing: 0.6,
    });
    scene.insert_primitive(glass(area(x, y, 30., 70.), 5.));
    scene.insert_primitive(quad(area(x, y, 30., 70.), hsla(hue, 0.5, 0.5, 0.3), 10.));
    scene.insert_primitive(quad(area(x + 30., y, 60., 70.), hsla(hue, 0.6, 0.4, 1.), 6.));
}

fn scene(desk: Desk) -> Scene {
    let mut scene = Scene::default();
    scene.insert_primitive(quad(area(0., 0., SIDE, SIDE), hsla(0.6, 0.5, 0.3, 1.), 0.));
    for index in 0..desk.many {
        let at = (index * 29 % 240) as f32;
        let color = hsla(index as f32 / 12., 0.9, 0.6, 1.);
        scene.insert_primitive(quad(area(at, at / 2. + 90., 13., 11.), color, 3.));
    }
    let windows = [(desk.window, 0.1), (desk.other, 0.4)];
    let order = if desk.raised { [1, 0] } else { [0, 1] };
    for index in order {
        window(&mut scene, windows[index].0, windows[index].1);
    }
    // The bar, with the clock on its glass.
    scene.insert_primitive(glass(area(0., 0., SIDE, 18.), 7.));
    scene.insert_primitive(quad(area(210., 4., 30., 9.), hsla(desk.clock, 1., 0.5, 1.), 2.));
    // A dock that slides, with glass in its layer.
    let dock = area(60., 215., 136., 30.);
    let filter = Filter {
        translate: point(ScaledPixels(0.), ScaledPixels(desk.dock)),
        ..Default::default()
    };
    scene.push_filter(dock, dock, dock.center(), full().bounds, filter);
    scene.insert_primitive(glass(dock, 4.));
    scene.insert_primitive(quad(area(70., 220., 20., 20.), hsla(0.9, 0.8, 0.5, 1.), 5.));
    scene.pop_filter();
    // A panel that is blurred as a whole.
    if desk.faded > 0. {
        let panel = area(150., 30., 60., 50.);
        let reach = panel.dilate(ScaledPixels(desk.faded * 3.));
        let filter = Filter { blur: desk.faded, ..Default::default() };
        scene.push_filter(reach, panel, panel.center(), full().bounds, filter);
        scene.insert_primitive(quad(panel, hsla(0.3, 0.9, 0.7, 0.8), 12.));
        scene.pop_filter();
    }
    scene.finish();
    scene
}

pub(super) struct Bench {
    pub(super) renderer: WgpuRenderer,
    target: wgpu::Texture,
    held: Option<damage::Painted>,
    direct: bool,
    drawn: f32,
}

impl Bench {
    pub(super) fn new(context: &WgpuContext, direct: bool) -> Self {
        let side = size(DevicePixels(SIDE as i32), DevicePixels(SIDE as i32));
        let renderer = WgpuRenderer::new_offscreen(context, side).expect("a renderer");
        let target = context.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("damage_target"),
            size: wgpu::Extent3d { width: 256, height: 256, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                | wgpu::TextureUsages::TEXTURE_BINDING
                | wgpu::TextureUsages::COPY_SRC
                | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        Self { renderer, target, held: None, direct, drawn: 0. }
    }

    pub(super) fn draw(&mut self, scene: &Scene, keep: bool) -> Vec<u8> {
        let side = size(DevicePixels(SIDE as i32), DevicePixels(SIDE as i32));
        let renderer = &mut self.renderer;
        renderer.update_drawable_size(side);
        renderer.frame_size = (256, 256);
        renderer.frame_time = Instant::now();
        renderer.atlas.before_frame();
        renderer.write_globals();
        if keep {
            renderer.held = Held::Tracked(self.held.take());
        }
        let device = Arc::clone(&renderer.resources().device);
        let encoder = device.create_command_encoder(&Default::default());
        let view = self.target.create_view(&Default::default());
        let (encoder, _) = renderer
            .record_frame_into(encoder, scene, &view, Some((&self.target, self.direct)), true)
            .expect("a frame");
        let now = renderer.frame_time;
        let resources = renderer.resources_mut();
        resources.flush_instances();
        resources.queue.submit([encoder.finish()]);
        resources.prefix.submitted();
        resources.bindings.end_frame(now);
        if let Held::Tracked(painted) = std::mem::take(&mut renderer.held) {
            self.held = painted;
        }
        self.drawn = renderer.drawn_share;
        let mut pixels = vec![0; 256 * 256 * 4];
        renderer.read_texture_to_pixels(&self.target, side, &mut pixels).expect("pixels");
        if let Some(error) = renderer.last_error.lock().expect("no panic").take() {
            panic!("{error}");
        }
        pixels
    }
}

fn walk() -> Vec<Desk> {
    let first = Desk {
        window: (20., 40.),
        other: (110., 110.),
        clock: 0.,
        dock: 0.,
        faded: 0.,
        raised: false,
        many: 6,
    };
    let mut steps = vec![first, first, first];
    let mut desk = first;
    // A small generator, so that a failure comes again.
    let mut seed = 7_u32;
    let mut next = |most: u32| {
        seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        (seed >> 16) % most
    };
    for _ in 0..90 {
        match next(8) {
            0 => desk.clock = next(100) as f32 / 100.,
            1 => desk.dock = next(40) as f32 / 2.,
            2 => desk.raised = !desk.raised,
            3 => desk.faded = [0., 0., 2., 6.][next(4) as usize],
            4 => desk.many = next(9) as usize,
            5 => desk.other = (next(180) as f32, next(200) as f32),
            6 => {}
            _ => desk.window = (desk.window.0 + next(9) as f32 - 4., desk.window.1 + 1.5),
        }
        steps.push(desk);
    }
    steps
}

#[test]
fn a_frame_over_an_earlier_one_has_the_pixels_of_a_whole_one() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    for direct in [true, false] {
        let mut whole = Bench::new(&context, direct);
        // Two targets that take turns, as in a swapchain. Each holds the frame before the last.
        let mut kept = [Bench::new(&context, direct), Bench::new(&context, direct)];
        for (index, desk) in walk().into_iter().enumerate() {
            let scene = scene(desk);
            let expected = whole.draw(&scene, false);
            let got = kept[index % 2].draw(&scene, true);
            let wrong: Vec<_> = (0..256 * 256)
                .filter(|at| expected[at * 4..at * 4 + 4] != got[at * 4..at * 4 + 4])
                .map(|at| (at % 256, at / 256))
                .collect();
            assert!(
                wrong.is_empty(),
                "frame {index} (direct: {direct}) differs at {} pixels, {:?} to {:?}, {} drawn: {desk:?}",
                wrong.len(),
                wrong.first(),
                wrong.last(),
                kept[index % 2].drawn,
            );
        }
    }
}

#[test]
fn a_clock_draws_only_itself() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut bench = Bench::new(&context, true);
    let mut desk = walk()[0];
    // The glass goes into its cache when it comes for the second time.
    for clock in [0.1, 0.2, 0.3, 0.4] {
        desk.clock = clock;
        bench.draw(&scene(desk), true);
    }
    assert!(bench.drawn < 0.01, "{}", bench.drawn);
    bench.draw(&scene(desk), true);
    assert!(bench.drawn < 0.001, "{}", bench.drawn);
}

/// The front window uncovers parts of the lower layer that it used to hide.
fn stack(x: f32, shift: f32, background: impl Into<kgx::Primitive>) -> Scene {
    let mut scene = Scene::default();
    scene.insert_primitive(background);
    let panel = area(20., 24., 196., 170.);
    scene.push_filter(
        panel,
        panel,
        panel.center(),
        full().bounds,
        Filter {
            clip_radii: Corners::all(ScaledPixels(16.)),
            translate: point(ScaledPixels(shift), ScaledPixels(2.5)),
            ..Default::default()
        },
    );
    scene.insert_primitive(glass(panel, 5.));
    scene.insert_primitive(quad(panel, hsla(0.3, 1., 0.7, 0.4), 0.));
    scene.pop_filter();
    scene.insert_primitive(quad(area(28., 44., 172., 132.), hsla(0.5, 1., 0.7, 0.5), 6.));
    scene.insert_primitive(quad(area(x, 34., 136., 154.), hsla(0.2, 1., 0.4, 1.), 8.));
    scene.insert_primitive(glass(area(x - 18., 34., 36., 154.), 6.));
    scene.finish();
    scene
}

fn compare(whole: &mut Bench, kept: &mut Bench, scene: &Scene) {
    let expected = whole.draw(scene, false);
    let got = kept.draw(scene, true);
    let wrong = expected.chunks_exact(4).zip(got.chunks_exact(4)).filter(|(a, b)| a != b).count();
    assert_eq!(wrong, 0, "pixels different from a whole frame");
}

#[test]
fn moving_glass_reuses_the_lower_windows_until_their_pixels_change() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    for direct in [true, false] {
        let mut whole = Bench::new(&context, direct);
        let mut kept = Bench::new(&context, direct);
        let picture =
            |x, shift, hue| stack(x, shift, quad(full().bounds, hsla(hue, 1., 0.4, 1.), 0.));
        for x in [28., 110., 40., 100., 24., 112.] {
            compare(&mut whole, &mut kept, &picture(x, 3., 0.1));
        }
        let hits = kept.renderer.resources().prefix.hits;
        assert!(hits >= 3);
        compare(&mut whole, &mut kept, &picture(112., 13., 0.1));
        compare(&mut whole, &mut kept, &picture(42., 13., 0.9));
        assert_eq!(kept.renderer.resources().prefix.hits, hits);
    }
}

#[test]
fn time_in_a_shader_below_glass_invalidates_the_snapshot() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut whole = Bench::new(&context, true);
    let mut kept = Bench::new(&context, true);
    let shader = kgx::Shader::new(kgx::ShaderSource::new(
        "animated_background",
        "fn shade(input: ShaderInput) -> vec4<f32> { return vec4<f32>(input.time, 0.2, 0.5, 1.0); }",
    )).expect("background shader");
    for (i, time) in [0., 0., 0., 0., 0.4, 1.].into_iter().enumerate() {
        let background = kgx::ShaderQuad {
            order: 0,
            shader: shader.id(),
            opacity: 1.,
            time,
            bounds: full().bounds,
            content_mask: full(),
            corner_radii: Corners::default(),
            scale_factor: 1.,
            corner_smoothing: 0.,
            flags: 0,
            backdrop_blur_radius: 0.,
            params: [0.; kgx::SHADER_PARAM_COUNT],
            colors: [[0.; 4]; kgx::SHADER_COLOR_COUNT],
        };
        let x = if i % 2 == 0 { 28. } else { 110. };
        compare(&mut whole, &mut kept, &stack(x, 1., background));
    }
    assert_eq!(kept.renderer.resources().prefix.hits, 1);
}

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
#[test]
fn a_live_surface_below_glass_needs_a_stable_version_for_reuse() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut whole = Bench::new(&context, true);
    let mut kept = Bench::new(&context, true);
    let (device, queue) = kept.renderer.gpu_context();
    let texture = super::tests::texture_of(&device, &queue, [255, 0, 0, 255]);
    for (i, version) in [1, 1, 1, 1, 2, 0, 0, 0, 0].into_iter().enumerate() {
        let mut surface = kgx::PaintSurface::new(
            full().bounds,
            full(),
            texture.clone(),
            size(DevicePixels(1), DevicePixels(1)),
        );
        surface.version = std::num::NonZeroU64::new(version);
        if i >= 4 {
            let pixel = [0, (i * 28) as u8, 255, 255];
            let image = texture.downcast_ref::<wgpu::Texture>().expect("a texture");
            queue.write_texture(
                image.as_image_copy(),
                &pixel,
                wgpu::TexelCopyBufferLayout::default(),
                image.size(),
            );
        }
        let x = if i % 2 == 0 { 28. } else { 110. };
        compare(&mut whole, &mut kept, &stack(x, 1., surface));
    }
    assert_eq!(kept.renderer.resources().prefix.hits, 1);
}

#[test]
fn a_partial_mirror_fills_a_fresh_output_even_after_direct_frames() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut whole = Bench::new(&context, false);
    let mut kept = Bench::new(&context, false);
    let side = size(DevicePixels(256), DevicePixels(256));
    let mut expected = vec![0; 256 * 256 * 4];
    let mut got = expected.clone();
    let mut partial = 0;
    let mut direct = 0;
    let positions = [12., 18., 24., 24., 24., 24., 30., 36., 42.];
    for (i, x) in positions.into_iter().enumerate() {
        let mut scene = Scene::default();
        scene.insert_primitive(quad(full().bounds, hsla(0.7, 0.5, 0.6, 1.), 0.));
        scene.insert_primitive(quad(area(0., 0., 40., 40.), hsla(0.1, 0.8, 0.4, 1.), 4.));
        scene.insert_primitive(glass(area(x, 10., 28., 32.), 3.));
        // Make the pane redraw even while stationary, so its blur enters the cache
        // and the next frame can go straight to the output.
        let dot = area(x + 10., 20., 5., 5.);
        scene.insert_primitive(quad(dot, hsla(i as f32 / 10., 1., 0.5, 1.), 1.));
        scene.finish();
        whole.renderer.resources_mut().filter_targets.painted = None;
        whole.renderer.resources_mut().prefix = prefix::Cache::default();
        whole.renderer.render_to_pixels(&scene, side, &mut expected).expect("full frame");
        // Swapchain contents are unspecified, including outside the damage region.
        kept.renderer.resources().queue.write_texture(
            kept.target.as_image_copy(),
            &vec![0xa5; got.len()],
            wgpu::TexelCopyBufferLayout { bytes_per_row: Some(256 * 4), ..Default::default() },
            kept.target.size(),
        );
        kept.renderer.render_to_texture(&scene, &kept.target, side).expect("frame");
        kept.renderer.read_texture_to_pixels(&kept.target, side, &mut got).expect("readback");
        assert!(expected == got, "unexpected pixels at x={x}");
        partial += usize::from(kept.renderer.drawn_share < 0.25);
        direct += usize::from(kept.renderer.resources().filter_targets.painted.is_none());
    }
    assert!(partial >= 3 && direct > 0, "{partial} partial, {direct} direct");
}

#[test]
fn clipped_glass_sees_changes_outside_its_layer() {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut whole = Bench::new(&context, true);
    let mut kept = Bench::new(&context, true);
    let panel = area(60., 62., 130., 115.);
    for hue in [0.1, 0.6, 0.4] {
        let mut scene = Scene::default();
        scene.insert_primitive(quad(full().bounds, hsla(0., 0., 0.1, 1.), 0.));
        scene.insert_primitive(quad(area(42., 70., 16., 80.), hsla(hue, 1., 0.5, 1.), 0.));
        let filter = Filter {
            fade_top: 2.,
            clip_radii: Corners::all(ScaledPixels(8.)),
            ..Default::default()
        };
        scene.push_filter(panel, panel, panel.center(), panel, filter);
        scene.insert_primitive(glass(panel, 6.));
        scene.pop_filter();
        // This foreground must not leak into the next frame's blur margin.
        scene.insert_primitive(quad(area(191., 62., 20., 115.), hsla(0., 1., 0.5, 1.), 0.));
        scene.finish();
        compare(&mut whole, &mut kept, &scene);
    }
}
