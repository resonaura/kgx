// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Programs of X11. XWayland is a client that brings the pixels of all of them; beside that, the
//! compositor is their window manager.

use std::os::fd::OwnedFd;
use std::process::Stdio;

use anyhow::Context as _;
use smithay::delegate_xwayland_shell;
use smithay::input::Seat;
use smithay::reexports::wayland_server::Client;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Rectangle};
use smithay::wayland::selection::data_device::{
    clear_data_device_selection, current_data_device_selection_userdata,
    request_data_device_client_selection, set_data_device_selection,
};
use smithay::wayland::selection::primary_selection::{
    clear_primary_selection, current_primary_selection_userdata, request_primary_client_selection,
    set_primary_selection,
};
use smithay::wayland::selection::{SelectionHandler, SelectionSource, SelectionTarget};
use smithay::wayland::xwayland_shell::{XWaylandShellHandler, XWaylandShellState};
use smithay::xwayland::xwm::{Reorder, ResizeEdge, WmWindowProperty, X11Window, XwmId};
use smithay::xwayland::{X11Surface, X11Wm, XWayland, XWaylandEvent, XwmHandler};

use crate::compositor::Compositor;
use crate::state::State;
use crate::toplevel::Toplevel;
use crate::windows::{Edges, Fill, Window, WindowId};

/// XWayland, and what of it is not a window of the shell.
pub(crate) struct X11 {
    shell: XWaylandShellState,
    /// Which of the Wayland clients it is.
    pub(crate) client: Option<Client>,
    /// Once XWayland is ready.
    pub(crate) manager: Option<X11Wm>,
    display: Option<u32>,
    /// Menus, tooltips and the like. Their programs place them, from the back to the front.
    popups: Vec<(X11Surface, WlSurface)>,
}

/// The selection belongs to a program of X11.
#[derive(Clone, Copy, Debug)]
pub(crate) struct FromX11;

impl Compositor {
    /// Starts XWayland, for programs of X11. [`x11_display`](Self::x11_display) says when it is
    /// ready for them. It needs `Xwayland` 23.1 or newer on the `PATH`. It ends with the last
    /// program and starts again by itself, under the same number.
    pub fn start_xwayland(&mut self) -> anyhow::Result<()> {
        self.state.start_xwayland()
    }

    /// The number for the `DISPLAY` of programs of X11. Nothing while XWayland is not running.
    pub fn x11_display(&self) -> Option<u32> {
        self.state.x11.as_ref()?.display
    }
}

impl State {
    fn start_xwayland(&mut self) -> anyhow::Result<()> {
        if self.x11.is_none() {
            self.x11 = Some(X11 {
                shell: XWaylandShellState::new::<Self>(&self.display),
                client: None,
                manager: None,
                display: None,
                popups: Vec::new(),
            });
            let started = self.spawn_xwayland(None);
            if started.is_err() {
                self.stop_x11();
            }
            return started;
        }
        Ok(())
    }

    /// Forgets XWayland, so that a shell may start it again.
    fn stop_x11(&mut self) {
        self.stop_xdnd();
        if let Some(x11) = self.x11.take() {
            self.display.remove_global::<Self>(x11.shell.global());
        }
        self.changed = true;
    }

    fn spawn_xwayland(&mut self, display: Option<u32>) -> anyhow::Result<()> {
        let no_variables = std::iter::empty::<(String, String)>();
        let (server, client) = XWayland::spawn(
            &self.display,
            display,
            no_variables,
            true,
            Stdio::null(),
            Stdio::null(),
            |_| (),
        )
        .context("starting Xwayland")?;
        self.scale_xwayland(&client, self.scale());
        if let Some(x11) = &mut self.x11 {
            x11.client = Some(client.clone());
        }
        self.events
            .insert_source(server, move |event, (), state| match event {
                XWaylandEvent::Ready {
                    x11_socket,
                    display_number,
                } => {
                    let manager = X11Wm::start_wm(state.events.clone(), x11_socket, client.clone());
                    match (manager, &mut state.x11) {
                        (Ok(manager), Some(x11)) => {
                            x11.manager = Some(manager);
                            x11.display = Some(display_number);
                        }
                        (Err(error), _) => {
                            log::warn!("no programs of X11: {error}");
                            state.stop_x11();
                        }
                        (Ok(_), None) => {}
                    }
                    state.scale_x11();
                    if let Some(display) = state.x11.as_ref().and_then(|x11| x11.display) {
                        state.start_xdnd(display);
                    }
                    state.changed = true;
                }
                XWaylandEvent::Error => {
                    log::warn!("no programs of X11: Xwayland has ended while it started");
                    state.stop_x11();
                }
            })
            .map_err(|error| anyhow::anyhow!("watching Xwayland: {error}"))?;
        Ok(())
    }

    /// The menus of a window of X11, and where they begin in the picture. The X server knows the
    /// window where the shell has last put it, and its menus beside that.
    pub(crate) fn x11_popups(&self, window: &Window) -> Vec<(WlSurface, Point<i32, Logical>)> {
        let (Toplevel::X11 { window: parent, .. }, Some(x11)) = (&window.toplevel, &self.x11)
        else {
            return Vec::new();
        };
        let from = parent.geometry().loc;
        let popups = x11.popups.iter();
        popups
            .filter(|(popup, _)| self.x11_parent(popup) == Some(window.id))
            .map(|(popup, surface)| {
                let place = window.position + popup.geometry().loc - from;
                (surface.clone(), place)
            })
            .collect()
    }

    /// The window a menu belongs to: the one it names, or else the one the user works with.
    fn x11_parent(&self, popup: &X11Surface) -> Option<WindowId> {
        let of_x11 = self
            .windows
            .iter()
            .filter_map(|window| match &window.toplevel {
                Toplevel::X11 { window: x11, .. } => Some((window.id, x11)),
                Toplevel::Wayland(_) => None,
            });
        let mut named = None;
        let mut same_program = None;
        let mut front = None;
        for (id, window) in of_x11 {
            if popup.is_transient_for() == Some(window.window_id()) {
                named = Some(id);
            }
            if popup.pid().is_some() && popup.pid() == window.pid() {
                same_program = Some(id);
            }
            front = Some(id);
        }
        named.or(same_program).or(front)
    }

    fn x11_window(&self, window: &X11Surface) -> Option<&Window> {
        self.windows
            .iter()
            .find(|known| matches!(&known.toplevel, Toplevel::X11 { window: x11, .. } if x11.window_id() == window.window_id()))
    }

    fn forget_x11(&mut self, window: &X11Surface) {
        self.x11_appmenus.remove(&window.window_id());
        if let Some(x11) = &mut self.x11 {
            x11.popups
                .retain(|(popup, _)| popup.window_id() != window.window_id());
        }
        if let Some(id) = self.x11_window(window).map(|window| window.id) {
            self.remove_window(id);
        }
        self.changed = true;
    }

    /// Puts a window in front of the others for the X server too.
    pub(crate) fn raise_x11(&mut self, id: WindowId) {
        let window = self.window(id).and_then(|window| match &window.toplevel {
            Toplevel::X11 { window, .. } => Some(window.clone()),
            Toplevel::Wayland(_) => None,
        });
        let Some(window) = window else {
            return;
        };
        let xid = window.window_id();
        if let Some(manager) = self.x11.as_mut().and_then(|x11| x11.manager.as_mut())
            && let Err(error) = manager.raise_window(&window)
        {
            log::debug!("a window of X11 was not raised: {error}");
        }
        self.refresh_x11_appmenu(xid);
    }

    fn fill_x11(&mut self, window: &X11Surface, fill: Fill, on: bool) {
        if let Some(id) = self.x11_window(window).map(|window| window.id) {
            self.fill_screen(id, fill, on);
        }
    }
}

impl XWaylandShellHandler for State {
    fn xwayland_shell_state(&mut self) -> &mut XWaylandShellState {
        let x11 = self.x11.as_mut();
        &mut x11.expect("only Xwayland sees the protocol").shell
    }

    /// Now it is known which pixels belong to a window.
    fn surface_associated(&mut self, _: XwmId, surface: WlSurface, window: X11Surface) {
        if window.is_override_redirect() {
            if let Some(x11) = &mut self.x11 {
                x11.popups.push((window, surface));
            }
        } else {
            let xid = window.window_id();
            let toplevel = Toplevel::X11 {
                window,
                surface: surface.clone(),
            };
            self.add_window(toplevel);
            self.refresh_x11_appmenu(xid);
            // The pixels may have been there first.
            self.window_committed(&surface, false);
        }
        self.changed = true;
    }
}

impl XwmHandler for State {
    fn xwm_state(&mut self, _: XwmId) -> &mut X11Wm {
        let x11 = self.x11.as_mut();
        x11.and_then(|x11| x11.manager.as_mut())
            .expect("it is asked for by the events of the manager")
    }

    fn new_window(&mut self, _: XwmId, _: X11Surface) {}

    fn new_override_redirect_window(&mut self, _: XwmId, _: X11Surface) {}

    fn map_window_request(&mut self, _: XwmId, window: X11Surface) {
        // New windows begin where those of Wayland do. The shell places them.
        let geometry = Rectangle::from_size(window.geometry().size);
        let shown = window
            .configure(geometry)
            .and_then(|()| window.set_mapped(true));
        if let Err(error) = shown {
            log::debug!("a window of X11 was not shown: {error}");
        }
    }

    fn mapped_override_redirect_window(&mut self, _: XwmId, _: X11Surface) {}

    fn unmapped_window(&mut self, _: XwmId, window: X11Surface) {
        self.forget_x11(&window);
        if !window.is_override_redirect()
            && let Err(error) = window.set_mapped(false)
        {
            log::debug!("a window of X11 was not hidden: {error}");
        }
    }

    fn destroyed_window(&mut self, _: XwmId, window: X11Surface) {
        self.forget_x11(&window);
    }

    /// A program may choose its size, but not while it fills the screen, and not its place.
    fn configure_request(
        &mut self,
        _: XwmId,
        window: X11Surface,
        _: Option<i32>,
        _: Option<i32>,
        width: Option<u32>,
        height: Option<u32>,
        _: Option<Reorder>,
    ) {
        let mut geometry = window.geometry();
        if self
            .x11_window(&window)
            .is_none_or(|window| self.is_loose(window.id))
        {
            geometry.size.w = width.map_or(geometry.size.w, |width| width as i32);
            geometry.size.h = height.map_or(geometry.size.h, |height| height as i32);
        }
        if let Err(error) = window.configure(geometry) {
            log::debug!("a window of X11 has not got its size: {error}");
        }
    }

    fn configure_notify(
        &mut self,
        _: XwmId,
        _: X11Surface,
        _: Rectangle<i32, Logical>,
        _: Option<X11Window>,
    ) {
        self.changed = true;
    }

    fn property_notify(&mut self, _: XwmId, window: X11Surface, _: WmWindowProperty) {
        self.refresh_x11_appmenu(window.window_id());
        self.changed = true;
    }

    fn maximize_request(&mut self, _: XwmId, window: X11Surface) {
        self.fill_x11(&window, Fill::Maximized, true);
    }

    fn unmaximize_request(&mut self, _: XwmId, window: X11Surface) {
        self.fill_x11(&window, Fill::Maximized, false);
    }

    fn fullscreen_request(&mut self, _: XwmId, window: X11Surface) {
        self.fill_x11(&window, Fill::Fullscreen, true);
    }

    fn unfullscreen_request(&mut self, _: XwmId, window: X11Surface) {
        self.fill_x11(&window, Fill::Fullscreen, false);
    }

    fn minimize_request(&mut self, _: XwmId, window: X11Surface) {
        if let Some(id) = self.x11_window(&window).map(|window| window.id) {
            self.minimize(id);
        }
    }

    fn unminimize_request(&mut self, _: XwmId, window: X11Surface) {
        if let Some(id) = self.x11_window(&window).map(|window| window.id) {
            self.focus(id);
        }
    }

    fn resize_request(&mut self, _: XwmId, window: X11Surface, _: u32, edge: ResizeEdge) {
        if let Some(surface) = window.wl_surface() {
            let edges = Edges {
                left: matches!(
                    edge,
                    ResizeEdge::Left | ResizeEdge::TopLeft | ResizeEdge::BottomLeft
                ),
                right: matches!(
                    edge,
                    ResizeEdge::Right | ResizeEdge::TopRight | ResizeEdge::BottomRight
                ),
                top: matches!(
                    edge,
                    ResizeEdge::Top | ResizeEdge::TopLeft | ResizeEdge::TopRight
                ),
                bottom: matches!(
                    edge,
                    ResizeEdge::Bottom | ResizeEdge::BottomLeft | ResizeEdge::BottomRight
                ),
            };
            // Unlike a client of Wayland, it does not say which press it means.
            self.resize_window(&surface, None, edges);
        }
    }

    fn move_request(&mut self, _: XwmId, window: X11Surface, _: u32) {
        if let Some(surface) = window.wl_surface() {
            self.drag_window(&surface, None);
        }
    }

    /// Only the program with the keyboard sees the clipboard, as in Wayland.
    fn allow_selection_access(&mut self, _: XwmId, _: SelectionTarget) -> bool {
        let focus = self.keyboard.current_focus();
        focus.is_some_and(|focus| focus.is_x11())
    }

    fn send_selection(&mut self, _: XwmId, target: SelectionTarget, kind: String, to: OwnedFd) {
        let result = match target {
            SelectionTarget::Clipboard => {
                request_data_device_client_selection(&self.seat, kind, to)
                    .map_err(|error| error.to_string())
            }
            SelectionTarget::Primary => request_primary_client_selection(&self.seat, kind, to)
                .map_err(|error| error.to_string()),
        };
        if let Err(error) = result {
            log::debug!("a program of X11 does not get the clipboard: {error}");
        }
    }

    fn new_selection(&mut self, _: XwmId, target: SelectionTarget, kinds: Vec<String>) {
        match target {
            SelectionTarget::Clipboard => {
                set_data_device_selection(&self.display, &self.seat, kinds, FromX11);
            }
            SelectionTarget::Primary => {
                set_primary_selection(&self.display, &self.seat, kinds, FromX11);
            }
        }
    }

    fn cleared_selection(&mut self, _: XwmId, target: SelectionTarget) {
        match target {
            SelectionTarget::Clipboard => {
                if current_data_device_selection_userdata(&self.seat).is_some() {
                    clear_data_device_selection(&self.display, &self.seat);
                }
            }
            SelectionTarget::Primary => {
                if current_primary_selection_userdata(&self.seat).is_some() {
                    clear_primary_selection(&self.display, &self.seat);
                }
            }
        }
    }

    /// XWayland has ended with its last program, or has crashed. The next program finds a new one.
    fn disconnected(&mut self, _: XwmId) {
        self.stop_xdnd();
        let mut display = None;
        if let Some(x11) = &mut self.x11 {
            display = x11.display.take();
            x11.manager = None;
            x11.popups.clear();
        }
        self.events.insert_idle(move |state| {
            if state.x11.is_some()
                && let Err(error) = state.spawn_xwayland(display)
            {
                log::warn!("no more programs of X11: {error:#}");
                state.stop_x11();
            }
        });
        let gone = self
            .windows
            .iter()
            .filter(|window| matches!(window.toplevel, Toplevel::X11 { .. }));
        for id in gone.map(|window| window.id).collect::<Vec<_>>() {
            self.remove_window(id);
        }
    }
}

impl SelectionHandler for State {
    type SelectionUserData = FromX11;

    /// A client of Wayland has copied something.
    fn new_selection(
        &mut self,
        target: SelectionTarget,
        source: Option<SelectionSource>,
        _: Seat<Self>,
    ) {
        let manager = self.x11.as_mut().and_then(|x11| x11.manager.as_mut());
        if let Some(manager) = manager
            && let Err(error) =
                manager.new_selection(target, source.map(|source| source.mime_types()))
        {
            log::debug!("the programs of X11 do not see the clipboard: {error}");
        }
    }

    /// A client of Wayland pastes what a program of X11 has copied.
    fn send_selection(
        &mut self,
        target: SelectionTarget,
        kind: String,
        to: OwnedFd,
        _: Seat<Self>,
        _: &FromX11,
    ) {
        let events = self.events.clone();
        let manager = self.x11.as_mut().and_then(|x11| x11.manager.as_mut());
        if let Some(manager) = manager
            && let Err(error) = manager.send_selection(target, kind, to, events)
        {
            log::debug!("the clipboard of X11 is not read: {error}");
        }
    }
}

delegate_xwayland_shell!(State);
