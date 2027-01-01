// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::AppContext;
use std::{cell::RefCell, rc::Rc};

use super::*;
use crate::{Context, IntoElement, MouseButton, MouseDownEvent, Render, TestAppContext, div};
use crate::{InteractiveElement as _, ParentElement as _, Styled as _};

type Heard = Rc<RefCell<Vec<ScrollWheelEvent>>>;

struct Page(Heard);

impl Render for Page {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let heard = self.0.clone();
        div()
            .size_full()
            .on_scroll_wheel(move |event, _, _| heard.borrow_mut().push(event.clone()))
    }
}

fn scroll(window: &mut Window, cx: &mut App, touch_phase: TouchPhase, down: f32) {
    let event = ScrollWheelEvent {
        position: point(px(50.), px(50.)),
        delta: ScrollDelta::Pixels(point(px(0.), px(down))),
        touch_phase,
        ..Default::default()
    };
    window.dispatch_event(PlatformInput::ScrollWheel(event), cx);
}

fn wait(cx: &mut App, ms: u64) {
    cx.background_executor()
        .advance_clock(Duration::from_millis(ms));
}

/// Two fingers go up by 20 pixels every 8 ms, rest for so long, and leave.
fn throw(window: &mut Window, cx: &mut App, rest: u64) {
    window.coast.is_mine = true;
    scroll(window, cx, TouchPhase::Started, -20.);
    for _ in 0..5 {
        wait(cx, 8);
        scroll(window, cx, TouchPhase::Moved, -20.);
    }
    wait(cx, rest);
    scroll(window, cx, TouchPhase::Ended, 0.);
}

fn frame(window: &mut Window, cx: &mut App, ms: u64) {
    wait(cx, ms);
    let callbacks = window.next_frame_callbacks.take();
    for callback in callbacks {
        callback(window, cx);
    }
}

fn way(heard: &Heard) -> f32 {
    let heard = heard.borrow();
    let steps = heard.iter().filter(|event| event.momentum != ScrollMomentum::None);
    steps.map(|event| f32::from(event.delta.pixel_delta(px(1.)).y)).sum()
}

fn page(cx: &mut TestAppContext) -> (crate::WindowHandle<Page>, Heard) {
    let heard = Heard::default();
    let window = cx.add_window({
        let heard = heard.clone();
        move |_, _| Page(heard)
    });
    (window, heard)
}

#[crate::test]
fn a_scroll_goes_on_and_comes_to_rest(cx: &mut TestAppContext) {
    let (window, heard) = page(cx);
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        throw(window, cx, 4);
        assert!(window.coast.is_going());
        let mut frames = 0;
        while window.coast.is_going() {
            frame(window, cx, 16);
            frames += 1;
            assert!(frames < 400, "it comes to rest");
        }
        let heard_all = heard.borrow();
        let steps: Vec<_> = heard_all.iter().skip(7).collect();
        assert_eq!(steps[0].momentum, ScrollMomentum::Started);
        assert_eq!(steps[1].momentum, ScrollMomentum::Moved);
        assert_eq!(steps.last().unwrap().momentum, ScrollMomentum::Ended);
        let first = steps[0].delta.pixel_delta(px(1.)).y;
        let later = steps[20].delta.pixel_delta(px(1.)).y;
        assert!(first < later && later < px(0.), "the same way, and slower");
    })
    .unwrap();
}

#[crate::test]
fn it_goes_as_far_at_every_frame_rate(cx: &mut TestAppContext) {
    let mut ways = Vec::new();
    for ms in [8, 33] {
        let (window, heard) = page(cx);
        cx.update_window(window.into(), |_, window, cx| {
            window.draw(cx).clear(cx);
            throw(window, cx, 4);
            while window.coast.is_going() {
                frame(window, cx, ms);
            }
        })
        .unwrap();
        ways.push(way(&heard));
    }
    assert!((ways[0] - ways[1]).abs() < 5., "{ways:?}");
}

#[crate::test]
fn fingers_that_rested_or_come_back_stop_it(cx: &mut TestAppContext) {
    let (window, heard) = page(cx);
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        throw(window, cx, 200);
        assert!(!window.coast.is_going(), "they had stopped before");

        throw(window, cx, 4);
        frame(window, cx, 16);
        scroll(window, cx, TouchPhase::Started, -1.);
        assert!(!window.coast.is_going());

        throw(window, cx, 4);
        let press = MouseDownEvent {
            button: MouseButton::Left,
            position: point(px(50.), px(50.)),
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        };
        window.dispatch_event(PlatformInput::MouseDown(press), cx);
        assert!(!window.coast.is_going());
        let last = heard.borrow().last().map(|event| event.momentum);
        assert_eq!(last, Some(ScrollMomentum::Cancelled));
    })
    .unwrap();
}

#[crate::test]
fn reduced_motion_has_none_of_it(cx: &mut TestAppContext) {
    cx.update(|cx| cx.set_reduce_motion(true));
    let (window, _) = page(cx);
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        throw(window, cx, 4);
        assert!(!window.coast.is_going());
        assert!(!window.smooth_wheel_scroll(point(px(0.), px(-60.)), Modifiers::default(), cx));
    })
    .unwrap();
}

#[crate::test]
fn mouse_wheel_glides_smoothly_to_exact_distance_and_reverses_immediately(cx: &mut TestAppContext) {
    let (window, heard) = page(cx);
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        window.coast.is_mine = true;
        window.coast.smooth_wheel = true;
        assert!(window.smooth_wheel_scroll(point(px(0.), px(-60.)), Modifiers::default(), cx));
        assert!(window.coast.is_going());
        let mut frames = 0;
        while window.coast.is_going() {
            frame(window, cx, 16);
            frames += 1;
            assert!(frames < 100, "wheel glide settles promptly");
        }
        assert!(frames >= 3, "wheel glide spans multiple smooth frames");
        assert!((way(&heard) - -60.).abs() < 0.5, "exact distance preserved");

        // Reversing direction cancels leftover glide immediately.
        assert!(window.smooth_wheel_scroll(point(px(0.), px(-60.)), Modifiers::default(), cx));
        frame(window, cx, 16);
        assert!(window.smooth_wheel_scroll(point(px(0.), px(60.)), Modifiers::default(), cx));
        let before = heard.borrow().len();
        frame(window, cx, 16);
        let next_step = heard.borrow()[before].delta.pixel_delta(px(1.)).y;
        assert!(next_step > px(0.), "reversed direction moves immediately");
    })
    .unwrap();
}

struct SplitPanes {
    left: Heard,
    right: Heard,
}

impl Render for SplitPanes {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let left = self.left.clone();
        let right = self.right.clone();
        div()
            .flex()
            .flex_row()
            .size_full()
            .child(
                div()
                    .w(px(200.))
                    .h_full()
                    .on_scroll_wheel(move |event, _, _| left.borrow_mut().push(event.clone())),
            )
            .child(
                div()
                    .w(px(200.))
                    .h_full()
                    .on_scroll_wheel(move |event, _, _| right.borrow_mut().push(event.clone())),
            )
    }
}

#[crate::test]
fn moving_mouse_during_inertia_never_bleeds_into_another_container(cx: &mut TestAppContext) {
    let left = Heard::default();
    let right = Heard::default();
    let window = cx.add_window({
        let left = left.clone();
        let right = right.clone();
        move |_, _| SplitPanes { left, right }
    });
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        throw(window, cx, 4);
        assert!(window.coast.is_going());
        // Move the pointer into the right pane while the left pane is still coasting.
        let moved = crate::MouseMoveEvent {
            position: point(px(260.), px(50.)),
            pressed_button: None,
            modifiers: Modifiers::default(),
        };
        window.dispatch_event(PlatformInput::MouseMove(moved), cx);
        while window.coast.is_going() {
            frame(window, cx, 16);
        }
        let left_momentum = left
            .borrow()
            .iter()
            .filter(|e| e.momentum != ScrollMomentum::None)
            .count();
        let right_events = right.borrow().len();
        assert!(left_momentum > 0, "left pane kept receiving its own momentum");
        assert_eq!(right_events, 0, "right pane received zero bled momentum");
    })
    .unwrap();
}
