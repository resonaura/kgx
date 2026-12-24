// SPDX-License-Identifier: Apache-2.0

//! A frame that was drawn in parts is the frame that is drawn whole, to the last bit.

#[path = "../benches/scenes.rs"]
mod scenes;

use kgx::{
    Backdrop, Bounds, ContentMask, Corners, DevicePixels, Filter, Quad, ScaledPixels, Scene,
    Shadow, hsla, point, size,
};
use kgx_soft::{DirtyRect, SoftwareRenderer};
use scenes::{CASES, Screen};

fn renderer(width: i32, height: i32) -> SoftwareRenderer {
    let mut renderer = SoftwareRenderer::new();
    renderer.resize(size(DevicePixels(width), DevicePixels(height)));
    renderer
}

fn area(damage: &[DirtyRect]) -> u32 {
    damage.iter().map(|part| part.width * part.height).sum()
}

/// Draws `scene` in parts and whole, and compares.
fn check(
    parts: &mut SoftwareRenderer,
    whole: &mut SoftwareRenderer,
    scene: &Scene,
    what: &str,
) -> u32 {
    let before = parts.framebuffer_bgra().to_vec();
    let damage = parts.draw_changes(scene);
    whole.draw_scene(scene);
    let width = parts.width() as usize;
    let pixels = |frame: &[u8], index: usize| -> [u8; 4] {
        [
            frame[index * 4],
            frame[index * 4 + 1],
            frame[index * 4 + 2],
            frame[index * 4 + 3],
        ]
    };
    for index in 0..width * parts.height() as usize {
        let (x, y) = ((index % width) as u32, (index / width) as u32);
        let drawn = pixels(parts.framebuffer_bgra(), index);
        assert_eq!(
            drawn,
            pixels(whole.framebuffer_bgra(), index),
            "{what} at {x}, {y}"
        );
        let told = damage.iter().any(|part| {
            (part.x..part.x + part.width).contains(&x)
                && (part.y..part.y + part.height).contains(&y)
        });
        assert!(
            told || drawn == pixels(&before, index),
            "{what} changed {x}, {y} in silence"
        );
    }
    area(&damage)
}

#[test]
fn screens_drawn_in_parts_are_the_screens_drawn_whole() {
    let (width, height) = (700, 460);
    for (name, moment) in CASES {
        let mut parts = renderer(width, height);
        let screen = Screen::new(
            parts.sprite_atlas(),
            size(DevicePixels(width), DevicePixels(height)),
            1.,
        );
        // Both draw from one atlas, since tiles belong to the atlas they were made in.
        let mut whole = SoftwareRenderer::with_atlas(parts.software_atlas());
        whole.resize(size(DevicePixels(width), DevicePixels(height)));
        for step in 0..5 {
            check(&mut parts, &mut whole, &screen.at(moment(step)), name);
        }
    }
}

#[test]
fn small_changes_are_small() {
    let (width, height) = (1280, 800);
    let mut parts = renderer(width, height);
    let screen = Screen::new(
        parts.sprite_atlas(),
        size(DevicePixels(width), DevicePixels(height)),
        1.,
    );
    for (name, most) in [("idle", 0), ("caret", 64 * 64), ("hover", 2 * 320 * 224)] {
        let (_, moment) = CASES
            .iter()
            .find(|(case, _)| *case == name)
            .expect("the case");
        for step in 0..3 {
            let damage = parts.draw_changes(&screen.at(moment(step)));
            assert!(step == 0 || area(&damage) <= most, "{name}: {damage:?}");
        }
    }
}

/// Repeatable numbers from zero to one.
struct Dice(u64);

impl Dice {
    fn roll(&mut self) -> f32 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (self.0 >> 40) as f32 / (1u64 << 24) as f32
    }

    fn between(&mut self, low: f32, high: f32) -> f32 {
        low + self.roll() * (high - low)
    }

    fn bounds(&mut self, side: f32) -> Bounds<ScaledPixels> {
        let mut length = || ScaledPixels(self.between(4., side * 0.6));
        let size = size(length(), length());
        let mut place = || ScaledPixels(self.between(-20., side - 10.));
        Bounds {
            origin: point(place(), place()),
            size,
        }
    }
}

/// Quads, shadows and glass in layers that blur, fade, turn and move. `moved` shifts one quad.
fn jumble(seed: u64, moved: f32) -> Scene {
    const SIDE: f32 = 220.;
    let mut dice = Dice(seed);
    let everywhere = Bounds {
        origin: point(ScaledPixels(0.), ScaledPixels(0.)),
        size: size(ScaledPixels(SIDE), ScaledPixels(SIDE)),
    };
    let content_mask = ContentMask { bounds: everywhere };
    let mut scene = Scene::default();
    let mut depth = 0;
    for index in 0..24 {
        let bounds = dice.bounds(SIDE);
        let color = hsla(
            dice.roll(),
            0.7,
            0.5,
            if dice.roll() < 0.5 { 1. } else { 0.5 },
        );
        let corner_radii = Corners::all(ScaledPixels(dice.between(0., 16.)));
        let (kind, amount) = (dice.roll(), dice.roll());
        if kind < 0.12 && depth < 2 {
            let mut filter = Filter::default();
            match (amount * 4.) as u32 {
                0 => filter.blur = 1. + amount * 12.,
                1 => filter.fade_bottom = 20.,
                2 => filter.rotate_rad = 0.3,
                _ => filter.translate = point(ScaledPixels(7.5), ScaledPixels(-4.)),
            }
            scene.push_filter(everywhere, bounds, bounds.center(), everywhere, filter);
            depth += 1;
        } else if kind < 0.22 && depth > 0 {
            scene.pop_filter();
            depth -= 1;
        } else if kind < 0.34 {
            scene.insert_primitive(Backdrop {
                blur: 1. + amount * 14.,
                opacity: 1.,
                bounds,
                content_mask,
                corner_radii,
                ..Default::default()
            });
        } else if kind < 0.5 {
            scene.insert_primitive(Shadow {
                order: 0,
                blur_radius: ScaledPixels(amount * 20.),
                bounds,
                corner_radii,
                content_mask,
                color,
                element_bounds: bounds,
                element_corner_radii: corner_radii,
                inset: 0,
                element_corner_smoothing: 0.,
            });
        } else {
            let mut bounds = bounds;
            if index == seed % 24 || index == 23 {
                bounds.origin.x.0 += moved;
            }
            scene.insert_primitive(Quad {
                bounds,
                content_mask,
                background: color.into(),
                corner_radii,
                ..Default::default()
            });
        }
    }
    for _ in 0..depth {
        scene.pop_filter();
    }
    scene.finish();
    scene
}

#[test]
fn random_layers_and_glass_drawn_in_parts_are_drawn_right() {
    for seed in 0..60 {
        let (mut parts, mut whole) = (renderer(220, 220), renderer(220, 220));
        for step in 0..4 {
            let scene = jumble(seed, step as f32 * 3.5);
            check(
                &mut parts,
                &mut whole,
                &scene,
                &format!("jumble {seed}, step {step}"),
            );
        }
    }
}
