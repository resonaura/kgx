// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The windows: their order, their places, their states and which of them has the keyboard.

use smithay::reexports::wayland_protocols::xdg::decoration::zv1::server::zxdg_toplevel_decoration_v1::Mode;
use smithay::reexports::wayland_protocols::xdg::shell::server::xdg_toplevel;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle, SERIAL_COUNTER, Serial, Size};
use smithay::wayland::compositor::with_states;
use smithay::wayland::shell::xdg::{SurfaceCachedState, ToplevelSurface, XdgToplevelSurfaceData};

use crate::paint::geometry;
use crate::state::State;

/// Names a window for as long as the compositor runs. Numbers are not used twice.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct WindowId(pub(crate) u64);

/// A window as a shell sees it.
#[derive(Clone, Debug, PartialEq)]
pub struct WindowInfo {
    pub id: WindowId,
    pub title: Option<String>,
    pub app_id: Option<String>,
    /// Where its top-left corner is in the picture.
    pub position: (i32, i32),
    /// Nothing until the client has drawn.
    pub size: Option<(i32, i32)>,
    /// It has the keyboard.
    pub focused: bool,
    pub minimized: bool,
    pub maximized: bool,
    pub fullscreen: bool,
    /// The client leaves the frame of the window to the shell (`xdg-decoration`).
    pub wants_frame: bool,
}

pub(crate) struct Window {
    pub(crate) id: WindowId,
    pub(crate) toplevel: ToplevelSurface,
    pub(crate) position: Point<i32, Logical>,
    minimized: bool,
    /// It has shown something since it was made or last taken off the picture.
    mapped: bool,
    /// Its place and size before it filled the screen.
    restore: Option<(Point<i32, Logical>, Option<Size<i32, Logical>>)>,
    resize: Option<Resize>,
}

/// The user drags an edge of a window.
#[derive(Clone, Copy)]
struct Resize {
    edges: Edges,
    /// The window when the drag began. The edges that are not dragged stay where they were.
    from: Rectangle<i32, Logical>,
    /// The last size the client was told, once the drag is over.
    last: Option<Serial>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Edges {
    pub(crate) left: bool,
    pub(crate) right: bool,
    pub(crate) top: bool,
    pub(crate) bottom: bool,
}

impl From<xdg_toplevel::ResizeEdge> for Edges {
    fn from(edge: xdg_toplevel::ResizeEdge) -> Self {
        // The protocol numbers them as bits.
        let bits = edge as u32;
        Self {
            top: bits & 1 != 0,
            bottom: bits & 2 != 0,
            left: bits & 4 != 0,
            right: bits & 8 != 0,
        }
    }
}

/// Which windows the pointer and the fingers can be on.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Aim {
    /// All of them, as they lie in the picture of the compositor.
    Everywhere,
    /// Only this one: KGX has found out that it is in front.
    Window(WindowId),
    /// None. Something of the shell is in front.
    Nowhere,
}

/// The two ways in which a window fills the screen.
#[derive(Clone, Copy)]
pub(crate) enum Fill {
    Maximized,
    Fullscreen,
}

impl Fill {
    fn state(self) -> xdg_toplevel::State {
        match self {
            Self::Maximized => xdg_toplevel::State::Maximized,
            Self::Fullscreen => xdg_toplevel::State::Fullscreen,
        }
    }
}

impl Window {
    pub(crate) fn is_visible(&self) -> bool {
        self.mapped && !self.minimized
    }

    /// A client may not be told a new state before its first commit asked for one.
    fn tell(&self) {
        if self.toplevel.is_initial_configure_sent() {
            self.toplevel.send_pending_configure();
        }
    }

    fn is(&self, state: xdg_toplevel::State) -> bool {
        self.toplevel
            .with_pending_state(|pending| pending.states.contains(state))
    }

    fn fills_screen(&self) -> bool {
        self.is(xdg_toplevel::State::Maximized) || self.is(xdg_toplevel::State::Fullscreen)
    }
}

impl State {
    pub(crate) fn add_window(&mut self, toplevel: ToplevelSurface) {
        let screen = self.screen().size;
        toplevel.with_pending_state(|state| state.bounds = Some(screen));
        self.next_window += 1;
        self.windows.push(Window {
            id: WindowId(self.next_window),
            toplevel,
            position: Point::default(),
            minimized: false,
            mapped: false,
            restore: None,
            resize: None,
        });
    }

    pub(crate) fn remove_window(&mut self, toplevel: &ToplevelSurface) {
        self.windows.retain(|window| window.toplevel != *toplevel);
        self.changed = true;
        self.focus_front_if_lost();
    }

    pub(crate) fn window(&self, id: WindowId) -> Option<&Window> {
        self.windows.iter().find(|window| window.id == id)
    }

    pub(crate) fn window_mut(&mut self, id: WindowId) -> Option<&mut Window> {
        self.windows.iter_mut().find(|window| window.id == id)
    }

    pub(crate) fn window_of(&self, surface: &WlSurface) -> Option<&Window> {
        self.windows
            .iter()
            .find(|window| window.toplevel.wl_surface() == surface)
    }

    pub(crate) fn window_infos(&self) -> Vec<WindowInfo> {
        let infos = self.windows.iter().map(|window| {
            let surface = window.toplevel.wl_surface();
            let (title, app_id) = with_states(surface, |states| {
                states
                    .data_map
                    .get::<XdgToplevelSurfaceData>()
                    .and_then(|data| data.lock().ok())
                    .map(|data| (data.title.clone(), data.app_id.clone()))
                    .unwrap_or_default()
            });
            let state = window.toplevel.current_state();
            WindowInfo {
                id: window.id,
                title,
                app_id,
                position: (window.position.x, window.position.y),
                size: self.window_size(window).map(|size| (size.w, size.h)),
                focused: self.focused == Some(window.id),
                minimized: window.minimized,
                maximized: state.states.contains(xdg_toplevel::State::Maximized),
                fullscreen: state.states.contains(xdg_toplevel::State::Fullscreen),
                wants_frame: state.decoration_mode == Some(Mode::ServerSide),
            }
        });
        infos.collect()
    }

    /// Of the window without the shadow its client may draw. Nothing when it shows nothing.
    pub(crate) fn window_size(&self, window: &Window) -> Option<Size<i32, Logical>> {
        let surface = window.toplevel.wl_surface();
        let shown = self.shown.get(&surface.id())?;
        let geometry = with_states(surface, geometry);
        Some(geometry.map_or_else(
            || {
                let (width, height) = shown.size();
                (width.ceil() as i32, height.ceil() as i32).into()
            },
            |geometry| geometry.size,
        ))
    }

    /// The surface of a window was committed. Says whether it was one.
    pub(crate) fn window_committed(&mut self, surface: &WlSurface, unmapped: bool) -> bool {
        let Some(window) = self.window_of(surface) else {
            return false;
        };
        let id = window.id;
        let shown = self.shown.contains_key(&surface.id());
        if unmapped {
            if let Some(window) = self.window_mut(id) {
                window.mapped = false;
                window.toplevel.reset_initial_configure_sent();
            }
            self.focus_front_if_lost();
        } else if !window.toplevel.is_initial_configure_sent() {
            // The commit after the one that unmaps a window starts it again, with a configure.
            window.toplevel.send_configure();
        } else if shown && !window.mapped {
            if let Some(window) = self.window_mut(id) {
                window.mapped = true;
            }
            self.focus(id);
        }
        self.follow_resize(id);
        true
    }

    /// Brings a window to the front and gives it the keyboard. Says whether there is such a window.
    pub(crate) fn focus(&mut self, id: WindowId) -> bool {
        let Some(index) = self.windows.iter().position(|window| window.id == id) else {
            return false;
        };
        let mut window = self.windows.remove(index);
        window.minimized = false;
        let surface = window.toplevel.wl_surface().clone();
        let mapped = window.mapped;
        self.windows.push(window);
        // A client is not asked to show itself: the keyboard comes with its first picture.
        if mapped && self.focused != Some(id) {
            self.dismiss_popups();
            self.set_focus(Some((id, surface)));
        }
        true
    }

    /// After the window with the keyboard went away, the front one of the others gets it.
    fn focus_front_if_lost(&mut self) {
        let has_focus = |window: &Window| self.focused == Some(window.id) && window.is_visible();
        if self.focused.is_none() || self.windows.iter().any(has_focus) {
            return;
        }
        let front = self.windows.iter().rev().find(|window| window.is_visible());
        let front = front.map(|window| (window.id, window.toplevel.wl_surface().clone()));
        self.dismiss_popups();
        self.set_focus(front);
    }

    fn set_focus(&mut self, focus: Option<(WindowId, WlSurface)>) {
        let (id, surface) = focus.unzip();
        self.changed = true;
        self.focused = id;
        for window in &self.windows {
            window.toplevel.with_pending_state(|state| {
                if Some(window.id) == id {
                    state.states.set(xdg_toplevel::State::Activated);
                } else {
                    state.states.unset(xdg_toplevel::State::Activated);
                }
            });
            window.tell();
        }
        let keyboard = self.keyboard.clone();
        keyboard.set_focus(self, surface, SERIAL_COUNTER.next_serial());
    }

    pub(crate) fn minimize(&mut self, id: WindowId) -> bool {
        let Some(window) = self.window_mut(id) else {
            return false;
        };
        window.minimized = true;
        self.changed = true;
        self.focus_front_if_lost();
        true
    }

    /// Asks the client for another size of its window.
    pub(crate) fn ask_size(&mut self, id: WindowId, size: Size<i32, Logical>) -> bool {
        let Some(window) = self.window(id) else {
            return false;
        };
        let size = within_limits(window.toplevel.wl_surface(), size);
        window
            .toplevel
            .with_pending_state(|state| state.size = Some(size));
        window.tell();
        true
    }

    /// Lets a window fill the screen, or gives it back its place.
    pub(crate) fn fill_screen(&mut self, id: WindowId, fill: Fill, on: bool) -> bool {
        let screen = self.screen();
        let Some(window) = self.window(id) else {
            return false;
        };
        let size = self.window_size(window);
        let before = (window.position, size);
        let Some(window) = self.window_mut(id) else {
            return false;
        };
        let filled = window.fills_screen();
        window.toplevel.with_pending_state(|state| {
            if on {
                state.states.set(fill.state());
            } else {
                state.states.unset(fill.state());
            }
        });
        if on && !filled {
            window.restore = Some(before);
        }
        let place = if window.fills_screen() {
            Some((screen.loc, Some(screen.size)))
        } else {
            window.restore.take()
        };
        if let Some((position, size)) = place {
            window.position = position;
            window.resize = None;
            window
                .toplevel
                .with_pending_state(|state| state.size = size);
        }
        // The protocol wants an answer even when nothing changes.
        if window.toplevel.is_initial_configure_sent() {
            window.toplevel.send_configure();
        }
        true
    }

    /// The screen has another size.
    pub(crate) fn fit_screen(&mut self) {
        let screen = self.screen();
        for window in &mut self.windows {
            window
                .toplevel
                .with_pending_state(|state| state.bounds = Some(screen.size));
            if window.fills_screen() {
                window
                    .toplevel
                    .with_pending_state(|state| state.size = Some(screen.size));
            }
            window.tell();
        }
    }

    /// Takes the keyboard from a window, because something of the shell has it now.
    pub(crate) fn blur(&mut self, id: WindowId) {
        if self.focused == Some(id) {
            self.dismiss_popups();
            self.set_focus(None);
        }
    }

    pub(crate) fn start_resize(&mut self, id: WindowId, edges: Edges) -> bool {
        let Some(window) = self.window(id) else {
            return false;
        };
        let Some(size) = self.window_size(window).filter(|_| !window.fills_screen()) else {
            return false;
        };
        let from = Rectangle::new(window.position, size);
        if let Some(window) = self.window_mut(id) {
            window.resize = Some(Resize {
                edges,
                from,
                last: None,
            });
        }
        true
    }

    /// Whether the user may drag the window.
    pub(crate) fn is_loose(&self, id: WindowId) -> bool {
        self.window(id).is_some_and(|window| !window.fills_screen())
    }

    /// The pointer moved by this much since the edge was taken.
    pub(crate) fn drag_edges(&mut self, id: WindowId, by: Point<i32, Logical>) {
        let Some(window) = self.window(id) else {
            return;
        };
        let Some(Resize { edges, from, .. }) = window.resize else {
            return;
        };
        let grow = |low: bool, high: bool, by: i32| match (low, high) {
            (true, _) => -by,
            (_, true) => by,
            _ => 0,
        };
        let size = Size::from((
            from.size.w + grow(edges.left, edges.right, by.x),
            from.size.h + grow(edges.top, edges.bottom, by.y),
        ));
        window.toplevel.with_pending_state(|state| {
            state.states.set(xdg_toplevel::State::Resizing);
        });
        self.ask_size(id, size);
    }

    pub(crate) fn end_resize(&mut self, id: WindowId) {
        let Some(window) = self.window_mut(id) else {
            return;
        };
        window.toplevel.with_pending_state(|state| {
            state.states.unset(xdg_toplevel::State::Resizing);
        });
        if let Some(resize) = &mut window.resize {
            resize.last = Some(window.toplevel.send_configure());
        }
    }

    /// While the left or the upper edge is dragged, the opposite one has to stay in its place,
    /// whatever size the client has made of the one it was asked for.
    fn follow_resize(&mut self, id: WindowId) {
        let Some(window) = self.window(id) else {
            return;
        };
        let (Some(resize), Some(size)) = (window.resize, self.window_size(window)) else {
            return;
        };
        let drawn = with_states(window.toplevel.wl_surface(), |states| {
            let data = states.data_map.get::<XdgToplevelSurfaceData>()?;
            data.lock().ok()?.current_serial
        });
        let done = resize
            .last
            .is_some_and(|last| drawn.is_some_and(|drawn| drawn.is_no_older_than(&last)));
        let Some(window) = self.window_mut(id) else {
            return;
        };
        if resize.edges.left {
            window.position.x = resize.from.loc.x + resize.from.size.w - size.w;
        }
        if resize.edges.top {
            window.position.y = resize.from.loc.y + resize.from.size.h - size.h;
        }
        if done {
            window.resize = None;
        }
    }

    /// Who draws the frame of a window: the shell, unless the client insists on doing it.
    pub(crate) fn set_frame(&mut self, toplevel: &ToplevelSurface, mode: Mode) {
        toplevel.with_pending_state(|state| state.decoration_mode = Some(mode));
        if toplevel.is_initial_configure_sent() {
            toplevel.send_pending_configure();
        }
    }
}

/// A size between the smallest and the largest one the client allows. Zero means no limit.
fn within_limits(surface: &WlSurface, size: Size<i32, Logical>) -> Size<i32, Logical> {
    let (min, max) = with_states(surface, |states| {
        let mut cached = states.cached_state.get::<SurfaceCachedState>();
        let state = cached.current();
        (state.min_size, state.max_size)
    });
    let clamp = |value: i32, min: i32, max: i32| {
        let value = if max > 0 { value.min(max) } else { value };
        value.max(min).max(1)
    };
    (clamp(size.w, min.w, max.w), clamp(size.h, min.h, max.h)).into()
}
