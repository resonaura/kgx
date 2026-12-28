// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Data that is dragged between programs of X11 and clients of Wayland. In X11 the programs
//! arrange that among themselves with messages (`XdndEnter` and so on, version 5), so the
//! compositor has a window among theirs, which speaks for all clients of Wayland.

use std::sync::Arc;

use anyhow::Context as _;
use smithay::reexports::calloop::channel::Event as FromServer;
use smithay::reexports::calloop::generic::Generic;
use smithay::reexports::calloop::{Interest, Mode, PostAction, RegistrationToken};
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{Client, Resource as _};
use smithay::reexports::x11rb;
use smithay::utils::x11rb::X11Source;
use smithay::utils::{Logical, Point};
use wayland_client::protocol::wl_data_device_manager::DndAction;
use x11rb::connection::Connection as _;
use x11rb::protocol::Event;
use x11rb::protocol::xfixes::{ClientDisconnectFlags, ConnectionExt as _, SelectionEventMask};
use x11rb::protocol::xproto::{
    AtomEnum, ClientMessageEvent, ConfigureWindowAux, ConnectionExt as _, CreateWindowAux,
    EventMask, PropMode, StackMode, Window as XWindow, WindowClass,
};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

use crate::bridge::{Bridge, Told};
use crate::from_x11::FromX11;
use crate::paint::Hit;
use crate::state::State;
use crate::to_x11::ToX11;
use crate::toplevel::Toplevel;

x11rb::atom_manager! {
    pub(crate) Atoms: AtomsCookie {
        XdndAware,
        XdndSelection,
        XdndEnter,
        XdndPosition,
        XdndStatus,
        XdndLeave,
        XdndDrop,
        XdndFinished,
        XdndTypeList,
        XdndActionCopy,
        XdndActionMove,
        TARGETS,
        UTF8_STRING,
        INCR,
        DATA: b"_KGX_DRAGGED",
        CLOSE: b"_KGX_CLOSE",
        KDE_APPMENU_SERVICE: b"_KDE_NET_WM_APPMENU_SERVICE_NAME",
        KDE_APPMENU_PATH: b"_KDE_NET_WM_APPMENU_OBJECT_PATH",
        GTK_UNIQUE_BUS_NAME: b"_GTK_UNIQUE_BUS_NAME",
        GTK_APPLICATION_ID: b"_GTK_APPLICATION_ID",
        GTK_MENUBAR_PATH: b"_GTK_MENUBAR_OBJECT_PATH",
        GTK_APPLICATION_PATH: b"_GTK_APPLICATION_OBJECT_PATH",
        GTK_WINDOW_PATH: b"_GTK_WINDOW_OBJECT_PATH",
    }
}

/// What a client of Wayland calls the text that is `UTF8_STRING` in X11.
pub(crate) const TEXT: &str = "text/plain;charset=utf-8";
/// Larger than any screen.
const EVERYTHING: u16 = 16_384;

pub(crate) struct Xdnd {
    pub(crate) server: Arc<RustConnection>,
    pub(crate) atoms: Atoms,
    /// The window that speaks for Wayland.
    pub(crate) window: XWindow,
    /// It lies over all others, for the program that drags to find it under the pointer.
    is_mapped: bool,
    pub(crate) bridge: Bridge,
    /// How the compositor knows the bridge, and the surface that stands for windows of X11.
    client: Client,
    surface: Option<WlSurface>,
    sources: [RegistrationToken; 2],
    pub(crate) from: Option<FromX11>,
    pub(crate) to: Option<ToX11>,
    /// The window of X11 under the pointer while a client drags, and where that is for X11.
    pub(crate) over: Option<(XWindow, (i32, i32))>,
}

impl Xdnd {
    /// A message of Xdnd. The first number always says who sends it.
    pub(crate) fn tell(&self, to: XWindow, kind: u32, rest: [u32; 4]) -> anyhow::Result<()> {
        let [a, b, c, d] = rest;
        let message = ClientMessageEvent::new(32, to, kind, [self.window, a, b, c, d]);
        self.server
            .send_event(false, to, EventMask::NO_EVENT, message)?;
        self.server.flush()?;
        Ok(())
    }

    pub(crate) fn action_atom(&self, action: DndAction) -> u32 {
        if action.contains(DndAction::Move) {
            self.atoms.XdndActionMove
        } else if action.contains(DndAction::Copy) {
            self.atoms.XdndActionCopy
        } else {
            x11rb::NONE
        }
    }

    pub(crate) fn cover(&mut self, on: bool) -> anyhow::Result<()> {
        if self.is_mapped == on {
            return Ok(());
        }
        self.is_mapped = on;
        if on {
            let above = ConfigureWindowAux::new().stack_mode(StackMode::ABOVE);
            self.server.configure_window(self.window, &above)?;
            self.server.map_window(self.window)?;
        } else {
            self.server.unmap_window(self.window)?;
        }
        self.server.flush()?;
        Ok(())
    }
}

impl State {
    /// Once XWayland is ready.
    pub(crate) fn start_xdnd(&mut self, display: u32) {
        self.stop_xdnd();
        match self.connect_xdnd(display) {
            Ok(xdnd) => self.xdnd = Some(xdnd),
            Err(error) => log::warn!("X11 and Wayland cannot drag to each other: {error:#}"),
        }
    }

    pub(crate) fn stop_xdnd(&mut self) {
        if let Some(xdnd) = self.xdnd.take() {
            for source in xdnd.sources {
                self.events.remove(source);
            }
        }
    }

    fn connect_xdnd(&mut self, display: u32) -> anyhow::Result<Xdnd> {
        let (server, screen) = RustConnection::connect(Some(&format!(":{display}")))?;
        let atoms = Atoms::new(&server)?.reply()?;
        // XWayland ends with its last program, and this is none.
        server.xfixes_query_version(6, 0)?.reply()?;
        server.xfixes_set_client_disconnect_mode(ClientDisconnectFlags::TERMINATE)?;
        let root = server.setup().roots[screen].root;
        let window = server.generate_id()?;
        server.create_window(
            0,
            window,
            root,
            0,
            0,
            EVERYTHING,
            EVERYTHING,
            0,
            WindowClass::INPUT_ONLY,
            x11rb::COPY_FROM_PARENT,
            &CreateWindowAux::new()
                .override_redirect(1)
                .event_mask(EventMask::PROPERTY_CHANGE),
        )?;
        let version = [5];
        server.change_property32(
            PropMode::REPLACE,
            window,
            atoms.XdndAware,
            AtomEnum::ATOM,
            &version,
        )?;
        let owners = SelectionEventMask::SET_SELECTION_OWNER;
        server.xfixes_select_selection_input(root, atoms.XdndSelection, owners)?;
        server.flush()?;

        let server = Arc::new(server);
        let (bridge, client, readable) = Bridge::new(&mut self.display)?;
        let messages = X11Source::new(server.clone(), window, atoms.CLOSE);
        let messages = self.events.insert_source(messages, |event, (), state| {
            if let FromServer::Msg(event) = event
                && let Err(error) = state.hear_x11(event)
            {
                log::debug!("a drag between X11 and Wayland fails: {error:#}");
            }
        });
        let messages = messages.map_err(|error| anyhow::anyhow!("watching X11: {error}"))?;
        let readable = Generic::new(readable, Interest::READ, Mode::Level);
        let told = self.events.insert_source(readable, |_, _, state| {
            Ok(match state.hear_bridge() {
                Ok(()) => PostAction::Continue,
                Err(error) => {
                    log::warn!("X11 and Wayland cannot drag to each other: {error:#}");
                    PostAction::Remove
                }
            })
        });
        let told = told
            .map_err(|error| anyhow::anyhow!("{error}"))
            .context("watching the bridge")?;
        Ok(Xdnd {
            server,
            atoms,
            window,
            is_mapped: false,
            bridge,
            client,
            surface: None,
            sources: [messages, told],
            from: None,
            to: None,
            over: None,
        })
    }

    fn hear_bridge(&mut self) -> anyhow::Result<()> {
        let Some(xdnd) = &mut self.xdnd else {
            return Ok(());
        };
        for told in xdnd.bridge.hear()? {
            let result = match told {
                Told::Offered(offer) => xdnd.take_offer(offer),
                Told::Left => xdnd.lose_offer(),
                Told::Dropped => xdnd.drop_offer(),
                Told::Wanted { kind, to } => xdnd.want(&kind, to),
                Told::Action(action) => xdnd.answer_source(|from| from.action = action),
                Told::Finished => xdnd.end_from_x11(true),
                Told::Cancelled => xdnd.end_from_x11(false),
            };
            if let Err(error) = result {
                log::debug!("a drag between X11 and Wayland fails: {error:#}");
            }
        }
        xdnd.bridge.flush();
        Ok(())
    }

    fn hear_x11(&mut self, event: Event) -> anyhow::Result<()> {
        let events = self.events.clone();
        let Some(xdnd) = &mut self.xdnd else {
            return Ok(());
        };
        match event {
            Event::XfixesSelectionNotify(taken)
                if taken.owner != x11rb::NONE && taken.owner != xdnd.window =>
            {
                self.begin_from_x11();
                Ok(())
            }
            Event::ClientMessage(message) if message.window == xdnd.window => {
                let atoms = xdnd.atoms;
                let data = message.data.as_data32();
                match message.type_ {
                    kind if kind == atoms.XdndEnter => xdnd.source_enters(data),
                    kind if kind == atoms.XdndPosition => xdnd.source_moves(data),
                    kind if kind == atoms.XdndDrop => xdnd.source_drops(data),
                    kind if kind == atoms.XdndStatus => xdnd.target_answers(data),
                    kind if kind == atoms.XdndFinished => xdnd.target_finishes(data),
                    _ => Ok(()),
                }
            }
            Event::SelectionNotify(notify) if notify.requestor == xdnd.window => {
                xdnd.receive(&events, notify.property)
            }
            Event::PropertyNotify(notify) if notify.window == xdnd.window => {
                xdnd.receive_part(&events, &notify)
            }
            Event::SelectionRequest(request) => xdnd.give(&events, request),
            _ => Ok(()),
        }
    }

    /// The bridge has made its surface.
    pub(crate) fn know_bridge(&mut self, surface: &WlSurface) {
        if let Some(xdnd) = &mut self.xdnd
            && surface.client().as_ref() == Some(&xdnd.client)
        {
            xdnd.surface = Some(surface.clone());
        }
    }

    /// The surface that hears of the pointer. While something is dragged, the bridge stands for
    /// the windows of X11.
    pub(crate) fn takes_pointer(&self, hit: Hit) -> Option<(WlSurface, Point<f64, Logical>)> {
        let found = Some((hit.surface, hit.origin));
        let window = self.window(hit.window);
        let is_x11 = window.is_some_and(|w| matches!(w.toplevel, Toplevel::X11 { .. }));
        let Some(xdnd) = self.xdnd.as_ref().filter(|_| is_x11) else {
            return found;
        };
        match &xdnd.from {
            // The programs of X11 arrange it without us.
            Some(from) if from.is_grabbed => None,
            None if self.drag.is_some() => Some((xdnd.surface.clone()?, hit.origin)),
            _ => found,
        }
    }

    /// The pointer moves. Whoever drags something, X11 has to know where it is.
    pub(crate) fn guide_x11(&mut self, location: Point<f64, Logical>) {
        if self.xdnd.is_none() || (self.drag.is_none() && !self.is_dragged_by_x11()) {
            return;
        }
        let hit = self.hit(location);
        let surface = hit.as_ref().map(|hit| hit.surface.clone());
        let window = hit.and_then(|hit| self.window(hit.window));
        let is_wayland = window.is_some_and(|w| matches!(w.toplevel, Toplevel::Wayland(_)));
        let over = window.and_then(|window| match &window.toplevel {
            Toplevel::X11 { window: x11, .. } => {
                let local = location - window.position.to_f64();
                let place = x11.geometry().loc.to_f64() + local;
                let place = place.upscale(self.scale()).to_i32_floor::<i32>();
                Some((x11.window_id(), (place.x, place.y)))
            }
            Toplevel::Wayland(_) => None,
        });
        self.move_held(location);
        let Some(xdnd) = &mut self.xdnd else {
            return;
        };
        let result = if xdnd.from.is_some() {
            xdnd.cover(is_wayland)
                .and_then(|()| xdnd.pass_over(surface))
        } else {
            xdnd.hover(over)
        };
        if let Err(error) = result {
            log::debug!("a drag between X11 and Wayland fails: {error:#}");
        }
        xdnd.bridge.flush();
    }
}
