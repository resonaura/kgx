// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Who has the keyboard. The X server wants to be told too when it is one of its windows.

use std::borrow::Cow;

use smithay::backend::input::KeyState;
use smithay::desktop::PopupKind;
use smithay::input::Seat;
use smithay::input::keyboard::{KeyboardTarget, KeysymHandle, ModifiersState};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::backend::ObjectId;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{IsAlive, Serial};
use smithay::wayland::seat::WaylandFocus;
use smithay::xwayland::X11Surface;

use crate::state::State;
use crate::toplevel::Toplevel;

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct KeyboardFocus {
    pub(crate) surface: WlSurface,
    x11: Option<X11Surface>,
}

impl KeyboardFocus {
    pub(crate) fn is_x11(&self) -> bool {
        self.x11.is_some()
    }
}

impl From<&Toplevel> for KeyboardFocus {
    fn from(toplevel: &Toplevel) -> Self {
        Self {
            surface: toplevel.surface().clone(),
            x11: match toplevel {
                Toplevel::Wayland(_) => None,
                Toplevel::X11 { window, .. } => Some(window.clone()),
            },
        }
    }
}

impl From<WlSurface> for KeyboardFocus {
    fn from(surface: WlSurface) -> Self {
        Self { surface, x11: None }
    }
}

impl From<PopupKind> for KeyboardFocus {
    fn from(popup: PopupKind) -> Self {
        popup.wl_surface().clone().into()
    }
}

impl From<KeyboardFocus> for WlSurface {
    fn from(focus: KeyboardFocus) -> Self {
        focus.surface
    }
}

impl IsAlive for KeyboardFocus {
    fn alive(&self) -> bool {
        self.surface.is_alive()
    }
}

impl WaylandFocus for KeyboardFocus {
    fn wl_surface(&self) -> Option<Cow<'_, WlSurface>> {
        Some(Cow::Borrowed(&self.surface))
    }

    fn same_client_as(&self, id: &ObjectId) -> bool {
        self.surface.id().same_client_as(id)
    }
}

impl KeyboardTarget<State> for KeyboardFocus {
    fn enter(
        &self,
        seat: &Seat<State>,
        state: &mut State,
        keys: Vec<KeysymHandle<'_>>,
        serial: Serial,
    ) {
        match &self.x11 {
            Some(window) => window.enter(seat, state, keys, serial),
            None => KeyboardTarget::enter(&self.surface, seat, state, keys, serial),
        }
    }

    fn leave(&self, seat: &Seat<State>, state: &mut State, serial: Serial) {
        match &self.x11 {
            Some(window) => window.leave(seat, state, serial),
            None => KeyboardTarget::leave(&self.surface, seat, state, serial),
        }
    }

    fn key(
        &self,
        seat: &Seat<State>,
        state: &mut State,
        key: KeysymHandle<'_>,
        pressed: KeyState,
        serial: Serial,
        time: u32,
    ) {
        match &self.x11 {
            Some(window) => window.key(seat, state, key, pressed, serial, time),
            None => KeyboardTarget::key(&self.surface, seat, state, key, pressed, serial, time),
        }
    }

    fn modifiers(
        &self,
        seat: &Seat<State>,
        state: &mut State,
        modifiers: ModifiersState,
        serial: Serial,
    ) {
        match &self.x11 {
            Some(window) => window.modifiers(seat, state, modifiers, serial),
            None => KeyboardTarget::modifiers(&self.surface, seat, state, modifiers, serial),
        }
    }
}
