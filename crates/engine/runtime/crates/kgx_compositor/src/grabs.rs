// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pointer while it drags a window or one of its edges. The client asked for the drag; from
//! then on the compositor carries it out, and the client does not see the pointer. A shell that
//! has windows of its own to arrange can take it over: then it hears of each step instead.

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

use crate::clipboard::RemoteClipboardRequest;
use crate::files::DraggedFiles;
use crate::pointer_focus::PointerFocus;
use crate::state::State;
use crate::windows::{Edges, Fill, WindowId};

/// A step of a drag that a client asked for, for the shell that carries it out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hold {
    pub window: WindowId,
    /// The edges that are dragged: left, right, top and bottom. Without any, it is the window.
    pub edges: [bool; 4],
    pub phase: HoldPhase,
    /// Where the pointer was at the start and where it is, in the window of the shell.
    pub from: (f32, f32),
    pub to: (f32, f32),
    pub alt: bool,
    pub platform: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HoldPhase {
    Start,
    Move,
    End,
    /// The window went, or something else took the pointer.
    Cancel,
}

/// What a client or its frame asks of the shell.
#[derive(Clone, Debug, PartialEq)]
pub enum Wish {
    Hold(Hold),
    /// Files of a client are over the shell, or were let go there.
    Files(DraggedFiles),
    /// To fill the screen, or to be as it was.
    Maximize(WindowId, bool),
    /// A client pasted from a lazy remote Shared Clipboard offer and awaits bytes.
    ClipboardPull(RemoteClipboardRequest),
}

type Target = Option<(PointerFocus, Point<f64, Logical>)>;

struct Drag {
    start: GrabStartData<State>,
    window: WindowId,
    what: Dragged,
    /// The shell has heard that it is over.
    is_done: bool,
}

enum Dragged {
    /// The window, which was at this place.
    Window(Point<i32, Logical>),
    Edges,
    /// The shell moves it, or these edges.
    Shell {
        edges: Edges,
        from: (f32, f32),
        to: (f32, f32),
    },
}

impl State {
    /// Puts a wish on the list of the shell. The steps of a drag that it has not read yet are one.
    pub(crate) fn wish(&mut self, wish: Wish) {
        if let (Wish::Hold(now), Some(Wish::Hold(last))) = (&wish, self.wishes.last_mut())
            && (now.phase, last.phase) == (HoldPhase::Move, HoldPhase::Move)
            && now.window == last.window
        {
            *last = *now;
        } else {
            self.wishes.push(wish);
        }
        self.pixels_changed = true;
    }

    /// A client wants to fill the screen, or to have its place back. A shell has zones for that.
    pub(crate) fn fill_asked(&mut self, id: WindowId, fill: Fill, on: bool) {
        if !(self.shell_holds && matches!(fill, Fill::Maximized)) {
            self.fill_screen(id, fill, on);
            return;
        }
        self.wish(Wish::Maximize(id, on));
        // The protocol wants an answer even when nothing changes.
        if let Some(window) = self.window(id)
            && window.toplevel.has_started()
        {
            window.toplevel.tell_again();
        }
    }

    pub(crate) fn pointer_for_shell(&self) -> (f32, f32) {
        let place = self.pointer_in_shell;
        (place.x.into(), place.y.into())
    }

    fn hand_to_shell(&mut self, start: GrabStartData<Self>, window: WindowId, edges: Edges) {
        let from = self.pointer_for_shell();
        let what = Dragged::Shell {
            edges,
            from,
            to: from,
        };
        self.drag(start, window, what);
        self.hold(window, edges, HoldPhase::Start, from, from);
    }

    fn hold(
        &mut self,
        window: WindowId,
        edges: Edges,
        phase: HoldPhase,
        from: (f32, f32),
        to: (f32, f32),
    ) {
        let modifiers = self.keyboard.modifier_state();
        self.wish(Wish::Hold(Hold {
            window,
            edges: [edges.left, edges.right, edges.top, edges.bottom],
            phase,
            from,
            to,
            alt: modifiers.alt,
            platform: modifiers.logo,
        }));
    }

    pub(crate) fn drag_window(&mut self, surface: &WlSurface, serial: Option<Serial>) {
        let Some((window, start)) = self.drag_start(surface, serial) else {
            return;
        };
        if self.shell_holds {
            self.hand_to_shell(start, window, Edges::default());
            return;
        }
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
        let Some((window, start)) = self.drag_start(surface, serial) else {
            return;
        };
        if self.shell_holds {
            self.hand_to_shell(start, window, edges);
        } else if self.start_resize(window, edges) {
            self.drag(start, window, Dragged::Edges);
        }
    }

    fn drag(&mut self, start: GrabStartData<Self>, window: WindowId, what: Dragged) {
        let grab = Drag {
            start,
            window,
            what,
            is_done: false,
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
        match &mut self.what {
            Dragged::Shell { edges, from, to } => {
                *to = state.pointer_for_shell();
                state.hold(self.window, *edges, HoldPhase::Move, *from, *to);
            }
            Dragged::Window(from) => {
                if let Some(window) = state.window_mut(self.window) {
                    window.move_to(*from + by);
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
            if let Dragged::Shell { edges, from, to } = self.what {
                self.is_done = true;
                state.hold(self.window, edges, HoldPhase::End, from, to);
            }
            handle.unset_grab(self, state, event.serial, event.time, true);
        }
    }

    fn start_data(&self) -> &GrabStartData<State> {
        &self.start
    }

    fn unset(&mut self, state: &mut State) {
        match self.what {
            Dragged::Edges => state.end_resize(self.window),
            Dragged::Shell { edges, from, to } if !self.is_done => {
                state.hold(self.window, edges, HoldPhase::Cancel, from, to);
            }
            Dragged::Shell { .. } | Dragged::Window(_) => {}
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
