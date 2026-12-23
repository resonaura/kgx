// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Where every surface is: for the picture, for the pointer and for the frame callbacks.

use kgx::{Bounds, ContentMask, DevicePixels, PaintSurface, ScaledPixels, Scene, point, size};
use smithay::desktop::PopupManager;
use smithay::input::pointer::{CursorImageStatus, CursorImageSurfaceData};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle};
use smithay::wayland::compositor::{
    SubsurfaceCachedState, SurfaceAttributes, SurfaceData, TraversalAction, with_states,
    with_surface_tree_upward,
};
use smithay::wayland::shell::xdg::SurfaceCachedState;

use crate::state::{Shown, State};
use crate::windows::{Window, WindowId};

/// A surface with everything on it, and where its own top-left corner is.
type Tree = (WlSurface, Point<i32, Logical>);

/// What is under a place in the picture.
pub(crate) struct Hit {
    pub(crate) window: WindowId,
    pub(crate) surface: WlSurface,
    /// Where the surface begins.
    pub(crate) origin: Point<f64, Logical>,
}

impl State {
    /// Puts the windows, and what hangs on the pointer, into a scene of the size of the screen.
    pub(crate) fn paint(&self, scene: &mut Scene) {
        let screen = self.screen().size;
        let content_mask = ContentMask {
            bounds: bounds((0., 0.), (screen.w as f32, screen.h as f32)),
        };
        for (surface, origin) in self.trees() {
            self.each_shown(&surface, origin, |_, _, shown, place| {
                scene.insert_primitive(PaintSurface {
                    order: 0,
                    bounds: bounds((place.x as f32, place.y as f32), shown.size()),
                    content_mask,
                    texture: shown.content.texture.clone(),
                    texture_size: size(
                        DevicePixels(shown.content.texture.width() as i32),
                        DevicePixels(shown.content.texture.height() as i32),
                    ),
                    alpha: shown.content.alpha,
                });
            });
        }
    }

    /// Tells the clients that are in the picture to draw their next frame, and which of their
    /// surfaces are on the screen.
    pub(crate) fn send_frames(&self) {
        let time = self.now();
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
                let mut cached = states.cached_state.get::<SurfaceAttributes>();
                for callback in cached.current().frame_callbacks.drain(..) {
                    callback.done(time);
                }
            });
        }
    }

    /// The surface that takes the pointer at a place, from the front to the back.
    pub(crate) fn hit(&self, place: Point<f64, Logical>) -> Option<Hit> {
        self.windows
            .iter()
            .rev()
            .filter(|window| window.is_visible())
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
        if let Some(icon) = &self.drag_icon {
            trees.push((icon.clone(), self.drag_place.to_i32_round()));
        }
        if let CursorImageStatus::Surface(cursor) = &self.cursor
            && cursor.is_alive()
        {
            let hotspot = with_states(cursor, |states| {
                let data = states.data_map.get::<CursorImageSurfaceData>()?;
                Some(data.lock().ok()?.hotspot)
            });
            let place = self.pointer.current_location().to_i32_round();
            trees.push((cursor.clone(), place - hotspot.unwrap_or_default()));
        }
        trees
    }

    /// A window and its popups, from the back to the front.
    fn window_trees(&self, window: &Window) -> Vec<Tree> {
        let surface = window.toplevel.wl_surface();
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

fn bounds((x, y): (f32, f32), (width, height): (f32, f32)) -> Bounds<ScaledPixels> {
    Bounds::new(
        point(ScaledPixels(x), ScaledPixels(y)),
        size(ScaledPixels(width), ScaledPixels(height)),
    )
}
