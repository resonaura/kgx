// SPDX-License-Identifier: Apache-2.0

use super::*;
use crate::{Bounds, ContentMask, Empty, ScaledPixels, Shadow, TestAppContext, point, rgb, size};

const MS: Duration = Duration::from_millis(1);

fn governor(level: RenderQuality) -> QualityGovernor {
    QualityGovernor {
        level,
        pinned: None,
        held: None,
        on_cpu: true,
        watched: 0,
        slow: 0,
        fast: 0,
        patience: PATIENCE,
    }
}

fn area(x: f32, y: f32, width: f32, height: f32) -> Bounds<ScaledPixels> {
    Bounds {
        origin: point(ScaledPixels(x), ScaledPixels(y)),
        size: size(ScaledPixels(width), ScaledPixels(height)),
    }
}

/// A window with a surface, a shadow and frosted glass.
fn scene() -> Scene {
    let everywhere = area(0., 0., 100., 100.);
    let content_mask = ContentMask { bounds: everywhere };
    let mut scene = Scene::default();
    scene.insert_primitive(Quad {
        bounds: everywhere,
        content_mask,
        background: rgb(0x336699).into(),
        ..Quad::default()
    });
    scene.insert_primitive(Shadow {
        order: 0,
        blur_radius: ScaledPixels(40.),
        bounds: area(20., 20., 60., 60.),
        corner_radii: Default::default(),
        content_mask,
        color: rgb(0x000000).into(),
        element_bounds: area(20., 20., 60., 60.),
        element_corner_radii: Default::default(),
        inset: 0,
        element_corner_smoothing: 0.,
    });
    scene.insert_primitive(Backdrop {
        blur: 20.,
        opacity: 1.,
        bounds: area(20., 20., 60., 60.),
        content_mask,
        ..Backdrop::default()
    });
    scene.finish();
    scene
}

#[test]
fn a_bigger_window_or_a_slower_machine_gets_a_lower_level() {
    let full_hd = 1920 * 1080;
    assert_eq!(affordable(full_hd, 1e10), RenderQuality::Full);
    assert_eq!(affordable(full_hd, 1.5e9), RenderQuality::Balanced);
    assert_eq!(affordable(full_hd, 6e8), RenderQuality::Light);
    assert_eq!(affordable(full_hd, 1e7), RenderQuality::Basic);
    assert_eq!(affordable(640 * 480, 6e8), RenderQuality::Full);
}

#[test]
fn slow_frames_lower_the_level_until_nothing_is_left() {
    let mut governor = governor(RenderQuality::Full);
    for expected in [
        RenderQuality::Balanced,
        RenderQuality::Light,
        RenderQuality::Basic,
    ] {
        for _ in 1..SLOW_FRAMES {
            assert!(!governor.record(50 * MS));
        }
        assert!(governor.record(50 * MS));
        assert_eq!(governor.level(), expected);
    }
    for _ in 0..100 {
        assert!(!governor.record(50 * MS));
    }
}

#[test]
fn single_slow_frames_change_nothing() {
    let mut governor = governor(RenderQuality::Full);
    for index in 0..600 {
        assert!(!governor.record(if index % 4 == 0 { 80 * MS } else { 12 * MS }));
    }
}

#[test]
fn a_level_that_failed_is_tried_again_later_and_later() {
    let mut governor = governor(RenderQuality::Balanced);
    let mut waits = Vec::new();
    for _ in 0..2 {
        while !governor.record(50 * MS) {}
        assert_eq!(governor.level(), RenderQuality::Light);
        waits.push((1..).find(|_| governor.record(MS)));
        assert_eq!(governor.level(), RenderQuality::Balanced);
    }
    assert!(waits[1] > waits[0]);
}

#[test]
fn a_pinned_level_stays_and_a_gpu_is_not_judged() {
    let mut pinned = governor(RenderQuality::Full);
    assert!(pinned.pin(Some(RenderQuality::Light)));
    for _ in 0..100 {
        assert!(!pinned.record(50 * MS));
    }
    assert_eq!(pinned.level(), RenderQuality::Light);
    assert!(pinned.pin(None));

    let mut gpu = governor(RenderQuality::Full);
    gpu.on_cpu = false;
    for _ in 0..100 {
        assert!(!gpu.record(50 * MS));
    }
}

#[test]
fn full_leaves_the_scene_alone_and_balanced_keeps_frosted_glass() {
    for quality in [RenderQuality::Full, RenderQuality::Balanced] {
        let mut scene = scene();
        scene.simplify(quality);
        assert_eq!(scene.backdrops.len(), 1);
        assert_eq!(scene.quads.len(), 1);
        assert_eq!(scene.shadows[0].blur_radius, ScaledPixels(40.));
    }
}

#[test]
fn light_makes_glass_solid_in_the_color_under_it() {
    let mut scene = scene();
    scene.simplify(RenderQuality::Light);
    assert!(scene.backdrops.is_empty());
    let color = scene.quads[1]
        .background
        .as_solid()
        .expect("a solid surface");
    let under = scene.quads[0].background.as_solid().expect("the window");
    assert_eq!((color.h, color.s, color.l), (under.h, under.s, under.l));
    assert!(color.a > 0.9);
    assert_eq!(scene.shadows[0].blur_radius, ScaledPixels(NARROW_SHADOW));
}

#[test]
fn basic_has_no_shadows() {
    let mut scene = scene();
    scene.simplify(RenderQuality::Basic);
    assert!(scene.shadows.is_empty());
    assert!(scene.backdrops.is_empty());
}

#[test]
fn glass_without_a_surface_keeps_a_narrow_blur() {
    let mut scene = scene();
    scene.quads.clear();
    scene.simplify(RenderQuality::Light);
    assert_eq!(scene.backdrops[0].blur, NARROW_SHADOW);
}

/// CI draws the pictures of tests with software drivers, as fast as its machine happens to be.
#[crate::test]
fn a_window_of_a_test_draws_everything_on_a_slow_cpu(cx: &mut TestAppContext) {
    cx.test_platform.draws_on_cpu.set(true);
    let (_, cx) = cx.add_window_view(|_, _| Empty);
    cx.update(|window, _| {
        assert!(window.quality.on_cpu());
        for _ in 0..100 {
            assert!(!window.quality.record(500 * MS));
        }
        assert_eq!(window.render_quality(), RenderQuality::Full);

        window.set_render_quality(Some(RenderQuality::Light));
        assert_eq!(window.render_quality(), RenderQuality::Light);
        window.set_render_quality(None);
        assert_eq!(window.render_quality(), RenderQuality::Full);
    });
}
