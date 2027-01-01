// SPDX-License-Identifier: Apache-2.0

//! Numbers that stand for what a primitive looks like. Two primitives with the same number draw
//! the same pixels. The order of drawing is not part of it.

use kgx::{
    AtlasTile, Background, Bounds, Corners, Edges, Hsla, LayerEffect, PrimitiveBatch, ScaledPixels,
    Scene, TransformationMatrix,
};

use super::atlas::SoftwareAtlasState;
use super::color::decode_background;

/// Mixes words into 64 bits, each of which depends on every word.
#[derive(Clone, Copy)]
pub(crate) struct Fingerprint(u64);

impl Fingerprint {
    pub(crate) fn new(kind: u32) -> Self {
        Self(0x9e37_79b9_7f4a_7c15).word(kind)
    }

    #[inline(always)]
    pub(crate) fn long(self, value: u64) -> Self {
        let product = u128::from(self.0 ^ value) * 0xe703_7ed1_a0b4_28db;
        Self(((product as u64) ^ ((product >> 64) as u64)).wrapping_add(self.0.rotate_left(23)))
    }

    #[inline(always)]
    pub(crate) fn word(self, value: u32) -> Self {
        self.long(u64::from(value))
    }

    #[inline(always)]
    pub(crate) fn number(self, value: f32) -> Self {
        self.word(if value == 0. { 0 } else { value.to_bits() })
    }

    pub(crate) fn value(self) -> u64 {
        self.0
    }

    fn bounds(self, bounds: &Bounds<ScaledPixels>) -> Self {
        self.number(bounds.origin.x.0)
            .number(bounds.origin.y.0)
            .number(bounds.size.width.0)
            .number(bounds.size.height.0)
    }

    fn corners(self, corners: &Corners<ScaledPixels>) -> Self {
        self.number(corners.top_left.0)
            .number(corners.top_right.0)
            .number(corners.bottom_right.0)
            .number(corners.bottom_left.0)
    }

    fn edges(self, edges: &Edges<ScaledPixels>) -> Self {
        self.number(edges.top.0)
            .number(edges.right.0)
            .number(edges.bottom.0)
            .number(edges.left.0)
    }

    fn color(self, color: Hsla) -> Self {
        self.number(color.h)
            .number(color.s)
            .number(color.l)
            .number(color.a)
    }

    fn background(self, background: Background) -> Self {
        let raw = decode_background(background);
        let mut print = self
            .word(raw.tag)
            .word(raw.color_space as u32)
            .color(raw.solid)
            .number(raw.gradient_angle_or_pattern_height);
        for stop in raw.colors {
            print = print.color(stop.color).number(stop.percentage);
        }
        print
    }

    /// The generation says when other pixels took the place of a tile.
    fn tile(self, tile: &AtlasTile, atlas: &SoftwareAtlasState) -> Self {
        self.word(tile.texture_id.kind as u32)
            .word(tile.texture_id.index)
            .word(tile.tile_id.0)
            .word(tile.bounds.origin.x.0 as u32)
            .word(tile.bounds.origin.y.0 as u32)
            .long(atlas.tile_generation(tile.texture_id, tile.tile_id))
    }

    fn transformation(self, matrix: &TransformationMatrix) -> Self {
        let [[a, b], [c, d]] = matrix.rotation_scale;
        let [x, y] = matrix.translation;
        self.number(a)
            .number(b)
            .number(c)
            .number(d)
            .number(x)
            .number(y)
    }
}

/// What the way of a layer back into the frame looks like.
pub(crate) fn effect_print(effect: &LayerEffect) -> u64 {
    let filter = &effect.filter;
    Fingerprint::new(100)
        .bounds(&effect.source_bounds)
        .bounds(&effect.clip_bounds)
        .bounds(&effect.destination_bounds)
        .bounds(&effect.content_mask)
        .number(effect.transform_origin.x.0)
        .number(effect.transform_origin.y.0)
        .number(filter.blur)
        .corners(&filter.clip_radii)
        .number(filter.clip_smoothing)
        .number(filter.fade_top)
        .number(filter.fade_bottom)
        .number(filter.fade_left)
        .number(filter.fade_right)
        .number(filter.translate.x.0)
        .number(filter.translate.y.0)
        .number(filter.scale_x)
        .number(filter.scale_y)
        .number(filter.rotate_rad)
        .number(filter.skew_x_rad)
        .number(filter.skew_y_rad)
        .value()
}

/// Calls `each` with the bounds, the mask and the fingerprint of every primitive of `batch`.
pub(crate) fn each_print(
    scene: &Scene,
    batch: &PrimitiveBatch,
    atlas: &SoftwareAtlasState,
    mut each: impl FnMut(Bounds<ScaledPixels>, Bounds<ScaledPixels>, u64),
) {
    match batch {
        PrimitiveBatch::Shadows(range) => {
            for shadow in &scene.shadows[range.clone()] {
                let print = Fingerprint::new(1)
                    .number(shadow.blur_radius.0)
                    .bounds(&shadow.bounds)
                    .corners(&shadow.corner_radii)
                    .bounds(&shadow.content_mask.bounds)
                    .color(shadow.color)
                    .bounds(&shadow.element_bounds)
                    .corners(&shadow.element_corner_radii)
                    .word(shadow.inset)
                    .number(shadow.element_corner_smoothing);
                let reach = ScaledPixels((shadow.blur_radius.0.max(0.5) * 3.).ceil());
                each(
                    shadow.bounds.dilate(reach),
                    shadow.content_mask.bounds,
                    print.value(),
                );
            }
        }
        PrimitiveBatch::Backdrops(range) => {
            for backdrop in &scene.backdrops[range.clone()] {
                let print = Fingerprint::new(2)
                    .number(backdrop.corner_smoothing)
                    .number(backdrop.blur)
                    .number(backdrop.tone.saturation)
                    .number(backdrop.tone.brightness)
                    .number(backdrop.tone.contrast)
                    .number(backdrop.tone.noise)
                    .number(backdrop.opacity)
                    .bounds(&backdrop.bounds)
                    .bounds(&backdrop.content_mask.bounds)
                    .corners(&backdrop.corner_radii);
                each(backdrop.bounds, backdrop.content_mask.bounds, print.value());
            }
        }
        PrimitiveBatch::Quads(range) => {
            for quad in &scene.quads[range.clone()] {
                let print = Fingerprint::new(3)
                    .word(quad.border_style as u32)
                    .bounds(&quad.bounds)
                    .bounds(&quad.content_mask.bounds)
                    .background(quad.background)
                    .color(quad.border_color)
                    .corners(&quad.corner_radii)
                    .edges(&quad.border_widths)
                    .number(quad.corner_smoothing);
                each(quad.bounds, quad.content_mask.bounds, print.value());
            }
        }
        PrimitiveBatch::Shaders { range, .. } => {
            for quad in &scene.shaders[range.clone()] {
                let mut print = Fingerprint::new(4)
                    .word(quad.shader.0)
                    .number(quad.opacity)
                    .number(quad.time)
                    .bounds(&quad.bounds)
                    .bounds(&quad.content_mask.bounds)
                    .corners(&quad.corner_radii)
                    .number(quad.scale_factor)
                    .number(quad.corner_smoothing)
                    .word(quad.flags)
                    .number(quad.backdrop_blur_radius);
                for value in quad.params.iter().chain(quad.colors.iter().flatten()) {
                    print = print.number(*value);
                }
                each(quad.bounds, quad.content_mask.bounds, print.value());
            }
        }
        PrimitiveBatch::Paths(range) => {
            for path in &scene.paths[range.clone()] {
                let mut print = Fingerprint::new(5)
                    .bounds(&path.bounds)
                    .bounds(&path.content_mask.bounds)
                    .background(path.color)
                    .word(path.vertices.len() as u32);
                for vertex in &path.vertices {
                    print = print
                        .number(vertex.xy_position.x.0)
                        .number(vertex.xy_position.y.0)
                        .number(vertex.st_position.x)
                        .number(vertex.st_position.y);
                }
                each(path.bounds, path.content_mask.bounds, print.value());
            }
        }
        PrimitiveBatch::Underlines(range) => {
            for underline in &scene.underlines[range.clone()] {
                let print = Fingerprint::new(6)
                    .bounds(&underline.bounds)
                    .bounds(&underline.content_mask.bounds)
                    .color(underline.color)
                    .number(underline.thickness.0)
                    .word(u32::from(underline.wavy != false.into()));
                each(
                    underline.bounds,
                    underline.content_mask.bounds,
                    print.value(),
                );
            }
        }
        PrimitiveBatch::MonochromeSprites { range, .. } => {
            for sprite in &scene.monochrome_sprites[range.clone()] {
                let print = Fingerprint::new(7)
                    .bounds(&sprite.bounds)
                    .bounds(&sprite.content_mask.bounds)
                    .color(sprite.color)
                    .tile(&sprite.tile, atlas)
                    .transformation(&sprite.transformation);
                each(
                    transformed(sprite.bounds, &sprite.transformation),
                    sprite.content_mask.bounds,
                    print.value(),
                );
            }
        }
        PrimitiveBatch::SubpixelSprites { range, .. } => {
            for sprite in &scene.subpixel_sprites[range.clone()] {
                let print = Fingerprint::new(8)
                    .bounds(&sprite.bounds)
                    .bounds(&sprite.content_mask.bounds)
                    .color(sprite.color)
                    .tile(&sprite.tile, atlas)
                    .transformation(&sprite.transformation);
                each(
                    transformed(sprite.bounds, &sprite.transformation),
                    sprite.content_mask.bounds,
                    print.value(),
                );
            }
        }
        PrimitiveBatch::PolychromeSprites { range, .. } => {
            for sprite in &scene.polychrome_sprites[range.clone()] {
                let print = Fingerprint::new(9)
                    .bounds(&sprite.bounds)
                    .bounds(&sprite.content_mask.bounds)
                    .corners(&sprite.corner_radii)
                    .number(sprite.opacity)
                    .tile(&sprite.tile, atlas)
                    .word(u32::from(sprite.grayscale != false.into()))
                    .word(u32::from(sprite.nearest_neighbor != false.into()));
                each(sprite.bounds, sprite.content_mask.bounds, print.value());
            }
        }
        // They are not drawn.
        PrimitiveBatch::Surfaces(_) => {}
    }
}

/// The smallest upright rectangle around `bounds` after `matrix`.
fn transformed(
    bounds: Bounds<ScaledPixels>,
    matrix: &TransformationMatrix,
) -> Bounds<ScaledPixels> {
    if *matrix == TransformationMatrix::unit() {
        return bounds;
    }
    let (x0, y0, x1, y1) = super::sprites::transformed_bounds(
        bounds.origin.x.0,
        bounds.origin.y.0,
        bounds.size.width.0,
        bounds.size.height.0,
        *matrix,
    );
    Bounds::from_corners(
        kgx::point(ScaledPixels(x0), ScaledPixels(y0)),
        kgx::point(ScaledPixels(x1), ScaledPixels(y1)),
    )
}
