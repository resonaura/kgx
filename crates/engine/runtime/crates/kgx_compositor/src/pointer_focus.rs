// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Who has the pointer.

use std::borrow::Cow;

use smithay::input::Seat;
use smithay::input::pointer::{
    AxisFrame, ButtonEvent, GestureHoldBeginEvent, GestureHoldEndEvent, GesturePinchBeginEvent,
    GesturePinchEndEvent, GesturePinchUpdateEvent, GestureSwipeBeginEvent, GestureSwipeEndEvent,
    GestureSwipeUpdateEvent, MotionEvent, PointerTarget, RelativeMotionEvent,
};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::backend::ObjectId;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{IsAlive, Serial};
use smithay::wayland::seat::WaylandFocus;

use crate::focus::KeyboardFocus;
use crate::state::State;

/// A surface that takes the pointer. One of XWayland does not hear that the pointer has left it
/// while a program of X11 drags something: that would end the drag for the program.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct PointerFocus(pub(crate) WlSurface);

impl From<KeyboardFocus> for PointerFocus {
    fn from(focus: KeyboardFocus) -> Self {
        Self(focus.surface)
    }
}

impl IsAlive for PointerFocus {
    fn alive(&self) -> bool {
        self.0.is_alive()
    }
}

impl WaylandFocus for PointerFocus {
    fn wl_surface(&self) -> Option<Cow<'_, WlSurface>> {
        Some(Cow::Borrowed(&self.0))
    }

    fn same_client_as(&self, id: &ObjectId) -> bool {
        self.0.id().same_client_as(id)
    }
}

/// Hands events on to the surface as they are.
macro_rules! hand_on {
    ($($name:ident($event:ty);)*) => {
        $(fn $name(&self, seat: &Seat<State>, state: &mut State, event: $event) {
            PointerTarget::$name(&self.0, seat, state, event);
        })*
    };
}

impl PointerTarget<State> for PointerFocus {
    hand_on! {
        enter(&MotionEvent);
        motion(&MotionEvent);
        relative_motion(&RelativeMotionEvent);
        button(&ButtonEvent);
        axis(AxisFrame);
        gesture_swipe_begin(&GestureSwipeBeginEvent);
        gesture_swipe_update(&GestureSwipeUpdateEvent);
        gesture_swipe_end(&GestureSwipeEndEvent);
        gesture_pinch_begin(&GesturePinchBeginEvent);
        gesture_pinch_update(&GesturePinchUpdateEvent);
        gesture_pinch_end(&GesturePinchEndEvent);
        gesture_hold_begin(&GestureHoldBeginEvent);
        gesture_hold_end(&GestureHoldEndEvent);
    }

    fn frame(&self, seat: &Seat<State>, state: &mut State) {
        PointerTarget::frame(&self.0, seat, state);
    }

    fn leave(&self, seat: &Seat<State>, state: &mut State, serial: Serial, time: u32) {
        if !state.is_held_by_x11(&self.0) {
            PointerTarget::leave(&self.0, seat, state, serial, time);
        }
    }
}
