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
