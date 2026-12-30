// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Conservative, bit-exact opaque occlusion culling and scissor-splitting for root-level draws.
//!
//! Higher-Z opaque quads and opaque client surfaces hide pixels underneath them as long as no
//! uncached backdrop or backdrop-sampling shader between the two orders reads those pixels.
//! Rounded corners and anti-aliased edges are inset conservatively so output pixels remain
//! bit-for-bit identical while eliminating overdraw across stacked windows and wallpapers.

use super::{BackdropBlurCache, BackdropCacheKey, layers};
use kgx::{Bounds, Corners, DrawOrder, PrimitiveBatch, ScaledPixels, Scene};

/// Minimum clipped area (in physical pixels squared) before splitting a sprite or quad.
const MIN_SPLIT_AREA: f32 = 128.0 * 128.0;
/// Minimum side length (in physical pixels) for a primitive to act as an occluder.
const MIN_OCCLUDER_SIDE: f32 = 32.0;
/// Maximum number of disjoint visible scissor strips before falling back to a single full draw.
const MAX_VISIBLE_STRIPS: usize = 8;

/// Axis-aligned rectangle `[left, top, right, bottom]` in physical pixel coordinates.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct RectF {
    pub(super) l: f32,
    pub(super) t: f32,
    pub(super) r: f32,
    pub(super) b: f32,
}

impl RectF {
    pub(super) const NOWHERE: Self = Self { l: 0.0, t: 0.0, r: 0.0, b: 0.0 };

    #[inline]
    pub(super) fn union(self, other: Self) -> Self {
        Self {
            l: self.l.min(other.l),
            t: self.t.min(other.t),
            r: self.r.max(other.r),
            b: self.b.max(other.b),
        }
    }

    /// The whole pixels that it touches.
    #[inline]
    pub(super) fn outwards(self) -> Self {
        Self { l: self.l.floor(), t: self.t.floor(), r: self.r.ceil(), b: self.b.ceil() }
    }

    #[inline]
    pub(super) fn from_bounds(bounds: Bounds<ScaledPixels>) -> Option<Self> {
        let l = bounds.origin.x.0;
        let t = bounds.origin.y.0;
        let r = l + bounds.size.width.0;
        let b = t + bounds.size.height.0;
        (r > l && b > t).then_some(Self { l, t, r, b })
    }

    #[inline]
    pub(super) fn intersect(self, other: Self) -> Option<Self> {
        let l = self.l.max(other.l);
        let t = self.t.max(other.t);
        let r = self.r.min(other.r);
        let b = self.b.min(other.b);
        (r > l && b > t).then_some(Self { l, t, r, b })
    }

    #[inline]
    pub(super) fn intersects(self, other: Self) -> bool {
        self.l < other.r && self.r > other.l && self.t < other.b && self.b > other.t
    }

    #[inline]
    pub(super) fn area(self) -> f32 {
        (self.r - self.l).max(0.0) * (self.b - self.t).max(0.0)
    }

    #[inline]
    fn inset(self, dx: f32, dy: f32) -> Option<Self> {
        let l = self.l + dx;
        let t = self.t + dy;
        let r = self.r - dx;
        let b = self.b - dy;
        (r > l && b > t).then_some(Self { l, t, r, b })
    }

    #[inline]
    pub(super) fn to_scissor(self, frame_size: (u32, u32)) -> Option<[u32; 4]> {
        let max_w = frame_size.0 as f32;
        let max_h = frame_size.1 as f32;
        let l = self.l.floor().clamp(0.0, max_w) as u32;
        let t = self.t.floor().clamp(0.0, max_h) as u32;
        let r = self.r.ceil().clamp(0.0, max_w) as u32;
        let b = self.b.ceil().clamp(0.0, max_h) as u32;
        (r > l && b > t).then_some([l, t, r - l, b - t])
    }
}

#[derive(Clone, Copy, Debug)]
struct OpaqueRect {
    order: DrawOrder,
    rect: RectF,
}

#[derive(Clone, Copy, Debug)]
struct LiveCapture {
    order: DrawOrder,
    rect: RectF,
}

/// Visibility of a single root-level primitive after subtracting valid higher-Z opaque occluders.
#[derive(Clone, Debug, PartialEq)]
pub(super) enum Visibility {
    /// Completely hidden behind higher-Z opaque geometry (and not read by any live backdrop).
    Culled,
    /// Unoccluded or too fragmented; draw normally with a single scissor/pass draw.
    Full,
    /// Partially occluded; draw using these disjoint physical-pixel scissor rectangles.
    Strips(Vec<[u32; 4]>),
}

/// Precomputed per-frame occlusion map over root-level scene primitives.
#[derive(Default)]
pub(super) struct OcclusionMap {
    occluders: Vec<OpaqueRect>,
    live_captures: Vec<LiveCapture>,
    culled_root_layers: Vec<bool>,
    frame_size: (u32, u32),
    /// The part of the frame that is drawn, when the target holds the rest of it already.
    damage: Option<RectF>,
}

/// Projects `clip` through an enclosing `LayerEffect` chain into screen-space bounds so an
/// uncached backdrop inside a transformed/blurred layer only protects its actual screen region.
pub(super) fn projected_layer_capture_rect(
    scene: &Scene,
    chain: &[usize],
    clip: Option<Bounds<ScaledPixels>>,
    frame_rect: RectF,
) -> RectF {
    let Some(mut region) = clip else {
        return frame_rect;
    };
    for &idx in chain.iter().rev() {
        let layer = scene.effects[idx];
        if layer.filter.blurs() {
            region = region.dilate(kgx::BlurPasses::for_sigma(layer.filter.blur).source_margin());
        }
        if layer.filter.transforms() {
            let view = scene.layer_views(&[idx])[0];
            region = view.apply_bounds(region).dilate(ScaledPixels(1.0));
        }
        region = region.intersect(&layer.content_mask);
    }
    RectF::from_bounds(region)
        .and_then(|r| r.intersect(frame_rect))
        .unwrap_or(RectF::NOWHERE)
}

impl OcclusionMap {
    pub(super) fn build(
        scene: &Scene,
        batches: &[layers::Batch],
        backdrop_keys: &[Option<BackdropCacheKey>],
        backdrop_cache: &mut BackdropBlurCache,
        frame_size: (u32, u32),
        filtered: bool,
        damage: Option<RectF>,
    ) -> Self {
        let mut map = Self {
            occluders: Vec::new(),
            live_captures: Vec::new(),
            culled_root_layers: Vec::new(),
            frame_size,
            damage,
        };
        // What glass draws on, and what it has to see for that.
        let mut looks: Vec<(RectF, RectF)> = Vec::new();
        let frame_rect = RectF {
            l: 0.0,
            t: 0.0,
            r: frame_size.0 as f32,
            b: frame_size.1 as f32,
        };
        let mut backdrop_cursor = 0usize;

        for batch in batches {
            let root = batch.chain.is_empty();
            match &batch.primitive {
                PrimitiveBatch::Backdrops(range) if filtered && !range.is_empty() => {
                    let key = backdrop_keys.get(backdrop_cursor).copied().flatten();
                    backdrop_cursor += 1;
                    if !key.is_some_and(|k| backdrop_cache.contains(&k)) {
                        let backdrops = &scene.backdrops[range.clone()];
                        let sigma = backdrops.iter().fold(0.0_f32, |m, b| m.max(b.blur));
                        let margin = kgx::BlurPasses::for_sigma(sigma).source_margin();
                        let clip = backdrops
                            .iter()
                            .map(|b| b.bounds)
                            .reduce(|a, b| a.union(&b))
                            .map(|c| c.dilate(margin));
                        let rect = if root {
                            clip.and_then(RectF::from_bounds).unwrap_or(frame_rect)
                        } else {
                            projected_layer_capture_rect(scene, &batch.chain, clip, frame_rect)
                        };
                        if rect.area() > 0.0 {
                            let order = batch
                                .chain
                                .first()
                                .map_or(backdrops[0].order, |&idx| scene.effects[idx].start);
                            map.live_captures.push(LiveCapture { order, rect });
                            looks.push((drawn_on(scene, batch, frame_rect), rect));
                        }
                    }
                }
                PrimitiveBatch::Shaders { shader, range } if filtered && !range.is_empty() => {
                    let shaders = &scene.shaders[range.clone()];
                    let samples = (shaders[0].flags & kgx::SHADER_FLAG_SAMPLES_BACKDROP) != 0
                        || kgx::shader_program(*shader).is_some_and(|p| p.samples_backdrop);
                    if samples {
                        let key = backdrop_keys.get(backdrop_cursor).copied().flatten();
                        backdrop_cursor += 1;
                        if !key.is_some_and(|k| backdrop_cache.contains(&k)) {
                            let (_, source_clip) = backdrop_cache.shader_bounds(*shader, shaders);
                            let rect = if root {
                                source_clip.and_then(RectF::from_bounds).unwrap_or(frame_rect)
                            } else {
                                projected_layer_capture_rect(
                                    scene,
                                    &batch.chain,
                                    source_clip,
                                    frame_rect,
                                )
                            };
                            if rect.area() > 0.0 {
                                let order = batch
                                    .chain
                                    .first()
                                    .map_or(shaders[0].order, |&idx| scene.effects[idx].start);
                                map.live_captures.push(LiveCapture { order, rect });
                                looks.push((drawn_on(scene, batch, frame_rect), rect));
                            }
                        }
                    }
                }
                PrimitiveBatch::Quads(range) if root => {
                    for q in &scene.quads[range.clone()] {
                        if !q.background.is_opaque() {
                            continue;
                        }
                        let Some(clipped) = RectF::from_bounds(q.bounds.intersect(&q.content_mask.bounds)) else {
                            continue;
                        };
                        if (clipped.r - clipped.l) < MIN_OCCLUDER_SIDE || (clipped.b - clipped.t) < MIN_OCCLUDER_SIDE {
                            continue;
                        }
                        let border_pad = if q.border_color.a < 0.9999 || q.border_style != kgx::BorderStyle::Solid {
                            q.border_widths.top.0.max(q.border_widths.right.0).max(q.border_widths.bottom.0).max(q.border_widths.left.0)
                        } else {
                            0.0
                        };
                        push_rounded_opaque_strips(
                            &mut map.occluders, q.order, q.bounds, clipped, q.corner_radii, q.corner_smoothing, border_pad,
                        );
                    }
                }
                #[cfg(any(target_os = "linux", target_os = "freebsd"))]
                PrimitiveBatch::Surfaces(range) if root => {
                    for s in &scene.surfaces[range.clone()] {
                        if s.opacity < 0.9999 {
                            continue;
                        }
                        let Some(clipped) = RectF::from_bounds(s.bounds.intersect(&s.content_mask.bounds)) else {
                            continue;
                        };
                        if s.alpha == kgx::SurfaceAlpha::Opaque {
                            if (clipped.r - clipped.l) >= MIN_OCCLUDER_SIDE
                                && (clipped.b - clipped.t) >= MIN_OCCLUDER_SIDE
                            {
                                push_rounded_opaque_strips(
                                    &mut map.occluders, s.order, s.corner_bounds, clipped,
                                    s.corner_radii, s.corner_smoothing, 0.0,
                                );
                            }
                        } else if let Some(rects) = &s.opaque_rects {
                            for rect in rects.iter() {
                                if let Some(sub) = RectF::from_bounds(*rect).and_then(|r| r.intersect(clipped))
                                    && (sub.r - sub.l) >= MIN_OCCLUDER_SIDE
                                    && (sub.b - sub.t) >= MIN_OCCLUDER_SIDE
                                {
                                    push_rounded_opaque_strips(
                                        &mut map.occluders, s.order, s.corner_bounds, sub,
                                        s.corner_radii, s.corner_smoothing, 0.0,
                                    );
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
        }
        map.damage = damage.map(|damage| seen_by_glass(damage, looks));
        if map.has_occluders() && !scene.effects.is_empty() {
            map.culled_root_layers = scene
                .effects
                .iter()
                .map(|effect| {
                    effect.parent.is_none()
                        && map.is_culled(
                            effect.end,
                            effect.destination_scissor_bounds(effect.destination_clip()),
                        )
                })
                .collect();
        }
        map
    }

    #[inline]
    pub(super) fn has_occluders(&self) -> bool {
        !self.occluders.is_empty() || self.damage.is_some()
    }

    /// The part of the target that this frame may draw on.
    #[inline]
    pub(super) fn drawn_part(&self) -> [u32; 4] {
        let all = [0, 0, self.frame_size.0, self.frame_size.1];
        self.damage.map_or(all, |rect| rect.to_scissor(self.frame_size).unwrap_or([0; 4]))
    }

    /// Whether the target has the right pixels in all of `bounds` already.
    #[inline]
    pub(super) fn is_kept(&self, bounds: Bounds<ScaledPixels>) -> bool {
        self.damage.is_some_and(|damage| {
            RectF::from_bounds(bounds).is_none_or(|rect| !rect.intersects(damage))
        })
    }

    #[inline]
    pub(super) fn is_root_layer_culled(&self, index: usize) -> bool {
        self.culled_root_layers.get(index).copied().unwrap_or(false)
    }

    /// Computes exact visible scissor strips for a root-level primitive of `bounds` at `order`.
    pub(super) fn visibility(&self, order: DrawOrder, bounds: Bounds<ScaledPixels>) -> Visibility {
        let Some(target) = RectF::from_bounds(bounds) else {
            return Visibility::Culled;
        };
        // The scissor of the pass cuts what is only partly in the damage.
        let target = match self.damage {
            None => target,
            Some(damage) => match target.intersect(damage) {
                None => return Visibility::Culled,
                Some(rect) => rect,
            },
        };
        if self.occluders.is_empty() {
            return Visibility::Full;
        }
        let mut remaining = vec![target];
        let mut changed = false;

        // Walk front-to-back so larger/top-most occluders carve away buried geometry first
        // without smaller buried occluders unnecessarily fragmenting remaining strips.
        for occ in self.occluders.iter().rev() {
            if occ.order <= order || !occ.rect.intersects(target) {
                continue;
            }
            let Some((cutters, cutter_len)) =
                self.subtract_live_captures(order, occ.order, occ.rect)
            else {
                continue;
            };
            for &cutter in &cutters[..cutter_len] {
                if !cutter.intersects(target) {
                    continue;
                }
                let mut next = Vec::with_capacity(remaining.len() + 3);
                for piece in &remaining {
                    if !piece.intersects(cutter) {
                        next.push(*piece);
                        continue;
                    }
                    changed = true;
                    let mut parts = [*piece; 4];
                    let n = subtract_rect(*piece, cutter, &mut parts);
                    if next.len() + n > MAX_VISIBLE_STRIPS {
                        return Visibility::Full;
                    }
                    next.extend_from_slice(&parts[..n]);
                }
                remaining = next;
                if remaining.is_empty() {
                    return Visibility::Culled;
                }
            }
        }
        if !changed {
            return Visibility::Full;
        }
        let strips: Vec<_> = remaining
            .into_iter()
            .filter_map(|rect| rect.to_scissor(self.frame_size))
            .collect();
        if strips.is_empty() {
            Visibility::Culled
        } else {
            Visibility::Strips(strips)
        }
    }

    fn subtract_live_captures(
        &self,
        prim_order: DrawOrder,
        occ_order: DrawOrder,
        rect: RectF,
    ) -> Option<([RectF; MAX_VISIBLE_STRIPS], usize)> {
        let mut active = [rect; MAX_VISIBLE_STRIPS];
        let mut len = 1usize;
        for cap in &self.live_captures {
            // Neighbours that do not touch share an order, and glass is drawn before the quads of
            // its own. It still sees what such a quad covers later.
            if cap.order < prim_order || cap.order > occ_order {
                continue;
            }
            let mut next = [rect; MAX_VISIBLE_STRIPS];
            let mut next_len = 0usize;
            for &piece in &active[..len] {
                if !piece.intersects(cap.rect) {
                    if next_len >= MAX_VISIBLE_STRIPS {
                        return None;
                    }
                    next[next_len] = piece;
                    next_len += 1;
                    continue;
                }
                let mut parts = [piece; 4];
                let n = subtract_rect(piece, cap.rect, &mut parts);
                if next_len + n > MAX_VISIBLE_STRIPS {
                    return None;
                }
                next[next_len..next_len + n].copy_from_slice(&parts[..n]);
                next_len += n;
            }
            active = next;
            len = next_len;
            if len == 0 {
                return None;
            }
        }
        Some((active, len))
    }

    /// True when a root-level primitive is 100% covered by valid higher-Z opaque occluders.
    pub(super) fn is_culled(&self, order: DrawOrder, bounds: Bounds<ScaledPixels>) -> bool {
        matches!(self.visibility(order, bounds), Visibility::Culled)
    }

    /// Returns whether splitting a sprite/quad of `bounds` is worth scissor-splitting.
    #[inline]
    pub(super) fn should_split(&self, bounds: Bounds<ScaledPixels>) -> bool {
        self.has_occluders()
            && RectF::from_bounds(bounds).is_some_and(|r| r.area() >= MIN_SPLIT_AREA)
    }
}

/// The part of the frame that a batch with glass draws on, with all of the layer that it is in.
fn drawn_on(scene: &Scene, batch: &layers::Batch, frame: RectF) -> RectF {
    let bounds = match batch.chain.first() {
        Some(&root) => {
            let layer = scene.effects[root];
            Some(layer.destination_scissor_bounds(layer.destination_clip()))
        }
        None => super::damage::glass_bounds(scene, &batch.primitive),
    };
    bounds.and_then(RectF::from_bounds).unwrap_or(frame)
}

/// `damage` with everything that the glass in it looks at. The target has the finished old frame
/// there, so what is below the glass has to be drawn anew first.
fn seen_by_glass(mut damage: RectF, mut looks: Vec<(RectF, RectF)>) -> RectF {
    loop {
        let before = looks.len();
        looks.retain(|&(drawn, seen)| {
            let apart = !drawn.intersects(damage);
            if !apart {
                damage = damage.union(seen.outwards());
            }
            apart
        });
        if looks.len() == before {
            return damage;
        }
    }
}

/// Pushes up to 2 conservative axis-aligned opaque interior rectangles for a rounded box
/// (excluding corner arcs/squircles and a 1px AA margin), intersected with `clipped`.
fn push_rounded_opaque_strips(
    out: &mut Vec<OpaqueRect>, order: DrawOrder, corner_box: Bounds<ScaledPixels>,
    clipped: RectF, radii: Corners<ScaledPixels>, smoothing: f32, extra_pad: f32,
) {
    let Some(box_rect) = RectF::from_bounds(corner_box) else { return };
    let r = radii.top_left.0.max(radii.top_right.0).max(radii.bottom_right.0).max(radii.bottom_left.0).max(0.0);
    let reach = if r > 0.0 { (r * (1.0 + 0.6 * smoothing.clamp(0.0, 1.0))).ceil() } else { 0.0 };
    let edge_pad = 1.0 + extra_pad.ceil();
    let mut push_if_large = |dx: f32, dy: f32| {
        if let Some(inner) = box_rect.inset(dx, dy).and_then(|r| r.intersect(clipped))
            && (inner.r - inner.l) >= MIN_OCCLUDER_SIDE
            && (inner.b - inner.t) >= MIN_OCCLUDER_SIDE
        {
            out.push(OpaqueRect { order, rect: inner });
        }
    };
    if reach <= 0.5 {
        push_if_large(edge_pad, edge_pad);
    } else {
        push_if_large(edge_pad, reach + edge_pad);
        push_if_large(reach + edge_pad, edge_pad);
    }
}

/// Computes the up-to-4 disjoint sub-rectangles of `a` lying outside `b`.
fn subtract_rect(a: RectF, b: RectF, out: &mut [RectF; 4]) -> usize {
    let ix1 = a.l.max(b.l);
    let iy1 = a.t.max(b.t);
    let ix2 = a.r.min(b.r);
    let iy2 = a.b.min(b.b);
    if ix1 >= ix2 || iy1 >= iy2 {
        out[0] = a;
        return 1;
    }
    let mut n = 0;
    if iy1 > a.t {
        out[n] = RectF { l: a.l, t: a.t, r: a.r, b: iy1 };
        n += 1;
    }
    if iy2 < a.b {
        out[n] = RectF { l: a.l, t: iy2, r: a.r, b: a.b };
        n += 1;
    }
    if ix1 > a.l {
        out[n] = RectF { l: a.l, t: iy1, r: ix1, b: iy2 };
        n += 1;
    }
    if ix2 < a.r {
        out[n] = RectF { l: ix2, t: iy1, r: a.r, b: iy2 };
        n += 1;
    }
    n
}
