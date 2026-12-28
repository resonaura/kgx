// SPDX-License-Identifier: Apache-2.0
//! Spring overscroll shared by every scroll surface.
//!
//! A scroll surface keeps two positions apart. Its logical offset never leaves the scrollable
//! range, so virtualization, scrollbars and accessibility always read a real position. The
//! displacement here is what the reader sees past an edge: it is added while children are placed
//! and never stored in the offset.
//!
//! While a finger is down, pulling past an edge stretches the surface with growing resistance
//! along Apple's hyperbolic rubber-band curve (`c = 0.55`). After the finger lifts, or when
//! momentum runs into an edge, a critically damped spring brings it back. The spring is solved
//! analytically between frames, so the motion does not depend on the frame rate, and it never
//! swings past rest.

use std::{cell::RefCell, rc::Rc, time::Duration};

use scheduler::Instant;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::{
    App, Axis, DispatchPhase, EntityId, Pixels, Point, ScrollMomentum, ScrollWheelEvent,
    SpringConfig, SpringState, TouchPhase, Window, point, px,
};

/// Displacement and speed below which a returning surface is at rest.
/// Below half a physical pixel even at 3x Retina so settling never snaps visibly.
const REST_DISTANCE: f32 = 0.15;
const REST_SPEED: f32 = 4.0;
/// A finger that has not moved for this long has stopped.
const FINGER_STOPPED: Duration = Duration::from_millis(45);
/// How long an unphased trackpad drag (e.g. browser `WheelEvent`) holds after its last event
/// before releasing cleanly into the return spring. High enough that 60Hz jittery wheel gaps
/// (60–80ms) never prematurely drop a slow drag.
const UNPHASED_RELEASE_DELAY: Duration = Duration::from_millis(95);
/// Scroll input further apart than this belongs to separate motions.
const STREAM_GAP: Duration = Duration::from_millis(120);
/// Bounds on the interval an input event's speed is read from.
const SHORTEST_SAMPLE: f32 = 1.0 / 240.0;
const LONGEST_SAMPLE: f32 = 1.0 / 30.0;
/// Time constant (seconds) for continuous-time exponential velocity smoothing.
const VELOCITY_TAU: f32 = 0.030;
/// The fastest speed momentum may hand to the spring, in pixels per second.
const MAX_IMPULSE: f32 = 4000.0;
/// A lone unphased event at least this large after a gap is treated as a discrete wheel notch
/// and stops at the edge instead of rubber-banding.
const LONE_WHEEL_THRESHOLD: f32 = 48.0;
/// Unphased pre-edge streams arriving at least this fast bounce immediately on impact.
const FLING_SPEED_THRESHOLD: f32 = 800.0;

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
            response: 0.38,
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
        if limit <= 0.0 || !pull.is_finite() {
            return 0.0;
        }
        let distance = pull.abs();
        let stretched = limit * (1.0 - 1.0 / (distance * self.resistance / limit + 1.0));
        stretched.copysign(pull)
    }

    /// The inverse of [`Self::stretch`]: the pull that would leave the surface at `displacement`.
    fn pull(self, displacement: f32, limit: f32) -> f32 {
        if limit <= 0.0 || !displacement.is_finite() {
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
    /// Continuous internal displacement (logical pixels).
    displacement: f32,
    /// Continuous internal velocity (logical pixels per second).
    velocity: f32,
    limit: f32,
    /// Direction (`+1` or `-1`) in which a bounce or release already occurred in this stream.
    /// Remaining momentum tail in this direction is dropped so it never double-bounces or fights
    /// the return spring.
    spent: f32,
    /// Continuous-time EMA of raw incoming scroll speed (px/s).
    smoothed_speed: f32,
    /// Number of consecutive same-direction events in this scroll stream.
    stream_events: u16,
    /// Magnitude of the previous raw delta along this axis in the current stream.
    last_abs_delta: f32,
    /// Peak raw delta magnitude observed while virtually held at an edge.
    edge_peak_delta: f32,
    /// Count of consecutive decaying deltas in this stream.
    decay_streak: u8,
    /// True while an unphased stream (browser `WheelEvent`, X11, etc.) is directly stretching
    /// this axis like a held finger until decay-tail detection or idle timeout releases it.
    virtual_held: bool,
    /// Timestamp of the latest motion while `virtual_held` is active.
    virtual_moved_at: Option<Instant>,
}

/// The transient displacement of one scroll surface.
#[derive(Clone, Debug, Default)]
pub struct Overscroll {
    x: AxisState,
    y: AxisState,
    tuning: OverscrollTuning,
    custom_tuning: Option<OverscrollTuning>,
    held: bool,
    momentum: ScrollMomentum,
    /// Window display scale factor used to snap visual output to exact physical pixels so
    /// subtree paint caches can replay in O(1) without subpixel thrashing.
    scale_factor: f32,
    /// `Window::drawn_frames()` index for which `sample` already ran this frame.
    sampled_frame: Option<u64>,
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

    /// Updates the display scale factor used for device-pixel visual alignment.
    pub(crate) fn set_scale_factor(&mut self, scale_factor: f32) {
        if scale_factor.is_finite() && scale_factor > 0.0 {
            self.scale_factor = scale_factor;
        }
    }

    /// Continuous displacement as of the last sample (used by physics and tests).
    pub fn displacement(&self) -> Point<Pixels> {
        point(px(self.x.displacement), px(self.y.displacement))
    }

    /// Device-pixel-aligned displacement for rendering and cache-safe translation.
    /// Keeps internal physics continuous while guaranteeing exact integer device-pixel steps.
    pub fn visual_displacement(&self) -> Point<Pixels> {
        point(
            px(snap_to_device_pixel(self.x.displacement, self.scale_factor)),
            px(snap_to_device_pixel(self.y.displacement, self.scale_factor)),
        )
    }

    /// Whether the surface is away from rest.
    pub fn is_displaced(&self) -> bool {
        self.x.displacement != 0.0 || self.y.displacement != 0.0
    }

    /// Whether the surface needs another animation frame.
    pub fn is_animating(&self) -> bool {
        !self.held
            && [self.x, self.y]
                .iter()
                .any(|axis| axis.virtual_held || axis.is_moving())
    }

    /// Puts the surface at rest at once, as a programmatic jump does.
    pub fn cancel(&mut self) {
        self.sampled_frame = None;
        for axis in [&mut self.x, &mut self.y] {
            axis.displacement = 0.0;
            axis.velocity = 0.0;
            axis.smoothed_speed = 0.0;
            axis.stream_events = 0;
            axis.last_abs_delta = 0.0;
            axis.edge_peak_delta = 0.0;
            axis.decay_streak = 0;
            axis.virtual_held = false;
            axis.virtual_moved_at = None;
        }
    }

    /// Moves the spring to `now` and returns the continuous displacement there.
    pub(crate) fn sample(&mut self, now: Instant) -> Point<Pixels> {
        let elapsed = self
            .sampled_at
            .map_or(Duration::ZERO, |last| now.saturating_duration_since(last));
        self.sampled_at = Some(now);
        if !self.held {
            let spring = self.tuning.spring();
            for axis in [&mut self.x, &mut self.y] {
                if axis.virtual_held {
                    if let Some(moved) = axis.virtual_moved_at
                        && now.saturating_duration_since(moved) >= UNPHASED_RELEASE_DELAY
                    {
                        axis.virtual_held = false;
                        axis.virtual_moved_at = None;
                        axis.velocity = 0.0;
                        axis.decay_streak = 0;
                        axis.edge_peak_delta = 0.0;
                        if axis.displacement != 0.0 {
                            axis.spent = axis.displacement.signum();
                        }
                        let release_at = moved + UNPHASED_RELEASE_DELAY;
                        let after_release = now.saturating_duration_since(release_at);
                        if !after_release.is_zero() {
                            axis.advance(&spring, after_release.as_secs_f32());
                        }
                    }
                } else if !elapsed.is_zero() {
                    axis.advance(&spring, elapsed.as_secs_f32());
                }
            }
        }
        self.displacement()
    }

    /// Follows the phases of a direct touch gesture over this surface.
    pub(crate) fn track_phase(&mut self, phase: TouchPhase, now: Instant) {
        match phase {
            TouchPhase::Started => {
                // The spring stops where it is. Its speed is kept until the finger moves or
                // rests, so a touch too short to hold the surface does not freeze it.
                self.sample(now);
                self.held = true;
                self.momentum = ScrollMomentum::None;
                self.sampled_frame = None;
                self.moved_at = Some(now);
                for axis in [&mut self.x, &mut self.y] {
                    axis.spent = 0.0;
                    axis.virtual_held = false;
                    axis.virtual_moved_at = None;
                    axis.decay_streak = 0;
                    axis.edge_peak_delta = 0.0;
                }
            }
            TouchPhase::Ended | TouchPhase::Cancelled => self.release(now),
            TouchPhase::Moved => {}
        }
    }

    /// Follows system inertia phases when reported by the platform (e.g. macOS AppKit).
    pub(crate) fn track_momentum(&mut self, momentum: ScrollMomentum, now: Instant) {
        match momentum {
            ScrollMomentum::Started | ScrollMomentum::Moved => {
                if self.held {
                    self.release(now);
                }
                self.momentum = momentum;
            }
            ScrollMomentum::Ended | ScrollMomentum::Cancelled => {
                self.momentum = ScrollMomentum::None;
                for axis in [&mut self.x, &mut self.y] {
                    axis.smoothed_speed = 0.0;
                    axis.stream_events = 0;
                    axis.decay_streak = 0;
                    axis.last_abs_delta = 0.0;
                }
            }
            ScrollMomentum::None => {
                self.momentum = ScrollMomentum::None;
            }
        }
    }

    /// Lets go of a held surface, which starts back from where it is.
    pub(crate) fn release(&mut self, now: Instant) {
        let any_virtual = self.x.virtual_held || self.y.virtual_held;
        if !self.held && !any_virtual {
            return;
        }
        let was_held = self.held;
        self.held = false;
        self.sampled_at = Some(now);
        self.sampled_frame = None;
        let stopped = self
            .moved_at
            .is_none_or(|moved| now.saturating_duration_since(moved) > FINGER_STOPPED);
        for axis in [&mut self.x, &mut self.y] {
            if was_held {
                if stopped || axis.displacement == 0.0 {
                    axis.velocity = 0.0;
                }
            } else if axis.virtual_held {
                let v_stopped = axis
                    .virtual_moved_at
                    .is_none_or(|moved| now.saturating_duration_since(moved) > FINGER_STOPPED);
                if v_stopped || axis.displacement == 0.0 {
                    axis.velocity = 0.0;
                }
            }
            axis.virtual_held = false;
            axis.virtual_moved_at = None;
            axis.decay_streak = 0;
            axis.edge_peak_delta = 0.0;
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
        let virtual_held = self.axis(axis).virtual_held;
        if !held && !virtual_held {
            self.sample(now);
        }
        let prev_moved = if held {
            self.moved_at
        } else {
            self.axis(axis).virtual_moved_at
        };
        let dt = prev_moved.map(|moved| sample_interval(now, moved));
        let delta_px = f32::from(delta);
        let (unwound, residual) = {
            let state = self.axis_mut(axis);
            if state.displacement == 0.0 || delta_px * state.displacement >= 0.0 {
                return delta;
            }
            let before = state.displacement;
            let pull = tuning.pull(before, state.limit) + delta_px;
            let residual = if pull * before <= 0.0 {
                state.displacement = 0.0;
                state.velocity = 0.0;
                state.spent = 0.0;
                state.virtual_held = false;
                state.virtual_moved_at = None;
                state.decay_streak = 0;
                state.edge_peak_delta = 0.0;
                pull
            } else {
                state.displacement = tuning.stretch(pull, state.limit);
                if held || state.virtual_held {
                    if let Some(dt) = dt {
                        let inst_v =
                            ((state.displacement - before) / dt).clamp(-MAX_IMPULSE, MAX_IMPULSE);
                        state.velocity = smooth_velocity(state.velocity, inst_v, dt);
                    } else {
                        state.velocity = 0.0;
                    }
                    if state.virtual_held {
                        state.virtual_moved_at = Some(now);
                    }
                } else {
                    state.velocity = 0.0;
                }
                0.0
            };
            (true, residual)
        };
        if unwound {
            self.sampled_frame = None;
            if held {
                self.moved_at = Some(now);
            }
        }
        px(residual)
    }

    /// Takes input that arrived at an edge. Returns whether the surface moved.
    pub(crate) fn absorb(&mut self, pull: OverscrollPull, now: Instant) -> bool {
        let tuning = self.tuning;
        let limit = (f32::from(pull.extent) * tuning.max_travel).max(0.0);
        let leftover = f32::from(pull.leftover);
        let delta = f32::from(pull.delta);
        if limit <= 0.0 || leftover == 0.0 || !leftover.is_finite() || !delta.is_finite() {
            return false;
        }
        let sign = leftover.signum();

        // Mode 1: Direct finger contact reported by the platform (macOS, Wayland, touch).
        if self.held {
            let dt = self.moved_at.map(|moved| sample_interval(now, moved));
            let stretched = {
                let state = self.axis_mut(pull.axis);
                state.limit = limit;
                let before = state.displacement;
                let next = tuning.stretch(tuning.pull(before, limit) + leftover, limit);
                if !next.is_finite() {
                    return false;
                }
                state.displacement = next;
                if let Some(dt) = dt {
                    let inst_v = ((next - before) / dt).clamp(-MAX_IMPULSE, MAX_IMPULSE);
                    state.velocity = smooth_velocity(state.velocity, inst_v, dt);
                } else {
                    state.velocity = 0.0;
                }
                next
            };
            if stretched.is_finite() {
                self.moved_at = Some(now);
                self.sampled_frame = None;
                return true;
            }
            return false;
        }

        // Mode 2: Explicit OS momentum phase (macOS AppKit `momentumPhase`).
        if matches!(
            self.momentum,
            ScrollMomentum::Started | ScrollMomentum::Moved
        ) {
            return self.absorb_momentum_impact(pull.axis, delta, leftover, limit, now);
        }

        // Mode 3: Unphased precise stream (browser `WheelEvent`, X11, etc.).
        let interval = self.input_interval;
        // A lone large jump after a gap (such as a discrete mouse wheel emitting pixel notches)
        // stops cleanly at the edge without bouncing.
        if interval.is_none() && leftover.abs() >= LONE_WHEEL_THRESHOLD {
            return false;
        }

        let already_virtual = self.axis(pull.axis).virtual_held;
        if !already_virtual {
            self.sample(now);
        }

        let (spent, displacement, stream_events, smoothed_speed, decay_streak, prev_moved) = {
            let state = self.axis(pull.axis);
            (
                state.spent,
                state.displacement,
                state.stream_events,
                state.smoothed_speed,
                state.decay_streak,
                state.virtual_moved_at,
            )
        };
        if spent == sign {
            return false;
        }

        let abs_speed = if smoothed_speed != 0.0 {
            smoothed_speed.abs()
        } else if let Some(dt) = interval {
            (delta / dt).abs()
        } else {
            0.0
        };

        // Fast stream or decaying inertia arriving from mid-content bounces once on impact.
        let is_pre_edge_fling = !already_virtual
            && displacement == 0.0
            && stream_events >= 3
            && interval.is_some()
            && (abs_speed >= FLING_SPEED_THRESHOLD || decay_streak >= 2);
        if is_pre_edge_fling {
            return self.absorb_momentum_impact(pull.axis, delta, leftover, limit, now);
        }

        // Active unphased drag at an edge: stretch immediately on Event #1 along Apple's
        // rubber-band curve (0-frame latency, zero spring-fighting jitter).
        let abs_delta = delta.abs();
        let dt = prev_moved
            .map(|moved| sample_interval(now, moved))
            .or(interval);

        let moved = {
            let state = self.axis_mut(pull.axis);
            state.limit = limit;
            if abs_delta > state.edge_peak_delta {
                state.edge_peak_delta = abs_delta;
                state.decay_streak = 0;
            }

            // Detect a true decaying momentum tail emitted after an edge flick (at least 5
            // consecutive non-increasing samples well below peak) so the surface releases
            // monotonically into the return spring without cutting off normal slow finger drags.
            let momentum_tail = state.virtual_held
                && state.edge_peak_delta >= 12.0
                && state.decay_streak >= 5
                && abs_delta <= state.edge_peak_delta * 0.55;
            if momentum_tail {
                state.virtual_held = false;
                state.virtual_moved_at = None;
                state.spent = sign;
                state.velocity = 0.0;
                state.decay_streak = 0;
                state.edge_peak_delta = 0.0;
                true
            } else {
                let before = state.displacement;
                let stretched = tuning.stretch(tuning.pull(before, limit) + leftover, limit);
                if !stretched.is_finite() || stretched == 0.0 {
                    false
                } else {
                    state.displacement = stretched;
                    state.virtual_held = true;
                    state.virtual_moved_at = Some(now);
                    if let Some(dt) = dt {
                        let inst_v =
                            ((stretched - before) / dt).clamp(-MAX_IMPULSE, MAX_IMPULSE);
                        state.velocity = smooth_velocity(state.velocity, inst_v, dt);
                    } else {
                        state.velocity = 0.0;
                    }
                    true
                }
            }
        };

        if moved {
            self.sampled_at = Some(now);
            self.sampled_frame = None;
        }
        moved
    }

    fn absorb_momentum_impact(
        &mut self,
        axis: Axis,
        delta: f32,
        leftover: f32,
        limit: f32,
        now: Instant,
    ) -> bool {
        let sign = leftover.signum();
        self.sample(now);
        let tuning = self.tuning;
        let interval = self.input_interval;
        let state = self.axis_mut(axis);
        if state.spent == sign {
            return false;
        }
        let speed = if state.smoothed_speed != 0.0 {
            state.smoothed_speed
        } else if let Some(dt) = interval {
            delta / dt
        } else {
            delta / (1.0 / 120.0)
        };
        if !speed.is_finite() || speed == 0.0 || speed * sign <= 0.0 {
            return false;
        }
        let frequency = std::f32::consts::TAU / tuning.response;
        let ceiling = MAX_IMPULSE.min(limit * 0.9 * std::f32::consts::E * frequency);
        state.spent = sign;
        state.limit = limit;
        state.virtual_held = false;
        state.virtual_moved_at = None;
        state.decay_streak = 0;
        state.edge_peak_delta = 0.0;
        state.velocity = speed.clamp(-ceiling, ceiling);

        // Advance analytically over the fraction of this frame spent past the edge so the
        // impact frame moves immediately with C1 velocity continuity instead of stalling at 0.
        let dt = interval.unwrap_or(1.0 / 120.0);
        let frac_dt = if delta != 0.0 {
            (leftover.abs() / delta.abs()).clamp(0.0, 1.0) * dt
        } else {
            dt
        };
        if frac_dt > 0.0 {
            let spring = tuning.spring();
            state.advance(&spring, frac_dt);
        }
        self.sampled_at = Some(now);
        self.sampled_frame = None;
        true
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
        if !direction.is_finite() || direction == 0.0 {
            return;
        }
        let abs_delta = direction.abs();
        let unphased = self.momentum == ScrollMomentum::None && !self.held;
        let state = self.axis_mut(axis);
        let reversed_speed = direction * state.smoothed_speed < 0.0;
        let reversed_spent =
            direction * state.spent < 0.0 && (state.displacement == 0.0 || abs_delta >= 4.0);
        // Only treat a sharp jump from a tiny tail to a strong pull as a fresh gesture once
        // the previous bounce is back at rest, so coalesced wheel events never bounce twice.
        let fresh_after_tail = unphased
            && !state.virtual_held
            && state.displacement.abs() <= 1.0
            && state.spent != 0.0
            && direction * state.spent > 0.0
            && state.last_abs_delta <= 3.0
            && abs_delta >= 18.0;

        if paused || reversed_speed || reversed_spent || fresh_after_tail {
            if paused || reversed_spent || fresh_after_tail {
                state.spent = 0.0;
            }
            state.smoothed_speed = 0.0;
            state.stream_events = 1;
            state.last_abs_delta = abs_delta;
            state.decay_streak = 0;
            if !state.virtual_held {
                state.edge_peak_delta = 0.0;
            }
        } else {
            state.stream_events = state.stream_events.saturating_add(1);
            if abs_delta < state.last_abs_delta * 0.96 {
                state.decay_streak = state.decay_streak.saturating_add(1);
            } else if abs_delta <= state.last_abs_delta
                && state.decay_streak > 0
                && state.edge_peak_delta > 0.0
                && abs_delta < state.edge_peak_delta * 0.75
            {
                state.decay_streak = state.decay_streak.saturating_add(1);
            } else if abs_delta > state.last_abs_delta * 1.04 {
                state.decay_streak = 0;
            }
            state.last_abs_delta = abs_delta;
        }

        if let Some(dt) = interval {
            let inst = (direction / dt).clamp(-MAX_IMPULSE * 2.0, MAX_IMPULSE * 2.0);
            state.smoothed_speed = smooth_velocity(state.smoothed_speed, inst, dt);
        }
    }

    fn axis(&self, axis: Axis) -> &AxisState {
        match axis {
            Axis::Horizontal => &self.x,
            Axis::Vertical => &self.y,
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
                release_overscroll(
                    &overscroll,
                    event.touch_phase,
                    event.momentum,
                    view,
                    now,
                    cx,
                );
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
        overscroll.track_momentum(event.momentum, now);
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

/// How far a surface is displaced in this frame. Samples at most once per `Window::drawn_frames()`
/// so `render()` and `prepaint()` always agree, and snaps to device pixels for O(1) cache replay.
pub(crate) fn sample_overscroll(
    overscroll: &RefCell<Overscroll>,
    tuning: Option<OverscrollTuning>,
    window: &Window,
    cx: &App,
) -> Point<Pixels> {
    let mut overscroll = overscroll.borrow_mut();
    overscroll.custom_tuning = tuning;
    overscroll.set_scale_factor(window.scale_factor());
    if !overscroll.is_displaced() && !overscroll.is_animating() {
        return Point::default();
    }
    if cx.reduce_motion() {
        overscroll.cancel();
        return Point::default();
    }
    overscroll.set_tuning(tuning.unwrap_or_else(|| cx.overscroll_tuning()));
    let frame = window.drawn_frames();
    if overscroll.sampled_frame != Some(frame) {
        let now = cx.background_executor().now();
        overscroll.sample(now);
        overscroll.sampled_frame = Some(frame);
    }
    if overscroll.is_animating() {
        window.request_animation_frame();
    }
    overscroll.visual_displacement()
}

/// Pre-samples a [`ScrollHandle`](crate::ScrollHandle)'s overscroll during `render()` using
/// its last style tuning (or the app default) so render-time layout/cache hashes match prepaint.
pub(crate) fn sample_overscroll_for_handle(
    overscroll: &RefCell<Overscroll>,
    window: &Window,
    cx: &App,
) -> Point<Pixels> {
    let custom_tuning = overscroll.borrow().custom_tuning;
    sample_overscroll(overscroll, custom_tuning, window, cx)
}

/// Lets go of a surface when any gesture begins or ends, or clears momentum when OS inertia ends.
/// Every surface hears this in the capture phase, wherever the pointer is by then, so none stays
/// stretched under a finger that has left.
pub(crate) fn release_overscroll(
    overscroll: &RefCell<Overscroll>,
    phase: TouchPhase,
    momentum: ScrollMomentum,
    view: EntityId,
    now: Instant,
    cx: &mut App,
) {
    let mut overscroll = overscroll.borrow_mut();
    if matches!(
        momentum,
        ScrollMomentum::Ended | ScrollMomentum::Cancelled
    ) {
        overscroll.track_momentum(momentum, now);
    }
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

fn smooth_velocity(previous: f32, instantaneous: f32, dt: f32) -> f32 {
    if previous == 0.0 || previous * instantaneous < 0.0 {
        return instantaneous;
    }
    let alpha = 1.0 - (-dt / VELOCITY_TAU).exp();
    previous + (instantaneous - previous) * alpha
}

fn snap_to_device_pixel(value: f32, scale_factor: f32) -> f32 {
    if value == 0.0 || !scale_factor.is_finite() || scale_factor <= 0.0 {
        return value;
    }
    (value * scale_factor).round() / scale_factor
}

#[cfg(test)]
mod surfaces;
#[cfg(test)]
mod tests;
