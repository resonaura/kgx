// SPDX-License-Identifier: Apache-2.0
use super::*;

const VIEWPORT: f32 = 600.0;

fn pull(delta: f32, leftover: f32) -> OverscrollPull {
    OverscrollPull {
        axis: Axis::Vertical,
        delta: px(delta),
        leftover: px(leftover),
        extent: px(VIEWPORT),
    }
}

fn y(overscroll: &Overscroll) -> f32 {
    f32::from(overscroll.displacement().y)
}

fn ms(value: f64) -> Duration {
    Duration::from_secs_f64(value / 1000.0)
}

/// Momentum at 1200 px/s, reported every 10 ms, that runs into the top edge.
fn flung(start: Instant) -> (Overscroll, Instant) {
    let mut overscroll = Overscroll::default();
    let mut now = start;
    for _ in 0..3 {
        overscroll.note_input(Axis::Vertical, px(12.0), now);
        now += ms(10.0);
    }
    overscroll.note_input(Axis::Vertical, px(12.0), now);
    assert!(overscroll.absorb(pull(12.0, 12.0), now));
    (overscroll, now)
}

/// Samples until rest and returns the displacement at each requested time.
fn trace(mut overscroll: Overscroll, start: Instant, frames: &[f64], at: &[f64]) -> Vec<f32> {
    let mut result = Vec::new();
    let mut elapsed = 0.0;
    let mut frame = frames.iter().cycle();
    for target in at {
        while elapsed + frame.clone().next().unwrap() < *target {
            elapsed += frame.next().unwrap();
            overscroll.sample(start + ms(elapsed));
        }
        result.push(f32::from(overscroll.sample(start + ms(*target)).y));
        elapsed = *target;
    }
    result
}

#[test]
fn the_same_fling_travels_the_same_path_at_every_frame_rate() {
    let (overscroll, start) = flung(Instant::now());
    let at = [20.0, 50.0, 90.0, 140.0, 220.0, 320.0];
    let reference = trace(overscroll.clone(), start, &[1000.0 / 60.0], &at);
    assert!(reference[1] > 20.0, "{reference:?}");
    let cadences: [&[f64]; 6] = [
        &[1000.0 / 30.0],
        &[1000.0 / 90.0],
        &[1000.0 / 120.0],
        &[1000.0 / 144.0],
        // Uneven: dropped, late and doubled frames.
        &[8.0, 41.0, 3.0, 17.0, 90.0, 1.0],
        &[250.0],
    ];
    for cadence in cadences {
        let path = trace(overscroll.clone(), start, cadence, &at);
        for (expected, actual) in reference.iter().zip(&path) {
            assert!(
                (expected - actual).abs() < 0.05,
                "{cadence:?}: {reference:?} vs {path:?}"
            );
        }
    }
}

#[test]
fn a_bounce_leaves_returns_once_and_goes_idle() {
    let (mut overscroll, start) = flung(Instant::now());
    let mut peak = 0.0_f32;
    let mut falling = false;
    let mut last = 0.0;
    let mut settled = None;
    for frame in 1..240 {
        let at = frame as f64 * 1000.0 / 120.0;
        let now = f32::from(overscroll.sample(start + ms(at)).y);
        assert!(now.is_finite() && now >= 0.0, "swung past rest: {now}");
        assert!(now <= VIEWPORT * 0.5);
        if now < last {
            falling = true;
        } else if falling {
            assert!(now <= last, "moved out again while returning");
        }
        peak = peak.max(now);
        last = now;
        if settled.is_none() && !overscroll.is_animating() {
            settled = Some(at);
        }
    }
    assert!((25.0..40.0).contains(&peak), "peak {peak}");
    let settled = settled.expect("the surface came to rest");
    assert!(settled < 700.0, "took {settled} ms");
    assert_eq!(last, 0.0);
}

#[test]
fn a_held_pull_resists_more_the_farther_it_goes_and_stays_in_bounds() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    overscroll.track_phase(TouchPhase::Started, now);
    let mut last = 0.0;
    let mut last_step = f32::INFINITY;
    for _ in 0..400 {
        now += ms(8.0);
        assert!(overscroll.absorb(pull(25.0, 25.0), now));
        let step = y(&overscroll) - last;
        assert!(
            step >= 0.0 && step <= last_step + 0.01,
            "step {step} after {last_step}"
        );
        assert!(step < 25.0);
        last = y(&overscroll);
        last_step = step;
    }
    assert!(last > VIEWPORT * 0.45 && last < VIEWPORT * 0.5, "{last}");
    assert!(!overscroll.is_animating(), "a finger holds it");
}

#[test]
fn pulling_out_and_back_the_same_distance_returns_to_the_edge() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    overscroll.track_phase(TouchPhase::Started, now);
    for _ in 0..10 {
        now += ms(8.0);
        overscroll.absorb(pull(-14.0, -14.0), now);
    }
    assert!(y(&overscroll) < -40.0);
    let mut content = 0.0;
    for _ in 0..12 {
        now += ms(8.0);
        content += f32::from(overscroll.unwind(Axis::Vertical, px(14.0), now));
    }
    assert_eq!(y(&overscroll), 0.0);
    assert!((content - 28.0).abs() < 0.1, "content moved {content}");
}

#[test]
fn a_new_touch_takes_over_without_a_jump() {
    let (mut overscroll, start) = flung(Instant::now());
    let before = f32::from(overscroll.sample(start + ms(60.0)).y);
    overscroll.track_phase(TouchPhase::Started, start + ms(60.0));
    assert_eq!(y(&overscroll), before);
    assert_eq!(f32::from(overscroll.sample(start + ms(400.0)).y), before);

    overscroll.absorb(pull(4.0, 4.0), start + ms(410.0));
    let pulled = y(&overscroll);
    assert!(pulled > before && pulled < before + 4.0);

    overscroll.track_phase(TouchPhase::Ended, start + ms(900.0));
    assert_eq!(y(&overscroll), pulled);
    let soon = f32::from(overscroll.sample(start + ms(908.0)).y);
    assert!(
        soon < pulled && soon > pulled - 5.0,
        "{soon} after {pulled}"
    );
    assert_eq!(f32::from(overscroll.sample(start + ms(2500.0)).y), 0.0);
    assert!(!overscroll.is_animating());
}

#[test]
fn a_touch_too_short_to_hold_keeps_the_speed() {
    let (overscroll, start) = flung(Instant::now());
    let mut touched = overscroll.clone();
    touched.track_phase(TouchPhase::Started, start + ms(20.0));
    touched.track_phase(TouchPhase::Cancelled, start + ms(20.0));
    let mut untouched = overscroll;
    untouched.sample(start + ms(20.0));
    for at in [40.0, 120.0, 260.0] {
        let expected = f32::from(untouched.sample(start + ms(at)).y);
        let actual = f32::from(touched.sample(start + ms(at)).y);
        assert!(
            (expected - actual).abs() < 0.01,
            "{actual} at {at}, not {expected}"
        );
    }
}

#[test]
fn the_tail_of_momentum_does_not_bounce_twice() {
    let (mut overscroll, start) = flung(Instant::now());
    let mut now = start;
    let mut bounced = 0;
    let mut resting = false;
    for _ in 0..200 {
        now += ms(8.0);
        overscroll.note_input(Axis::Vertical, px(3.0), now);
        overscroll.absorb(pull(3.0, 3.0), now);
        overscroll.sample(now);
        if resting && overscroll.is_animating() {
            bounced += 1;
        }
        resting = !overscroll.is_animating();
    }
    assert_eq!(bounced, 0);
    assert_eq!(y(&overscroll), 0.0);
}

#[test]
fn momentum_the_other_way_bounces_at_the_other_edge() {
    let (mut overscroll, start) = flung(Instant::now());
    let mut now = start + ms(1500.0);
    overscroll.sample(now);
    for _ in 0..4 {
        overscroll.note_input(Axis::Vertical, px(-20.0), now);
        overscroll.absorb(pull(-20.0, -20.0), now);
        now += ms(10.0);
    }
    assert!(f32::from(overscroll.sample(now).y) < 0.0);
}

#[test]
fn a_lone_event_stops_at_the_edge() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    for _ in 0..5 {
        overscroll.note_input(Axis::Vertical, px(100.0), now);
        assert!(!overscroll.absorb(pull(100.0, 100.0), now));
        now += ms(300.0);
    }
    assert!(!overscroll.is_animating());
}

#[test]
fn axes_move_independently_in_a_corner() {
    let mut overscroll = Overscroll::default();
    let now = Instant::now();
    overscroll.track_phase(TouchPhase::Started, now);
    overscroll.absorb(pull(40.0, 40.0), now + ms(8.0));
    overscroll.absorb(
        OverscrollPull {
            axis: Axis::Horizontal,
            ..pull(-90.0, -90.0)
        },
        now + ms(8.0),
    );
    let corner = overscroll.displacement();
    assert!(corner.y > px(0.0) && corner.x < px(0.0));
    overscroll.track_phase(TouchPhase::Ended, now + ms(200.0));
    let returning = overscroll.sample(now + ms(260.0));
    assert!(returning.y > px(0.0) && returning.y < corner.y);
    assert!(returning.x < px(0.0) && returning.x > corner.x);
    assert_eq!(overscroll.sample(now + ms(2000.0)), Point::default());
}

#[test]
fn hostile_values_stay_finite_and_bounded() {
    let tuning = OverscrollTuning {
        resistance: f32::NAN,
        max_travel: 9.0,
        response: 0.0,
    }
    .sanitized();
    assert_eq!(tuning.resistance, OverscrollTuning::default().resistance);
    assert_eq!(tuning.max_travel, 1.0);
    assert!(tuning.response > 0.0);

    let start = Instant::now();
    for delta in [f32::MAX, f32::INFINITY, f32::NAN, 1e-20, 1e9] {
        for held in [true, false] {
            let mut overscroll = Overscroll::default();
            if held {
                overscroll.track_phase(TouchPhase::Started, start);
            }
            for step in 1..5 {
                let now = start + ms(step as f64 * 5.0);
                overscroll.note_input(Axis::Vertical, px(delta), now);
                overscroll.absorb(pull(delta, delta), now);
                let displacement = f32::from(overscroll.sample(now).y);
                assert!(displacement.is_finite() && displacement.abs() <= VIEWPORT * 0.5);
            }
            overscroll.release(start + ms(30.0));
            assert_eq!(overscroll.sample(start + ms(5000.0)), Point::default());
            assert!(!overscroll.is_animating());
        }
    }
}

#[test]
fn no_travel_means_no_overscroll() {
    let mut overscroll = Overscroll::default();
    overscroll.set_tuning(OverscrollTuning {
        max_travel: 0.0,
        ..OverscrollTuning::default()
    });
    let now = Instant::now();
    overscroll.track_phase(TouchPhase::Started, now);
    assert!(!overscroll.absorb(pull(30.0, 30.0), now + ms(8.0)));
    assert!(!overscroll.is_displaced());
}

#[test]
fn stronger_unphased_scroll_bounces_farther_than_gentle_scroll() {
    let run = |deltas: &[f32]| {
        let mut overscroll = Overscroll::default();
        let mut now = Instant::now();
        let mut peak = 0.0_f32;
        for &d in deltas {
            overscroll.note_input(Axis::Vertical, px(d), now);
            overscroll.absorb(pull(d, d), now);
            peak = peak.max(f32::from(overscroll.sample(now).y));
            now += ms(16.0);
        }
        for _ in 0..80 {
            peak = peak.max(f32::from(overscroll.sample(now).y));
            now += ms(16.0);
        }
        assert_eq!(y(&overscroll), 0.0);
        peak
    };

    let gentle = run(&[2.0, 3.0, 4.0, 3.0, 2.0, 1.0]);
    let strong = run(&[2.0, 4.0, 24.0, 48.0, 56.0, 36.0, 20.0, 10.0, 4.0]);
    assert!(
        strong > gentle * 3.0,
        "expected strong swipe ({strong}) to stretch far more than gentle ({gentle})"
    );
}

#[test]
fn reversing_unphased_scroll_immediately_unwinds_overscroll() {
    let (mut overscroll, start) = flung(Instant::now());
    let at = start + ms(50.0);
    let stretched = f32::from(overscroll.sample(at).y);
    assert!(stretched > 20.0);
    overscroll.note_input(Axis::Vertical, px(-120.0), at + ms(16.0));
    let leftover = f32::from(overscroll.unwind(Axis::Vertical, px(-120.0), at + ms(16.0)));
    assert_eq!(y(&overscroll), 0.0);
    assert!(leftover < 0.0, "excess reverse delta should pass to content");
}

#[test]
fn unphased_drag_at_edge_moves_on_first_event_and_never_collapses_slow_pulls() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    overscroll.note_input(Axis::Vertical, px(6.0), now);
    assert!(overscroll.absorb(pull(6.0, 6.0), now));
    let first = y(&overscroll);
    assert!(first > 2.5, "first unphased event must move immediately, got {first}");

    let mut prev = first;
    for _ in 0..10 {
        now += ms(16.0);
        overscroll.note_input(Axis::Vertical, px(3.0), now);
        assert!(overscroll.absorb(pull(3.0, 3.0), now));
        let cur = f32::from(overscroll.sample(now).y);
        assert!(
            cur >= prev,
            "slow unphased drag collapsed/jittered backward: {cur} < {prev}"
        );
        prev = cur;
    }
    assert!(overscroll.is_animating(), "virtual hold must keep polling until release");

    // Idle past UNPHASED_RELEASE_DELAY (95ms) releases smoothly back to rest.
    now += ms(110.0);
    let releasing = f32::from(overscroll.sample(now).y);
    assert!(releasing < prev && releasing > 0.0, "{releasing} vs {prev}");
    let rest = f32::from(overscroll.sample(now + ms(1000.0)).y);
    assert_eq!(rest, 0.0);
    assert!(!overscroll.is_animating());
}

#[test]
fn explicit_momentum_bounces_immediately_and_ignores_tail() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    overscroll.track_momentum(ScrollMomentum::Started, now);
    overscroll.note_input(Axis::Vertical, px(24.0), now);
    now += ms(8.0);
    overscroll.track_momentum(ScrollMomentum::Moved, now);
    overscroll.note_input(Axis::Vertical, px(24.0), now);
    assert!(overscroll.absorb(pull(24.0, 12.0), now));
    let impact = y(&overscroll);
    assert!(impact > 0.0, "impact frame must move past 0 immediately");

    // Follow-up OS momentum events in the same direction must be completely ignored.
    for step in 1..20 {
        now += ms(8.0);
        overscroll.track_momentum(ScrollMomentum::Moved, now);
        let d = (24.0 - step as f32).max(1.0);
        overscroll.note_input(Axis::Vertical, px(d), now);
        assert!(!overscroll.absorb(pull(d, d), now));
    }
    overscroll.track_momentum(ScrollMomentum::Ended, now + ms(8.0));
    assert_eq!(f32::from(overscroll.sample(now + ms(1000.0)).y), 0.0);
}

#[test]
fn unphased_flick_at_edge_releases_on_momentum_decay_tail() {
    let mut overscroll = Overscroll::default();
    let mut now = Instant::now();
    for d in [20.0, 32.0, 28.0, 22.0, 16.0, 12.0, 8.0, 5.0, 3.0, 2.0, 1.0] {
        overscroll.note_input(Axis::Vertical, px(d), now);
        overscroll.absorb(pull(d, d), now);
        overscroll.sample(now);
        now += ms(12.0);
    }
    let settled = f32::from(overscroll.sample(now + ms(900.0)).y);
    assert_eq!(settled, 0.0);
    assert!(!overscroll.is_animating());
}

#[test]
fn visual_displacement_snaps_to_device_pixels_without_altering_physics() {
    let (mut overscroll, start) = flung(Instant::now());
    overscroll.set_scale_factor(2.0);
    let cont = f32::from(overscroll.sample(start + ms(37.0)).y);
    let vis = f32::from(overscroll.visual_displacement().y);
    assert_eq!((vis * 2.0).fract(), 0.0, "expected half-point Retina snap, got {vis}");
    assert!((vis - cont).abs() <= 0.25);
    assert_eq!(f32::from(overscroll.displacement().y), cont);
}
