// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Lets a scroll go on after the fingers have left the touchpad. macOS, iOS and browsers send
//! that part themselves; on Linux nobody does, so each window works it out for itself.

use std::time::Duration;

use scheduler::Instant;

use super::Window;
use crate::gestures::velocity::{VELOCITY_ASSUME_STOPPED_GAP, VelocityTracker};
use crate::{
    App, IsZero, Modifiers, Pixels, PlatformInput, Point, ScrollDelta, ScrollMomentum,
    ScrollWheelEvent, TouchPhase, point, px,
};

/// What is left of the speed after each millisecond, as on macOS.
const KEPT_PER_MS: f32 = 0.998;
/// In pixels per second. Below the first, letting go is no throw; below the second it is at rest.
const LEAST: f32 = 50.;
const REST: f32 = 10.;
const MOST: f32 = 8000.;
/// The longest time that one step stands for, so that a stalled window does not jump.
const LONGEST_STEP: Duration = Duration::from_millis(250);

/// Time constant for exponential smooth mouse-wheel gliding (~140ms settle).
const WHEEL_TAU_SECS: f32 = 0.048;
/// Remaining wheel pixels below which the final subpixel step flushes and ends.
const WHEEL_REST_PX: f32 = 0.35;
/// Maximum queued wheel distance per axis to prevent runaway accumulation.
const WHEEL_MAX_REMAINING_PX: f32 = 2400.0;
/// Consecutive wheel clicks within this window gently accelerate like macOS.
const WHEEL_STREAK_WINDOW: Duration = Duration::from_millis(180);

/// The fingers on the touchpad, and what goes on without them.
pub(super) struct Coast {
    /// The platform leaves it to the window.
    pub(super) is_mine: bool,
    /// Smoothly glides discrete mouse-wheel notches on Linux when not disabled for sync unit tests.
    pub(super) smooth_wheel: bool,
    fingers: Option<(VelocityTracker, Point<Pixels>, Point<Pixels>)>,
    going: Option<Going>,
    wheel: Option<WheelGlide>,
    is_scheduled: bool,
}

struct Going {
    origin: Point<Pixels>,
    velocity: Point<f32>,
    modifiers: Modifiers,
    last: Instant,
    has_begun: bool,
}

struct WheelGlide {
    origin: Point<Pixels>,
    remaining: Point<Pixels>,
    modifiers: Modifiers,
    last: Instant,
    last_input: Instant,
    streak: f32,
    has_begun: bool,
}

impl Default for Coast {
    fn default() -> Self {
        Self {
            is_mine: cfg!(any(target_os = "linux", target_os = "freebsd")),
            smooth_wheel: cfg!(all(
                any(target_os = "linux", target_os = "freebsd"),
                not(test),
            )),
            fingers: None,
            going: None,
            wheel: None,
            is_scheduled: false,
        }
    }
}

impl Coast {
    pub(super) fn is_going(&self) -> bool {
        self.going.is_some() || self.wheel.is_some()
    }

    /// The fingers move or leave. Leaving at speed sets it going.
    fn follow(&mut self, event: &ScrollWheelEvent, now: Instant) {
        let ScrollDelta::Pixels(delta) = event.delta else {
            self.fingers = None;
            return;
        };
        match event.touch_phase {
            TouchPhase::Started => {
                let mut tracker = VelocityTracker::default();
                tracker.push(now, Point::default());
                self.fingers = Some((tracker, Point::default(), event.position));
                self.step(delta, now);
            }
            TouchPhase::Moved => {
                if let Some((_, _, origin)) = &mut self.fingers {
                    *origin = event.position;
                }
                self.step(delta, now);
            }
            TouchPhase::Cancelled => self.fingers = None,
            TouchPhase::Ended => {
                let Some((tracker, _, origin)) = self.fingers.take() else {
                    return;
                };
                let rested = tracker
                    .latest_sample_time()
                    .is_none_or(|last| now.duration_since(last) > VELOCITY_ASSUME_STOPPED_GAP);
                let velocity = tracker.velocity();
                let speed = velocity.x.hypot(velocity.y);
                if !rested && speed >= LEAST {
                    self.going = Some(Going {
                        origin,
                        velocity: velocity * (MOST / speed).min(1.),
                        modifiers: event.modifiers,
                        last: now,
                        has_begun: false,
                    });
                }
            }
        }
    }

    fn step(&mut self, delta: Point<Pixels>, now: Instant) {
        if let Some((tracker, place, _)) = &mut self.fingers {
            *place += delta;
            tracker.push(now, *place);
        }
    }

    /// Enqueues a discrete mouse-wheel delta for smooth exponential gliding.
    fn push_wheel(
        &mut self,
        origin: Point<Pixels>,
        delta: Point<Pixels>,
        modifiers: Modifiers,
        now: Instant,
    ) {
        self.going = None;
        let max_px = px(WHEEL_MAX_REMAINING_PX);
        if let Some(wheel) = &self.wheel
            && ((wheel.origin.x - origin.x).abs() > px(12.)
                || (wheel.origin.y - origin.y).abs() > px(12.))
        {
            self.wheel = None;
        }
        match &mut self.wheel {
            Some(wheel) => {
                let reversed_x = (wheel.remaining.x > Pixels::ZERO && delta.x < Pixels::ZERO)
                    || (wheel.remaining.x < Pixels::ZERO && delta.x > Pixels::ZERO);
                let reversed_y = (wheel.remaining.y > Pixels::ZERO && delta.y < Pixels::ZERO)
                    || (wheel.remaining.y < Pixels::ZERO && delta.y > Pixels::ZERO);
                if reversed_x {
                    wheel.remaining.x = Pixels::ZERO;
                }
                if reversed_y {
                    wheel.remaining.y = Pixels::ZERO;
                }
                let rapid = !reversed_x
                    && !reversed_y
                    && now.duration_since(wheel.last_input) <= WHEEL_STREAK_WINDOW;
                wheel.streak = if rapid {
                    (wheel.streak + 0.16).min(1.6)
                } else {
                    1.0
                };
                wheel.remaining.x = (wheel.remaining.x + delta.x * wheel.streak).clamp(-max_px, max_px);
                wheel.remaining.y = (wheel.remaining.y + delta.y * wheel.streak).clamp(-max_px, max_px);
                wheel.modifiers = modifiers;
                wheel.last_input = now;
            }
            None => {
                self.wheel = Some(WheelGlide {
                    origin,
                    remaining: point(delta.x.clamp(-max_px, max_px), delta.y.clamp(-max_px, max_px)),
                    modifiers,
                    last: now,
                    last_input: now,
                    streak: 1.0,
                    has_begun: false,
                });
            }
        }
    }

    /// How far it goes in this frame, its latched target point, and whether it begins or ends.
    fn tick(
        &mut self,
        now: Instant,
    ) -> Option<(Point<Pixels>, Point<Pixels>, ScrollMomentum, Modifiers)> {
        if let Some(wheel) = self.wheel.as_mut() {
            let passed = now.duration_since(wheel.last).min(LONGEST_STEP).as_secs_f32();
            wheel.last = now;
            let frac = 1.0 - (-passed / WHEEL_TAU_SECS).exp();
            let mut by = point(wheel.remaining.x * frac, wheel.remaining.y * frac);
            wheel.remaining -= by;
            let origin = wheel.origin;
            let modifiers = wheel.modifiers;
            let done = wheel.remaining.x.abs() < px(WHEEL_REST_PX)
                && wheel.remaining.y.abs() < px(WHEEL_REST_PX);
            let momentum = if done {
                by += wheel.remaining;
                self.wheel = None;
                ScrollMomentum::Ended
            } else if std::mem::replace(&mut wheel.has_begun, true) {
                ScrollMomentum::Moved
            } else {
                ScrollMomentum::Started
            };
            return Some((origin, by, momentum, modifiers));
        }
        let going = self.going.as_mut()?;
        let passed = now.duration_since(going.last).min(LONGEST_STEP).as_secs_f32();
        going.last = now;
        // The way under the falling curve, so that it is the same at every frame rate.
        let kept = KEPT_PER_MS.powf(passed * 1000.);
        let way = (kept - 1.) / (KEPT_PER_MS.ln() * 1000.);
        let by = point(px(going.velocity.x * way), px(going.velocity.y * way));
        going.velocity *= kept;
        let origin = going.origin;
        let modifiers = going.modifiers;
        let momentum = if going.velocity.x.hypot(going.velocity.y) < REST {
            self.going = None;
            ScrollMomentum::Ended
        } else if std::mem::replace(&mut going.has_begun, true) {
            ScrollMomentum::Moved
        } else {
            ScrollMomentum::Started
        };
        Some((origin, by, momentum, modifiers))
    }
}

impl Window {
    /// Enqueues a discrete mouse-wheel scroll delta into smooth frame-paced gliding on Linux.
    /// Returns `true` when the event is handled by smooth gliding (caller should stop propagation).
    pub(crate) fn smooth_wheel_scroll(
        &mut self,
        delta: Point<Pixels>,
        modifiers: Modifiers,
        cx: &mut App,
    ) -> bool {
        if !self.coast.smooth_wheel
            || !self.coast.is_mine
            || cx.reduce_motion()
            || (delta.x.is_zero() && delta.y.is_zero())
        {
            return false;
        }
        let now = cx.background_executor().now();
        self.coast.push_wheel(self.mouse_position, delta, modifiers, now);
        self.schedule_coast();
        true
    }

    /// Hears each input before the elements do.
    pub(super) fn follow_fingers(&mut self, input: &PlatformInput, cx: &mut App) {
        if !self.coast.is_mine {
            return;
        }
        match input {
            PlatformInput::ScrollWheel(event) if event.momentum == ScrollMomentum::None => {
                if matches!(event.delta, ScrollDelta::Pixels(_)) {
                    self.end_coast(cx);
                }
                self.coast.follow(event, cx.background_executor().now());
                if cx.reduce_motion() {
                    self.coast.going = None;
                    self.coast.wheel = None;
                }
                if self.coast.is_going() {
                    self.schedule_coast();
                }
            }
            PlatformInput::MouseDown(_) | PlatformInput::Pinch(_) => self.end_coast(cx),
            _ => {}
        }
    }

    /// Stops at once, as under a finger that comes down on it.
    pub(super) fn end_coast(&mut self, cx: &mut App) {
        let active = self
            .coast
            .going
            .take()
            .map(|g| (g.origin, g.modifiers))
            .or_else(|| self.coast.wheel.take().map(|w| (w.origin, w.modifiers)));
        if let Some((origin, modifiers)) = active {
            self.coast_by(origin, Point::default(), ScrollMomentum::Cancelled, modifiers, cx);
        }
    }

    fn coast_by(
        &mut self,
        origin: Point<Pixels>,
        by: Point<Pixels>,
        momentum: ScrollMomentum,
        modifiers: Modifiers,
        cx: &mut App,
    ) {
        let event = ScrollWheelEvent {
            position: origin,
            delta: ScrollDelta::Pixels(by),
            modifiers,
            touch_phase: TouchPhase::Moved,
            momentum,
        };
        cx.propagate_event = true;
        self.dispatch_mouse_event(&event, cx);
        cx.propagate_event = true;
    }

    fn schedule_coast(&mut self) {
        if std::mem::replace(&mut self.coast.is_scheduled, true) {
            return;
        }
        self.on_next_frame(|window, cx| {
            window.coast.is_scheduled = false;
            let now = cx.background_executor().now();
            if let Some((origin, by, momentum, modifiers)) = window.coast.tick(now) {
                window.coast_by(origin, by, momentum, modifiers, cx);
            }
            if window.coast.is_going() {
                window.schedule_coast();
            }
        });
    }
}

#[cfg(test)]
mod tests;
