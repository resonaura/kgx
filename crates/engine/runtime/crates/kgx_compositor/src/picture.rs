// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pixels of one surface, and how they lie on those of the screen.

use kgx::{
    Bounds, ContentMask, PaintSurface, Pixels, Point, ScaledPixels, Scene, Size, SurfaceCorners,
    SurfaceTexture, Window, point, px, size,
};
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::Logical;
use smithay::wayland::compositor::{SurfaceData, with_states};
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
}

impl Shown {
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
        Picture {
            area,
            whole,
            texture: self.content.texture(),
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

    /// Tells a client how large to draw a surface.
    pub(crate) fn prefer_scale(&self, surface: &WlSurface) {
        with_states(surface, |states| {
            with_fractional_scale(states, |wanted| wanted.set_preferred_scale(self.scale()));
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
}

impl FractionalScaleHandler for State {
    fn new_fractional_scale(&mut self, surface: WlSurface) {
        self.prefer_scale(&surface);
    }
}

delegate_viewporter!(State);
delegate_fractional_scale!(State);
