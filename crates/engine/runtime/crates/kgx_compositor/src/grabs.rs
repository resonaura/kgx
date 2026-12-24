// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pointer while it drags a window or one of its edges. The client asked for the drag; from
//! then on the compositor carries it out, and the client does not see the pointer.

use smithay::input::pointer::{
    AxisFrame, ButtonEvent, Focus, GestureHoldBeginEvent, GestureHoldEndEvent,
    GesturePinchBeginEvent, GesturePinchEndEvent, GesturePinchUpdateEvent, GestureSwipeBeginEvent,
    GestureSwipeEndEvent, GestureSwipeUpdateEvent, GrabStartData, MotionEvent, PointerGrab,
    PointerInnerHandle, RelativeMotionEvent,
};
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, SERIAL_COUNTER, Serial};
use smithay::wayland::seat::WaylandFocus as _;

use crate::pointer_focus::PointerFocus;
use crate::state::State;
use crate::windows::{Edges, WindowId};

type Target = Option<(PointerFocus, Point<f64, Logical>)>;

struct Drag {
    start: GrabStartData<State>,
    window: WindowId,
    what: Dragged,
}

enum Dragged {
    /// The window, which was at this place.
    Window(Point<i32, Logical>),
    Edges,
}

impl State {
    pub(crate) fn drag_window(&mut self, surface: &WlSurface, serial: Option<Serial>) {
        let Some((window, start)) = self.drag_start(surface, serial) else {
            return;
        };
        let Some(position) = self.window(window).map(|window| window.position) else {
            return;
        };
        self.drag(start, window, Dragged::Window(position));
    }

    pub(crate) fn resize_window(
        &mut self,
        surface: &WlSurface,
        serial: Option<Serial>,
        edges: Edges,
    ) {
        if let Some((window, start)) = self.drag_start(surface, serial)
            && self.start_resize(window, edges)
        {
            self.drag(start, window, Dragged::Edges);
        }
    }

    fn drag(&mut self, start: GrabStartData<Self>, window: WindowId, what: Dragged) {
        let grab = Drag {
            start,
            window,
            what,
        };
        let pointer = self.pointer.clone();
        pointer.set_grab(self, grab, SERIAL_COUNTER.next_serial(), Focus::Clear);
    }

    /// The press that begins the drag. Without one of its own, a client may not drag anything.
    /// Programs of X11 do not name it.
    fn drag_start(
        &self,
        surface: &WlSurface,
        serial: Option<Serial>,
    ) -> Option<(WindowId, GrabStartData<Self>)> {
        let window = self.window_of(surface)?.id;
        if serial.is_some_and(|serial| !self.pointer.has_grab(serial)) || !self.is_loose(window) {
            return None;
        }
        let start = self.pointer.grab_start_data()?;
        let (pressed, _) = start.focus.as_ref()?;
        pressed
            .same_client_as(&surface.id())
            .then_some((window, start))
    }
}

impl PointerGrab<State> for Drag {
    fn motion(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        _: Target,
        event: &MotionEvent,
    ) {
        handle.motion(state, None, event);
        let by = (event.location - self.start.location).to_i32_round();
        match self.what {
            Dragged::Window(from) => {
                if let Some(window) = state.window_mut(self.window) {
                    window.move_to(from + by);
                }
                state.changed = true;
            }
            Dragged::Edges => state.drag_edges(self.window, by),
        }
    }

    fn button(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &ButtonEvent,
    ) {
        handle.button(state, event);
        if handle.current_pressed().is_empty() {
            handle.unset_grab(self, state, event.serial, event.time, true);
        }
    }

    fn start_data(&self) -> &GrabStartData<State> {
        &self.start
    }

    fn unset(&mut self, state: &mut State) {
        if matches!(self.what, Dragged::Edges) {
            state.end_resize(self.window);
        }
    }

    fn relative_motion(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        _: Target,
        event: &RelativeMotionEvent,
    ) {
        handle.relative_motion(state, None, event);
    }

    fn axis(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        frame: AxisFrame,
    ) {
        handle.axis(state, frame);
    }

    fn frame(&mut self, state: &mut State, handle: &mut PointerInnerHandle<'_, State>) {
        handle.frame(state);
    }

    fn gesture_swipe_begin(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GestureSwipeBeginEvent,
    ) {
        handle.gesture_swipe_begin(state, event);
    }

    fn gesture_swipe_update(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GestureSwipeUpdateEvent,
    ) {
        handle.gesture_swipe_update(state, event);
    }

    fn gesture_swipe_end(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GestureSwipeEndEvent,
    ) {
        handle.gesture_swipe_end(state, event);
    }

    fn gesture_pinch_begin(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GesturePinchBeginEvent,
    ) {
        handle.gesture_pinch_begin(state, event);
    }

    fn gesture_pinch_update(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GesturePinchUpdateEvent,
    ) {
        handle.gesture_pinch_update(state, event);
    }

    fn gesture_pinch_end(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GesturePinchEndEvent,
    ) {
        handle.gesture_pinch_end(state, event);
    }

    fn gesture_hold_begin(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GestureHoldBeginEvent,
    ) {
        handle.gesture_hold_begin(state, event);
    }

    fn gesture_hold_end(
        &mut self,
        state: &mut State,
        handle: &mut PointerInnerHandle<'_, State>,
        event: &GestureHoldEndEvent,
    ) {
        handle.gesture_hold_end(state, event);
    }
}
