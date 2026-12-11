// SPDX-License-Identifier: Apache-2.0

use super::*;
use crate::{
    Context, IntoElement, Render, ScrollDelta, ScrollWheelEvent, TestAppContext, TouchId,
    TouchPhase, div,
};
use std::{cell::RefCell, rc::Rc, time::Duration};

#[derive(Default)]
struct Observed {
    clicks: usize,
    scrolls: Vec<ScrollWheelEvent>,
}

struct TouchView(Rc<RefCell<Observed>>);

impl Render for TouchView {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let clicks = self.0.clone();
        let scrolls = self.0.clone();
        div()
            .id("touch-target")
            .size_full()
            .on_click(move |_, _, _| clicks.borrow_mut().clicks += 1)
            .on_scroll_wheel(move |event, _, _| scrolls.borrow_mut().scrolls.push(event.clone()))
    }
}

fn touch(window: &mut Window, cx: &mut App, phase: TouchPhase, x: f32, y: f32) {
    window.dispatch_event(
        PlatformInput::Touch(TouchEvent {
            id: TouchId(1),
            phase,
            position: point(px(x), px(y)),
            force: None,
        }),
        cx,
    );
}

fn fling(window: &mut Window, cx: &mut App) {
    touch(window, cx, TouchPhase::Started, 50., 100.);
    for step in 1..=3 {
        cx.background_executor()
            .advance_clock(Duration::from_millis(16));
        touch(window, cx, TouchPhase::Moved, 50., 100. - step as f32 * 20.);
    }
    cx.background_executor()
        .advance_clock(Duration::from_millis(16));
    touch(window, cx, TouchPhase::Ended, 50., 40.);
}

#[crate::test]
fn raw_touches_click_only_after_a_tap_and_scroll_at_the_pan_origin(cx: &mut TestAppContext) {
    let observed = Rc::new(RefCell::new(Observed::default()));
    let window = cx.add_window({
        let observed = observed.clone();
        move |_, _| TouchView(observed)
    });
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        touch(window, cx, TouchPhase::Started, 50., 100.);
        assert_eq!(observed.borrow().clicks, 0);
        touch(window, cx, TouchPhase::Ended, 50., 100.);
        assert_eq!(observed.borrow().clicks, 1);
        touch(window, cx, TouchPhase::Started, 50., 100.);
        touch(window, cx, TouchPhase::Moved, 50., 120.);
        touch(window, cx, TouchPhase::Cancelled, 50., 120.);
        touch(window, cx, TouchPhase::Ended, 50., 120.);
        assert_eq!(observed.borrow().clicks, 1, "a cancelled pan cannot click");
        let observed = observed.borrow();
        assert_eq!(observed.scrolls.len(), 2);
        assert_eq!(observed.scrolls[0].touch_phase, TouchPhase::Started);
        assert_eq!(observed.scrolls[0].position, point(px(50.), px(100.)));
        assert_eq!(observed.scrolls[1].touch_phase, TouchPhase::Cancelled);
        assert_eq!(window.last_input_modality, InputModality::Touch);
    })
    .unwrap();
}

#[crate::test]
fn momentum_has_one_frame_callback_and_stops_on_deactivation(cx: &mut TestAppContext) {
    let window = cx.add_window(|_, _| TouchView(Default::default()));
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        let before = window.next_frame_callbacks.borrow().len();
        fling(window, cx);
        assert!(window.touch_gestures.has_momentum());
        assert_eq!(window.next_frame_callbacks.borrow().len(), before + 1);
        window.schedule_touch_momentum_tick();
        assert_eq!(window.next_frame_callbacks.borrow().len(), before + 1);
        // A new touch/fling can arrive before the old callback executes.
        fling(window, cx);
        assert_eq!(window.next_frame_callbacks.borrow().len(), before + 1);
        window.active_status_changed(false, cx);
        assert!(!window.touch_gestures.has_momentum());
    })
    .unwrap();
}

#[crate::test]
fn reduced_motion_keeps_direct_scroll_but_suppresses_momentum(cx: &mut TestAppContext) {
    cx.update(|cx| cx.set_reduce_motion(true));
    let observed = Rc::new(RefCell::new(Observed::default()));
    let window = cx.add_window({
        let observed = observed.clone();
        move |_, _| TouchView(observed)
    });
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        fling(window, cx);
        assert!(!observed.borrow().scrolls.is_empty());
        assert!(!window.touch_gestures.has_momentum());
        assert!(!window.touch_momentum_scheduled);
    })
    .unwrap();
}

#[test]
fn phase_only_scroll_deltas_preserve_accumulated_motion_on_both_axes() {
    for delta in [point(-5., 8.), point(5., -8.)] {
        let pixels = ScrollDelta::Pixels(point(px(delta.x), px(delta.y)));
        let lines = ScrollDelta::Lines(delta);
        for (motion, zero) in [
            (pixels, ScrollDelta::Pixels(point(px(0.), px(-0.)))),
            (lines, ScrollDelta::Lines(point(0., -0.))),
        ] {
            assert_eq!(
                motion.coalesce(zero).pixel_delta(px(1.)),
                pixels.pixel_delta(px(1.))
            );
            assert_eq!(
                zero.coalesce(motion).pixel_delta(px(1.)),
                pixels.pixel_delta(px(1.))
            );
        }
    }
    let delta = ScrollDelta::Lines(point(-3., -4.))
        .coalesce(ScrollDelta::Lines(point(-2., 1.)))
        .pixel_delta(px(1.));
    assert_eq!(
        delta,
        point(px(-5.), px(1.)),
        "reversal still overrides only its axis"
    );
}
