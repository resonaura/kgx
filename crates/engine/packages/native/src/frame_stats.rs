// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the frames of the shell cost the processor, and what asks for them (`KGX_DRM_STATS=1`).

use std::cell::RefCell;
use std::sync::LazyLock;
use std::time::Duration;

use web_time::Instant;

const REPORT: Duration = Duration::from_secs(5);

static ENABLED: LazyLock<bool> =
    LazyLock::new(|| std::env::var("KGX_DRM_STATS").is_ok_and(|value| value == "1"));

/// Why the next frame was asked for.
#[derive(Clone, Copy, Default)]
pub(crate) struct Demand {
    pub motion: bool,
    pub values: bool,
    pub shader: bool,
    pub step: Duration,
}

struct Totals {
    since: Instant,
    frames: u32,
    draw_ms: f64,
    motion: u32,
    values: u32,
    shader: u32,
    paced: u32,
}

impl Totals {
    fn new() -> Self {
        Self { since: Instant::now(), frames: 0, draw_ms: 0.0, motion: 0, values: 0, shader: 0, paced: 0 }
    }
}

thread_local! {
    static TOTALS: RefCell<Totals> = RefCell::new(Totals::new());
}

pub(crate) fn enabled() -> bool {
    *ENABLED
}

/// Counts a frame. Every five seconds it says what they cost; `moving` then names what moves.
pub(crate) fn count(
    window: &kgx::Window,
    retained: usize,
    demand: Demand,
    moving: impl FnOnce() -> String,
) {
    TOTALS.with_borrow_mut(|totals| {
        let last = crate::perf::snapshot_perf_metrics(window, retained);
        totals.frames += 1;
        totals.draw_ms += last.total_draw_ms;
        totals.motion += u32::from(demand.motion);
        totals.values += u32::from(demand.values);
        totals.shader += u32::from(demand.shader);
        totals.paced += u32::from(!demand.step.is_zero());
        if totals.since.elapsed() < REPORT {
            return;
        }
        let frames = f64::from(totals.frames);
        eprintln!(
            "[kgx-cpu] {} frames, {:.2}ms/frame (last: layout={:.2} solve={:.2} prepaint={:.2} \
             paint={:.2} finish={:.2} present={:.2}ms), elements={} built={} replayed={}, asked by \
             motion={} values={} shader={}, paced={}; moving: {}",
            totals.frames,
            totals.draw_ms / frames,
            last.request_layout_ms,
            last.solve_ms,
            last.prepaint_ms,
            last.paint_ms,
            last.scene_finish_ms,
            last.present_ms,
            last.retained_elements,
            last.built_elements,
            last.replayed_elements,
            totals.motion,
            totals.values,
            totals.shader,
            totals.paced,
            moving(),
        );
        *totals = Totals::new();
    });
}
