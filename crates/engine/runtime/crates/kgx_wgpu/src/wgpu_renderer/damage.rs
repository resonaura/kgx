// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What of a target has to be drawn again, when it still holds an earlier frame.
//!
//! A frame is a list of things that are painted over one another. Two frames differ only where
//! one of them has a thing that the other one lacks, or has in another place of the list, and
//! where glass looks at such a place. All else in the target is right already, to the bit.

use super::layers::Batch;
use super::occlusion::RectF;
use super::{AtlasTextureId, BackdropBlurCache};
use collections::{FxHashMap, FxHasher};
use kgx::{
    BlurPasses, Bounds, LayerEffect, PrimitiveBatch, ScaledPixels, Scene, TileId,
    TransformationMatrix, point,
};
use std::hash::{Hash, Hasher};

/// One thing in a frame: a name for how it looks, and where it is on the screen.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Thing {
    name: u64,
    place: RectF,
}

/// The things that a target holds.
#[derive(Debug)]
pub(crate) struct Painted {
    frame_size: (u32, u32),
    atlas_epoch: u64,
    things: Vec<Thing>,
}

/// Glass at a place in the list, and the part of the screen that it looks at.
struct Reader {
    index: usize,
    looks_at: RectF,
}

pub(super) struct Frame {
    painted: Painted,
    readers: Vec<Reader>,
}

/// The part of the screen that a batch of backdrops, or of shaders that read them, draws on.
pub(super) fn glass_bounds(scene: &Scene, batch: &PrimitiveBatch) -> Option<Bounds<ScaledPixels>> {
    let union = |a: Bounds<ScaledPixels>, b: Bounds<ScaledPixels>| a.union(&b);
    match batch {
        PrimitiveBatch::Backdrops(range) => {
            scene.backdrops[range.clone()].iter().map(|b| b.bounds).reduce(union)
        }
        PrimitiveBatch::Shaders { range, .. } => {
            scene.shaders[range.clone()].iter().map(|s| s.bounds).reduce(union)
        }
        _ => None,
    }
}

/// The bytes of an instance, as the GPU gets them.
fn hash_instance<T: Copy>(hash: &mut FxHasher, instance: &T) {
    // SAFETY: instances are `repr(C)` without padding, and are uploaded by the same view of them.
    let bytes = unsafe {
        std::slice::from_raw_parts(std::ptr::from_ref(instance).cast::<u8>(), size_of::<T>())
    };
    hash.write(bytes);
}

fn hash_floats(hash: &mut FxHasher, values: &[f32]) {
    for value in values {
        hash.write_u32(value.to_bits());
    }
}

fn hash_bounds(hash: &mut FxHasher, b: Bounds<ScaledPixels>) {
    hash_floats(hash, &[b.origin.x.0, b.origin.y.0, b.size.width.0, b.size.height.0]);
}

fn hash_layer(hash: &mut FxHasher, layer: &LayerEffect) {
    for bounds in [
        layer.source_bounds,
        layer.clip_bounds,
        layer.destination_bounds,
        layer.content_mask,
    ] {
        hash_bounds(hash, bounds);
    }
    let f = layer.filter;
    let radii = f.clip_radii;
    hash_floats(
        hash,
        &[
            layer.transform_origin.x.0,
            layer.transform_origin.y.0,
            f.blur,
            f.fade_top,
            f.fade_bottom,
            f.fade_left,
            f.fade_right,
            f.scale_x,
            f.scale_y,
            f.rotate_rad,
            f.skew_x_rad,
            f.skew_y_rad,
            f.translate.x.0,
            f.translate.y.0,
            radii.top_left.0,
            radii.top_right.0,
            radii.bottom_right.0,
            radii.bottom_left.0,
            f.clip_smoothing,
        ],
    );
}

/// The box around `bounds` after `by`, which turns the corners as the vertex shader does.
fn turned(bounds: Bounds<ScaledPixels>, by: TransformationMatrix) -> Bounds<ScaledPixels> {
    if by == TransformationMatrix::unit() {
        return bounds;
    }
    let [[a, b], [c, d]] = by.rotation_scale;
    let corner = |x: ScaledPixels, y: ScaledPixels| {
        let at = |row: [f32; 2], shift: f32| ScaledPixels(row[0] * x.0 + row[1] * y.0 + shift);
        let place = point(at([a, b], by.translation[0]), at([c, d], by.translation[1]));
        Bounds::new(place, Default::default())
    };
    corner(bounds.left(), bounds.top())
        .union(&corner(bounds.right(), bounds.top()))
        .union(&corner(bounds.left(), bounds.bottom()))
        .union(&corner(bounds.right(), bounds.bottom()))
}

struct Builder<'a> {
    scene: &'a Scene,
    frame: RectF,
    things: Vec<Thing>,
    readers: Vec<Reader>,
}

/// The layer's content mask clips its output. The backdrop samples the frame through
/// the entire blur margin, including pixels outside that mask (see `backdrop_source`).
pub(super) fn projected_layer_capture_rect(
    scene: &Scene,
    chain: &[usize],
    clip: Option<Bounds<ScaledPixels>>,
    frame_rect: RectF,
) -> RectF {
    clip.map_or(frame_rect, |region| projected_rect(scene, chain, region, frame_rect, false))
}

fn projected_rect(
    scene: &Scene,
    chain: &[usize],
    mut region: Bounds<ScaledPixels>,
    frame_rect: RectF,
    clip_output: bool,
) -> RectF {
    for &idx in chain.iter().rev() {
        let layer = scene.effects[idx];
        if layer.filter.blurs() {
            region = region.dilate(BlurPasses::for_sigma(layer.filter.blur).source_margin());
        }
        if layer.filter.transforms() {
            let view = scene.layer_views(&[idx])[0];
            region = view.apply_bounds(region).dilate(ScaledPixels(1.0));
        }
        if clip_output {
            region = region.intersect(&layer.content_mask);
        }
    }
    RectF::from_bounds(region)
        .and_then(|r| r.intersect(frame_rect))
        .unwrap_or(RectF::NOWHERE)
}

impl Builder<'_> {
    /// Where a thing inside of `chain` is on the screen, with a pixel for its soft edge.
    fn place(&self, chain: &[usize], bounds: Bounds<ScaledPixels>) -> RectF {
        projected_rect(self.scene, chain, bounds.dilate(ScaledPixels(1.0)), self.frame, true)
    }

    fn add(&mut self, chain: &[usize], bounds: Bounds<ScaledPixels>, hash: FxHasher) {
        let place = self.place(chain, bounds);
        self.things.push(Thing { name: hash.finish(), place });
    }
}

impl Frame {
    pub(super) fn new(
        scene: &Scene,
        batches: &[Batch],
        cache: &mut BackdropBlurCache,
        frame_size: (u32, u32),
        atlas_epoch: u64,
        generation: impl Fn(AtlasTextureId, TileId) -> u64,
        mut signatures: Option<&mut super::prefix::Signatures>,
    ) -> Self {
        let mut b = Builder {
            scene,
            frame: RectF { l: 0.0, t: 0.0, r: frame_size.0 as f32, b: frame_size.1 as f32 },
            things: Vec::new(),
            readers: Vec::new(),
        };
        let mut start = 0;
        for (at, Batch { primitive, chain }) in batches.iter().enumerate() {
            if let Some(index) = signatures.as_deref_mut() {
                index.boundary(
                    scene, batches, at, b.readers.len(),
                    b.things[start..].iter().map(|thing| thing.name),
                );
                start = b.things.len();
            }
            let mut layers = FxHasher::default();
            for &index in chain {
                hash_layer(&mut layers, &scene.effects[index]);
            }
            let begin = |kind: u8| {
                let mut hash = layers.clone();
                hash.write_u8(kind);
                hash
            };
            if super::backdrop_plan::batch_uses_backdrop_slot(scene, primitive) {
                b.glass(primitive, chain, cache, begin(0));
                continue;
            }
            match primitive {
                // Glass is a reader, and comes here only as an empty batch.
                PrimitiveBatch::Backdrops(_) => {}
                PrimitiveBatch::Quads(range) => {
                    for quad in &scene.quads[range.clone()] {
                        let mut hash = begin(1);
                        hash_instance(&mut hash, &kgx::Quad { order: 0, ..*quad });
                        b.add(chain, quad.bounds.intersect(&quad.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::Shadows(range) => {
                    for shadow in &scene.shadows[range.clone()] {
                        let mut hash = begin(2);
                        hash_instance(&mut hash, &kgx::Shadow { order: 0, ..*shadow });
                        let reach = shadow
                            .bounds
                            .dilate(shadow.blur_radius * 3.0)
                            .union(&shadow.element_bounds);
                        b.add(chain, reach.intersect(&shadow.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::Underlines(range) => {
                    for line in &scene.underlines[range.clone()] {
                        let mut hash = begin(3);
                        hash_instance(&mut hash, &kgx::Underline { order: 0, ..*line });
                        b.add(chain, line.bounds.intersect(&line.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::MonochromeSprites { range, .. } => {
                    for sprite in &scene.monochrome_sprites[range.clone()] {
                        let mut hash = begin(4);
                        hash_instance(&mut hash, &kgx::MonochromeSprite { order: 0, ..*sprite });
                        hash.write_u64(generation(sprite.tile.texture_id, sprite.tile.tile_id));
                        let bounds = turned(sprite.bounds, sprite.transformation);
                        b.add(chain, bounds.intersect(&sprite.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::SubpixelSprites { range, .. } => {
                    for sprite in &scene.subpixel_sprites[range.clone()] {
                        let mut hash = begin(5);
                        hash_instance(&mut hash, &kgx::SubpixelSprite { order: 0, ..*sprite });
                        hash.write_u64(generation(sprite.tile.texture_id, sprite.tile.tile_id));
                        let bounds = turned(sprite.bounds, sprite.transformation);
                        b.add(chain, bounds.intersect(&sprite.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::PolychromeSprites { range, .. } => {
                    for sprite in &scene.polychrome_sprites[range.clone()] {
                        let mut hash = begin(6);
                        hash_instance(&mut hash, &kgx::PolychromeSprite { order: 0, ..*sprite });
                        hash.write_u64(generation(sprite.tile.texture_id, sprite.tile.tile_id));
                        b.add(chain, sprite.bounds.intersect(&sprite.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::Shaders { range, .. } => {
                    for shader in &scene.shaders[range.clone()] {
                        let mut hash = begin(7);
                        hash_instance(&mut hash, &kgx::ShaderQuad { order: 0, ..*shader });
                        b.add(chain, shader.bounds.intersect(&shader.content_mask.bounds), hash);
                    }
                }
                PrimitiveBatch::Paths(range) => {
                    for path in &scene.paths[range.clone()] {
                        let mut hash = begin(8);
                        let bounds = path.clipped_bounds();
                        hash_bounds(&mut hash, bounds);
                        hash_instance(&mut hash, &path.color);
                        for vertex in &path.vertices {
                            let (at, st) = (vertex.xy_position, vertex.st_position);
                            hash_floats(&mut hash, &[at.x.0, at.y.0, st.x, st.y]);
                        }
                        b.add(chain, bounds, hash);
                    }
                }
                PrimitiveBatch::Surfaces(range) => {
                    for (index, surface) in scene.surfaces[range.clone()].iter().enumerate() {
                        let mut hash = begin(9);
                        hash_surface(&mut hash, surface, range.start + index);
                        b.add(chain, surface.bounds.intersect(&surface.content_mask.bounds), hash);
                    }
                }
            }
        }
        Self {
            painted: Painted { frame_size, atlas_epoch, things: b.things },
            readers: b.readers,
        }
    }

    /// The part to draw again over `old`. `None` when all of it has to be drawn.
    pub(super) fn since(&self, old: Option<&Painted>) -> Option<RectF> {
        let new = &self.painted;
        let old = old.filter(|old| {
            old.frame_size == new.frame_size && old.atlas_epoch == new.atlas_epoch
        })?;
        let changes = changes(&old.things, &new.things);
        let mut changes = changes;
        for reader in &self.readers {
            let sees = |(at, place): &(usize, RectF)| {
                *at <= reader.index && place.intersects(reader.looks_at)
            };
            if changes.iter().any(sees) {
                changes.push((reader.index, new.things[reader.index].place));
            }
        }
        let all = changes.into_iter().map(|(_, place)| place).filter(|p| p.area() > 0.0);
        // Nothing changed: a pixel keeps the rest of the frame as it is.
        let none = RectF { l: 0.0, t: 0.0, r: 1.0, b: 1.0 };
        Some(all.reduce(RectF::union).unwrap_or(none).outwards())
    }

    pub(super) fn into_painted(self) -> Painted {
        self.painted
    }
}

impl Builder<'_> {
    fn glass(
        &mut self,
        batch: &PrimitiveBatch,
        chain: &[usize],
        cache: &mut BackdropBlurCache,
        mut hash: FxHasher,
    ) {
        let scene = self.scene;
        let source = match batch {
            PrimitiveBatch::Backdrops(range) => {
                let backdrops = &scene.backdrops[range.clone()];
                for backdrop in backdrops {
                    hash_instance(&mut hash, &kgx::Backdrop { order: 0, ..*backdrop });
                }
                let sigma = backdrops.iter().fold(0.0_f32, |widest, b| widest.max(b.blur));
                glass_bounds(scene, batch)
                    .map(|bounds| bounds.dilate(BlurPasses::for_sigma(sigma).source_margin()))
            }
            PrimitiveBatch::Shaders { shader, range } => {
                let shaders = &scene.shaders[range.clone()];
                for shader in shaders {
                    hash_instance(&mut hash, &kgx::ShaderQuad { order: 0, ..*shader });
                }
                cache.shader_bounds(*shader, shaders).1
            }
            _ => None,
        };
        let looks_at = projected_layer_capture_rect(scene, chain, source, self.frame);
        self.readers.push(Reader { index: self.things.len(), looks_at });
        self.add(chain, glass_bounds(scene, batch).unwrap_or_default(), hash);
    }
}

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
fn hash_surface(hash: &mut FxHasher, surface: &kgx::PaintSurface, _: usize) {
    use std::sync::atomic::{AtomicU64, Ordering};
    static UNNAMED: AtomicU64 = AtomicU64::new(0);
    hash_bounds(hash, surface.bounds);
    hash_bounds(hash, surface.content_mask.bounds);
    hash_bounds(hash, surface.corner_bounds);
    let radii = surface.corner_radii;
    hash_floats(
        hash,
        &[
            radii.top_left.0,
            radii.top_right.0,
            radii.bottom_right.0,
            radii.bottom_left.0,
            surface.corner_smoothing,
            surface.opacity,
        ],
    );
    (surface.alpha as u32).hash(hash);
    (std::sync::Arc::as_ptr(&surface.texture).cast::<()>() as usize).hash(hash);
    match surface.version {
        Some(version) => version.hash(hash),
        // Nobody says what is in it, so it may be another picture each time.
        None => (UNNAMED.fetch_add(1, Ordering::Relaxed), true).hash(hash),
    }
}

/// Other systems do not draw surfaces with this renderer.
#[cfg(not(any(target_os = "linux", target_os = "freebsd")))]
fn hash_surface(hash: &mut FxHasher, surface: &kgx::PaintSurface, index: usize) {
    hash_bounds(hash, surface.bounds);
    index.hash(hash);
}

/// The places where two lists differ, each with the index in `new` that it comes before.
/// The things that are left out are in the same order in both.
fn changes(old: &[Thing], new: &[Thing]) -> Vec<(usize, RectF)> {
    let same = |(a, b): &(&Thing, &Thing)| a == b;
    let head = old.iter().zip(new).take_while(same).count();
    let tail = old[head..].iter().rev().zip(new[head..].iter().rev()).take_while(same).count();
    let (old_end, new_end) = (old.len() - tail, new.len() - tail);
    let mut places: FxHashMap<u64, Vec<usize>> = FxHashMap::default();
    for (index, thing) in old[..old_end].iter().enumerate().skip(head).rev() {
        places.entry(thing.name).or_default().push(index);
    }
    let mut changes = Vec::new();
    let mut next = head;
    for (index, thing) in new[..new_end].iter().enumerate().skip(head) {
        let mut found = None;
        if let Some(candidates) = places.get_mut(&thing.name) {
            while let Some(at) = candidates.pop() {
                if at >= next && old[at] == *thing {
                    found = Some(at);
                    break;
                }
            }
        }
        match found {
            Some(at) => {
                changes.extend(old[next..at].iter().map(|gone| (index, gone.place)));
                next = at + 1;
            }
            None => changes.push((index, thing.place)),
        }
    }
    changes.extend(old[next..old_end].iter().map(|gone| (new_end, gone.place)));
    changes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thing(name: u64, l: f32) -> Thing {
        Thing { name, place: RectF { l, t: 0.0, r: l + 10.0, b: 10.0 } }
    }

    fn frame(things: Vec<Thing>, readers: Vec<Reader>) -> Frame {
        Frame { painted: Painted { frame_size: (100, 100), atlas_epoch: 0, things }, readers }
    }

    #[test]
    fn only_what_came_went_or_moved_in_the_order_is_drawn() {
        let [a, b, c, d] = [thing(1, 0.0), thing(2, 20.0), thing(3, 40.0), thing(4, 60.0)];
        assert_eq!(changes(&[a, b, c], &[a, b, c]), vec![]);
        assert_eq!(changes(&[a, b, c], &[a, d, c]), vec![(1, d.place), (2, b.place)]);
        assert_eq!(changes(&[a, b], &[a, b, c]), vec![(2, c.place)]);
        assert_eq!(changes(&[a, b, c], &[b, c, a]), vec![(0, a.place), (2, a.place)]);
        assert_eq!(changes(&[a, a, b], &[a, b]), vec![(1, a.place)]);
    }

    #[test]
    fn glass_is_drawn_when_something_below_it_changes_and_not_when_something_above_does() {
        let [low, glass, high] = [thing(1, 0.0), thing(2, 0.0), thing(3, 5.0)];
        let wide = thing(2, 0.0).place.union(thing(0, 50.0).place);
        let glass = Thing { place: wide, ..glass };
        let looks_at = glass.place;
        let of = |low: Thing, high: Thing| {
            frame(vec![low, glass, high], vec![Reader { index: 1, looks_at }])
        };
        let old = of(low, high).into_painted();
        let below = of(thing(9, 0.0), high).since(Some(&old));
        assert_eq!(below, Some(wide));
        let above = of(low, thing(9, 5.0)).since(Some(&old));
        assert_eq!(above, Some(high.place));
        assert_eq!(of(low, high).since(None), None);
        assert_eq!(of(low, high).since(Some(&old)).map(RectF::area), Some(1.0));
    }
}
