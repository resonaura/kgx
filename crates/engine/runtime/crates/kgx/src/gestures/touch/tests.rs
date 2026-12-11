// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63373.

use super::*;
use crate::IsZero;

#[test]
fn touch_within_slop_resolves_to_tap() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();
    let touch = TouchId(1);

    let recognized =
        recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 10., 10.), now);
    assert!(recognized.is_empty());
    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 12., 11.),
        now + Duration::from_millis(20),
    );
    assert!(recognized.is_empty());

    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Ended, 12., 11.),
        now + Duration::from_millis(60),
    );
    let [RecognizedTouchGesture::Tap { down, up }] = recognized.as_slice() else {
        panic!("expected tap, got {recognized:?}");
    };
    assert_eq!(down.click_count, 1);
    assert_eq!(down.position, point(px(12.), px(11.)));
    assert_eq!(up.click_count, 1);
}

#[test]
fn consecutive_taps_accumulate_tap_count() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();

    recognizer.handle_event_at(&touch_event(TouchId(1), TouchPhase::Started, 10., 10.), now);
    recognizer.handle_event_at(
        &touch_event(TouchId(1), TouchPhase::Ended, 10., 10.),
        now + Duration::from_millis(40),
    );

    let second_down = now + Duration::from_millis(200);
    recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Started, 14., 10.),
        second_down,
    );
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Ended, 14., 10.),
        second_down + Duration::from_millis(40),
    );
    let [RecognizedTouchGesture::Tap { down, .. }] = recognized.as_slice() else {
        panic!("expected tap, got {recognized:?}");
    };
    assert_eq!(down.click_count, 2);

    let late_down = second_down + Duration::from_secs(2);
    recognizer.handle_event_at(
        &touch_event(TouchId(3), TouchPhase::Started, 14., 10.),
        late_down,
    );
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(3), TouchPhase::Ended, 14., 10.),
        late_down + Duration::from_millis(40),
    );
    let [RecognizedTouchGesture::Tap { down, .. }] = recognized.as_slice() else {
        panic!("expected tap, got {recognized:?}");
    };
    assert_eq!(down.click_count, 1);
}

#[test]
fn touch_beyond_slop_resolves_to_pan() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();
    let touch = TouchId(1);

    recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 100., 100.), now);

    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 100., 120.),
        now + Duration::from_millis(16),
    );
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Started);
    assert_eq!(scroll.position, point(px(100.), px(100.)));
    assert_eq!(scroll.delta.pixel_delta(px(16.)), point(px(0.), px(20.)));

    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 100., 135.),
        now + Duration::from_millis(32),
    );
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Moved);
    assert_eq!(scroll.position, point(px(100.), px(100.)));
    assert_eq!(scroll.delta.pixel_delta(px(16.)), point(px(0.), px(15.)));

    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Ended, 100., 135.),
        now + Duration::from_millis(48),
    );
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Ended);
}

#[test]
fn fast_release_starts_momentum_that_decays_to_a_stop() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();
    let touch = TouchId(1);

    recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 100., 300.), now);
    for step in 1..=5 {
        recognizer.handle_event_at(
            &touch_event(touch, TouchPhase::Moved, 100., 300. - step as f32 * 20.),
            now + Duration::from_millis(step * 16),
        );
    }
    recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Ended, 100., 200.),
        now + Duration::from_millis(6 * 16),
    );
    assert!(recognizer.has_momentum());

    let tick = now + Duration::from_millis(6 * 16 + 16);
    let recognized = recognizer.tick_momentum_at(tick);
    let Some(RecognizedTouchGesture::Scroll(scroll)) = recognized else {
        panic!("expected momentum scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Moved);
    assert_eq!(scroll.position, point(px(100.), px(300.)));
    let delta = scroll.delta.pixel_delta(px(16.));
    assert!(
        delta.y < px(0.),
        "momentum should continue upward, got {delta:?}"
    );
    // The least-squares fit may leave float residue on the motionless axis.
    assert!(
        delta.x.abs() < px(0.001),
        "expected no x motion, got {delta:?}"
    );

    let mut last_phase = TouchPhase::Moved;
    let mut ticks = 0;
    let mut time = tick;
    while recognizer.has_momentum() {
        time += Duration::from_millis(16);
        ticks += 1;
        assert!(ticks < 1000, "momentum never stopped");
        if let Some(RecognizedTouchGesture::Scroll(scroll)) = recognizer.tick_momentum_at(time) {
            last_phase = scroll.touch_phase;
        }
    }
    assert_eq!(last_phase, TouchPhase::Ended);
    assert!(recognizer.tick_momentum_at(time).is_none());
}

#[test]
fn slow_release_does_not_start_momentum() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();
    let touch = TouchId(1);

    recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 100., 300.), now);
    recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 100., 280.),
        now + Duration::from_millis(16),
    );
    recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 100., 279.),
        now + Duration::from_millis(500),
    );
    recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Ended, 100., 279.),
        now + Duration::from_millis(600),
    );
    assert!(!recognizer.has_momentum());
}

#[test]
fn new_touch_interrupts_momentum() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();

    recognizer.handle_event_at(
        &touch_event(TouchId(1), TouchPhase::Started, 100., 300.),
        now,
    );
    for step in 1..=3 {
        recognizer.handle_event_at(
            &touch_event(
                TouchId(1),
                TouchPhase::Moved,
                100.,
                300. - step as f32 * 33.,
            ),
            now + Duration::from_millis(step * 16),
        );
    }
    recognizer.handle_event_at(
        &touch_event(TouchId(1), TouchPhase::Ended, 100., 200.),
        now + Duration::from_millis(64),
    );
    assert!(recognizer.has_momentum());

    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Started, 100., 200.),
        now + Duration::from_millis(200),
    );
    assert!(!recognizer.has_momentum());
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected closing scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Ended);
    assert!(scroll.delta.pixel_delta(px(16.)).is_zero());
}

#[test]
fn cancelled_pan_emits_cancelled_scroll_and_no_tap() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();
    let touch = TouchId(1);

    recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 100., 100.), now);
    recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Moved, 100., 150.),
        now + Duration::from_millis(16),
    );
    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Cancelled, 100., 150.),
        now + Duration::from_millis(32),
    );
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected cancelled scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Cancelled);
    assert!(!recognizer.has_momentum());

    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    recognizer.handle_event_at(&touch_event(touch, TouchPhase::Started, 100., 100.), now);
    let recognized = recognizer.handle_event_at(
        &touch_event(touch, TouchPhase::Cancelled, 100., 102.),
        now + Duration::from_millis(16),
    );
    assert!(recognized.is_empty(), "cancelled tap must not click");
}

#[test]
fn concurrent_touches_are_ignored_while_one_is_active() {
    let mut recognizer = TouchGestureRecognizer::new(GestureTuning::default());
    let now = Instant::now();

    recognizer.handle_event_at(
        &touch_event(TouchId(1), TouchPhase::Started, 100., 100.),
        now,
    );
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Started, 200., 200.),
        now + Duration::from_millis(8),
    );
    assert!(recognized.is_empty());
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Moved, 200., 300.),
        now + Duration::from_millis(16),
    );
    assert!(recognized.is_empty());
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(2), TouchPhase::Ended, 200., 300.),
        now + Duration::from_millis(24),
    );
    assert!(recognized.is_empty());

    // The first touch still resolves normally.
    let recognized = recognizer.handle_event_at(
        &touch_event(TouchId(1), TouchPhase::Moved, 100., 150.),
        now + Duration::from_millis(32),
    );
    let [RecognizedTouchGesture::Scroll(scroll)] = recognized.as_slice() else {
        panic!("expected scroll, got {recognized:?}");
    };
    assert_eq!(scroll.touch_phase, TouchPhase::Started);
}

#[test]
fn flick_velocity_reflects_release_speed_not_window_average() {
    // A uniformly accelerating flick: position grows quadratically, so
    // the speed at the newest sample (2·k·t) is twice the window
    // average (k·t). The estimator must report the former.
    let mut velocity_tracker = VelocityTracker::default();
    let start = Instant::now();
    for step in 0..=6 {
        let t = step as f32 * 0.016;
        velocity_tracker.push(
            start + Duration::from_millis(step * 16),
            point(px(0.), px(1000. * t * t)),
        );
    }
    let velocity = velocity_tracker.velocity();
    let release_speed = 2. * 1000. * 0.096;
    assert!(
        (velocity.y - release_speed).abs() < 1.,
        "expected ≈{release_speed} px/s at release, got {} px/s",
        velocity.y
    );
    assert_eq!(velocity.x, 0.);
}

#[test]
fn samples_before_a_pause_do_not_contribute_velocity() {
    // Fast motion, then a hold longer than the stopped-finger gap, then
    // a slow nudge: only the motion after the pause describes the
    // release.
    let mut velocity_tracker = VelocityTracker::default();
    let start = Instant::now();
    velocity_tracker.push(start, point(px(0.), px(0.)));
    velocity_tracker.push(start + Duration::from_millis(16), point(px(0.), px(50.)));
    velocity_tracker.push(start + Duration::from_millis(80), point(px(0.), px(52.)));
    velocity_tracker.push(start + Duration::from_millis(96), point(px(0.), px(54.)));
    let velocity = velocity_tracker.velocity();
    assert!(
        velocity.y < 200.,
        "pre-pause motion leaked into the estimate: {} px/s",
        velocity.y
    );
}

fn touch_event(id: TouchId, phase: TouchPhase, x: f32, y: f32) -> TouchEvent {
    TouchEvent {
        id,
        phase,
        position: point(px(x), px(y)),
        force: None,
    }
}
