// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63373.

use super::GestureTuning;
use super::velocity::{VELOCITY_ASSUME_STOPPED_GAP, VelocityTracker};
use crate::{
    Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, Pixels, Point, ScrollDelta,
    ScrollWheelEvent, TouchEvent, TouchId, TouchPhase, point, px,
};
use scheduler::Instant;
use smallvec::SmallVec;
use std::{mem, time::Duration};

/// Ceiling on recognized fling velocity, in pixels per second (matches
/// Flutter's `kMaxFlingVelocity`).
const MAX_FLING_VELOCITY: f32 = 8000.;

/// Momentum below this speed, in pixels per second, is imperceptible: the
/// fling stops and the synthetic scroll stream is closed.
const MOMENTUM_STOP_VELOCITY: f32 = 10.;

/// Upper bound on the time a single momentum tick may integrate, so a stalled
/// frame loop (backgrounded window, long pause) resumes without a huge jump.
/// Must stay well above a plausible worst-case frame interval: clamping a
/// normal slow frame would advance the fling slower than real time, making
/// momentum crawl on exactly the devices that already render slowly.
const MOMENTUM_MAX_TICK: Duration = Duration::from_millis(250);

/// The portable recognizer behind raw touch input: it watches the
/// [`TouchEvent`] stream for one touch at a time and resolves it into either
/// a tap or a pan, following the competition model described in the module
/// docs. Pans continue into post-release momentum when the touch lifts at
/// speed; the window drives that phase through [`Self::tick_momentum`].
///
/// Taps are currently surfaced as synthesized mouse presses rather than
/// [`ClickEvent::Touch`](crate::ClickEvent), which keeps every existing
/// mouse-driven behavior (click listeners, caret placement, double-tap
/// selection) working before elements grow a direct tap-delivery path.
/// Long-press and pinch recognition are not implemented yet, and additional
/// touches are ignored while one is being recognized.
pub(crate) struct TouchGestureRecognizer {
    tuning: GestureTuning,
    state: TouchGestureState,
    momentum: Option<Momentum>,
    last_tap: Option<CompletedTap>,
}

/// A semantic event recognized from raw touches, ready to dispatch through
/// the window's existing input paths.
#[derive(Debug)]
pub(crate) enum RecognizedTouchGesture {
    /// One step of a pan (or of its post-release momentum), delivered to
    /// scroll listeners at the pan's starting position.
    Scroll(ScrollWheelEvent),
    /// A recognized tap, delivered as a synthesized mouse press and release.
    Tap {
        down: MouseDownEvent,
        up: MouseUpEvent,
    },
}

enum TouchGestureState {
    Idle,
    /// The touch is still within `touch_slop` of where it started: it can
    /// still resolve into either a tap or a pan.
    Pending(ActiveTouch),
    /// The touch exceeded `touch_slop`: it is a pan until it ends, and its
    /// movement flows out as scroll events.
    Panning(ActiveTouch),
}

struct ActiveTouch {
    id: TouchId,
    start_position: Point<Pixels>,
    last_position: Point<Pixels>,
    velocity_tracker: VelocityTracker,
}

struct CompletedTap {
    position: Point<Pixels>,
    time: Instant,
    count: usize,
}

struct Momentum {
    /// Where the pan started; synthesized scroll events keep hit-testing
    /// there so momentum stays with the container the gesture began on.
    position: Point<Pixels>,
    /// Pixels per second.
    velocity: Point<f32>,
    last_tick: Instant,
}

impl TouchGestureRecognizer {
    pub(crate) fn new(tuning: GestureTuning) -> Self {
        Self {
            tuning,
            state: TouchGestureState::Idle,
            momentum: None,
            last_tap: None,
        }
    }

    pub(crate) fn handle_event(
        &mut self,
        event: &TouchEvent,
        now: Instant,
    ) -> SmallVec<[RecognizedTouchGesture; 2]> {
        self.handle_event_at(event, now)
    }

    fn handle_event_at(
        &mut self,
        event: &TouchEvent,
        now: Instant,
    ) -> SmallVec<[RecognizedTouchGesture; 2]> {
        let mut recognized = SmallVec::new();
        match event.phase {
            TouchPhase::Started => {
                if let Some(momentum) = self.momentum.take() {
                    recognized.push(RecognizedTouchGesture::Scroll(scroll_event(
                        momentum.position,
                        Point::default(),
                        TouchPhase::Ended,
                    )));
                }
                if matches!(self.state, TouchGestureState::Idle) {
                    let mut velocity_tracker = VelocityTracker::default();
                    velocity_tracker.push(now, event.position);
                    self.state = TouchGestureState::Pending(ActiveTouch {
                        id: event.id,
                        start_position: event.position,
                        last_position: event.position,
                        velocity_tracker,
                    });
                }
            }
            TouchPhase::Moved => match mem::replace(&mut self.state, TouchGestureState::Idle) {
                TouchGestureState::Pending(mut touch) if touch.id == event.id => {
                    touch.velocity_tracker.push(now, event.position);
                    let accumulated = event.position - touch.start_position;
                    if accumulated.magnitude() > f64::from(self.tuning.touch_slop) {
                        // Carry the full movement so far into the first scroll
                        // step: the content catches up to the finger instead
                        // of losing the slop distance.
                        touch.last_position = event.position;
                        recognized.push(RecognizedTouchGesture::Scroll(scroll_event(
                            touch.start_position,
                            accumulated,
                            TouchPhase::Started,
                        )));
                        self.state = TouchGestureState::Panning(touch);
                    } else {
                        self.state = TouchGestureState::Pending(touch);
                    }
                }
                TouchGestureState::Panning(mut touch) if touch.id == event.id => {
                    touch.velocity_tracker.push(now, event.position);
                    let delta = event.position - touch.last_position;
                    touch.last_position = event.position;
                    recognized.push(RecognizedTouchGesture::Scroll(scroll_event(
                        touch.start_position,
                        delta,
                        TouchPhase::Moved,
                    )));
                    self.state = TouchGestureState::Panning(touch);
                }
                other => self.state = other,
            },
            TouchPhase::Ended => match mem::replace(&mut self.state, TouchGestureState::Idle) {
                TouchGestureState::Pending(touch) if touch.id == event.id => {
                    let tap_count = match &self.last_tap {
                        Some(tap)
                            if now.duration_since(tap.time) <= self.tuning.multi_tap_interval
                                && (event.position - tap.position).magnitude()
                                    <= f64::from(self.tuning.multi_tap_slop) =>
                        {
                            tap.count + 1
                        }
                        _ => 1,
                    };
                    self.last_tap = Some(CompletedTap {
                        position: event.position,
                        time: now,
                        count: tap_count,
                    });
                    recognized.push(RecognizedTouchGesture::Tap {
                        down: MouseDownEvent {
                            button: MouseButton::Left,
                            position: event.position,
                            modifiers: Modifiers::default(),
                            click_count: tap_count,
                            first_mouse: false,
                        },
                        up: MouseUpEvent {
                            button: MouseButton::Left,
                            position: event.position,
                            modifiers: Modifiers::default(),
                            click_count: tap_count,
                        },
                    });
                }
                TouchGestureState::Panning(touch) if touch.id == event.id => {
                    let delta = event.position - touch.last_position;
                    recognized.push(RecognizedTouchGesture::Scroll(scroll_event(
                        touch.start_position,
                        delta,
                        TouchPhase::Ended,
                    )));
                    // The release deliberately contributes no velocity
                    // sample: it usually repeats the last movement's position
                    // with a later timestamp, which would dilute the
                    // estimate. But a release long after the last movement
                    // means the finger had already stopped, so nothing
                    // flings.
                    let finger_stopped =
                        touch
                            .velocity_tracker
                            .latest_sample_time()
                            .is_none_or(|latest| {
                                now.duration_since(latest) > VELOCITY_ASSUME_STOPPED_GAP
                            });
                    let velocity = if finger_stopped {
                        Point::default()
                    } else {
                        touch.velocity_tracker.velocity()
                    };
                    let speed = (velocity.x.powi(2) + velocity.y.powi(2)).sqrt();
                    if speed >= self.tuning.min_fling_velocity {
                        let velocity = if speed > MAX_FLING_VELOCITY {
                            velocity * (MAX_FLING_VELOCITY / speed)
                        } else {
                            velocity
                        };
                        self.momentum = Some(Momentum {
                            position: touch.start_position,
                            velocity,
                            last_tick: now,
                        });
                    }
                }
                other => self.state = other,
            },
            TouchPhase::Cancelled => match mem::replace(&mut self.state, TouchGestureState::Idle) {
                TouchGestureState::Pending(touch) if touch.id == event.id => {}
                TouchGestureState::Panning(touch) if touch.id == event.id => {
                    recognized.push(RecognizedTouchGesture::Scroll(scroll_event(
                        touch.start_position,
                        Point::default(),
                        TouchPhase::Cancelled,
                    )));
                }
                other => self.state = other,
            },
        }
        recognized
    }

    pub(crate) fn discard_momentum(&mut self) {
        self.momentum = None;
    }

    pub(crate) fn cancel_all(&mut self) -> Option<RecognizedTouchGesture> {
        let state = mem::replace(&mut self.state, TouchGestureState::Idle);
        let momentum = self.momentum.take();
        self.last_tap = None;
        let position = match state {
            TouchGestureState::Panning(touch) => Some(touch.start_position),
            _ => momentum.map(|momentum| momentum.position),
        }?;
        Some(RecognizedTouchGesture::Scroll(scroll_event(
            position,
            Point::default(),
            TouchPhase::Cancelled,
        )))
    }

    pub(crate) fn has_momentum(&self) -> bool {
        self.momentum.is_some()
    }

    /// Advances post-fling momentum by one frame, returning the scroll step
    /// to dispatch, or `None` when no momentum is in progress. The final step
    /// carries [`TouchPhase::Ended`] to close the synthetic scroll stream.
    pub(crate) fn tick_momentum(&mut self, now: Instant) -> Option<RecognizedTouchGesture> {
        self.tick_momentum_at(now)
    }

    fn tick_momentum_at(&mut self, now: Instant) -> Option<RecognizedTouchGesture> {
        let momentum = self.momentum.as_mut()?;
        let elapsed = now
            .duration_since(momentum.last_tick)
            .min(MOMENTUM_MAX_TICK);
        momentum.last_tick = now;
        let delta = point(
            px(momentum.velocity.x * elapsed.as_secs_f32()),
            px(momentum.velocity.y * elapsed.as_secs_f32()),
        );
        momentum.velocity *= self
            .tuning
            .momentum_decay_per_ms
            .powf(elapsed.as_secs_f32() * 1000.);
        let speed = (momentum.velocity.x.powi(2) + momentum.velocity.y.powi(2)).sqrt();
        let position = momentum.position;
        if speed < MOMENTUM_STOP_VELOCITY {
            self.momentum = None;
            Some(RecognizedTouchGesture::Scroll(scroll_event(
                position,
                delta,
                TouchPhase::Ended,
            )))
        } else {
            Some(RecognizedTouchGesture::Scroll(scroll_event(
                position,
                delta,
                TouchPhase::Moved,
            )))
        }
    }
}

fn scroll_event(
    position: Point<Pixels>,
    delta: Point<Pixels>,
    touch_phase: TouchPhase,
) -> ScrollWheelEvent {
    ScrollWheelEvent {
        position,
        delta: ScrollDelta::Pixels(delta),
        modifiers: Modifiers::default(),
        touch_phase,
        momentum: crate::ScrollMomentum::None,
    }
}

#[cfg(test)]
mod tests;
