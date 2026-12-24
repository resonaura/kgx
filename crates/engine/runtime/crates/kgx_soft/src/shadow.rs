// SPDX-License-Identifier: Apache-2.0

//! Shadows. How strong one is at each pixel takes roots and powers to say, and screens repeat
//! the same shadow in many places, so the strengths of a repeated shadow are kept as a mask.

use std::sync::Arc;

use collections::{FxHashMap, FxHashSet};
use kgx::{Bounds, ScaledPixels, Shadow};

use super::bands::for_each_band;
use super::clip::{Band, ClipRect};
use super::color::{blend_bgra_u8, div255_round, hsla_to_rgba, u8_from_norm};
use super::sdf::{
    QuadCornerShapes, fast_erf, rounded_rect_interior_span, rounded_rect_sdf_prepared,
};

/// Larger shadows are few, and drawn from their formula.
const MAX_MASK: usize = 512 * 1024;
/// How many bytes of masks are kept.
const MAX_MASKS: usize = 4 * 1024 * 1024;

/// The shape of a shadow around a whole pixel, the same wherever the shadow is.
struct Shape {
    outer: Middle,
    /// The element the shadow belongs to. It is cut out of the shadow, or is where an inset one
    /// shows.
    element: Option<Middle>,
    /// Both are the same rectangle.
    same: bool,
    inset: bool,
    per_sigma: f32,
    cutoff: f32,
    /// The pixels the shadow can reach, from the whole pixel on.
    reach: ClipRect,
}

/// A rounded rectangle by its middle.
struct Middle {
    x: f32,
    y: f32,
    half_width: f32,
    half_height: f32,
    corners: QuadCornerShapes,
}

impl Middle {
    fn distance(&self, x: f32, y: f32) -> f32 {
        rounded_rect_sdf_prepared(
            x - self.x,
            y - self.y,
            self.half_width,
            self.half_height,
            &self.corners,
        )
    }
}

/// The whole pixel a shadow is placed by.
fn anchor(shadow: &Shadow) -> (i32, i32) {
    let origin = shadow.bounds.origin;
    (origin.x.0.floor() as i32, origin.y.0.floor() as i32)
}

impl Shape {
    fn of(shadow: &Shadow) -> Self {
        let (x, y) = anchor(shadow);
        let middle = |bounds: &Bounds<ScaledPixels>, radii| {
            let half_width = bounds.size.width.0 * 0.5;
            let half_height = bounds.size.height.0 * 0.5;
            Middle {
                x: bounds.origin.x.0 - x as f32 + half_width,
                y: bounds.origin.y.0 - y as f32 + half_height,
                half_width,
                half_height,
                corners: QuadCornerShapes::new(
                    radii,
                    shadow.element_corner_smoothing,
                    half_width,
                    half_height,
                ),
            }
        };
        let sigma = shadow.blur_radius.0.max(0.5);
        let margin = (sigma * 3.0).ceil();
        let outer = middle(&shadow.bounds, shadow.corner_radii);
        let has_element =
            shadow.element_bounds.size.width.0 > 0.0 && shadow.element_bounds.size.height.0 > 0.0;
        Self {
            reach: ClipRect {
                x0: (outer.x - outer.half_width - margin).floor() as i32,
                y0: (outer.y - outer.half_height - margin).floor() as i32,
                x1: (outer.x + outer.half_width + margin).ceil() as i32,
                y1: (outer.y + outer.half_height + margin).ceil() as i32,
            },
            outer,
            element: has_element
                .then(|| middle(&shadow.element_bounds, shadow.element_corner_radii)),
            same: shadow.bounds == shadow.element_bounds
                && shadow.corner_radii == shadow.element_corner_radii,
            inset: shadow.inset != 0,
            per_sigma: 1.0 / (std::f32::consts::SQRT_2 * sigma),
            cutoff: sigma * 3.2,
        }
    }

    /// The pixels of a row between `x0` and `x1` that the element hides.
    fn hidden(&self, y: i32, x0: i32, x1: i32) -> (i32, i32) {
        match &self.element {
            Some(element) if !self.inset => rounded_rect_interior_span(
                y as f32 + 0.5,
                element.x,
                element.y,
                element.half_width,
                element.half_height,
                element.corners.max_extent,
                0.501,
                x0,
                x1,
            ),
            _ => (x1, x1),
        }
    }

    /// How strong the shadow is at a pixel.
    fn strength(&self, x: i32, y: i32) -> u8 {
        let (x, y) = (x as f32 + 0.5, y as f32 + 0.5);
        let distance = self.outer.distance(x, y);
        if !self.inset && distance > self.cutoff {
            return 0;
        }
        let mut alpha = 0.5 * (1.0 - fast_erf(distance * self.per_sigma));
        if self.inset {
            alpha = 1.0 - alpha;
        }
        if let Some(element) = &self.element {
            let edge = match self.same {
                true => distance,
                false => element.distance(x, y),
            };
            let shown = if self.inset { 0.5 - edge } else { 0.5 + edge };
            alpha *= shown.clamp(0.0, 1.0);
        }
        if alpha > 0.002 {
            u8_from_norm(alpha)
        } else {
            0
        }
    }
}

/// The strengths of a shadow in its reach.
pub(crate) struct Mask {
    strengths: Vec<u8>,
    width: usize,
}

impl Mask {
    fn of(shape: &Shape) -> Self {
        let reach = shape.reach;
        let width = (reach.x1 - reach.x0) as usize;
        let mut strengths = vec![0; reach.area()];
        let all = ClipRect::frame(width as u32, (reach.y1 - reach.y0) as u32);
        for_each_band(&mut strengths, width, all, 16, |mut band| {
            for y in band.clip.y0..band.clip.y1 {
                let (from, to) = shape.hidden(y + reach.y0, reach.x0, reach.x1);
                let row = band.row(y);
                for x in (reach.x0..from).chain(to..reach.x1) {
                    row[(x - reach.x0) as usize] = shape.strength(x, y + reach.y0);
                }
            }
        });
        Self { strengths, width }
    }
}

/// What a mask depends on.
type Key = [u32; 19];

fn key(shadow: &Shadow) -> Key {
    let (x, y) = anchor(shadow);
    let bounds = |bounds: &Bounds<ScaledPixels>| {
        [
            bounds.origin.x.0 - x as f32,
            bounds.origin.y.0 - y as f32,
            bounds.size.width.0,
            bounds.size.height.0,
        ]
    };
    let [a, b, c, d] = bounds(&shadow.bounds);
    let [e, f, g, h] = bounds(&shadow.element_bounds);
    let (outer, element) = (&shadow.corner_radii, &shadow.element_corner_radii);
    [
        a,
        b,
        c,
        d,
        e,
        f,
        g,
        h,
        outer.top_left.0,
        outer.top_right.0,
        outer.bottom_right.0,
        outer.bottom_left.0,
        element.top_left.0,
        element.top_right.0,
        element.bottom_right.0,
        element.bottom_left.0,
        shadow.element_corner_smoothing,
        shadow.blur_radius.0,
        shadow.inset as f32,
    ]
    .map(f32::to_bits)
}

/// The masks of shadows that came more than once.
#[derive(Default)]
pub(crate) struct ShadowMasks {
    masks: FxHashMap<Key, (Arc<Mask>, u64)>,
    /// Shadows of the last drawing that had no mask. One that comes back gets it.
    seen: FxHashSet<Key>,
    bytes: usize,
    turn: u64,
}

impl ShadowMasks {
    /// The masks for `shadows` where they touch `clip`, one for each that has one.
    pub(crate) fn for_shadows(
        &mut self,
        shadows: &[Shadow],
        clip: ClipRect,
    ) -> Vec<Option<Arc<Mask>>> {
        self.turn += 1;
        let before = std::mem::take(&mut self.seen);
        let mut found = vec![None; shadows.len()];
        // A shadow that comes for the second time in this very frame is worth a mask as well, and
        // the first one then gets it too.
        for again in [false, true] {
            for (shadow, found) in shadows.iter().zip(&mut found) {
                if found.is_some() || visible(shadow, clip).is_none() {
                    continue;
                }
                let key = key(shadow);
                if let Some((mask, used)) = self.masks.get_mut(&key) {
                    *used = self.turn;
                    *found = Some(Arc::clone(mask));
                    continue;
                }
                if again {
                    continue;
                }
                if self.seen.insert(key) && !before.contains(&key) {
                    continue;
                }
                let shape = Shape::of(shadow);
                if shape.reach.area() <= MAX_MASK {
                    let mask = Arc::new(Mask::of(&shape));
                    self.keep(key, Arc::clone(&mask));
                    *found = Some(mask);
                }
            }
        }
        found
    }

    fn keep(&mut self, key: Key, mask: Arc<Mask>) {
        self.bytes += mask.strengths.len();
        self.masks.insert(key, (mask, self.turn));
        while self.bytes > MAX_MASKS {
            let oldest = self.masks.iter().min_by_key(|(_, (_, used))| *used);
            let Some(oldest) = oldest.map(|(key, _)| *key) else {
                break;
            };
            if let Some((mask, _)) = self.masks.remove(&oldest) {
                self.bytes -= mask.strengths.len();
            }
        }
    }

    #[cfg(test)]
    pub(crate) fn len(&self) -> usize {
        self.masks.len()
    }

    pub(crate) fn clear(&mut self) {
        *self = Self::default();
    }
}

/// Where `shadow` can be seen in `clip`.
fn visible(shadow: &Shadow, clip: ClipRect) -> Option<ClipRect> {
    if shadow.color.is_transparent() {
        return None;
    }
    let margin = ScaledPixels((shadow.blur_radius.0.max(0.5) * 3.0).ceil());
    let reach = shadow.bounds.dilate(margin);
    ClipRect::from_bounds(&reach, &shadow.content_mask.bounds, clip)
}

/// Draws a shadow with a gaussian edge, from its mask when it has one.
pub(crate) fn rasterize_shadow(shadow: &Shadow, mask: Option<&Mask>, band: &mut Band<'_>) {
    let Some(clip) = visible(shadow, band.clip) else {
        return;
    };
    let [r, g, b, a] = hsla_to_rgba(shadow.color).map(u8_from_norm);
    if a == 0 {
        return;
    }
    let shape = Shape::of(shadow);
    let (left, top) = anchor(shadow);
    // Rounding can put the edge of the clip a pixel beyond the mask, where there is no shadow.
    let around = ClipRect {
        x0: shape.reach.x0 + left,
        y0: shape.reach.y0 + top,
        x1: shape.reach.x1 + left,
        y1: shape.reach.y1 + top,
    };
    let Some(clip) = clip.intersect(around) else {
        return;
    };
    for y in clip.y0..clip.y1 {
        let (from, to) = shape.hidden(y - top, clip.x0 - left, clip.x1 - left);
        let row = band.row(y);
        for (x0, x1) in [(clip.x0, from + left), (to + left, clip.x1)] {
            if x0 >= x1 {
                continue;
            }
            let pixels = row[x0 as usize * 4..x1 as usize * 4].chunks_exact_mut(4);
            let blend = |pixel: &mut [u8], strength: u8| {
                if strength != 0 {
                    let alpha = div255_round(u32::from(a) * u32::from(strength));
                    blend_bgra_u8(pixel, r, g, b, alpha);
                }
            };
            if let Some(mask) = mask {
                let start = (y - around.y0) as usize * mask.width + (x0 - around.x0) as usize;
                for (pixel, strength) in pixels.zip(&mask.strengths[start..]) {
                    blend(pixel, *strength);
                }
            } else {
                for (pixel, x) in pixels.zip(x0..) {
                    blend(pixel, shape.strength(x - left, y - top));
                }
            }
        }
    }
}
