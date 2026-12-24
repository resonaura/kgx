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

/// Two areas side by side; the right one takes touches as they are, below a cover at its bottom.
struct RawView(Rc<RefCell<Observed>>, Rc<RefCell<Vec<TouchEvent>>>);

impl Render for RawView {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let clicks = self.0.clone();
        let heard = self.1.clone();
        let raw = crate::canvas(
            |bounds, window, _| window.insert_hitbox(bounds, HitboxBehavior::Normal),
            move |_, hitbox, window, _| {
                window.on_mouse_event(move |event: &TouchEvent, phase, window, _| {
                    if phase != DispatchPhase::Bubble {
                        return;
                    }
                    if event.phase == TouchPhase::Started {
                        if !hitbox.is_under_touch(window) {
                            return;
                        }
                        window.claim_touch(event.id);
                    }
                    heard.borrow_mut().push(event.clone());
                });
            },
        );
        let raw = raw.absolute().left(px(100.)).w(px(100.)).h(px(200.));
        let cover = div().absolute().left(px(100.)).top(px(150.));
        div()
            .id("all")
            .size_full()
            .on_click(move |_, _, _| clicks.borrow_mut().clicks += 1)
            .child(raw)
            .child(cover.w(px(100.)).h(px(50.)).occlude())
    }
}

#[crate::test]
fn an_element_takes_the_touches_that_start_on_it(cx: &mut TestAppContext) {
    let observed = Rc::new(RefCell::new(Observed::default()));
    let heard = Rc::new(RefCell::new(Vec::new()));
    let window = cx.add_window({
        let (observed, heard) = (observed.clone(), heard.clone());
        move |_, _| RawView(observed, heard)
    });
    let phases = || {
        let events = std::mem::take(&mut *heard.borrow_mut());
        events.iter().map(|event| event.phase).collect::<Vec<_>>()
    };
    cx.update_window(window.into(), |_, window, cx| {
        window.draw(cx).clear(cx);
        touch(window, cx, TouchPhase::Started, 150., 50.);
        touch(window, cx, TouchPhase::Moved, 20., 50.);
        touch(window, cx, TouchPhase::Ended, 20., 50.);
    })
    .unwrap();
    use TouchPhase::*;
    assert_eq!(phases(), [Started, Moved, Ended], "also outside of it");
    assert_eq!(observed.borrow().clicks, 0, "no tap is made of it");

    cx.update_window(window.into(), |_, window, cx| {
        touch(window, cx, TouchPhase::Started, 150., 50.);
        touch(window, cx, TouchPhase::Ended, 150., 50.);
        heard.borrow_mut().clear();
        touch(window, cx, TouchPhase::Started, 150., 170.);
    })
    .unwrap();
    assert!(phases().is_empty(), "something is in front");
    cx.update_window(window.into(), |_, window, cx| {
        touch(window, cx, TouchPhase::Ended, 150., 170.);
        // The cover is a child of what is clicked, so this is an ordinary tap.
        assert_eq!(observed.borrow().clicks, 1, "the end of a claim ends it");
        touch(window, cx, TouchPhase::Started, 50., 50.);
        touch(window, cx, TouchPhase::Ended, 50., 50.);
    })
    .unwrap();
    assert_eq!(observed.borrow().clicks, 2);
}
