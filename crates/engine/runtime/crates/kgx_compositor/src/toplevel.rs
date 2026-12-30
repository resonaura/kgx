// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a client calls its window. Programs of Wayland and of X11 say the same things in two
//! protocols, and nothing outside of this file has to know which.

use smithay::reexports::wayland_protocols::xdg::decoration::zv1::server::zxdg_toplevel_decoration_v1::Mode;
use smithay::reexports::wayland_protocols::xdg::shell::server::xdg_toplevel;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle, Serial, Size};
use smithay::wayland::compositor::with_states;
use smithay::wayland::shell::xdg::{SurfaceCachedState, ToplevelSurface, XdgToplevelSurfaceData};
use smithay::xwayland::X11Surface;

use crate::windows::Fill;

/// Which of the two protocols a program speaks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WindowKind {
    Wayland,
    /// Through XWayland.
    X11,
}

pub(crate) enum Toplevel {
    Wayland(ToplevelSurface),
    X11 {
        window: X11Surface,
        /// Where XWayland puts the pixels of the window.
        surface: WlSurface,
    },
}

impl Fill {
    fn state(self) -> xdg_toplevel::State {
        match self {
            Self::Maximized => xdg_toplevel::State::Maximized,
            Self::Fullscreen => xdg_toplevel::State::Fullscreen,
        }
    }
}

fn set(toplevel: &ToplevelSurface, state: xdg_toplevel::State, on: bool) {
    toplevel.with_pending_state(|pending| {
        if on {
            pending.states.set(state);
        } else {
            pending.states.unset(state);
        }
    });
}

/// It fails when XWayland is gone, and its windows go right after it.
fn told<E: std::fmt::Display>(result: Result<(), E>) {
    if let Err(error) = result {
        log::debug!("a window of X11 was not told something: {error}");
    }
}

fn not_empty(text: String) -> Option<String> {
    (!text.is_empty()).then_some(text)
}

impl Toplevel {
    pub(crate) fn surface(&self) -> &WlSurface {
        match self {
            Self::Wayland(toplevel) => toplevel.wl_surface(),
            Self::X11 { surface, .. } => surface,
        }
    }

    pub(crate) fn kind(&self) -> WindowKind {
        match self {
            Self::Wayland(_) => WindowKind::Wayland,
            Self::X11 { .. } => WindowKind::X11,
        }
    }

    /// The X11 window id (XID), if this window comes from XWayland.
    pub(crate) fn x11_window_id(&self) -> Option<u32> {
        match self {
            Self::Wayland(_) => None,
            Self::X11 { window, .. } => Some(window.window_id()),
        }
    }

    /// The title and the name of the program.
    pub(crate) fn names(&self) -> (Option<String>, Option<String>) {
        match self {
            Self::Wayland(toplevel) => with_states(toplevel.wl_surface(), |states| {
                let data = states.data_map.get::<XdgToplevelSurfaceData>();
                data.and_then(|data| data.lock().ok())
                    .map(|data| (data.title.clone(), data.app_id.clone()))
                    .unwrap_or_default()
            }),
            Self::X11 { window, .. } => (not_empty(window.title()), not_empty(window.class())),
        }
    }

    /// Whether the client leaves the frame to the shell.
    pub(crate) fn wants_frame(&self) -> bool {
        match self {
            Self::Wayland(toplevel) => {
                toplevel.current_state().decoration_mode == Some(Mode::ServerSide)
            }
            // Smithay calls a window decorated when its client asks for no frame.
            Self::X11 { window, .. } => !window.is_decorated(),
        }
    }

    /// Whether the client may be told something. In Wayland its first commit has to ask for it.
    pub(crate) fn has_started(&self) -> bool {
        match self {
            Self::Wayland(toplevel) => toplevel.is_initial_configure_sent(),
            Self::X11 { .. } => true,
        }
    }

    /// The client has taken its window off the picture, and may begin again.
    pub(crate) fn restart(&self) {
        if let Self::Wayland(toplevel) = self {
            toplevel.reset_initial_configure_sent();
        }
    }

    /// Whether the client may draw. In Wayland it gets an error if not.
    pub(crate) fn may_draw(&self) -> bool {
        match self {
            Self::Wayland(toplevel) => toplevel.ensure_configured(),
            Self::X11 { .. } => true,
        }
    }

    /// Whether the window is to fill the screen in this way.
    pub(crate) fn is_told(&self, fill: Fill) -> bool {
        match self {
            Self::Wayland(toplevel) => {
                toplevel.with_pending_state(|pending| pending.states.contains(fill.state()))
            }
            Self::X11 { .. } => self.is(fill),
        }
    }

    /// Whether the client has drawn the window so that it fills the screen in this way.
    pub(crate) fn is(&self, fill: Fill) -> bool {
        match (self, fill) {
            (Self::Wayland(toplevel), _) => toplevel.current_state().states.contains(fill.state()),
            (Self::X11 { window, .. }, Fill::Maximized) => window.is_maximized(),
            (Self::X11 { window, .. }, Fill::Fullscreen) => window.is_fullscreen(),
        }
    }

    pub(crate) fn set_fill(&self, fill: Fill, on: bool) {
        match (self, fill) {
            (Self::Wayland(toplevel), _) => set(toplevel, fill.state(), on),
            (Self::X11 { window, .. }, Fill::Maximized) => told(window.set_maximized(on)),
            (Self::X11 { window, .. }, Fill::Fullscreen) => told(window.set_fullscreen(on)),
        }
    }

    pub(crate) fn set_active(&self, on: bool) {
        match self {
            Self::Wayland(toplevel) => set(toplevel, xdg_toplevel::State::Activated, on),
            Self::X11 { window, .. } => told(window.set_activated(on)),
        }
    }

    pub(crate) fn set_resizing(&self, on: bool) {
        if let Self::Wayland(toplevel) = self {
            set(toplevel, xdg_toplevel::State::Resizing, on);
        }
    }

    /// The room there is. X11 programs ask the screen.
    pub(crate) fn set_bounds(&self, size: Size<i32, Logical>) {
        if let Self::Wayland(toplevel) = self {
            toplevel.with_pending_state(|state| state.bounds = Some(size));
        }
    }

    /// Nothing lets the client choose.
    pub(crate) fn set_size(&self, size: Option<Size<i32, Logical>>) {
        match (self, size) {
            (Self::Wayland(toplevel), _) => {
                toplevel.with_pending_state(|state| state.size = size);
            }
            (Self::X11 { window, .. }, Some(size)) => {
                told(window.configure(Rectangle::new(window.geometry().loc, size)));
            }
            (Self::X11 { .. }, None) => {}
        }
    }

    /// Wayland programs do not know where they are. Those of X11 open their menus by it.
    pub(crate) fn moved(&self, to: Point<i32, Logical>) {
        if let Self::X11 { window, .. } = self {
            let geometry = window.geometry();
            if geometry.loc != to {
                told(window.configure(Rectangle::new(to, geometry.size)));
            }
        }
    }

    /// Sends what was set, if the client may be told and it is something new. X11 has no such
    /// step.
    pub(crate) fn tell(&self) -> Option<Serial> {
        if let Self::Wayland(toplevel) = self
            && toplevel.is_initial_configure_sent()
        {
            return toplevel.send_pending_configure();
        }
        None
    }

    /// Sends what was set, also when it is nothing new. The client answers with this number.
    pub(crate) fn tell_again(&self) -> Option<Serial> {
        match self {
            Self::Wayland(toplevel) => Some(toplevel.send_configure()),
            Self::X11 { .. } => None,
        }
    }

    /// Whether what is drawn is an answer to this number, or to a later one.
    pub(crate) fn has_answered(&self, serial: Option<Serial>, size: Size<i32, Logical>) -> bool {
        match (self, serial) {
            (Self::Wayland(toplevel), Some(serial)) => {
                let drawn = with_states(toplevel.wl_surface(), |states| {
                    let data = states.data_map.get::<XdgToplevelSurfaceData>()?;
                    data.lock().ok()?.current_serial
                });
                drawn.is_some_and(|drawn| drawn.is_no_older_than(&serial))
            }
            (Self::X11 { window, .. }, _) => window.geometry().size == size,
            (Self::Wayland(_), None) => true,
        }
    }

    pub(crate) fn close(&self) {
        match self {
            Self::Wayland(toplevel) => toplevel.send_close(),
            Self::X11 { window, .. } => told(window.close()),
        }
    }

    /// A size between the smallest and the largest one the client allows. Zero means no limit.
    pub(crate) fn within_limits(&self, size: Size<i32, Logical>) -> Size<i32, Logical> {
        let (min, max) = match self {
            Self::Wayland(toplevel) => with_states(toplevel.wl_surface(), |states| {
                let mut cached = states.cached_state.get::<SurfaceCachedState>();
                let state = cached.current();
                (state.min_size, state.max_size)
            }),
            Self::X11 { window, .. } => (
                window.min_size().unwrap_or_default(),
                window.max_size().unwrap_or_default(),
            ),
        };
        let clamp = |value: i32, min: i32, max: i32| {
            let value = if max > 0 { value.min(max) } else { value };
            value.max(min).max(1)
        };
        (clamp(size.w, min.w, max.w), clamp(size.h, min.h, max.h)).into()
    }
}
