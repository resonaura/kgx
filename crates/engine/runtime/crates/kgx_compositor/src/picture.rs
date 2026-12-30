// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pixels of one surface, and how they lie on those of the screen.

use std::sync::Arc;

use kgx::{
    Bounds, ContentMask, PaintSurface, Pixels, Point, ScaledPixels, Scene, Size, SurfaceCorners,
    SurfaceTexture, Window, point, px, size,
};
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::Logical;
use smithay::wayland::compositor::{RectangleKind, SurfaceAttributes, SurfaceData, with_states};
use smithay::wayland::fractional_scale::{
    FractionalScaleHandler, FractionalScaleManagerState, with_fractional_scale,
};
use smithay::wayland::viewporter::{ViewportCachedState, ViewporterState, ensure_viewport_valid};
use smithay::{delegate_fractional_scale, delegate_viewporter};

use crate::buffers::Content;
use crate::state::State;

/// What is on a `wl_surface` now.
pub(crate) struct Shown {
    pub(crate) content: Content,
    /// How many pixels of the buffer make one of the surface, before the viewport.
    pub(crate) scale: i32,
    /// How many of its own units the client sees where the others see one.
    pub(crate) density: f64,
    pub(crate) viewport: ViewportCachedState,
    /// Client declared via `wl_surface.set_opaque_region` that the entire surface is opaque.
    pub(crate) opaque_region_full: bool,
    /// Partial surface-local opaque rectangles (in logical pixels) when `opaque_region` covers
    /// part of an alpha-channel surface (e.g. frosted sidebars or CSD client areas).
    pub(crate) opaque_rects: Option<Arc<[Bounds<Pixels>]>>,
}

impl Shown {
    pub(crate) fn effective_alpha(&self) -> kgx::SurfaceAlpha {
        if self.opaque_region_full {
            kgx::SurfaceAlpha::Opaque
        } else {
            self.content.alpha
        }
    }
    /// The whole buffer, in the coordinates its viewport cuts.
    fn whole(&self) -> (f32, f32) {
        let texture = &self.content.texture;
        let scale = self.scale as f32;
        (
            texture.width() as f32 / scale,
            texture.height() as f32 / scale,
        )
    }

    /// In logical pixels.
    pub(crate) fn size(&self) -> (f32, f32) {
        if let Some(size) = self.viewport.dst {
            return (size.w as f32, size.h as f32);
        }
        let (width, height) = self.viewport.src.map_or_else(
            || self.whole(),
            |part| (part.size.w as f32, part.size.h as f32),
        );
        let density = self.density as f32;
        (width / density, height / density)
    }

    /// When the surface begins at a place.
    pub(crate) fn picture(&self, place: smithay::utils::Point<i32, Logical>) -> Picture {
        let corner = point(px(place.x as f32), px(place.y as f32));
        let (width, height) = self.size();
        let area = Bounds::new(corner, size(px(width), px(height)));
        let whole = self.viewport.src.map(|part| {
            let (part_width, part_height) = (part.size.w as f32, part.size.h as f32);
            let (across, down) = (width / part_width, height / part_height);
            let (whole_width, whole_height) = self.whole();
            let before = point(px(part.loc.x as f32 * across), px(part.loc.y as f32 * down));
            let size = size(px(whole_width * across), px(whole_height * down));
            Bounds::new(corner - before, size)
        });
        let mut texture = self.content.texture();
        texture.alpha = self.effective_alpha();
        if self.viewport.src.is_none() && texture.alpha != kgx::SurfaceAlpha::Opaque {
            texture.opaque_rects = self.opaque_rects.clone();
        }
        Picture {
            area,
            whole,
            texture,
        }
    }
}

/// A surface that is ready to be painted.
#[derive(Clone)]
pub(crate) struct Picture {
    /// Where it is seen.
    pub(crate) area: Bounds<Pixels>,
    /// Where all of the buffer would be, when only a part of it is seen.
    whole: Option<Bounds<Pixels>>,
    texture: SurfaceTexture,
}

impl Picture {
    /// Into a window of KGX, as far from its corner as `by` says.
    pub(crate) fn paint(self, by: Point<Pixels>, corners: SurfaceCorners, window: &mut Window) {
        let scale = window.scale_factor();
        let logical = |bounds: Bounds<f32>| bounds.map(|length| px(length / scale));
        let mask = self.whole.map(|_| ContentMask {
            bounds: logical(on_pixels(self.area + by, None, scale)),
        });
        let bounds = on_pixels(
            self.whole.unwrap_or(self.area) + by,
            Some(self.texture.size.map(|length| length.0 as f32)),
            scale,
        );
        window.with_content_mask(mask, |window| {
            window.paint_texture(logical(bounds), self.texture, corners);
        });
    }

    /// Into a picture of the whole desktop.
    pub(crate) fn insert(self, scene: &mut Scene, scale: f32, mask: Bounds<ScaledPixels>) {
        let area = on_pixels(self.area, None, scale).map(ScaledPixels);
        let bounds = on_pixels(
            self.whole.unwrap_or(self.area),
            Some(self.texture.size.map(|length| length.0 as f32)),
            scale,
        );
        let content_mask = ContentMask {
            bounds: self.whole.map_or(mask, |_| mask.intersect(&area)),
        };
        let mut surface = PaintSurface::new(
            bounds.map(ScaledPixels),
            content_mask,
            self.texture.texture,
            self.texture.size,
        );
        surface.alpha = self.texture.alpha;
        surface.version = self.texture.version;
        surface.tile_versions = self.texture.tile_versions;
        surface.opaque_rects = self.texture.opaque_rects.map(|rects| {
            rects
                .iter()
                .map(|rect| on_pixels(*rect + self.area.origin, None, scale).map(ScaledPixels))
                .collect::<Vec<_>>()
                .into()
        });
        scene.insert_primitive(surface);
    }
}

/// Between whole pixels of the screen. A buffer that has as many of them as there is room for,
/// but for the rounding, gets one for each of its own, and stays sharp.
fn on_pixels(bounds: Bounds<Pixels>, buffer: Option<Size<f32>>, scale: f32) -> Bounds<f32> {
    let along = |start: Pixels, length: Pixels, buffer: Option<f32>| {
        let (from, length) = (f32::from(start) * scale, f32::from(length) * scale);
        let first = from.round();
        let exact = buffer.filter(|buffer| (buffer - length).abs() < 1.);
        (first, exact.unwrap_or((from + length).round() - first))
    };
    let (origin, area) = (bounds.origin, bounds.size);
    let (x, width) = along(origin.x, area.width, buffer.map(|buffer| buffer.width));
    let (y, height) = along(origin.y, area.height, buffer.map(|buffer| buffer.height));
    Bounds::new(point(x, y), size(width, height))
}

impl State {
    /// Protocols for screens whose pixels are not a whole number of times smaller than those of
    /// the clients. The globals live as long as the display.
    pub(crate) fn offer_scales(display: &smithay::reexports::wayland_server::DisplayHandle) {
        ViewporterState::new::<Self>(display);
        FractionalScaleManagerState::new::<Self>(display);
    }

    /// Tells a client how large to draw a surface, using the scale of the monitor it lives on.
    pub(crate) fn prefer_scale(&self, surface: &WlSurface) {
        let scale = self.scale_for_surface(surface);
        with_states(surface, |states| {
            with_fractional_scale(states, |wanted| wanted.set_preferred_scale(scale));
        });
    }
}

/// The part of the buffer a client wants to be seen, and how large. One that is outside of the
/// buffer breaks the protocol, and its client gets the error here.
pub(crate) fn take_viewport(shown: &mut Shown, states: &SurfaceData) {
    let (width, height) = shown.whole();
    shown.viewport = *states.cached_state.get::<ViewportCachedState>().current();
    if !ensure_viewport_valid(states, (width as i32, height as i32).into()) {
        shown.viewport = ViewportCachedState::default();
    }
    let (sw, sh) = shown.size();
    let req_w = (sw * shown.density as f32).ceil() as i32;
    let req_h = (sh * shown.density as f32).ceil() as i32;
    let (full, rects) = extract_opaque_region(states, req_w, req_h, shown.density as f32);
    shown.opaque_region_full = full;
    shown.opaque_rects = rects;
}

const MAX_OPAQUE_REGION_RECTS: usize = 8;
const MIN_OPAQUE_REGION_SIDE: i32 = 16;

fn extract_opaque_region(
    states: &SurfaceData,
    width: i32,
    height: i32,
    density: f32,
) -> (bool, Option<Arc<[Bounds<Pixels>]>>) {
    if width <= 0 || height <= 0 {
        return (false, None);
    }
    let mut cached = states.cached_state.get::<SurfaceAttributes>();
    let Some(region) = cached.current().opaque_region.as_ref() else {
        return (false, None);
    };
    resolve_opaque_region_ops(&region.rects, width, height, density)
}

fn resolve_opaque_region_ops(
    ops: &[(RectangleKind, smithay::utils::Rectangle<i32, Logical>)],
    width: i32,
    height: i32,
    density: f32,
) -> (bool, Option<Arc<[Bounds<Pixels>]>>) {
    let mut rects: Vec<[i32; 4]> = Vec::new();
    for (kind, rect) in ops {
        let l = rect.loc.x.clamp(0, width);
        let t = rect.loc.y.clamp(0, height);
        let r = rect.loc.x.saturating_add(rect.size.w).clamp(0, width);
        let b = rect.loc.y.saturating_add(rect.size.h).clamp(0, height);
        if r <= l || b <= t {
            continue;
        }
        match kind {
            RectangleKind::Add => {
                if l == 0 && t == 0 && r == width && b == height {
                    rects.clear();
                    rects.push([0, 0, width, height]);
                } else if rects.len() < 16 {
                    rects.push([l, t, r, b]);
                }
            }
            RectangleKind::Subtract => {
                let mut next = Vec::with_capacity(rects.len());
                for [al, at, ar, ab] in rects.drain(..) {
                    let ix1 = al.max(l);
                    let iy1 = at.max(t);
                    let ix2 = ar.min(r);
                    let iy2 = ab.min(b);
                    if ix1 >= ix2 || iy1 >= iy2 {
                        next.push([al, at, ar, ab]);
                        continue;
                    }
                    let mut push = |piece: [i32; 4]| {
                        if next.len() < 24 {
                            next.push(piece);
                        }
                    };
                    if iy1 > at {
                        push([al, at, ar, iy1]);
                    }
                    if iy2 < ab {
                        push([al, iy2, ar, ab]);
                    }
                    if ix1 > al {
                        push([al, iy1, ix1, iy2]);
                    }
                    if ix2 < ar {
                        push([ix2, iy1, ar, iy2]);
                    }
                }
                rects = next;
            }
        }
    }
    if rects.iter().any(|&r| r == [0, 0, width, height]) {
        return (true, None);
    }
    rects.retain(|&[l, t, r, b]| {
        (r - l) >= MIN_OPAQUE_REGION_SIDE && (b - t) >= MIN_OPAQUE_REGION_SIDE
    });
    if rects.is_empty() {
        return (false, None);
    }
    rects.sort_unstable_by(|a, b| {
        let area_a = i64::from(a[2] - a[0]) * i64::from(a[3] - a[1]);
        let area_b = i64::from(b[2] - b[0]) * i64::from(b[3] - b[1]);
        area_b.cmp(&area_a)
    });
    let mut kept: Vec<[i32; 4]> = Vec::with_capacity(rects.len().min(MAX_OPAQUE_REGION_RECTS));
    for r in rects {
        if kept.iter().any(|k| r[0] >= k[0] && r[1] >= k[1] && r[2] <= k[2] && r[3] <= k[3]) {
            continue;
        }
        kept.push(r);
        if kept.len() >= MAX_OPAQUE_REGION_RECTS {
            break;
        }
    }
    let scale = density.max(0.01);
    let logical: Vec<Bounds<Pixels>> = kept
        .into_iter()
        .map(|[l, t, r, b]| {
            Bounds::new(
                point(px(l as f32 / scale), px(t as f32 / scale)),
                size(px((r - l) as f32 / scale), px((b - t) as f32 / scale)),
            )
        })
        .collect();
    (false, Some(Arc::from(logical)))
}

impl FractionalScaleHandler for State {
    fn new_fractional_scale(&mut self, surface: WlSurface) {
        self.prefer_scale(&surface);
    }
}

delegate_viewporter!(State);
delegate_fractional_scale!(State);

#[cfg(test)]
mod tests {
    use super::*;
    use smithay::utils::Rectangle;

    #[test]
    fn opaque_region_handles_full_csd_inset_and_frosted_sidebar_subtraction() {
        let full_ops = [(RectangleKind::Add, Rectangle::new((0, 0).into(), (800, 600).into()))];
        let (full, partial) = resolve_opaque_region_ops(&full_ops, 800, 600, 1.0);
        assert!(full && partial.is_none());

        // CSD client (e.g. Firefox): inset opaque box inside shadow/rounded border.
        let csd_ops = [(RectangleKind::Add, Rectangle::new((12, 12).into(), (776, 576).into()))];
        let (full, partial) = resolve_opaque_region_ops(&csd_ops, 800, 600, 2.0);
        assert!(!full);
        let rects = partial.expect("partial opaque rects");
        assert_eq!(rects.len(), 1);
        assert_eq!(f32::from(rects[0].origin.x), 6.0);
        assert_eq!(f32::from(rects[0].size.width), 388.0);

        // Frosted sidebar carved out via Subtract: leaves opaque right content pane intact.
        let sidebar_ops = [
            (RectangleKind::Add, Rectangle::new((0, 0).into(), (800, 600).into())),
            (RectangleKind::Subtract, Rectangle::new((0, 0).into(), (240, 600).into())),
        ];
        let (full, partial) = resolve_opaque_region_ops(&sidebar_ops, 800, 600, 1.0);
        assert!(!full);
        let rects = partial.expect("right opaque pane");
        assert_eq!(rects.len(), 1);
        assert_eq!(f32::from(rects[0].origin.x), 240.0);
        assert_eq!(f32::from(rects[0].size.width), 560.0);
    }
}
