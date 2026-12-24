// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Where every surface is: for the picture, for the pointer and for the frame callbacks.

use kgx::{
    Bounds, ContentMask, PaintSurface, Pixels, ScaledPixels, Scene, SurfaceTexture, point, px, size,
};
use smithay::desktop::PopupManager;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle};
use smithay::wayland::compositor::{
    RectangleKind, SubsurfaceCachedState, SurfaceAttributes, SurfaceData, TraversalAction,
    with_states, with_surface_tree_upward,
};
use smithay::wayland::shell::xdg::SurfaceCachedState;

use crate::state::{Shown, State};
use crate::windows::{Aim, Window, WindowId};

/// A surface with everything on it, and where its own top-left corner is.
pub(crate) type Tree = (WlSurface, Point<i32, Logical>);

/// What is under a place in the picture.
pub(crate) struct Hit {
    pub(crate) window: WindowId,
    pub(crate) surface: WlSurface,
    /// Where the surface begins.
    pub(crate) origin: Point<f64, Logical>,
}

/// A window or one of its popups, for an element of KGX. Places count from the top-left corner of
/// the window.
pub(crate) struct Layer {
    /// Of the window without its shadow, or of the popup.
    pub(crate) area: Bounds<Pixels>,
    /// Around everything that takes the pointer.
    pub(crate) input: Option<Bounds<Pixels>>,
    /// From the back to the front.
    pub(crate) pictures: Vec<(Bounds<Pixels>, SurfaceTexture)>,
}

impl State {
    /// The window, then its popups, from the back to the front. Empty when it shows nothing.
    pub(crate) fn layers(&self, id: WindowId) -> Vec<Layer> {
        let Some(window) = self.window(id).filter(|window| window.is_visible()) else {
            return Vec::new();
        };
        let Some(window_size) = self.window_size(window) else {
            return Vec::new();
        };
        let mut layers = Vec::new();
        for (root, origin) in self.window_trees(window) {
            let mut layer = Layer {
                area: Bounds::default(),
                input: None,
                pictures: Vec::new(),
            };
            let from = origin - window.position;
            self.each_shown(&root, from, |surface, states, shown, place| {
                let corner = point(px(place.x as f32), px(place.y as f32));
                let (width, height) = shown.size();
                let bounds = Bounds::new(corner, size(px(width), px(height)));
                if *surface == root {
                    layer.area = bounds;
                }
                if let Some(input) = input_bounds(states, bounds) {
                    layer.input = Some(layer.input.map_or(input, |all| all.union(&input)));
                }
                layer.pictures.push((bounds, shown.content.texture()));
            });
            if layers.is_empty() {
                let window_size = size(px(window_size.w as f32), px(window_size.h as f32));
                layer.area = Bounds::new(point(px(0.), px(0.)), window_size);
            }
            layers.push(layer);
        }
        layers
    }

    /// What a window brings along with the pointer: the cursor its client draws, and what was
    /// taken from it to be dragged. Places count from the pointer.
    fn pointer_trees(&self, id: WindowId) -> Vec<Tree> {
        let place = Point::default();
        let is_dragged = self
            .drag
            .as_ref()
            .is_some_and(|drag| drag.window == Some(id));
        let icon = self.icon_at(place).filter(|_| is_dragged);
        let cursor = self
            .cursor_at(place)
            .filter(|_| self.aim == Aim::Window(id));
        icon.into_iter().chain(cursor).collect()
    }

    /// The pixels of it, from the back to the front.
    pub(crate) fn pointer_pictures(&self, id: WindowId) -> Vec<(Bounds<Pixels>, SurfaceTexture)> {
        let mut pictures = Vec::new();
        for (surface, origin) in self.pointer_trees(id) {
            self.each_shown(&surface, origin, |_, _, shown, place| {
                let corner = point(px(place.x as f32), px(place.y as f32));
                let (width, height) = shown.size();
                let bounds = Bounds::new(corner, size(px(width), px(height)));
                pictures.push((bounds, shown.content.texture()));
            });
        }
        pictures
    }

    /// An element has painted the window. Its clients may draw the next picture of it.
    pub(crate) fn window_painted(&self, id: WindowId) {
        let Some(window) = self.window(id) else {
            return;
        };
        let trees = self.window_trees(window).into_iter();
        for (surface, origin) in trees.chain(self.pointer_trees(id)) {
            self.each_shown(&surface, origin, |surface, states, _, _| {
                self.output.enter(surface);
                self.send_frame(states);
            });
        }
    }

    fn send_frame(&self, states: &SurfaceData) {
        let mut cached = states.cached_state.get::<SurfaceAttributes>();
        for callback in cached.current().frame_callbacks.drain(..) {
            callback.done(self.now());
        }
    }

    /// Puts the windows, and what hangs on the pointer, into a scene of the size of the screen.
    pub(crate) fn paint(&self, scene: &mut Scene) {
        let screen = self.screen().size;
        let scale = self.scale() as f32;
        let bounds = |(x, y): (f32, f32), (width, height): (f32, f32)| {
            let corner = point(ScaledPixels(x * scale), ScaledPixels(y * scale));
            let size = size(ScaledPixels(width * scale), ScaledPixels(height * scale));
            Bounds::new(corner, size)
        };
        let content_mask = ContentMask {
            bounds: bounds((0., 0.), (screen.w as f32, screen.h as f32)),
        };
        for (surface, origin) in self.trees() {
            self.each_shown(&surface, origin, |_, _, shown, place| {
                let texture = shown.content.texture();
                let area = bounds((place.x as f32, place.y as f32), shown.size());
                let mut surface =
                    PaintSurface::new(area, content_mask, texture.texture, texture.size);
                surface.alpha = texture.alpha;
                surface.version = texture.version;
                scene.insert_primitive(surface);
            });
        }
    }

    /// Tells the clients that are in the picture to draw their next frame, and which of their
    /// surfaces are on the screen.
    pub(crate) fn send_frames(&self) {
        let screen = self.screen().size.to_f64();
        for (surface, origin) in self.trees() {
            let mut visible = false;
            self.each_shown(&surface, origin, |_, _, shown, place| {
                let (width, height) = shown.size();
                visible |= f64::from(place.x) < screen.w
                    && f64::from(place.y) < screen.h
                    && place.x as f32 + width > 0.
                    && place.y as f32 + height > 0.;
            });
            self.each_shown(&surface, origin, |surface, states, _, _| {
                if !visible {
                    self.output.leave(surface);
                    return;
                }
                self.output.enter(surface);
                self.send_frame(states);
            });
        }
    }

    /// The surface that takes the pointer at a place, from the front to the back.
    pub(crate) fn hit(&self, place: Point<f64, Logical>) -> Option<Hit> {
        self.windows
            .iter()
            .rev()
            .filter(|window| {
                let aimed = match self.aim {
                    Aim::Everywhere => true,
                    Aim::Window(id) => window.id == id,
                    Aim::Nowhere => false,
                };
                aimed && window.is_visible()
            })
            .find_map(|window| {
                let mut found = None;
                for (root, origin) in self.window_trees(window) {
                    // The last one that is visited is in front.
                    self.each_shown(&root, origin, |surface, states, shown, origin| {
                        let (width, height) = shown.size();
                        let origin = origin.to_f64();
                        let local = place - origin;
                        let inside = local.x >= 0.
                            && local.y >= 0.
                            && local.x < f64::from(width)
                            && local.y < f64::from(height);
                        if inside && takes_input(states, local) {
                            found = Some(Hit {
                                window: window.id,
                                surface: surface.clone(),
                                origin,
                            });
                        }
                    });
                }
                found
            })
    }

    /// Everything in the picture, from the back to the front.
    fn trees(&self) -> Vec<Tree> {
        let windows = self.windows.iter().filter(|window| window.is_visible());
        let mut trees: Vec<_> = windows
            .flat_map(|window| self.window_trees(window))
            .collect();
        trees.extend(self.icon_at(self.drag_place.to_i32_round()));
        trees.extend(self.cursor_at(self.pointer.current_location().to_i32_round()));
        trees
    }

    /// A window and its popups, from the back to the front.
    fn window_trees(&self, window: &Window) -> Vec<Tree> {
        let surface = window.toplevel.surface();
        if !surface.is_alive() || !self.shown.contains_key(&surface.id()) {
            return Vec::new();
        }
        let geometry = with_states(surface, geometry).unwrap_or_default();
        let mut trees = vec![(surface.clone(), window.position - geometry.loc)];
        // They come from the front to the back.
        let popups: Vec<_> = PopupManager::popups_for_surface(surface).collect();
        trees.extend(popups.into_iter().rev().map(|(popup, place)| {
            let origin = window.position + place - popup.geometry().loc;
            (popup.wl_surface().clone(), origin)
        }));
        trees.extend(self.x11_popups(window));
        trees
    }

    /// Visits a surface and those on it that show something, from the back to the front, with
    /// their places in the picture. A subsurface is only there while its parent is.
    fn each_shown(
        &self,
        surface: &WlSurface,
        origin: Point<i32, Logical>,
        mut visit: impl FnMut(&WlSurface, &SurfaceData, &Shown, Point<i32, Logical>),
    ) {
        if !surface.is_alive() {
            return;
        }
        with_surface_tree_upward(
            surface,
            origin,
            |surface, states, parent| {
                if self.shown.contains_key(&surface.id()) {
                    TraversalAction::DoChildren(*parent + subsurface_place(states))
                } else {
                    TraversalAction::SkipChildren
                }
            },
            |surface, states, parent| {
                if let Some(shown) = self.shown.get(&surface.id()) {
                    visit(surface, states, shown, *parent + subsurface_place(states));
                }
            },
            |_, _, _| true,
        );
    }
}

fn takes_input(states: &SurfaceData, local: Point<f64, Logical>) -> bool {
    let mut cached = states.cached_state.get::<SurfaceAttributes>();
    cached
        .current()
        .input_region
        .as_ref()
        .is_none_or(|region| region.contains(local.to_i32_floor()))
}

fn subsurface_place(states: &SurfaceData) -> Point<i32, Logical> {
    if states.role == Some("subsurface") {
        states
            .cached_state
            .get::<SubsurfaceCachedState>()
            .current()
            .location
    } else {
        Point::default()
    }
}

/// The part of the surface that is the window; around it may be shadows the client draws.
pub(crate) fn geometry(states: &SurfaceData) -> Option<Rectangle<i32, Logical>> {
    states
        .cached_state
        .get::<SurfaceCachedState>()
        .current()
        .geometry
}

/// Around the part of a surface that takes the pointer.
fn input_bounds(states: &SurfaceData, surface: Bounds<Pixels>) -> Option<Bounds<Pixels>> {
    let mut cached = states.cached_state.get::<SurfaceAttributes>();
    let Some(region) = &cached.current().input_region else {
        return Some(surface);
    };
    let added = region.rects.iter().filter_map(|(kind, rect)| {
        let corner = point(px(rect.loc.x as f32), px(rect.loc.y as f32));
        let size = size(px(rect.size.w as f32), px(rect.size.h as f32));
        let rect = Bounds::new(surface.origin + corner, size).intersect(&surface);
        (matches!(kind, RectangleKind::Add) && !rect.is_empty()).then_some(rect)
    });
    added.reduce(|all, rect| all.union(&rect))
}
