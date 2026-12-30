// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a picture becomes that is drawn at another size than its own.

use super::damage_tests::Bench;
use super::*;
use kgx::{
    AtlasKey, ContentMask, Corners, ImageId, PlatformAtlas, PolychromeSprite, RenderImageParams,
};
use std::borrow::Cow;

/// Draws a picture of `side` texels a side over `drawn` pixels, and reads the red of a line.
fn line(side: i32, drawn: f32, row: usize, texel: impl Fn(i32, i32) -> [u8; 4]) -> Vec<u8> {
    let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
    let mut bench = Bench::new(&context, true);
    let key = AtlasKey::Image(RenderImageParams { image_id: ImageId(1), frame_index: 0 });
    let bytes: Vec<u8> = (0..side * side).flat_map(|at| texel(at % side, at / side)).collect();
    let tile = bench
        .renderer
        .atlas
        .get_or_insert_with(&key, &mut || {
            Ok(Some((size(DevicePixels(side), DevicePixels(side)), Cow::Borrowed(&bytes[..]))))
        })
        .expect("room in the atlas")
        .expect("a tile");
    let area = |side: f32| {
        Bounds::new(Default::default(), size(ScaledPixels(side), ScaledPixels(side)))
    };
    let mut scene = Scene::default();
    scene.insert_primitive(PolychromeSprite {
        order: 0,
        nearest_neighbor: false.into(),
        grayscale: false.into(),
        opacity: 1.,
        bounds: area(drawn),
        content_mask: ContentMask { bounds: area(256.) },
        corner_radii: Corners::default(),
        tile,
    });
    scene.finish();
    let pixels = bench.draw(&scene, false);
    (0..drawn as usize).map(|x| pixels[(row * 256 + x) * 4]).collect()
}

#[test]
fn fine_lines_become_an_even_grey_and_not_a_pattern() {
    // One white line in eight. A single linear sample sees either all of it or nothing.
    let reds = line(256, 32., 9, |x, _| if x % 8 == 0 { [255; 4] } else { [0, 0, 0, 255] });
    assert!(reds.iter().all(|red| (30..=34).contains(red)), "{reds:?}");
}

#[test]
fn a_picture_of_its_own_size_keeps_every_pixel() {
    let reds = line(64, 64., 9, |x, _| if x % 2 == 0 { [255; 4] } else { [0, 0, 0, 255] });
    let wanted: Vec<u8> = (0..64).map(|x| if x % 2 == 0 { 255 } else { 0 }).collect();
    assert_eq!(reds, wanted);
}
