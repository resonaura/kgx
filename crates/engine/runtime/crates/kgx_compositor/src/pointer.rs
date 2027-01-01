// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the user does on the element of a window, for its client.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use kgx::{
    App, DispatchPhase, Entity, FocusHandle, Hitbox, Modifiers, MouseButton, MouseDownEvent,
    MouseExitEvent, MouseMoveEvent, MouseUpEvent, NavigationDirection, PinchEvent, Pixels, Point,
    ScrollDelta, ScrollMomentum, ScrollWheelEvent, TouchEvent, TouchId, TouchPhase, Window,
};

use crate::compositor::Compositor;
use crate::element::notify_if_changed;
use crate::input::Input;
use crate::state::State;
use crate::windows::{Aim, WindowId};

/// A finger that came down on the element of a window. It belongs to its client until it is up.
pub(crate) struct ElementTouch {
    id: TouchId,
    /// Its number for the clients: the smallest one that was free.
    finger: u32,
    window: WindowId,
    /// On which of the layers it came down.
    layer: usize,
}

impl State {
    fn add_element_touch(&mut self, id: TouchId, window: WindowId, layer: usize) -> u32 {
        let taken = |finger: &u32| self.element_touches.iter().any(|t| t.finger == *finger);
        let finger = (0..).find(|finger| !taken(finger)).unwrap_or_default();
        self.element_touches.push(ElementTouch {
            id,
            finger,
            window,
            layer,
        });
        finger
    }

    /// An element that is gone does not hear that a finger goes up.
    pub(crate) fn end_lost_touches(&mut self) {
        let touches = std::mem::take(&mut self.element_touches);
        let (held, lost) = touches.into_iter().partition(|touch| {
            let window = self.window(touch.window);
            window.is_some_and(|window| window.is_visible())
        });
        self.element_touches = held;
        let lost: Vec<ElementTouch> = lost;
        for ElementTouch { finger, .. } in lost {
            self.input(Aim::Nowhere, Input::TouchUp { finger });
        }
    }
}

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
    fn under(
        &self,
        position: Point<Pixels>,
        window: &Window,
        cx: &mut App,
    ) -> Option<(Hitbox, (f64, f64))> {
        let is_dragging = self.compositor.update(cx, |compositor, _| {
            compositor.state.pointer_in_shell = position;
            compositor.state.drag.is_some()
        });
        let targets = self.targets.borrow();
        // Dragged data goes to the window it is over, whichever it was taken from.
        let captured = window.captured_hitbox().filter(|_| !is_dragging);
        let (hitbox, corner) = targets.iter().rev().find(|(hitbox, _)| match captured {
            Some(captured) => hitbox.id == captured,
            None => hitbox.is_under_pointer(window),
        })?;
        let place = hitbox.untransformed(position)? - *corner + self.position;
        Some((hitbox.clone(), (place.x.into(), place.y.into())))
    }

    fn place(&self, layer: usize, position: Point<Pixels>) -> Option<(f64, f64)> {
        let targets = self.targets.borrow();
        // A popup may close under the finger. The window is still there.
        let (hitbox, corner) = targets.get(layer).or_else(|| targets.first())?;
        let place = hitbox.untransformed(position)? - *corner + self.position;
        Some((place.x.into(), place.y.into()))
    }

    fn touch(&self, event: &TouchEvent, window: &mut Window, cx: &mut App) {
        self.compositor.update(cx, |compositor, _| {
            compositor.state.pointer_in_shell = event.position;
        });
        if event.phase == TouchPhase::Started {
            let layer = self
                .targets
                .borrow()
                .iter()
                .rposition(|(hitbox, _)| hitbox.is_under_touch(window));
            let place = layer.and_then(|layer| Some((layer, self.place(layer, event.position)?)));
            let Some((layer, at)) = place else {
                return;
            };
            window.claim_touch(event.id);
            window.focus(&self.focus, cx);
            let finger = self.compositor.update(cx, |compositor, _| {
                let state = &mut compositor.state;
                state.add_element_touch(event.id, self.id, layer)
            });
            self.send(&[Input::TouchDown { finger, at }], Some(self.id), cx);
            cx.stop_propagation();
            return;
        }
        let touches = &self.compositor.read(cx).state.element_touches;
        let is_this = |touch: &ElementTouch| touch.id == event.id && touch.window == self.id;
        let Some(touch) = touches.iter().find(|touch| is_this(touch)) else {
            return;
        };
        let (finger, layer) = (touch.finger, touch.layer);
        let input = match event.phase {
            TouchPhase::Ended => Input::TouchUp { finger },
            // In Wayland, all of them are cancelled or none.
            TouchPhase::Cancelled => Input::TouchCancelled,
            _ => match self.place(layer, event.position) {
                Some(to) => Input::TouchMoved { finger, to },
                None => return,
            },
        };
        self.compositor.update(cx, |compositor, _| {
            let touches = &mut compositor.state.element_touches;
            match event.phase {
                TouchPhase::Ended => touches.retain(|touch| touch.finger != finger),
                TouchPhase::Cancelled => touches.clear(),
                _ => {}
            }
        });
        self.send(&[input], Some(self.id), cx);
        cx.stop_propagation();
    }

    fn send(&self, inputs: &[Input], on: Option<WindowId>, cx: &mut App) {
        self.compositor.update(cx, |compositor, cx| {
            for input in inputs {
                compositor.input_on(on, *input);
            }
            notify_if_changed(compositor, cx);
        });
    }

    fn send_with_modifiers(
        &self,
        modifiers: Modifiers,
        inputs: &[Input],
        on: Option<WindowId>,
        cx: &mut App,
    ) {
        self.compositor.update(cx, |compositor, cx| {
            compositor.sync_pointer_modifiers(modifiers);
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
        window.on_mouse_event(move |event: &TouchEvent, phase, window, cx| {
            if phase == DispatchPhase::Bubble {
                shared.touch(event, window, cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseMoveEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            match shared.under(event.position, window, cx) {
                Some((_, to)) => shared.send(&[Input::PointerMoved { to }], Some(shared.id), cx),
                None => shared.leave(cx),
            }
            // The element that they come from has the pointer, wherever it is.
            shared.compositor.update(cx, |compositor, cx| {
                let state = &mut compositor.state;
                if state.drag.as_ref().is_some_and(|drag| drag.window == Some(shared.id)) {
                    state.tell_dragged_files();
                    notify_if_changed(compositor, cx);
                }
            });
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
            if let Some((hitbox, to)) = shared.under(event.position, window, cx) {
                // The client gets the whole drag, also where it leaves the window.
                window.capture_pointer(hitbox.id);
                window.focus(&shared.focus, cx);
                let button = button_code(event.button);
                let press = Input::PointerButton {
                    button,
                    pressed: true,
                };
                shared.send_with_modifiers(
                    event.modifiers,
                    &[Input::PointerMoved { to }, press],
                    Some(shared.id),
                    cx,
                );
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseUpEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            let button = button_code(event.button);
            let release = Input::PointerButton {
                button,
                pressed: false,
            };
            let state = &shared.compositor.read(cx).state;
            if let Some(drag) = &state.drag {
                // It is dropped where it was moved to last. The window it was taken from says so,
                // or any other one when that is gone.
                let origin = drag.window.and_then(|id| state.window(id));
                let is_gone = !origin.is_some_and(|window| window.is_visible());
                if is_gone || drag.window == Some(shared.id) {
                    let on = state.aimed_window();
                    shared.send_with_modifiers(event.modifiers, &[release], on, cx);
                    if is_gone {
                        cx.stop_propagation();
                    }
                }
            } else if let Some((_, to)) = shared.under(event.position, window, cx) {
                shared.send_with_modifiers(
                    event.modifiers,
                    &[Input::PointerMoved { to }, release],
                    Some(shared.id),
                    cx,
                );
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &ScrollWheelEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((_, to)) = shared.under(event.position, window, cx) {
                // A client lets its content go on by itself once the fingers are gone.
                if event.momentum == ScrollMomentum::None {
                    let moved = Input::PointerMoved { to };
                    shared.send_with_modifiers(
                        event.modifiers,
                        &[moved, scroll(event)],
                        Some(shared.id),
                        cx,
                    );
                }
                cx.stop_propagation();
            }
        });
        let shared = self.clone();
        let pinch_active = Rc::new(Cell::new(false));
        let pinch_scale = Rc::new(Cell::new(1.0_f64));
        window.on_mouse_event(move |event: &PinchEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            match event.phase {
                TouchPhase::Started => {
                    if let Some((_, to)) = shared.under(event.position, window, cx) {
                        pinch_active.set(true);
                        pinch_scale.set(1.0);
                        shared.send_with_modifiers(
                            event.modifiers,
                            &[Input::PointerMoved { to }, Input::PinchBegin { fingers: 2 }],
                            Some(shared.id),
                            cx,
                        );
                        cx.stop_propagation();
                    }
                }
                TouchPhase::Moved => {
                    let active = pinch_active.get();
                    if !active {
                        if let Some((_, to)) = shared.under(event.position, window, cx) {
                            pinch_active.set(true);
                            pinch_scale.set(1.0);
                            shared.send_with_modifiers(
                                event.modifiers,
                                &[Input::PointerMoved { to }, Input::PinchBegin { fingers: 2 }],
                                Some(shared.id),
                                cx,
                            );
                        } else {
                            return;
                        }
                    }
                    let next_scale = (pinch_scale.get() + f64::from(event.delta)).max(0.05);
                    pinch_scale.set(next_scale);
                    let update = Input::PinchUpdate {
                        scale: next_scale,
                        rotation: f64::from(event.rotation),
                    };
                    if let Some((_, to)) = shared.under(event.position, window, cx) {
                        shared.send_with_modifiers(
                            event.modifiers,
                            &[Input::PointerMoved { to }, update],
                            Some(shared.id),
                            cx,
                        );
                    } else {
                        shared.send_with_modifiers(event.modifiers, &[update], Some(shared.id), cx);
                    }
                    cx.stop_propagation();
                }
                TouchPhase::Ended | TouchPhase::Cancelled => {
                    if pinch_active.replace(false) {
                        pinch_scale.set(1.0);
                        shared.send_with_modifiers(
                            event.modifiers,
                            &[Input::PinchEnd {
                                cancelled: event.phase == TouchPhase::Cancelled,
                            }],
                            Some(shared.id),
                            cx,
                        );
                        cx.stop_propagation();
                    }
                }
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
