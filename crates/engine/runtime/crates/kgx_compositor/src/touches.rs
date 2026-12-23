// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Every finger belongs to the surface it came down on. The grab of Smithay gives all of them to
//! the surface of the first one, so two windows could not be touched at once.

use smithay::input::touch::{
    DefaultGrab, DownEvent, GrabStartData, MotionEvent, OrientationEvent, ShapeEvent,
    TouchDownGrab, TouchGrab, TouchInnerHandle, UpEvent,
};
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, Serial};

use crate::state::State;

type Target = Option<(WlSurface, Point<f64, Logical>)>;
type Handle<'a, 'b> = &'a mut TouchInnerHandle<'b, State>;

/// No finger is down.
pub(crate) struct NoTouches;

/// Some are.
struct Touches {
    /// Of the first finger, and how many there are.
    down: TouchDownGrab<State>,
}

/// The parts that are the same with and without fingers.
macro_rules! forward {
    ($self:ident => $inner:expr) => {
        fn frame(&mut $self, state: &mut State, handle: Handle<'_, '_>, serial: Serial) {
            $inner.frame(state, handle, serial);
        }

        fn shape(
            &mut $self,
            state: &mut State,
            handle: Handle<'_, '_>,
            event: &ShapeEvent,
            serial: Serial,
        ) {
            $inner.shape(state, handle, event, serial);
        }

        fn orientation(
            &mut $self,
            state: &mut State,
            handle: Handle<'_, '_>,
            event: &OrientationEvent,
            serial: Serial,
        ) {
            $inner.orientation(state, handle, event, serial);
        }

        fn unset(&mut $self, _: &mut State) {}
    };
}

impl TouchGrab<State> for NoTouches {
    fn down(
        &mut self,
        state: &mut State,
        handle: Handle<'_, '_>,
        target: Target,
        event: &DownEvent,
        serial: Serial,
    ) {
        handle.down(state, target.clone(), event, serial);
        let start_data = GrabStartData {
            focus: target,
            slot: event.slot,
            location: event.location,
        };
        let down = TouchDownGrab {
            start_data,
            touch_points: 1,
        };
        let touches = Touches { down };
        handle.set_grab(self, state, event.serial, touches);
    }

    fn start_data(&self) -> &GrabStartData<State> {
        unreachable!("Smithay asks only grabs that were set")
    }

    fn motion(&mut self, _: &mut State, _: Handle<'_, '_>, _: Target, _: &MotionEvent, _: Serial) {}

    fn up(&mut self, _: &mut State, _: Handle<'_, '_>, _: &UpEvent, _: Serial) {}

    fn cancel(&mut self, _: &mut State, _: Handle<'_, '_>, _: Serial) {}

    forward!(self => DefaultGrab);
}

impl TouchGrab<State> for Touches {
    fn down(
        &mut self,
        state: &mut State,
        handle: Handle<'_, '_>,
        target: Target,
        event: &DownEvent,
        serial: Serial,
    ) {
        handle.down(state, target, event, serial);
        self.down.touch_points += 1;
    }

    fn motion(
        &mut self,
        state: &mut State,
        handle: Handle<'_, '_>,
        target: Target,
        event: &MotionEvent,
        serial: Serial,
    ) {
        self.down.motion(state, handle, target, event, serial);
    }

    fn up(&mut self, state: &mut State, handle: Handle<'_, '_>, event: &UpEvent, serial: Serial) {
        self.down.up(state, handle, event, serial);
    }

    fn cancel(&mut self, state: &mut State, handle: Handle<'_, '_>, serial: Serial) {
        self.down.cancel(state, handle, serial);
    }

    fn start_data(&self) -> &GrabStartData<State> {
        &self.down.start_data
    }

    forward!(self => self.down);
}
