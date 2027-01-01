// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What belongs to the user rather than to one window: focus, the cursor, the clipboard, dragged
//! data and the screen.

use smithay::input::pointer::{CursorImageStatus, CursorImageSurfaceData};
use smithay::input::{Seat, SeatHandler, SeatState};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_data_source::WlDataSource;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point};
use smithay::wayland::compositor::{SurfaceAttributes, with_states};
use smithay::wayland::output::OutputHandler;
use smithay::wayland::selection::data_device::{
    ClientDndGrabHandler, DataDeviceHandler, DataDeviceState, ServerDndGrabHandler,
    set_data_device_focus,
};
use smithay::wayland::selection::ext_data_control::{
    DataControlHandler as ExtDataControlHandler, DataControlState as ExtDataControlState,
};
use smithay::wayland::selection::primary_selection::{
    PrimarySelectionHandler, PrimarySelectionState, set_primary_focus,
};
use smithay::wayland::selection::wlr_data_control::{
    DataControlHandler as WlrDataControlHandler, DataControlState as WlrDataControlState,
};
use smithay::wayland::tablet_manager::TabletSeatHandler;
use smithay::{
    delegate_cursor_shape, delegate_data_control, delegate_data_device, delegate_ext_data_control,
    delegate_output, delegate_pointer_gestures, delegate_primary_selection, delegate_seat,
};

use crate::focus::KeyboardFocus;
use crate::paint::Tree;
use crate::pointer_focus::PointerFocus;
use crate::state::State;
use crate::windows::WindowId;

/// How the pointer looks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Cursor {
    Hidden,
    /// One of the names CSS has for them. The shell draws it.
    Named(&'static str),
    /// The client draws it, and it is in the picture, or on the element of the window.
    Drawn,
}

/// Data on its way from one client to another.
pub(crate) struct Drag {
    /// Where the user took it.
    pub(crate) window: Option<WindowId>,
    /// How it looks, as the client draws it, and where that begins beside the pointer.
    pub(crate) icon: Option<(WlSurface, Point<i32, Logical>)>,
}

impl State {
    /// A client moves the picture of its cursor, or of what is dragged, under the pointer.
    pub(crate) fn move_pointer_picture(&mut self, surface: &WlSurface) {
        let icon = self.drag.as_mut().and_then(|drag| drag.icon.as_mut());
        let icon = icon.filter(|(icon, _)| icon == surface);
        let is_cursor =
            matches!(&self.cursor, CursorImageStatus::Surface(cursor) if cursor == surface);
        if icon.is_none() && !is_cursor {
            return;
        }
        with_states(surface, |states| {
            let mut cached = states.cached_state.get::<SurfaceAttributes>();
            let Some(by) = cached.current().buffer_delta.take() else {
                return;
            };
            if let Some((_, place)) = icon {
                *place += by;
            } else if let Some(data) = states.data_map.get::<CursorImageSurfaceData>()
                && let Ok(mut cursor) = data.lock()
            {
                cursor.hotspot -= by;
            }
        });
    }

    /// What is dragged, and where it is when the pointer is at a place.
    pub(crate) fn icon_at(&self, place: Point<i32, Logical>) -> Option<Tree> {
        let (icon, offset) = self.drag.as_ref()?.icon.as_ref()?;
        Some((icon.clone(), place + *offset))
    }

    /// The same for the cursor, when its client draws it.
    pub(crate) fn cursor_at(&self, place: Point<i32, Logical>) -> Option<Tree> {
        let CursorImageStatus::Surface(cursor) = &self.cursor else {
            return None;
        };
        if !cursor.is_alive() {
            return None;
        }
        let hotspot = with_states(cursor, |states| {
            let data = states.data_map.get::<CursorImageSurfaceData>()?;
            Some(data.lock().ok()?.hotspot)
        });
        Some((cursor.clone(), place - hotspot.unwrap_or_default()))
    }

    /// Whether something in the picture moves with the pointer.
    pub(crate) fn pointer_has_picture(&self) -> bool {
        self.drag.is_some() || matches!(self.cursor, CursorImageStatus::Surface(_))
    }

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
    type KeyboardFocus = KeyboardFocus;
    type PointerFocus = PointerFocus;
    type TouchFocus = WlSurface;

    fn seat_state(&mut self) -> &mut SeatState<Self> {
        &mut self.seats
    }

    /// Only the client with the keyboard sees the clipboard.
    fn focus_changed(&mut self, seat: &Seat<Self>, focused: Option<&KeyboardFocus>) {
        let client = focused.and_then(|focus| focus.surface.client());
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

impl WlrDataControlHandler for State {
    fn data_control_state(&self) -> &WlrDataControlState {
        &self.wlr_data_control
    }
}

impl ExtDataControlHandler for State {
    fn data_control_state(&self) -> &ExtDataControlState {
        &self.ext_data_control
    }
}

impl ClientDndGrabHandler for State {
    fn started(
        &mut self,
        source: Option<WlDataSource>,
        icon: Option<WlSurface>,
        _: Seat<Self>,
    ) {
        // Under a pointer that rests there may be somebody who wants to hear of it.
        self.pointer_target = None;
        if self.is_dragged_by_x11() {
            self.grab_for_x11();
            return;
        }
        let window = self.aimed_window();
        let icon = icon.map(|icon| (icon, Point::default()));
        self.drag = Some(Drag { window, icon });
        self.read_dragged_files(source.as_ref());
        self.changed = true;
    }

    fn dropped(&mut self, _: Option<WlSurface>, _: bool, _: Seat<Self>) {
        self.drop_dragged_files();
        self.drag = None;
        self.changed = true;
    }
}

impl ServerDndGrabHandler for State {}

delegate_seat!(State);
delegate_output!(State);
delegate_data_device!(State);
delegate_primary_selection!(State);
delegate_data_control!(State);
delegate_ext_data_control!(State);
delegate_cursor_shape!(State);
delegate_pointer_gestures!(State);
