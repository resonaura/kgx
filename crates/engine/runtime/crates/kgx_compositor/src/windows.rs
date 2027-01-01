// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The windows: their order, their places, their states and which of them has the keyboard.

use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Safety timeout before sending another resize configure when a slow client has not yet acked.
const RESIZE_CONFIGURE_TIMEOUT: Duration = Duration::from_millis(120);

use smithay::reexports::wayland_protocols::xdg::decoration::zv1::server::zxdg_toplevel_decoration_v1::Mode;
use smithay::reexports::wayland_protocols::xdg::shell::server::xdg_toplevel;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle, SERIAL_COUNTER, Serial, Size};
use smithay::wayland::compositor::with_states;
use smithay::wayland::shell::xdg::ToplevelSurface;

use crate::appmenu::AppMenuTarget;
use crate::effects::blurred;
use crate::focus::KeyboardFocus;
use crate::paint::geometry;
use crate::state::State;
use crate::toplevel::{Toplevel, WindowKind};

/// How the compositor resolves client-side vs server-side window decorations.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DecorationPolicy {
    /// Default to server-side YuzuOS frames when unspecified; honor explicit CSD requests.
    #[default]
    PreferServer,
    /// Always use server-side YuzuOS frames, overriding CSD requests (except fullscreen).
    ForceServer,
    /// Honor the client's preferred decoration mode.
    FollowClient,
}

#[derive(Default)]
struct ClientFrameWish(Mutex<Option<Mode>>);

/// Names a window for as long as the compositor runs. Numbers are not used twice.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct WindowId(pub(crate) u64);

impl WindowId {
    /// For a shell in another language, which holds ids as numbers. One that no window has names
    /// no window.
    pub fn from_raw(id: u64) -> Self {
        Self(id)
    }

    pub fn to_raw(self) -> u64 {
        self.0
    }
}

/// A window as a shell sees it.
#[derive(Clone, Debug, PartialEq)]
pub struct WindowInfo {
    pub id: WindowId,
    pub kind: WindowKind,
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
    /// The client leaves the frame of the window to the shell (`xdg-decoration`, or the
    /// hints of Motif in X11).
    pub wants_frame: bool,
    /// Where the client lets through what is behind it and wants an effect on it: `(x, y,
    /// width, height)`, from the corner of the window. Which one is for the shell.
    pub backdrop: Vec<(i32, i32, i32, i32)>,
    /// The X11 window id (XID) for XWayland windows, used to match `com.canonical.AppMenu.Registrar`.
    pub x11_window_id: Option<u32>,
    /// D-Bus menu target advertised by Wayland `org_kde_kwin_appmenu` or X11 window properties.
    pub app_menu: Option<AppMenuTarget>,
}

pub(crate) struct Window {
    pub(crate) id: WindowId,
    pub(crate) toplevel: Toplevel,
    pub(crate) position: Point<i32, Logical>,
    minimized: bool,
    /// It has shown something since it was made or last taken off the picture.
    mapped: bool,
    /// Its place and size before it filled the screen.
    pub(crate) restore: Option<(Point<i32, Logical>, Option<Size<i32, Logical>>)>,
    pub(crate) resize: Option<Resize>,
    /// Last time `wl_surface.frame` callbacks were released for this window (for load pacing).
    pub(crate) last_frame_sent: Option<Instant>,
    /// In-flight resize configure awaiting client ack so rapid drags never flood the client.
    pending_configure: Option<(Option<Serial>, Size<i32, Logical>, Instant)>,
    /// Latest coalesced resize size waiting for the client to ack `pending_configure`.
    queued_size: Option<Size<i32, Logical>>,
}

/// The user drags an edge of a window.
#[derive(Clone, Copy)]
pub(crate) struct Resize {
    edges: Edges,
    /// The window when the drag began. The edges that are not dragged stay where they were.
    from: Rectangle<i32, Logical>,
    /// Once the drag is over: the number of the last size the client was told.
    last: Option<Option<Serial>>,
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

impl Window {
    pub(crate) fn is_visible(&self) -> bool {
        self.mapped && !self.minimized
    }

    /// Its client has drawn it, also when it is minimized now.
    pub(crate) fn has_picture(&self) -> bool {
        self.mapped
    }

    pub(crate) fn fills_screen(&self) -> bool {
        self.toplevel.is_told(Fill::Maximized) || self.toplevel.is_told(Fill::Fullscreen)
    }

    pub(crate) fn move_to(&mut self, position: Point<i32, Logical>) {
        self.position = position;
        self.toplevel.moved(position);
    }
}

impl State {
    pub(crate) fn add_window(&mut self, toplevel: Toplevel) {
        toplevel.set_bounds(self.screen().size);
        self.next_window += 1;
        self.windows.push(Window {
            id: WindowId(self.next_window),
            toplevel,
            position: Point::default(),
            minimized: false,
            mapped: false,
            restore: None,
            resize: None,
            last_frame_sent: None,
            pending_configure: None,
            queued_size: None,
        });
    }

    pub(crate) fn remove_window(&mut self, id: WindowId) {
        self.capture_closing(id);
        self.windows.retain(|window| window.id != id);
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
            .find(|window| window.toplevel.surface() == surface)
    }

    pub(crate) fn window_infos(&self) -> Vec<WindowInfo> {
        let infos = self.windows.iter().map(|window| {
            let (title, app_id) = window.toplevel.names();
            let shell_app = Self::is_shell_app(app_id.as_deref());
            WindowInfo {
                id: window.id,
                kind: window.toplevel.kind(),
                title,
                app_id,
                position: (window.position.x, window.position.y),
                size: self.window_size(window).map(|size| (size.w, size.h)),
                focused: self.focused == Some(window.id),
                minimized: window.minimized,
                maximized: window.toplevel.is(Fill::Maximized),
                fullscreen: window.toplevel.is(Fill::Fullscreen),
                wants_frame: (self.decoration_policy == DecorationPolicy::ForceServer
                    && !window.toplevel.is(Fill::Fullscreen)
                    && !shell_app)
                    || window.toplevel.wants_frame(),
                backdrop: self.window_backdrop(window),
                x11_window_id: window.toplevel.x11_window_id(),
                app_menu: self.window_app_menu(window),
            }
        });
        infos.collect()
    }

    pub(crate) fn window_backdrop(&self, window: &Window) -> Vec<(i32, i32, i32, i32)> {
        let Some(size) = self.window_size(window) else {
            return Vec::new();
        };
        let areas = with_states(window.toplevel.surface(), |states| {
            let corner = geometry(states).map(|geometry| geometry.loc);
            blurred(states, Rectangle::new(corner.unwrap_or_default(), size))
        });
        let numbers =
            |area: Rectangle<i32, Logical>| (area.loc.x, area.loc.y, area.size.w, area.size.h);
        areas.into_iter().map(numbers).collect()
    }

    /// Of the window without the shadow its client may draw. Nothing when it shows nothing.
    pub(crate) fn window_size(&self, window: &Window) -> Option<Size<i32, Logical>> {
        let surface = window.toplevel.surface();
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
                window.pending_configure = None;
                window.queued_size = None;
                window.toplevel.restart();
            }
            self.changed = true;
            self.focus_front_if_lost();
        } else if !window.toplevel.has_started() {
            // The commit after the one that unmaps a window starts it again, with a configure.
            window.toplevel.tell_again();
        } else if shown && !window.mapped {
            if let Some(window) = self.window_mut(id) {
                window.mapped = true;
            }
            self.changed = true;
            self.focus(id);
        }
        self.follow_resize(id);
        self.flush_queued_size(id);
        true
    }

    /// Brings a window to the front and gives it the keyboard. Says whether there is such a window.
    pub(crate) fn focus(&mut self, id: WindowId) -> bool {
        let Some(index) = self.windows.iter().position(|window| window.id == id) else {
            return false;
        };
        let mut window = self.windows.remove(index);
        window.minimized = false;
        let keyboard = KeyboardFocus::from(&window.toplevel);
        let mapped = window.mapped;
        self.windows.push(window);
        self.raise_x11(id);
        // A client is not asked to show itself: the keyboard comes with its first picture.
        if mapped && self.focused != Some(id) {
            self.dismiss_popups();
            self.set_focus(Some((id, keyboard)));
        }
        true
    }

    /// After the window with the keyboard went away, the front one of the others gets it.
    pub(crate) fn focus_front_if_lost(&mut self) {
        let has_focus = |window: &Window| self.focused == Some(window.id) && window.is_visible();
        if self.focused.is_none() || self.windows.iter().any(has_focus) {
            return;
        }
        let front = self.windows.iter().rev().find(|window| window.is_visible());
        let front = front.map(|window| (window.id, KeyboardFocus::from(&window.toplevel)));
        self.dismiss_popups();
        self.set_focus(front);
    }

    fn set_focus(&mut self, focus: Option<(WindowId, KeyboardFocus)>) {
        let (id, focus) = focus.unzip();
        self.changed = true;
        self.focused = id;
        for window in &self.windows {
            window.toplevel.set_active(Some(window.id) == id);
            window.toplevel.tell();
        }
        let keyboard = self.keyboard.clone();
        keyboard.set_focus(self, focus, SERIAL_COUNTER.next_serial());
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

    /// Asks the client for another size of its window, coalescing rapid resize updates while a
    /// previous configure is still unacked so slow clients never accumulate configure backlogs.
    pub(crate) fn ask_size(&mut self, id: WindowId, size: Size<i32, Logical>) -> bool {
        let Some(window) = self.window_mut(id) else {
            return false;
        };
        let size = window.toplevel.within_limits(size);
        if let Some((serial, pending_size, sent_at)) = window.pending_configure {
            let answered = window.toplevel.has_answered(serial, pending_size);
            if !answered && sent_at.elapsed() < RESIZE_CONFIGURE_TIMEOUT {
                if pending_size != size {
                    window.queued_size = Some(size);
                }
                return true;
            }
            window.pending_configure = None;
        }
        window.queued_size = None;
        window.toplevel.set_size(Some(size));
        if let Some(serial) = window.toplevel.tell() {
            window.pending_configure = Some((Some(serial), size, Instant::now()));
        }
        true
    }

    fn flush_queued_size(&mut self, id: WindowId) {
        let next_size = {
            let Some(window) = self.window_mut(id) else {
                return;
            };
            if let Some((serial, pending_size, sent_at)) = window.pending_configure {
                let answered = window.toplevel.has_answered(serial, pending_size);
                if !answered && sent_at.elapsed() < RESIZE_CONFIGURE_TIMEOUT {
                    return;
                }
                window.pending_configure = None;
            }
            window.queued_size.take()
        };
        if let Some(size) = next_size {
            self.ask_size(id, size);
        }
    }

    /// The one window the pointer can be on.
    pub(crate) fn aimed_window(&self) -> Option<WindowId> {
        match self.aim {
            Aim::Window(id) => Some(id),
            Aim::Everywhere | Aim::Nowhere => None,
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
        window.toplevel.set_resizing(true);
        self.ask_size(id, size);
    }

    pub(crate) fn end_resize(&mut self, id: WindowId) {
        let Some(window) = self.window_mut(id) else {
            return;
        };
        if let Some(queued) = window.queued_size.take() {
            window.toplevel.set_size(Some(queued));
        }
        window.pending_configure = None;
        window.toplevel.set_resizing(false);
        if let Some(resize) = &mut window.resize {
            resize.last = Some(window.toplevel.tell_again());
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
        let done = resize
            .last
            .is_some_and(|last| window.toplevel.has_answered(last, size));
        let Some(window) = self.window_mut(id) else {
            return;
        };
        let mut position = window.position;
        if resize.edges.left {
            position.x = resize.from.loc.x + resize.from.size.w - size.w;
        }
        if resize.edges.top {
            position.y = resize.from.loc.y + resize.from.size.h - size.h;
        }
        window.move_to(position);
        if done {
            window.resize = None;
        }
    }

    pub(crate) fn record_frame_wish(&self, toplevel: &ToplevelSurface, wish: Option<Mode>) {
        with_states(toplevel.wl_surface(), |states| {
            let cell = states
                .data_map
                .get_or_insert_threadsafe(ClientFrameWish::default);
            let mut guard = cell
                .0
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            *guard = wish;
        });
    }

    fn frame_wish(toplevel: &ToplevelSurface) -> Option<Mode> {
        with_states(toplevel.wl_surface(), |states| {
            let cell = states.data_map.get::<ClientFrameWish>()?;
            *cell
                .0
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
        })
    }

    fn is_shell_app(app_id: Option<&str>) -> bool {
        app_id.is_some_and(|id| id.starts_with("com.kazumigx.yuzuos."))
    }

    pub(crate) fn effective_frame_mode(&self, wish: Option<Mode>) -> Mode {
        match self.decoration_policy {
            DecorationPolicy::ForceServer => Mode::ServerSide,
            DecorationPolicy::PreferServer | DecorationPolicy::FollowClient => {
                wish.unwrap_or(Mode::ServerSide)
            }
        }
    }

    pub(crate) fn effective_frame_mode_for(
        &self,
        toplevel: &ToplevelSurface,
        wish: Option<Mode>,
    ) -> Mode {
        if self.decoration_policy == DecorationPolicy::ForceServer
            && Self::is_shell_app(Self::toplevel_app_id(toplevel).as_deref())
        {
            return wish.unwrap_or(Mode::ClientSide);
        }
        self.effective_frame_mode(wish)
    }

    fn toplevel_app_id(toplevel: &ToplevelSurface) -> Option<String> {
        with_states(toplevel.wl_surface(), |states| {
            states
                .data_map
                .get::<smithay::wayland::shell::xdg::XdgToplevelSurfaceData>()
                .and_then(|data| data.lock().ok().and_then(|d| d.app_id.clone()))
        })
    }

    /// Updates how server-side vs client-side decorations are granted and re-configures open windows.
    pub(crate) fn set_decoration_policy(&mut self, policy: DecorationPolicy) {
        if self.decoration_policy == policy {
            return;
        }
        self.decoration_policy = policy;
        let toplevels: Vec<ToplevelSurface> = self
            .windows
            .iter()
            .filter_map(|window| match &window.toplevel {
                Toplevel::Wayland(toplevel) => Some(toplevel.clone()),
                Toplevel::X11 { .. } => None,
            })
            .collect();
        for toplevel in toplevels {
            let mode = self.effective_frame_mode_for(&toplevel, Self::frame_wish(&toplevel));
            self.set_frame(&toplevel, mode);
        }
        self.changed = true;
    }

    /// Who draws the frame of a window: the shell, unless the client insists on doing it.
    pub(crate) fn set_frame(&mut self, toplevel: &ToplevelSurface, mode: Mode) {
        toplevel.with_pending_state(|state| state.decoration_mode = Some(mode));
        if toplevel.is_initial_configure_sent() {
            toplevel.send_pending_configure();
        }
    }
}
