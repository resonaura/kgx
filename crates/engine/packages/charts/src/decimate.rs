/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }

    pub fn is_valid(self) -> bool {
        self.x.is_finite() && self.y.is_finite()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DecimationMode {
    #[default]
    Auto,
    None,
    Lttb,
    MinMax,
    Smart,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DecimatedPoint {
    pub point: Point,
    pub original_index: usize,
}

fn copy_range(points: &[Point], start: usize, end: usize) -> Vec<DecimatedPoint> {
    (start..end)
        .map(|i| DecimatedPoint {
            point: points[i],
            original_index: i,
        })
        .collect()
}

/// Largest-Triangle-Three-Buckets decimation over contiguous finite range `[start, end)`.
/// Mirrors `packages/components/charts/src/core/decimate.ts#lttbRange`.
pub fn lttb_range(points: &[Point], start: usize, end: usize, budget: usize) -> Vec<DecimatedPoint> {
    let n = end.saturating_sub(start);
    if n <= budget || budget <= 2 {
        return copy_range(points, start, end);
    }

    let mut out = Vec::with_capacity(budget);
    out.push(DecimatedPoint {
        point: points[start],
        original_index: start,
    });
    let bucket_size = (n - 2) as f64 / (budget - 2) as f64;
    let mut a = start;

    for i in 0..(budget - 2) {
        let next_start = start + ((i + 1) as f64 * bucket_size).floor() as usize + 1;
        let next_end = (start + ((i + 2) as f64 * bucket_size).floor() as usize + 1).min(end);
        let mut avg_x = 0.0;
        let mut avg_y = 0.0;
        let mut count = 0usize;
        for p in &points[next_start.min(end)..next_end] {
            avg_x += p.x;
            avg_y += p.y;
            count += 1;
        }
        if count > 0 {
            avg_x /= count as f64;
            avg_y /= count as f64;
        } else {
            let fb = points[next_start.min(end - 1)];
            avg_x = fb.x;
            avg_y = fb.y;
        }

        let curr_start = start + (i as f64 * bucket_size).floor() as usize + 1;
        let curr_end = (start + ((i + 1) as f64 * bucket_size).floor() as usize + 1).min(end);
        let pa = points[a];
        let mut max_area = -1.0_f64;
        let mut best = curr_start.min(end - 1);
        for (offset, pc) in points[curr_start.min(end)..curr_end].iter().enumerate() {
            let j = curr_start + offset;
            let area = ((pa.x - avg_x) * (pc.y - pa.y) - (pa.x - pc.x) * (avg_y - pa.y)).abs();
            if area > max_area {
                max_area = area;
                best = j;
            }
        }
        out.push(DecimatedPoint {
            point: points[best],
            original_index: best,
        });
        a = best;
    }

    out.push(DecimatedPoint {
        point: points[end - 1],
        original_index: end - 1,
    });
    out
}

/// Min-max envelope per bucket in O(N), strictly preserving spikes and troughs.
pub fn minmax_range(points: &[Point], start: usize, end: usize, budget: usize) -> Vec<DecimatedPoint> {
    let n = end.saturating_sub(start);
    if n <= budget || budget < 4 {
        return copy_range(points, start, end);
    }

    let bucket_count = ((budget - 2) / 2).max(1);
    let mut out = Vec::with_capacity(bucket_count * 2 + 2);
    out.push(DecimatedPoint {
        point: points[start],
        original_index: start,
    });
    let span = (n - 2) as f64 / bucket_count as f64;

    for b in 0..bucket_count {
        let lo_idx = start + (1.0 + b as f64 * span).floor() as usize;
        let hi_idx = (end - 1).min(start + (1.0 + (b + 1) as f64 * span).floor() as usize);
        if lo_idx >= hi_idx {
            continue;
        }
        let mut min_i = lo_idx;
        let mut max_i = lo_idx;
        let mut min_y = points[lo_idx].y;
        let mut max_y = min_y;
        for (offset, p) in points[(lo_idx + 1)..hi_idx].iter().enumerate() {
            let j = lo_idx + 1 + offset;
            if p.y < min_y {
                min_y = p.y;
                min_i = j;
            }
            if p.y > max_y {
                max_y = p.y;
                max_i = j;
            }
        }
        if min_i == max_i {
            out.push(DecimatedPoint {
                point: points[min_i],
                original_index: min_i,
            });
        } else if min_i < max_i {
            out.push(DecimatedPoint {
                point: points[min_i],
                original_index: min_i,
            });
            out.push(DecimatedPoint {
                point: points[max_i],
                original_index: max_i,
            });
        } else {
            out.push(DecimatedPoint {
                point: points[max_i],
                original_index: max_i,
            });
            out.push(DecimatedPoint {
                point: points[min_i],
                original_index: min_i,
            });
        }
    }

    out.push(DecimatedPoint {
        point: points[end - 1],
        original_index: end - 1,
    });
    out
}

/// Extrema-preserving smart decimation matching `@kgx/charts` `'smart'` mode.
pub fn smart_extrema_range(
    points: &[Point],
    start: usize,
    end: usize,
    budget: usize,
) -> Vec<DecimatedPoint> {
    let n = end.saturating_sub(start);
    if n <= budget || budget <= 4 {
        return copy_range(points, start, end);
    }

    let mut global_min_idx = start;
    let mut global_max_idx = start;
    let mut min_y = points[start].y;
    let mut max_y = min_y;
    for (offset, p) in points[(start + 1)..end].iter().enumerate() {
        let i = start + 1 + offset;
        if p.y < min_y {
            min_y = p.y;
            global_min_idx = i;
        }
        if p.y > max_y {
            max_y = p.y;
            global_max_idx = i;
        }
    }

    let base = if n > 8_000 && n > budget * 8 {
        let pre = minmax_range(points, start, end, n.min((budget * 3).max(240)));
        let pre_pts: Vec<Point> = pre.iter().map(|e| e.point).collect();
        let refined = lttb_range(&pre_pts, 0, pre_pts.len(), (budget - 2).max(4));
        refined
            .into_iter()
            .map(|e| pre[e.original_index])
            .collect::<Vec<_>>()
    } else {
        lttb_range(points, start, end, (budget - 2).max(4))
    };

    let mut chosen = BTreeMap::new();
    for entry in base {
        chosen.insert(entry.original_index, entry);
    }
    chosen.insert(
        global_min_idx,
        DecimatedPoint {
            point: points[global_min_idx],
            original_index: global_min_idx,
        },
    );
    chosen.insert(
        global_max_idx,
        DecimatedPoint {
            point: points[global_max_idx],
            original_index: global_max_idx,
        },
    );

    chosen.into_values().collect()
}

/// Splits input into contiguous finite runs and decimates each run to fit `budget`.
pub fn decimate_runs(points: &[Point], budget: usize, mode: DecimationMode) -> Vec<Vec<Point>> {
    let mut ranges = Vec::new();
    let mut start: Option<usize> = None;
    for (i, p) in points.iter().enumerate() {
        if p.is_valid() {
            if start.is_none() {
                start = Some(i);
            }
        } else if let Some(s) = start.take() {
            ranges.push((s, i));
        }
    }
    if let Some(s) = start {
        ranges.push((s, points.len()));
    }
    if ranges.is_empty() {
        return Vec::new();
    }

    let total_valid: usize = ranges.iter().map(|(s, e)| e - s).sum();
    let resolved = match mode {
        DecimationMode::Auto => {
            if total_valid > budget {
                DecimationMode::Smart
            } else {
                DecimationMode::None
            }
        }
        other => other,
    };

    ranges
        .into_iter()
        .map(|(s, e)| {
            let run_len = e - s;
            let run_budget = ((budget as f64) * (run_len as f64 / total_valid.max(1) as f64))
                .round()
                .max(4.0) as usize;
            let entries = match resolved {
                DecimationMode::None => copy_range(points, s, e),
                DecimationMode::Lttb => lttb_range(points, s, e, run_budget),
                DecimationMode::MinMax => minmax_range(points, s, e, run_budget),
                DecimationMode::Smart | DecimationMode::Auto => {
                    smart_extrema_range(points, s, e, run_budget)
                }
            };
            entries.into_iter().map(|d| d.point).collect()
        })
        .collect()
}
