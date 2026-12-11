/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use crate::decimate::Point;

#[derive(Debug, Clone, PartialEq)]
pub struct HistogramBin {
    pub start: f64,
    pub end: f64,
    pub count: usize,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct BoxPlotStats {
    pub min: f64,
    pub q1: f64,
    pub median: f64,
    pub q3: f64,
    pub max: f64,
    pub mean: f64,
    pub outliers: Vec<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LinearRegression {
    pub slope: f64,
    pub intercept: f64,
    pub r2: f64,
}

fn sample_sorted_finite(raw: &[f64], max_samples: usize) -> Vec<f64> {
    let n = raw.len();
    let mut out = Vec::with_capacity(n.min(max_samples));
    if n <= max_samples {
        for &v in raw {
            if v.is_finite() {
                out.push(v);
            }
        }
    } else {
        let stride = n as f64 / max_samples as f64;
        for i in 0..max_samples {
            let v = raw[((i as f64 * stride).floor() as usize).min(n - 1)];
            if v.is_finite() {
                out.push(v);
            }
        }
    }
    out.sort_by(f64::total_cmp);
    out
}

pub fn quantile_sorted(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    if sorted.len() == 1 {
        return sorted[0];
    }
    let pos = (sorted.len() - 1) as f64 * p.clamp(0.0, 1.0);
    let base = pos.floor() as usize;
    let rest = pos - base as f64;
    if base + 1 < sorted.len() {
        sorted[base] + rest * (sorted[base + 1] - sorted[base])
    } else {
        sorted[base]
    }
}

/// Computes histogram bins (Freedman-Diaconis / Sturges or explicit bin count) in O(N).
pub fn compute_histogram_bins(values: &[f64], bin_count: Option<usize>) -> Vec<HistogramBin> {
    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;
    let mut count = 0usize;
    for &v in values {
        if !v.is_finite() {
            continue;
        }
        if v < min {
            min = v;
        }
        if v > max {
            max = v;
        }
        count += 1;
    }
    if count == 0 {
        return Vec::new();
    }
    let span = max - min;
    if span <= 1e-9 {
        return vec![HistogramBin {
            start: min - 0.5,
            end: max + 0.5,
            count,
            label: format!("{min:.1}"),
        }];
    }

    let bins = match bin_count {
        Some(n) => n.clamp(2, 64),
        None => {
            let sampled = sample_sorted_finite(values, 2_048);
            let iqr = quantile_sorted(&sampled, 0.75) - quantile_sorted(&sampled, 0.25);
            let fd_width = if iqr > 1e-9 {
                (2.0 * iqr) / (count as f64).cbrt()
            } else {
                0.0
            };
            let sturges = ((count as f64).log2() + 1.0).ceil() as usize;
            let estimated = if fd_width > 0.0 {
                (span / fd_width).ceil() as usize
            } else {
                sturges
            };
            estimated.clamp(4, 24)
        }
    };

    let width = span / bins as f64;
    let mut counts = vec![0usize; bins];
    for &v in values {
        if !v.is_finite() {
            continue;
        }
        let idx = (((v - min) / width).floor() as isize).clamp(0, (bins - 1) as isize) as usize;
        counts[idx] += 1;
    }

    counts
        .into_iter()
        .enumerate()
        .map(|(i, c)| {
            let start = min + i as f64 * width;
            let end = min + (i + 1) as f64 * width;
            HistogramBin {
                start,
                end,
                count: c,
                label: format!("{start:.1}–{end:.1}"),
            }
        })
        .collect()
}

/// Computes Tukey 1.5*IQR boxplot statistics.
pub fn compute_box_plot_stats(values: &[f64]) -> Option<BoxPlotStats> {
    let finite: Vec<f64> = values.iter().copied().filter(|v| v.is_finite()).collect();
    if finite.is_empty() {
        return None;
    }
    let mean = finite.iter().sum::<f64>() / finite.len() as f64;
    let sorted = sample_sorted_finite(&finite, 4_096);
    let q1 = quantile_sorted(&sorted, 0.25);
    let median = quantile_sorted(&sorted, 0.50);
    let q3 = quantile_sorted(&sorted, 0.75);
    let iqr = (q3 - q1).max(0.0);
    let lo_fence = q1 - 1.5 * iqr;
    let hi_fence = q3 + 1.5 * iqr;

    let mut min_inlier = f64::INFINITY;
    let mut max_inlier = f64::NEG_INFINITY;
    let mut outliers = Vec::new();
    for &v in &finite {
        if v < lo_fence || v > hi_fence {
            if outliers.len() < 128 {
                outliers.push(v);
            }
        } else {
            if v < min_inlier {
                min_inlier = v;
            }
            if v > max_inlier {
                max_inlier = v;
            }
        }
    }
    if !min_inlier.is_finite() {
        min_inlier = sorted[0];
    }
    if !max_inlier.is_finite() {
        max_inlier = *sorted.last().unwrap_or(&median);
    }
    Some(BoxPlotStats {
        min: min_inlier,
        q1,
        median,
        q3,
        max: max_inlier,
        mean,
        outliers,
    })
}

/// Ordinary least squares linear regression over finite `(x, y)` points.
pub fn linear_regression(points: &[Point]) -> Option<LinearRegression> {
    let mut n = 0.0;
    let mut sum_x = 0.0;
    let mut sum_y = 0.0;
    for p in points {
        if p.is_valid() {
            n += 1.0;
            sum_x += p.x;
            sum_y += p.y;
        }
    }
    if n < 2.0 {
        return None;
    }
    let mean_x = sum_x / n;
    let mean_y = sum_y / n;
    let mut num = 0.0;
    let mut den_x = 0.0;
    let mut den_y = 0.0;
    for p in points {
        if p.is_valid() {
            let dx = p.x - mean_x;
            let dy = p.y - mean_y;
            num += dx * dy;
            den_x += dx * dx;
            den_y += dy * dy;
        }
    }
    if den_x <= 1e-12 {
        return None;
    }
    let slope = num / den_x;
    let intercept = mean_y - slope * mean_x;
    let r2 = if den_y <= 1e-12 {
        1.0
    } else {
        (num * num) / (den_x * den_y)
    };
    Some(LinearRegression {
        slope,
        intercept,
        r2: r2.clamp(0.0, 1.0),
    })
}

/// Simple centered/trailing rolling mean for smoothing ML loss curves.
pub fn rolling_mean(values: &[f64], window: usize) -> Vec<f64> {
    let w = window.max(1);
    let mut out = Vec::with_capacity(values.len());
    let mut sum = 0.0;
    let mut valid = 0usize;
    for i in 0..values.len() {
        let v = values[i];
        if v.is_finite() {
            sum += v;
            valid += 1;
        }
        if i >= w {
            let old = values[i - w];
            if old.is_finite() {
                sum -= old;
                valid = valid.saturating_sub(1);
            }
        }
        out.push(if valid > 0 { sum / valid as f64 } else { f64::NAN });
    }
    out
}
