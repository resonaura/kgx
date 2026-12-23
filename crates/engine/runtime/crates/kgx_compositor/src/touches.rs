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
struct Touches(TouchDownGrab<State>);

/// The parts of a grab that change nothing.
macro_rules! forward {
    ($self:ident => $inner:expr) => {
        fn motion(
            &mut $self,
            state: &mut State,
            handle: Handle<'_, '_>,
            target: Target,
            event: &MotionEvent,
            serial: Serial,
        ) {
            $inner.motion(state, handle, target, event, serial);
        }

        fn up(&mut $self, state: &mut State, handle: Handle<'_, '_>, event: &UpEvent, serial: Serial) {
            $inner.up(state, handle, event, serial);
        }

        fn frame(&mut $self, state: &mut State, handle: Handle<'_, '_>, serial: Serial) {
            $inner.frame(state, handle, serial);
        }

        fn cancel(&mut $self, state: &mut State, handle: Handle<'_, '_>, serial: Serial) {
            $inner.cancel(state, handle, serial);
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
        let touches = Touches(TouchDownGrab {
            start_data,
            touch_points: 1,
        });
        handle.set_grab(self, state, event.serial, touches);
    }

    fn start_data(&self) -> &GrabStartData<State> {
        unreachable!("Smithay asks only grabs that were set")
    }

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
        self.0.touch_points += 1;
    }

    fn start_data(&self) -> &GrabStartData<State> {
        &self.0.start_data
    }

    forward!(self => self.0);
}
