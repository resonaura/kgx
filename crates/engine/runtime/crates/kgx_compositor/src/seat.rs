// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What belongs to the user rather than to one window: focus, the cursor, the clipboard, dragged
//! data and the screen.

use smithay::input::pointer::CursorImageStatus;
use smithay::input::{Seat, SeatHandler, SeatState};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_data_source::WlDataSource;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::wayland::output::OutputHandler;
use smithay::wayland::selection::SelectionHandler;
use smithay::wayland::selection::data_device::{
    ClientDndGrabHandler, DataDeviceHandler, DataDeviceState, ServerDndGrabHandler,
    set_data_device_focus,
};
use smithay::wayland::selection::primary_selection::{
    PrimarySelectionHandler, PrimarySelectionState, set_primary_focus,
};
use smithay::wayland::tablet_manager::TabletSeatHandler;
use smithay::{
    delegate_cursor_shape, delegate_data_device, delegate_output, delegate_primary_selection,
    delegate_seat,
};

use crate::state::State;

/// How the pointer looks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Cursor {
    Hidden,
    /// One of the names CSS has for them. The shell draws it.
    Named(&'static str),
    /// The client draws it, and it is in the picture.
    Drawn,
}

impl State {
    pub(crate) fn cursor(&self) -> Cursor {
        match &self.cursor {
            CursorImageStatus::Hidden => Cursor::Hidden,
            CursorImageStatus::Named(icon) => Cursor::Named(icon.name()),
            CursorImageStatus::Surface(surface) if surface.is_alive() => Cursor::Drawn,
            CursorImageStatus::Surface(_) => Cursor::Named("default"),
        }
    }
}

impl SeatHandler for State {
    type KeyboardFocus = WlSurface;
    type PointerFocus = WlSurface;
    type TouchFocus = WlSurface;

    fn seat_state(&mut self) -> &mut SeatState<Self> {
        &mut self.seats
    }

    /// Only the client with the keyboard sees the clipboard.
    fn focus_changed(&mut self, seat: &Seat<Self>, focused: Option<&WlSurface>) {
        let client = focused.and_then(|surface| surface.client());
        set_data_device_focus(&self.display, seat, client.clone());
        set_primary_focus(&self.display, seat, client);
    }

    fn cursor_image(&mut self, _: &Seat<Self>, image: CursorImageStatus) {
        self.changed |= self.cursor != image;
        self.cursor = image;
    }
}

// There are no tablets. The protocol for the shapes of cursors asks for the type.
impl TabletSeatHandler for State {}

impl OutputHandler for State {}

impl SelectionHandler for State {
    type SelectionUserData = ();
}

impl DataDeviceHandler for State {
    fn data_device_state(&self) -> &DataDeviceState {
        &self.data_device
    }
}

impl PrimarySelectionHandler for State {
    fn primary_selection_state(&self) -> &PrimarySelectionState {
        &self.primary_selection
    }
}

impl ClientDndGrabHandler for State {
    fn started(&mut self, _: Option<WlDataSource>, icon: Option<WlSurface>, _: Seat<Self>) {
        self.drag_icon = icon;
    }

    fn dropped(&mut self, _: Option<WlSurface>, _: bool, _: Seat<Self>) {
        self.drag_icon = None;
    }
}

impl ServerDndGrabHandler for State {}

delegate_seat!(State);
delegate_output!(State);
delegate_data_device!(State);
delegate_primary_selection!(State);
delegate_cursor_shape!(State);
