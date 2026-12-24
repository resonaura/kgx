// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the user does on the element of a window, for its client.

use std::cell::RefCell;
use std::rc::Rc;

use kgx::{
    App, DispatchPhase, Entity, FocusHandle, Hitbox, MouseButton, MouseDownEvent, MouseExitEvent,
    MouseMoveEvent, MouseUpEvent, NavigationDirection, Pixels, Point, ScrollDelta,
    ScrollWheelEvent, TouchPhase, Window,
};

use crate::compositor::Compositor;
use crate::element::notify_if_changed;
use crate::input::Input;
use crate::windows::WindowId;

/// What the layers of a window have in common.
#[derive(Clone)]
pub(crate) struct Shared {
    pub(crate) compositor: Entity<Compositor>,
    pub(crate) id: WindowId,
    /// Where the compositor had the window when it was rendered.
    pub(crate) position: Point<Pixels>,
    /// Where the layers are, from the back to the front, with the corner of the window in each.
    pub(crate) targets: Rc<RefCell<Vec<(Hitbox, Point<Pixels>)>>>,
    pub(crate) focus: FocusHandle,
}

impl Shared {
    /// What the pointer is on, or what has captured it, and where that is for the compositor.
    fn under(&self, position: Point<Pixels>, window: &Window) -> Option<(Hitbox, (f64, f64))> {
        let targets = self.targets.borrow();
        let captured = window.captured_hitbox();
        let (hitbox, corner) = targets.iter().rev().find(|(hitbox, _)| match captured {
            Some(captured) => hitbox.id == captured,
            None => hitbox.is_under_pointer(window),
        })?;
        let place = hitbox.untransformed(position)? - *corner + self.position;
        Some((hitbox.clone(), (place.x.into(), place.y.into())))
    }

    fn send(&self, inputs: &[Input], on: Option<WindowId>, cx: &mut App) {
        self.compositor.update(cx, |compositor, cx| {
            for input in inputs {
                compositor.input_on(on, *input);
            }
            notify_if_changed(compositor, cx);
        });
    }

    fn leave(&self, cx: &mut App) {
        if self.compositor.read(cx).has_pointer(self.id) {
            // Where it is does not matter any more.
            self.send(&[Input::PointerMoved { to: (0., 0.) }], None, cx);
        }
    }

    pub(crate) fn listen(&self, window: &mut Window) {
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseMoveEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            match shared.under(event.position, window) {
                Some((_, to)) => shared.send(&[Input::PointerMoved { to }], Some(shared.id), cx),
                None => shared.leave(cx),
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |_: &MouseExitEvent, phase, window, cx| {
            if phase == DispatchPhase::Bubble && window.captured_hitbox().is_none() {
                shared.leave(cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseDownEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((hitbox, to)) = shared.under(event.position, window) {
                // The client gets the whole drag, also where it leaves the window.
                window.capture_pointer(hitbox.id);
                window.focus(&shared.focus, cx);
                let button = button_code(event.button);
                let press = Input::PointerButton {
                    button,
                    pressed: true,
                };
                shared.send(&[Input::PointerMoved { to }, press], Some(shared.id), cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseUpEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((_, to)) = shared.under(event.position, window) {
                let button = button_code(event.button);
                let release = Input::PointerButton {
                    button,
                    pressed: false,
                };
                shared.send(&[Input::PointerMoved { to }, release], Some(shared.id), cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &ScrollWheelEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((_, to)) = shared.under(event.position, window) {
                let moved = Input::PointerMoved { to };
                shared.send(&[moved, scroll(event)], Some(shared.id), cx);
                cx.stop_propagation();
            }
        });
    }
}

/// Of `input-event-codes.h`.
fn button_code(button: MouseButton) -> u32 {
    match button {
        MouseButton::Left => 0x110,
        MouseButton::Right => 0x111,
        MouseButton::Middle => 0x112,
        MouseButton::Navigate(NavigationDirection::Back) => 0x113,
        MouseButton::Navigate(NavigationDirection::Forward) => 0x114,
    }
}

/// KGX says where the content goes, Wayland where the view goes.
fn scroll(event: &ScrollWheelEvent) -> Input {
    /// What KGX makes of a notch of the wheel.
    const LINES: f32 = 3.;
    /// What other compositors make of it.
    const PIXELS: f32 = 15.;
    match event.delta {
        ScrollDelta::Pixels(_) if event.touch_phase == TouchPhase::Ended => Input::ScrollEnded,
        ScrollDelta::Pixels(by) => Input::Scrolled {
            by: ((-by.x).into(), (-by.y).into()),
            wheel: None,
        },
        ScrollDelta::Lines(by) => {
            let notches = by.map(|lines| -lines / LINES);
            let pixels = notches.map(|notches| f64::from(notches * PIXELS));
            let parts = notches.map(|notches| (notches * 120.).round() as i32);
            Input::Scrolled {
                by: (pixels.x, pixels.y),
                wheel: Some((parts.x, parts.y)),
            }
        }
    }
}
