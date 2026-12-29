// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Menus and other popups: where they open, and when they close.

use smithay::desktop::{
    PopupGrab, PopupKeyboardGrab, PopupKind, PopupPointerGrab, PopupUngrabStrategy,
    find_popup_root_surface, get_popup_toplevel_coords,
};
use smithay::input::pointer::Focus;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{SERIAL_COUNTER, Serial};
use smithay::wayland::shell::xdg::{PopupSurface, PositionerState};

use crate::focus::KeyboardFocus;
use crate::state::State;

impl State {
    pub(crate) fn add_popup(&mut self, popup: PopupSurface, positioner: PositionerState) {
        self.place_popup(&popup, positioner);
        // It fails when the parent is gone, and then the popup has nowhere to be.
        if self
            .popups
            .track_popup(PopupKind::Xdg(popup.clone()))
            .is_err()
        {
            popup.send_popup_done();
        }
    }

    /// Puts a popup where its client wants it, and moves it as the client allows when it would
    /// leave the screen there.
    pub(crate) fn place_popup(&self, popup: &PopupSurface, positioner: PositionerState) {
        let kind = PopupKind::Xdg(popup.clone());
        let window = find_popup_root_surface(&kind)
            .ok()
            .and_then(|root| self.window_of(&root));
        let geometry = match window {
            Some(window) => {
                // The place of a popup counts from its parent.
                let parent = window.position + get_popup_toplevel_coords(&kind);
                let anchor = parent + positioner.anchor_rect.loc;
                let mut room = self.screen_at(anchor, window);
                room.loc -= parent;
                positioner.get_unconstrained_geometry(room)
            }
            None => positioner.get_geometry(),
        };
        popup.with_pending_state(|state| {
            state.geometry = geometry;
            state.positioner = positioner;
        });
    }

    /// The surface of a popup was committed.
    pub(crate) fn popup_committed(&mut self, surface: &WlSurface, unmapped: bool) {
        self.popups.commit(surface);
        let Some(PopupKind::Xdg(popup)) = self.popups.find_popup(surface) else {
            return;
        };
        if unmapped {
            popup.reset_initial_configure_sent();
        } else if !popup.is_initial_configure_sent()
            && let Err(error) = popup.send_configure()
        {
            log::warn!("a popup could not be told its place: {error}");
        }
    }

    /// The popup takes the keyboard, and a press outside of its client closes it.
    pub(crate) fn grab_popup(&mut self, popup: &PopupSurface, serial: Serial) {
        let kind = PopupKind::Xdg(popup.clone());
        let Ok(root) = find_popup_root_surface(&kind) else {
            return;
        };
        // Only the client the user works with may take the input for itself.
        let in_front = self
            .window_of(&root)
            .is_some_and(|window| self.focused == Some(window.id));
        if !in_front {
            popup.send_popup_done();
            return;
        }
        let seat = self.seat.clone();
        let mut grab = match self.popups.grab_popup(root.into(), kind, &seat, serial) {
            Ok(grab) => grab,
            Err(error) => {
                log::debug!("a popup does not get the input: {error}");
                return;
            }
        };
        let previous = grab.previous_serial().unwrap_or(serial);
        let (keyboard, pointer) = (self.keyboard.clone(), self.pointer.clone());
        let taken = (keyboard.is_grabbed()
            && !(keyboard.has_grab(serial) || keyboard.has_grab(previous)))
            || (pointer.is_grabbed() && !(pointer.has_grab(serial) || pointer.has_grab(previous)));
        if taken {
            grab.ungrab(PopupUngrabStrategy::All);
            return;
        }
        keyboard.set_focus(self, grab.current_grab(), serial);
        keyboard.set_grab(self, PopupKeyboardGrab::new(&grab), serial);
        pointer.set_grab(self, PopupPointerGrab::new(&grab), serial, Focus::Keep);
        self.popup_grab = Some(grab);
    }

    /// Closes the popups that hold the input.
    pub(crate) fn dismiss_popups(&mut self) {
        if let Some(mut grab) = self.popup_grab.take() {
            grab.ungrab(PopupUngrabStrategy::All);
            self.end_popup_grab(grab.serial());
        }
    }

    /// Gives the input back once the clients have closed their popups themselves.
    pub(crate) fn clean_popups(&mut self) {
        self.popups.cleanup();
        // Smithay counts a grab as active until the client has destroyed the popups that were
        // dismissed. The input is free before that.
        let popups = &self.popups;
        let is_over = |grab: &mut PopupGrab<Self>| {
            let surface = grab.current_grab();
            grab.has_ended()
                || surface.is_none_or(|surface| popups.find_popup(&surface.surface).is_none())
        };
        if let Some(grab) = self.popup_grab.take_if(is_over) {
            self.end_popup_grab(grab.serial());
        }
    }

    fn end_popup_grab(&mut self, serial: Serial) {
        let (keyboard, pointer) = (self.keyboard.clone(), self.pointer.clone());
        if pointer.has_grab(serial) {
            // It ends the grab of the keyboard too.
            let time = self.now();
            pointer.unset_grab(self, SERIAL_COUNTER.next_serial(), time);
        }
        if keyboard.has_grab(serial) {
            keyboard.unset_grab(self);
        }
        let focus = self
            .focused
            .and_then(|id| self.window(id))
            .map(|window| KeyboardFocus::from(&window.toplevel));
        keyboard.set_focus(self, focus, SERIAL_COUNTER.next_serial());
    }
}
