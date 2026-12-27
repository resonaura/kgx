// SPDX-License-Identifier: Apache-2.0
//! Spring overscroll shared by every scroll surface.
//!
//! A scroll surface keeps two positions apart. Its logical offset never leaves the scrollable
//! range, so virtualization, scrollbars and accessibility always read a real position. The
//! displacement here is what the reader sees past an edge: it is added while children are placed
//! and never stored in the offset.
//!
//! While a finger is down, pulling past an edge stretches the surface with growing resistance.
//! After the finger lifts, or when momentum runs into an edge, a critically damped spring brings
//! it back. The spring is solved exactly between frames, so the motion does not depend on the
//! frame rate, and it never swings past rest.

use std::{cell::RefCell, rc::Rc, time::Duration};

use scheduler::Instant;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::{
    App, Axis, DispatchPhase, EntityId, Pixels, Point, ScrollWheelEvent, SpringConfig, SpringState,
    TouchPhase, Window, point, px,
};

/// Displacement and speed below which a returning surface is at rest.
const REST_DISTANCE: f32 = 0.25;
const REST_SPEED: f32 = 12.0;
/// A finger that has not moved for this long has stopped.
const FINGER_STOPPED: Duration = Duration::from_millis(50);
/// Scroll input further apart than this belongs to separate motions.
const STREAM_GAP: Duration = Duration::from_millis(120);
/// Bounds on the interval a momentum event's speed is read from.
const SHORTEST_SAMPLE: f32 = 1.0 / 240.0;
const LONGEST_SAMPLE: f32 = 1.0 / 30.0;
/// The fastest speed momentum may hand to the spring, in pixels per second.
const MAX_IMPULSE: f32 = 4000.0;

/// How a scroll surface feels past its edges.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OverscrollTuning {
    /// The share of the finger's travel the surface follows at the very edge, in `(0, 1]`.
    /// Resistance grows from there.
    pub resistance: f32,
    /// The farthest the surface can be displaced, as a share of its viewport, in `[0, 1]`.
    /// Zero turns overscroll off.
    pub max_travel: f32,
    /// The spring's natural period in seconds. Smaller values return faster.
    pub response: f32,
}

impl Default for OverscrollTuning {
    fn default() -> Self {
        Self {
            resistance: 0.55,
            max_travel: 0.5,
            response: 0.42,
        }
    }
}

impl OverscrollTuning {
    /// This tuning with every value finite and in range.
    pub fn sanitized(self) -> Self {
        let default = Self::default();
        let finite = |value: f32, fallback: f32| if value.is_finite() { value } else { fallback };
        Self {
            resistance: finite(self.resistance, default.resistance).clamp(0.01, 1.0),
            max_travel: finite(self.max_travel, default.max_travel).clamp(0.0, 1.0),
            response: finite(self.response, default.response).clamp(0.05, 3.0),
        }
    }

    fn spring(self) -> SpringConfig {
        let frequency = std::f32::consts::TAU / self.response;
        SpringConfig::new(frequency * frequency, 2.0 * frequency, 1.0)
    }

    /// Where a surface with travel limit `limit` sits after the finger pulled it by `pull`.
    fn stretch(self, pull: f32, limit: f32) -> f32 {
        if limit <= 0.0 {
            return 0.0;
        }
        let distance = pull.abs();
        let stretched = limit * (1.0 - 1.0 / (distance * self.resistance / limit + 1.0));
        stretched.copysign(pull)
    }

    /// The inverse of [`Self::stretch`]: the pull that would leave the surface at `displacement`.
    fn pull(self, displacement: f32, limit: f32) -> f32 {
        if limit <= 0.0 {
            return 0.0;
        }
        let distance = displacement.abs().min(limit * 0.999);
        (limit * distance / (self.resistance * (limit - distance))).copysign(displacement)
    }
}

/// Scroll input that a surface could not use, along one axis.
#[derive(Clone, Copy, Debug)]
pub(crate) struct OverscrollPull {
    pub(crate) axis: Axis,
    /// The whole movement of the event along the axis.
    pub(crate) delta: Pixels,
    /// The part of it left over at the edge.
    pub(crate) leftover: Pixels,
    /// The surface's viewport along the axis.
    pub(crate) extent: Pixels,
}

/// A surface ready to take the rest of a scroll once every container has had its turn.
#[derive(Clone)]
pub(crate) struct OverscrollOffer {
    pub(crate) overscroll: Rc<RefCell<Overscroll>>,
    pub(crate) pull: OverscrollPull,
    pub(crate) view: EntityId,
}

#[derive(Clone, Copy, Debug, Default)]
struct AxisState {
    displacement: f32,
    velocity: f32,
    limit: f32,
    /// The direction in which momentum already became a bounce. The rest of that momentum is
    /// dropped, or its tail would keep nudging a surface that has come to rest.
    spent: f32,
    /// Exponentially smoothed input velocity (px/s) over the current scroll stream.
    smoothed_speed: f32,
    /// Peak smoothed speed (px/s) observed during the current edge push.
    peak_speed: f32,
}

/// The transient displacement of one scroll surface.
#[derive(Clone, Debug, Default)]
pub struct Overscroll {
    x: AxisState,
    y: AxisState,
    tuning: OverscrollTuning,
    held: bool,
    sampled_at: Option<Instant>,
    moved_at: Option<Instant>,
    input_at: Option<Instant>,
    /// Seconds since the previous event of the same stream, if there was one.
    input_interval: Option<f32>,
}

impl Overscroll {
    /// Sets how the surface feels from now on. A motion under way keeps its position and speed.
    pub fn set_tuning(&mut self, tuning: OverscrollTuning) {
        self.tuning = tuning.sanitized();
    }

    /// How far the surface is displaced as of the last sample.
    pub fn displacement(&self) -> Point<Pixels> {
        point(px(self.x.displacement), px(self.y.displacement))
    }

    /// Whether the surface is away from rest.
    pub fn is_displaced(&self) -> bool {
        self.x.displacement != 0.0 || self.y.displacement != 0.0
    }

    /// Whether the surface is moving by itself and needs another frame.
    pub fn is_animating(&self) -> bool {
        !self.held && [self.x, self.y].iter().any(AxisState::is_moving)
    }

    /// Puts the surface at rest at once, as a programmatic jump does.
    pub fn cancel(&mut self) {
        for axis in [&mut self.x, &mut self.y] {
            axis.displacement = 0.0;
            axis.velocity = 0.0;
            axis.peak_speed = 0.0;
            axis.smoothed_speed = 0.0;
        }
    }

    /// Moves the spring to `now` and returns the displacement there.
    pub(crate) fn sample(&mut self, now: Instant) -> Point<Pixels> {
        let elapsed = self
            .sampled_at
            .map_or(Duration::ZERO, |last| now.saturating_duration_since(last));
        self.sampled_at = Some(now);
        if !self.held && !elapsed.is_zero() {
            let spring = self.tuning.spring();
            self.x.advance(&spring, elapsed.as_secs_f32());
            self.y.advance(&spring, elapsed.as_secs_f32());
        }
        self.displacement()
    }

    /// Follows the phases of a gesture over this surface.
    pub(crate) fn track_phase(&mut self, phase: TouchPhase, now: Instant) {
        match phase {
            TouchPhase::Started => {
                // The spring stops where it is. Its speed is kept until the finger moves or
                // rests, so a touch too short to hold the surface does not freeze it.
                self.sample(now);
                self.held = true;
                self.moved_at = Some(now);
                self.x.spent = 0.0;
                self.y.spent = 0.0;
            }
            TouchPhase::Ended | TouchPhase::Cancelled => self.release(now),
            TouchPhase::Moved => {}
        }
    }

    /// Lets go of a held surface, which starts back from where it is.
    pub(crate) fn release(&mut self, now: Instant) {
        if !self.held {
            return;
        }
        self.held = false;
        self.sampled_at = Some(now);
        let stopped = self
            .moved_at
            .is_none_or(|moved| now.saturating_duration_since(moved) > FINGER_STOPPED);
        for axis in [&mut self.x, &mut self.y] {
            if stopped || axis.displacement == 0.0 {
                axis.velocity = 0.0;
            }
            if axis.displacement != 0.0 {
                axis.spent = axis.displacement.signum();
            }
        }
    }

    pub(crate) fn is_held(&self) -> bool {
        self.held
    }

    /// Gives a stretch back before the content scrolls the other way. Returns the part of
    /// `delta` left for the content.
    pub(crate) fn unwind(&mut self, axis: Axis, delta: Pixels, now: Instant) -> Pixels {
        let tuning = self.tuning;
        let held = self.held;
        if !held {
            self.sample(now);
        }
        let dt = self.moved_at.map(|moved| sample_interval(now, moved));
        let state = self.axis_mut(axis);
        let delta_px = f32::from(delta);
        if state.displacement == 0.0 || delta_px * state.displacement >= 0.0 {
            return delta;
        }
        let before = state.displacement;
        let pull = tuning.pull(before, state.limit) + delta_px;
        let residual = if pull * before <= 0.0 {
            state.displacement = 0.0;
            state.velocity = 0.0;
            state.spent = 0.0;
            state.peak_speed = 0.0;
            pull
        } else {
            state.displacement = tuning.stretch(pull, state.limit);
            state.velocity = if held {
                dt.map_or(0.0, |dt| (state.displacement - before) / dt)
            } else {
                0.0
            };
            0.0
        };
        if held {
            self.moved_at = Some(now);
        }
        px(residual)
    }

    /// Takes input that arrived at an edge. Returns whether the surface moved.
    pub(crate) fn absorb(&mut self, pull: OverscrollPull, now: Instant) -> bool {
        let tuning = self.tuning;
        let limit = (f32::from(pull.extent) * tuning.max_travel).max(0.0);
        let leftover = f32::from(pull.leftover);
        if limit <= 0.0 || leftover == 0.0 || !leftover.is_finite() {
            return false;
        }
        if self.held {
            let dt = self.moved_at.map(|moved| sample_interval(now, moved));
            let state = self.axis_mut(pull.axis);
            state.limit = limit;
            let before = state.displacement;
            state.displacement = tuning.stretch(tuning.pull(before, limit) + leftover, limit);
            state.velocity = dt.map_or(0.0, |dt| (state.displacement - before) / dt);
            self.moved_at = Some(now);
            return true;
        }

        // Momentum, or a device that never reports touch phases (such as browser WheelEvent).
        // Lone events carry no speed, so a wheel turned notch by notch stops at the edge.
        let Some(interval) = self.input_interval else {
            return false;
        };
        self.sample(now);
        let state = self.axis_mut(pull.axis);
        let speed = if state.smoothed_speed != 0.0 {
            state.smoothed_speed
        } else {
            f32::from(pull.delta) / interval
        };
        if !speed.is_finite() || speed == 0.0 {
            return false;
        }
        let sign = leftover.signum();
        let abs_speed = speed.abs();
        // A critically damped spring at rest peaks at `speed / (e * frequency)`. Keeping the peak
        // inside the limit keeps the return smooth instead of clipping it.
        let frequency = std::f32::consts::TAU / tuning.response;
        let ceiling = MAX_IMPULSE.min(limit * 0.9 * std::f32::consts::E * frequency);

        if state.spent != sign {
            state.spent = sign;
            state.limit = limit;
            state.peak_speed = abs_speed;
            state.velocity = speed.clamp(-ceiling, ceiling);
            return true;
        }

        // Already bounced in this stream: never re-trigger after returning to rest, and ignore
        // decaying momentum tails, while letting accelerating swipes and active steady drags
        // scale smoothly with the user's scroll force.
        if !state.is_moving() || speed * sign <= 0.0 {
            return false;
        }
        state.limit = limit;
        let headroom = ((limit - state.displacement.abs()) / limit).clamp(0.0, 1.0);
        if abs_speed > state.peak_speed * 1.05 {
            state.peak_speed = abs_speed;
            let target = (speed * headroom.sqrt()).clamp(-ceiling, ceiling);
            if target * sign > state.velocity * sign {
                state.velocity = target;
                return true;
            }
            return false;
        }
        if abs_speed >= state.peak_speed * 0.72
            && abs_speed >= 160.0
            && state.displacement * sign > 0.0
        {
            let drive = (speed * 0.55 * headroom).clamp(-ceiling, ceiling);
            if drive * sign > state.velocity * sign {
                state.velocity = state.velocity * 0.4 + drive * 0.6;
                return true;
            }
        }
        false
    }

    /// Records that input reached the surface along `axis`, moving by `delta`.
    pub(crate) fn note_input(&mut self, axis: Axis, delta: Pixels, now: Instant) {
        // One event reaches the surface once per axis it moves along.
        if self.input_at != Some(now) {
            self.input_interval = self
                .input_at
                .filter(|last| now.saturating_duration_since(*last) <= STREAM_GAP)
                .map(|last| sample_interval(now, last));
            self.input_at = Some(now);
        }
        let interval = self.input_interval;
        let paused = interval.is_none();
        let direction = f32::from(delta);
        let state = self.axis_mut(axis);
        if paused || direction * state.spent < 0.0 {
            state.spent = 0.0;
            state.peak_speed = 0.0;
            state.smoothed_speed = 0.0;
        }
        if let Some(dt) = interval
            && direction != 0.0
            && direction.is_finite()
        {
            let inst = (direction / dt).clamp(-MAX_IMPULSE * 2.0, MAX_IMPULSE * 2.0);
            if state.smoothed_speed == 0.0 || state.smoothed_speed * inst < 0.0 {
                state.smoothed_speed = inst;
            } else {
                state.smoothed_speed = state.smoothed_speed * 0.45 + inst * 0.55;
            }
        }
    }

    fn axis_mut(&mut self, axis: Axis) -> &mut AxisState {
        match axis {
            Axis::Horizontal => &mut self.x,
            Axis::Vertical => &mut self.y,
        }
    }
}

impl AxisState {
    fn is_moving(&self) -> bool {
        self.displacement != 0.0 || self.velocity != 0.0
    }

    fn advance(&mut self, spring: &SpringConfig, seconds: f32) {
        if !self.is_moving() {
            return;
        }
        let next = spring.step(
            SpringState {
                position: self.displacement,
                velocity: self.velocity,
            },
            0.0,
            seconds,
        );
        let crossed = self.displacement != 0.0 && next.position * self.displacement < 0.0;
        let resting = next.position.abs() < REST_DISTANCE && next.velocity.abs() < REST_SPEED;
        if crossed || resting || !next.position.is_finite() || !next.velocity.is_finite() {
            self.displacement = 0.0;
            self.velocity = 0.0;
            return;
        }
        self.displacement = next.position.clamp(-self.limit, self.limit);
        self.velocity = if self.displacement == next.position {
            next.velocity
        } else {
            0.0
        };
    }
}

/// Overscroll for an element that scrolls its own content instead of using a
/// [`ScrollHandle`](crate::ScrollHandle), such as a text field.
///
/// Call [`Self::sample`] in prepaint and add the result to where the content is placed, call
/// [`Self::listen`] in paint, and pass wheel events through [`Self::scroll`].
#[derive(Clone, Default)]
pub struct OverscrollHandle(Rc<RefCell<Overscroll>>);

impl OverscrollHandle {
    /// How far the content is displaced in this frame.
    pub fn sample(&self, window: &Window, cx: &App) -> Point<Pixels> {
        sample_overscroll(&self.0, None, window, cx)
    }

    /// Hears gestures end while the element is on screen.
    pub fn listen(&self, window: &mut Window) {
        let overscroll = self.0.clone();
        let view = window.current_view();
        window.on_mouse_event(move |event: &ScrollWheelEvent, phase, _, cx| {
            if phase == DispatchPhase::Capture {
                let now = cx.background_executor().now();
                release_overscroll(&overscroll, event.touch_phase, view, now, cx);
            }
        });
    }

    /// Moves content at `offset` by `delta` along `axis` within `-max..=0` and returns where it
    /// is then. What the content cannot use stretches the surface, whose viewport is `extent`.
    #[allow(clippy::too_many_arguments)]
    pub fn scroll(
        &self,
        event: &ScrollWheelEvent,
        axis: Axis,
        delta: Pixels,
        offset: Pixels,
        max: Pixels,
        extent: Pixels,
        cx: &App,
    ) -> Pixels {
        let now = cx.background_executor().now();
        let mut overscroll = self.0.borrow_mut();
        if event.touch_phase == TouchPhase::Started {
            overscroll.track_phase(TouchPhase::Started, now);
        }
        let step = |delta: Pixels| (offset + delta).clamp(-max, px(0.0));
        if !event.delta.precise() || cx.reduce_motion() || delta == px(0.0) || max <= px(0.0) {
            return step(delta);
        }
        overscroll.set_tuning(cx.overscroll_tuning());
        overscroll.note_input(axis, delta, now);
        let content = overscroll.unwind(axis, delta, now);
        let next = step(content);
        let leftover = content - (next - offset);
        if leftover != px(0.0) {
            overscroll.absorb(
                OverscrollPull {
                    axis,
                    delta,
                    leftover,
                    extent,
                },
                now,
            );
        }
        next
    }

    /// Whether the content is displaced past an edge or on its way back.
    pub fn is_overscrolling(&self) -> bool {
        let overscroll = self.0.borrow();
        overscroll.is_displaced() || overscroll.is_animating()
    }

    /// Puts the content at rest at once, as a programmatic jump does.
    pub fn cancel(&self) {
        self.0.borrow_mut().cancel();
    }
}

/// How far a surface is displaced in this frame. Asks for another frame only while the spring is
/// moving, so a surface at rest costs nothing.
pub(crate) fn sample_overscroll(
    overscroll: &RefCell<Overscroll>,
    tuning: Option<OverscrollTuning>,
    window: &Window,
    cx: &App,
) -> Point<Pixels> {
    let mut overscroll = overscroll.borrow_mut();
    if !overscroll.is_displaced() && !overscroll.is_animating() {
        return Point::default();
    }
    if cx.reduce_motion() {
        overscroll.cancel();
        return Point::default();
    }
    overscroll.set_tuning(tuning.unwrap_or(cx.overscroll_tuning()));
    let now = cx.background_executor().now();
    let displacement = overscroll.sample(now);
    if overscroll.is_animating() {
        window.request_animation_frame();
    }
    displacement
}

/// Lets go of a surface when any gesture begins or ends. Every surface hears this in the capture
/// phase, wherever the pointer is by then, so none stays stretched under a finger that has left.
pub(crate) fn release_overscroll(
    overscroll: &RefCell<Overscroll>,
    phase: TouchPhase,
    view: EntityId,
    now: Instant,
    cx: &mut App,
) {
    let mut overscroll = overscroll.borrow_mut();
    if phase == TouchPhase::Moved || !overscroll.is_held() {
        return;
    }
    overscroll.release(now);
    if overscroll.is_displaced() {
        cx.notify(view);
    }
}

fn sample_interval(now: Instant, before: Instant) -> f32 {
    now.saturating_duration_since(before)
        .as_secs_f32()
        .clamp(SHORTEST_SAMPLE, LONGEST_SAMPLE)
}

#[cfg(test)]
mod surfaces;
#[cfg(test)]
mod tests;
