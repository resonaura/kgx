// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Where every surface is: for the picture, for the pointer and for the frame callbacks.

use kgx::{Bounds, Pixels, ScaledPixels, Scene, point, px, size};
use smithay::desktop::PopupManager;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle};
use smithay::wayland::compositor::{
    RectangleKind, SubsurfaceCachedState, SurfaceAttributes, SurfaceData, TraversalAction,
    with_states, with_surface_tree_upward,
};
use smithay::wayland::shell::xdg::SurfaceCachedState;

use crate::picture::{Picture, Shown};
use crate::state::State;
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
#[derive(Clone)]
pub(crate) struct Layer {
    /// Of the window without its shadow, or of the popup.
    pub(crate) area: Bounds<Pixels>,
    /// Around everything that takes the pointer.
    pub(crate) input: Option<Bounds<Pixels>>,
    /// From the back to the front.
    pub(crate) pictures: Vec<Picture>,
}

/// How long a closed window's last GPU frame is kept alive for the shell's close spring.
const CLOSE_SNAPSHOT_TTL: std::time::Duration = std::time::Duration::from_millis(400);

impl State {
    /// The window, then its popups, from the back to the front. Falls back briefly to the last
    /// captured frame after a window closes so the shell can animate it out with real pixels.
    pub(crate) fn layers(&self, id: WindowId) -> Vec<Layer> {
        if self.is_locked() {
            return Vec::new();
        }
        let live = self.live_layers(id);
        if !live.is_empty() {
            return live;
        }
        self.closing
            .get(&id)
            .filter(|(_, at)| at.elapsed() < CLOSE_SNAPSHOT_TTL)
            .map(|(layers, _)| layers.clone())
            .unwrap_or_default()
    }

    pub(crate) fn capture_closing(&mut self, id: WindowId) {
        let layers = self.live_layers(id);
        if !layers.is_empty() {
            self.closing.insert(id, (layers, std::time::Instant::now()));
        }
    }

    pub(crate) fn prune_closing(&mut self) {
        self.closing
            .retain(|_, (_, at)| at.elapsed() < CLOSE_SNAPSHOT_TTL);
    }

    fn live_layers(&self, id: WindowId) -> Vec<Layer> {
        // A minimized window keeps its last picture: the shell shows it small in its dock.
        let Some(window) = self.window(id).filter(|window| window.has_picture()) else {
            return Vec::new();
        };
        let Some(window_size) = self.window_size(window) else {
            return Vec::new();
        };
        let mut layers = Vec::new();
        // It comes without what was open over it, and nothing of it takes the pointer.
        let trees = if window.is_visible() { usize::MAX } else { 1 };
        for (root, origin) in self.window_trees(window).into_iter().take(trees) {
            let mut layer = Layer {
                area: Bounds::default(),
                input: None,
                pictures: Vec::new(),
            };
            let from = origin - window.position;
            self.each_shown(&root, from, |surface, states, shown, place| {
                let picture = shown.picture(place);
                let bounds = picture.area;
                if *surface == root {
                    layer.area = bounds;
                }
                if window.is_visible()
                    && let Some(input) = input_bounds(states, bounds, shown.density)
                {
                    layer.input = Some(layer.input.map_or(input, |all| all.union(&input)));
                }
                layer.pictures.push(picture);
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
    pub(crate) fn pointer_pictures(&self, id: WindowId) -> Vec<Picture> {
        let mut pictures = Vec::new();
        for (surface, origin) in self.pointer_trees(id) {
            self.each_shown(&surface, origin, |_, _, shown, place| {
                pictures.push(shown.picture(place));
            });
        }
        pictures
    }

    /// An element has painted the window. Its clients may draw the next picture of it.
    ///
    /// Under compositor frame-budget pressure, unfocused and unhovered background windows are
    /// smoothly paced (30 Hz / 15 Hz) so the active window, cursor, and shell animations keep
    /// full 60 Hz headroom.
    pub(crate) fn window_painted(&mut self, id: WindowId) {
        let (visible, allow_frame) = match self.window(id) {
            Some(window) => {
                if !window.is_visible() {
                    (false, false)
                } else {
                    let priority = self.focused == Some(id) || self.aim == Aim::Window(id);
                    let min_interval = if priority || self.frame_pressure == 0 {
                        std::time::Duration::ZERO
                    } else if self.frame_pressure == 1 {
                        std::time::Duration::from_millis(32)
                    } else {
                        std::time::Duration::from_millis(64)
                    };
                    let due = min_interval.is_zero()
                        || window
                            .last_frame_sent
                            .is_none_or(|at| at.elapsed() >= min_interval);
                    (true, due)
                }
            }
            None => return,
        };
        if !visible {
            return;
        }
        if allow_frame && let Some(window) = self.window_mut(id) {
            window.last_frame_sent = Some(std::time::Instant::now());
        }
        let Some(window) = self.window(id) else {
            return;
        };
        let home = self.screens_of(window);
        let trees = self
            .window_trees(window)
            .into_iter()
            .map(|(surface, origin)| {
                let touched = self.screens_under(&surface, origin);
                // The shell may show a window elsewhere than it is, in an overview say.
                let touched = if touched.contains(&true) {
                    touched
                } else {
                    home.clone()
                };
                (surface, origin, touched)
            });
        // The place of the pointer counts from the window here.
        let pointer = self.pointer_trees(id).into_iter();
        let pointer = pointer.map(|(surface, origin)| (surface, origin, home.clone()));
        for (surface, origin, touched) in trees.chain(pointer) {
            self.each_shown(&surface, origin, |surface, states, _, _| {
                self.screens.show_on(surface, &touched);
                if allow_frame {
                    self.send_frame(states);
                }
            });
        }
    }

    /// The screens that a window is on, or the main one when it is on none.
    fn screens_of(&self, window: &Window) -> Vec<bool> {
        let size = self.window_size(window).unwrap_or_default();
        let area = Rectangle::new(window.position, size);
        let mut touched = self.screens.touched(area.to_f64());
        if !touched.contains(&true)
            && let Some(main) = touched.first_mut()
        {
            *main = true;
        }
        touched
    }

    /// The screens that a surface, or one of those on it, is on.
    fn screens_under(&self, surface: &WlSurface, origin: Point<i32, Logical>) -> Vec<bool> {
        let mut touched = Vec::new();
        self.each_shown(surface, origin, |_, _, shown, place| {
            let (width, height) = shown.size();
            let size = (f64::from(width), f64::from(height)).into();
            let here = self.screens.touched(Rectangle::new(place.to_f64(), size));
            touched.resize(here.len(), false);
            for (all, here) in touched.iter_mut().zip(here) {
                *all |= here;
            }
        });
        touched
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
        let far = |length: i32| ScaledPixels((length as f32 * scale).ceil());
        let mask = Bounds::new(Default::default(), size(far(screen.w), far(screen.h)));
        for (surface, origin) in self.trees() {
            self.each_shown(&surface, origin, |_, _, shown, place| {
                shown.picture(place).insert(scene, scale, mask);
            });
        }
    }

    /// Tells the clients that are in the picture to draw their next frame, and which of their
    /// surfaces are on the screen.
    pub(crate) fn send_frames(&self) {
        for (surface, origin) in self.trees() {
            let touched = self.screens_under(&surface, origin);
            let visible = touched.contains(&true);
            self.each_shown(&surface, origin, |surface, states, _, _| {
                self.screens.show_on(surface, &touched);
                if visible {
                    self.send_frame(states);
                }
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
                let mut trees = self.window_trees(window);
                // Programs of X11 make a window like a menu of what they drag.
                if self.is_dragged_by_x11() {
                    trees.truncate(1);
                }
                for (root, origin) in trees {
                    // The last one that is visited is in front.
                    self.each_shown(&root, origin, |surface, states, shown, origin| {
                        let (width, height) = shown.size();
                        let origin = origin.to_f64();
                        let local = place - origin;
                        let inside = local.x >= 0.
                            && local.y >= 0.
                            && local.x < f64::from(width)
                            && local.y < f64::from(height);
                        if inside && takes_input(states, local.upscale(shown.density)) {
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
        if self.is_locked() {
            let mut trees = self.lock_trees();
            trees.extend(self.cursor_at(self.pointer.current_location().to_i32_round()));
            return trees;
        }
        let windows = self.windows.iter().filter(|window| window.is_visible());
        let mut trees: Vec<_> = windows
            .flat_map(|window| self.window_trees(window))
            .collect();
        trees.extend(self.icon_at(self.drag_place.to_i32_round()));
        trees.extend(self.cursor_at(self.pointer.current_location().to_i32_round()));
        trees
    }

    /// Returns a direct-scanout candidate for `output_area` when a single unobstructed opaque
    /// fullscreen client window fills that output with a committed dma-buf and no lock/popups sit
    /// above it.
    #[cfg(feature = "drm-backend")]
    pub(crate) fn direct_scanout_dmabuf(
        &self,
        output_area: Rectangle<i32, Logical>,
    ) -> Option<(
        smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer,
        smithay::backend::allocator::dmabuf::Dmabuf,
    )> {
        if self.is_locked() || self.drag.is_some() {
            return None;
        }
        // Find topmost visible window overlapping `output_area`.
        let top = self.windows.iter().rev().find(|window| {
            if !window.is_visible() {
                return false;
            }
            let Some(size) = self.window_size(window) else {
                return false;
            };
            Rectangle::new(window.position, size).overlaps(output_area)
        })?;
        if !top.toplevel.is(crate::windows::Fill::Fullscreen) {
            return None;
        }
        let surface = top.toplevel.surface();
        if PopupManager::popups_for_surface(surface).next().is_some() {
            return None;
        }
        let size = self.window_size(top)?;
        if Rectangle::new(top.position, size) != output_area {
            return None;
        }
        let shown = self.shown.get(&surface.id())?;
        if shown.effective_alpha() != kgx::SurfaceAlpha::Opaque {
            return None;
        }
        let wl_buffer = shown.content.held.as_ref()?.clone();
        let dmabuf = smithay::wayland::dmabuf::get_dmabuf(&wl_buffer).ok()?.clone();
        Some((wl_buffer, dmabuf))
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

/// The place is in the units of the client.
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
fn input_bounds(
    states: &SurfaceData,
    surface: Bounds<Pixels>,
    density: f64,
) -> Option<Bounds<Pixels>> {
    let mut cached = states.cached_state.get::<SurfaceAttributes>();
    let Some(region) = &cached.current().input_region else {
        return Some(surface);
    };
    let added = region.rects.iter().filter_map(|(kind, rect)| {
        let rect = rect.to_f64().downscale(density);
        let corner = point(px(rect.loc.x as f32), px(rect.loc.y as f32));
        let size = size(px(rect.size.w as f32), px(rect.size.h as f32));
        let rect = Bounds::new(surface.origin + corner, size).intersect(&surface);
        (matches!(kind, RectangleKind::Add) && !rect.is_empty()).then_some(rect)
    });
    added.reduce(|all, rect| all.union(&rect))
}
