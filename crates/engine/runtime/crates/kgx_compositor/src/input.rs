// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Keys, the pointer and fingers, on their way to the clients.

use smithay::backend::input::{Axis, AxisSource, ButtonState, KeyState, TouchSlot};
use smithay::input::keyboard::{FilterResult, Keycode};
use smithay::input::pointer::{
    AxisFrame, ButtonEvent, GesturePinchBeginEvent, GesturePinchEndEvent, GesturePinchUpdateEvent,
    MotionEvent,
};
use smithay::input::touch;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, SERIAL_COUNTER};

use crate::paint::Hit;
use crate::pointer_focus::PointerFocus;
use crate::state::State;
use crate::windows::Aim;

/// What the user does with an input device. Places are in the picture; keys and buttons have the
/// numbers of Linux (`input-event-codes.h`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Input {
    Key {
        code: u32,
        pressed: bool,
    },
    PointerMoved {
        to: (f64, f64),
    },
    PointerButton {
        button: u32,
        pressed: bool,
    },
    /// A turn of the wheel or two fingers on a touchpad: how far to scroll, right and down.
    Scrolled {
        by: (f64, f64),
        /// How far the wheel turned, in 120ths of a notch. Nothing for a touchpad.
        wheel: Option<(i32, i32)>,
    },
    /// The fingers left the touchpad.
    ScrollEnded,
    /// Two-finger pinch gesture started on a touchpad.
    PinchBegin {
        fingers: u32,
    },
    /// Two-finger pinch/rotate update: absolute scale since begin, plus clockwise rotation delta in degrees.
    PinchUpdate {
        scale: f64,
        rotation: f64,
    },
    /// Two-finger pinch gesture finished or was cancelled.
    PinchEnd {
        cancelled: bool,
    },
    TouchDown {
        finger: u32,
        at: (f64, f64),
    },
    TouchMoved {
        finger: u32,
        to: (f64, f64),
    },
    TouchUp {
        finger: u32,
    },
    /// The touches turned out to be something else, a gesture of the shell for example.
    TouchCancelled,
}

impl Input {
    fn is_touch(&self) -> bool {
        matches!(
            self,
            Self::TouchDown { .. }
                | Self::TouchMoved { .. }
                | Self::TouchUp { .. }
                | Self::TouchCancelled
        )
    }
}

impl State {
    /// Hands on what the user did to the windows it can be on.
    pub(crate) fn input(&mut self, aim: Aim, input: Input) {
        self.notify_idle_activity();
        if self.is_locked() {
            self.hand_on_locked(input);
            return;
        }
        self.changed |= self.pointer_has_picture();
        let before = std::mem::replace(&mut self.aim, aim);
        self.hand_on(input);
        if input.is_touch() {
            // A finger does not move the pointer to its window.
            self.aim = before;
        }
        self.refresh_pointer();
    }

    /// While locked, input is routed exclusively to active `ext-session-lock-v1` surfaces and
    /// never reaches ordinary clients.
    fn hand_on_locked(&mut self, input: Input) {
        let time = self.now();
        let serial = SERIAL_COUNTER.next_serial();
        let pointer = self.pointer.clone();
        match input {
            Input::Key { code, pressed } => {
                if self.keyboard.current_focus().is_none() {
                    self.focus_lock_surface(None);
                }
                if self.keyboard.current_focus().is_some() {
                    let state = if pressed {
                        KeyState::Pressed
                    } else {
                        KeyState::Released
                    };
                    let code = Keycode::new(code + 8);
                    let keyboard = self.keyboard.clone();
                    keyboard.input::<(), _>(self, code, state, serial, time, |_, _, _| {
                        FilterResult::Forward
                    });
                }
            }
            Input::PointerMoved { to } => {
                self.move_pointer_locked(to.into());
                pointer.frame(self);
            }
            Input::PointerButton { button, pressed } => {
                if pressed
                    && let Some((surface, _)) = self.lock_hit(pointer.current_location())
                {
                    self.focus_lock_surface(Some(surface));
                }
                let state = if pressed {
                    ButtonState::Pressed
                } else {
                    ButtonState::Released
                };
                pointer.button(
                    self,
                    &ButtonEvent {
                        serial,
                        time,
                        button,
                        state,
                    },
                );
                pointer.frame(self);
            }
            Input::Scrolled { by: (x, y), wheel } => {
                let mut frame = AxisFrame::new(time)
                    .value(Axis::Horizontal, x)
                    .value(Axis::Vertical, y);
                frame = match wheel {
                    Some((x, y)) => frame
                        .source(AxisSource::Wheel)
                        .v120(Axis::Horizontal, x)
                        .v120(Axis::Vertical, y),
                    None => frame.source(AxisSource::Finger),
                };
                pointer.axis(self, frame);
                pointer.frame(self);
            }
            Input::ScrollEnded => {
                let frame = AxisFrame::new(time)
                    .source(AxisSource::Finger)
                    .stop(Axis::Horizontal)
                    .stop(Axis::Vertical);
                pointer.axis(self, frame);
                pointer.frame(self);
            }
            Input::PinchBegin { .. }
            | Input::PinchUpdate { .. }
            | Input::PinchEnd { .. }
            | Input::TouchDown { .. }
            | Input::TouchMoved { .. }
            | Input::TouchUp { .. }
            | Input::TouchCancelled => {}
        }
    }

    fn hand_on(&mut self, input: Input) {
        let time = self.now();
        let serial = SERIAL_COUNTER.next_serial();
        let (pointer, touch) = (self.pointer.clone(), self.touch.clone());
        match input {
            Input::Key { code, pressed } => {
                let state = if pressed {
                    KeyState::Pressed
                } else {
                    KeyState::Released
                };
                // XKB counts from 8, for reasons of X11.
                let code = Keycode::new(code + 8);
                let keyboard = self.keyboard.clone();
                keyboard.input::<(), _>(self, code, state, serial, time, |_, _, _| {
                    FilterResult::Forward
                });
            }
            Input::PointerMoved { to } => {
                self.drag_place = to.into();
                self.move_pointer(to.into());
                pointer.frame(self);
            }
            Input::PointerButton { button, pressed } => {
                // A press goes to the window it is on, unless something else has the pointer.
                let was_free = !pointer.is_grabbed();
                let had_popups = self.popup_grab.is_some();
                if pressed && was_free {
                    self.focus_at(pointer.current_location());
                }
                let state = if pressed {
                    ButtonState::Pressed
                } else {
                    ButtonState::Released
                };
                let event = ButtonEvent {
                    serial,
                    time,
                    button,
                    state,
                };
                self.release_held(&event);
                pointer.button(self, &event);
                pointer.frame(self);
                self.clean_popups();
                if pressed && had_popups && self.popup_grab.is_none() {
                    self.focus_at(pointer.current_location());
                }
            }
            Input::Scrolled { by: (x, y), wheel } => {
                let mut frame = AxisFrame::new(time)
                    .value(Axis::Horizontal, x)
                    .value(Axis::Vertical, y);
                frame = match wheel {
                    Some((x, y)) => frame
                        .source(AxisSource::Wheel)
                        .v120(Axis::Horizontal, x)
                        .v120(Axis::Vertical, y),
                    None => frame.source(AxisSource::Finger),
                };
                pointer.axis(self, frame);
                pointer.frame(self);
            }
            Input::ScrollEnded => {
                let frame = AxisFrame::new(time)
                    .source(AxisSource::Finger)
                    .stop(Axis::Horizontal)
                    .stop(Axis::Vertical);
                pointer.axis(self, frame);
                pointer.frame(self);
            }
            Input::PinchBegin { fingers } => {
                pointer.gesture_pinch_begin(
                    self,
                    &GesturePinchBeginEvent {
                        serial,
                        time,
                        fingers,
                    },
                );
                pointer.frame(self);
            }
            Input::PinchUpdate { scale, rotation } => {
                pointer.gesture_pinch_update(
                    self,
                    &GesturePinchUpdateEvent {
                        time,
                        delta: (0.0, 0.0).into(),
                        scale,
                        rotation,
                    },
                );
                pointer.frame(self);
            }
            Input::PinchEnd { cancelled } => {
                pointer.gesture_pinch_end(
                    self,
                    &GesturePinchEndEvent {
                        serial,
                        time,
                        cancelled,
                    },
                );
                pointer.frame(self);
            }
            Input::TouchDown { finger, at } => {
                let location = at.into();
                self.drag_place = location;
                let hit = self.hit(location);
                self.dismiss_popups_of_others(hit.as_ref());
                if !touch.is_grabbed() {
                    self.focus_at(location);
                }
                let event = touch::DownEvent {
                    slot: TouchSlot::from(Some(finger)),
                    location,
                    serial,
                    time,
                };
                self.fingers.push(touch::MotionEvent {
                    slot: event.slot,
                    location,
                    time,
                });
                touch.down(self, hit.map(|hit| (hit.surface, hit.origin)), &event);
                touch.frame(self);
            }
            Input::TouchMoved { finger, to } => {
                let location = to.into();
                self.drag_place = location;
                let hit = self.hit(location);
                let event = touch::MotionEvent {
                    slot: TouchSlot::from(Some(finger)),
                    location,
                    time,
                };
                let mut fingers = self.fingers.iter_mut();
                if let Some(last) = fingers.find(|last| last.slot == event.slot) {
                    last.clone_from(&event);
                }
                touch.motion(self, hit.map(|hit| (hit.surface, hit.origin)), &event);
                touch.frame(self);
            }
            Input::TouchUp { finger } => {
                let event = touch::UpEvent {
                    slot: TouchSlot::from(Some(finger)),
                    serial,
                    time,
                };
                self.fingers.retain(|last| last.slot != event.slot);
                touch.up(self, &event);
                touch.frame(self);
            }
            Input::TouchCancelled => {
                // Smithay 0.7.1 forgets the fingers that did nothing since the end of the last
                // frame, and their clients would wait for them forever. So each does something:
                // it stays in place.
                for last in std::mem::take(&mut self.fingers) {
                    touch.motion(self, None, &last);
                }
                touch.cancel(self);
            }
        }
    }

    /// A window that moves, opens or closes under a resting pointer changes what the pointer is on.
    pub(crate) fn refresh_pointer(&mut self) {
        let location = self.pointer.current_location();
        if self.is_locked() {
            if self.lock_hit(location) != self.pointer_target {
                self.move_pointer_locked(location);
                let pointer = self.pointer.clone();
                pointer.frame(self);
            }
            return;
        }
        if self.target(location) != self.pointer_target {
            self.move_pointer(location);
            let pointer = self.pointer.clone();
            pointer.frame(self);
        }
    }

    fn move_pointer(&mut self, location: Point<f64, Logical>) {
        self.guide_x11(location);
        self.pointer_target = self.target(location);
        let event = MotionEvent {
            location,
            serial: SERIAL_COUNTER.next_serial(),
            time: self.now(),
        };
        let (pointer, target) = (self.pointer.clone(), self.pointer_target.clone());
        let target = target.map(|(surface, origin)| (PointerFocus(surface), origin));
        pointer.motion(self, target, &event);
    }

    fn target(&self, location: Point<f64, Logical>) -> Option<(WlSurface, Point<f64, Logical>)> {
        self.hit(location).and_then(|hit| self.takes_pointer(hit))
    }

    fn focus_at(&mut self, location: Point<f64, Logical>) {
        if let Some(hit) = self.hit(location) {
            self.focus(hit.window);
        }
    }

    /// The pointer closes popups through its grab. There is none like it for touches.
    fn dismiss_popups_of_others(&mut self, hit: Option<&Hit>) {
        let popup = self
            .popup_grab
            .as_ref()
            .and_then(|grab| grab.current_grab());
        if let Some(popup) = popup
            && !hit.is_some_and(|hit| hit.surface.id().same_client_as(&popup.surface.id()))
        {
            self.dismiss_popups();
        }
    }
}
