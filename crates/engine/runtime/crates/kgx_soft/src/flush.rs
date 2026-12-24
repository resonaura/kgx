// SPDX-License-Identifier: Apache-2.0

//! Batches without glass, drawn by all threads at once.

use std::sync::Arc;

use kgx::{
    MonochromeSprite, Path, PolychromeSprite, PrimitiveBatch, Quad, ScaledPixels, Scene, Shadow,
    SubpixelSprite, Underline,
};

use super::atlas::SoftwareAtlasState;
use super::bands::for_each_band;
use super::clip::{Band, ClipRect};
use super::primitives::{
    opaque_area, rasterize_path, rasterize_quad, rasterize_underline,
};
use super::shadow::{Mask, rasterize_shadow};
use super::sprites::{
    rasterize_monochrome_sprite, rasterize_polychrome_sprite, rasterize_subpixel_sprite,
};

/// Low enough that an opaque surface often covers a band whole, and what is under it is skipped.
const BAND_HEIGHT: usize = 32;

pub(super) struct SceneSlices<'a> {
    pub(super) shadows: &'a [Shadow],
    /// The masks of those shadows that have one.
    pub(super) shadow_masks: Vec<Option<Arc<Mask>>>,
    pub(super) quads: &'a [Quad],
    pub(super) paths: &'a [Path<ScaledPixels>],
    pub(super) underlines: &'a [Underline],
    pub(super) monochrome_sprites: &'a [MonochromeSprite],
    pub(super) subpixel_sprites: &'a [SubpixelSprite],
    pub(super) polychrome_sprites: &'a [PolychromeSprite],
}

impl<'a> SceneSlices<'a> {
    pub(super) fn new(scene: &'a Scene, shadow_masks: Vec<Option<Arc<Mask>>>) -> Self {
        Self {
            shadows: &scene.shadows,
            shadow_masks,
            quads: &scene.quads,
            paths: &scene.paths,
            underlines: &scene.underlines,
            monochrome_sprites: &scene.monochrome_sprites,
            subpixel_sprites: &scene.subpixel_sprites,
            polychrome_sprites: &scene.polychrome_sprites,
        }
    }
}

pub(super) fn fill_bgra_words(buf: &mut [u8], bgra: [u8; 4]) {
    let word = u32::from_ne_bytes(bgra);
    // SAFETY: `buf` is BGRA8 (length multiple of 4); `align_to_mut` safely handles any alignment.
    let (prefix, middle, suffix) = unsafe { buf.align_to_mut::<u32>() };
    if prefix.is_empty() && suffix.is_empty() {
        middle.fill(word);
    } else {
        for px in buf.chunks_exact_mut(4) {
            px.copy_from_slice(&bgra);
        }
    }
}

/// Fills `clip` of a frame with one color.
pub(super) fn clear(target: &mut [u8], stride: usize, clip: ClipRect, color: [u8; 4]) {
    for_each_band(target, stride, clip, 64, |mut band| {
        for y in band.clip.y0..band.clip.y1 {
            fill_bgra_words(
                &mut band.row(y)[clip.x0 as usize * 4..clip.x1 as usize * 4],
                color,
            );
        }
    });
}

pub(super) fn flush_pending(
    target: &mut [u8],
    stride: usize,
    clip: ClipRect,
    slices: &SceneSlices<'_>,
    pending: &mut Vec<&PrimitiveBatch>,
    atlas: &SoftwareAtlasState,
) {
    if !pending.is_empty() {
        for_each_band(target, stride, clip, BAND_HEIGHT, |band| {
            render_band(band, slices, pending, atlas);
        });
        pending.clear();
    }
}

/// The last quad that hides everything drawn before it in `clip`, as its batch and its index.
fn cover(scene: &SceneSlices<'_>, batches: &[&PrimitiveBatch], clip: ClipRect) -> (usize, usize) {
    for (index, batch) in batches.iter().enumerate().rev() {
        let PrimitiveBatch::Quads(range) = batch else {
            continue;
        };
        for quad in range.clone().rev() {
            if opaque_area(&scene.quads[quad]).is_some_and(|area| area.contains(clip)) {
                return (index, quad);
            }
        }
    }
    (0, 0)
}

fn render_band(
    mut band: Band<'_>,
    scene: &SceneSlices<'_>,
    batches: &[&PrimitiveBatch],
    atlas: &SoftwareAtlasState,
) {
    let (first, quad) = cover(scene, batches, band.clip);
    for (index, batch) in batches.iter().enumerate().skip(first) {
        match batch {
            PrimitiveBatch::Shadows(range) => {
                for index in range.clone() {
                    let mask = scene.shadow_masks[index].as_deref();
                    rasterize_shadow(&scene.shadows[index], mask, &mut band);
                }
            }
            PrimitiveBatch::Quads(range) => {
                let start = if index == first {
                    range.start.max(quad)
                } else {
                    range.start
                };
                for quad in &scene.quads[start..range.end] {
                    rasterize_quad(quad, &mut band);
                }
            }
            PrimitiveBatch::Paths(range) => {
                for path in &scene.paths[range.clone()] {
                    rasterize_path(path, &mut band);
                }
            }
            PrimitiveBatch::Underlines(range) => {
                for underline in &scene.underlines[range.clone()] {
                    rasterize_underline(underline, &mut band);
                }
            }
            PrimitiveBatch::MonochromeSprites { texture_id, range } => {
                if let Some(page) = atlas.page(*texture_id) {
                    for sprite in &scene.monochrome_sprites[range.clone()] {
                        rasterize_monochrome_sprite(sprite, page, &mut band);
                    }
                }
            }
            PrimitiveBatch::SubpixelSprites { texture_id, range } => {
                if let Some(page) = atlas.page(*texture_id) {
                    for sprite in &scene.subpixel_sprites[range.clone()] {
                        rasterize_subpixel_sprite(sprite, page, &mut band);
                    }
                }
            }
            PrimitiveBatch::PolychromeSprites { texture_id, range } => {
                if let Some(page) = atlas.page(*texture_id) {
                    for sprite in &scene.polychrome_sprites[range.clone()] {
                        rasterize_polychrome_sprite(sprite, page, &mut band);
                    }
                }
            }
            PrimitiveBatch::Backdrops(_)
            | PrimitiveBatch::Shaders { .. }
            | PrimitiveBatch::Surfaces(_) => {}
        }
    }
}
