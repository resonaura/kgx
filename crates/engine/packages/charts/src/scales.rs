/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AxisScaleKind {
    #[default]
    Linear,
    Log,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NiceScale {
    pub min: f64,
    pub max: f64,
    pub step: f64,
    pub ticks: Vec<f64>,
    pub kind: AxisScaleKind,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ScaleOptions {
    pub force_zero: bool,
    pub fixed_min: Option<f64>,
    pub fixed_max: Option<f64>,
    pub pad_ratio: f64,
    pub kind: AxisScaleKind,
}

fn nice_number(range: f64, round: bool) -> f64 {
    let exponent = range.max(1e-12).log10().floor();
    let pow10 = 10.0_f64.powf(exponent);
    let fraction = range / pow10;
    let nice_fraction = if round {
        if fraction < 1.5 {
            1.0
        } else if fraction < 3.0 {
            2.0
        } else if fraction < 7.0 {
            5.0
        } else {
            10.0
        }
    } else if fraction <= 1.0 {
        1.0
    } else if fraction <= 2.0 {
        2.0
    } else if fraction <= 5.0 {
        5.0
    } else {
        10.0
    };
    nice_fraction * pow10
}

pub fn compute_nice_scale(
    raw_min: f64,
    raw_max: f64,
    target_ticks: usize,
    options: ScaleOptions,
) -> NiceScale {
    if options.kind == AxisScaleKind::Log {
        return compute_log_scale(raw_min, raw_max, options);
    }

    let mut lo = options.fixed_min.unwrap_or(raw_min);
    let mut hi = options.fixed_max.unwrap_or(raw_max);
    if !lo.is_finite() {
        lo = 0.0;
    }
    if !hi.is_finite() {
        hi = 1.0;
    }
    if hi < lo {
        std::mem::swap(&mut lo, &mut hi);
    }
    if options.force_zero {
        if options.fixed_min.is_none() && lo > 0.0 {
            lo = 0.0;
        }
        if options.fixed_max.is_none() && hi < 0.0 {
            hi = 0.0;
        }
    }
    if (hi - lo).abs() < 1e-9 {
        let pad = if hi.abs() > 1e-6 { hi.abs() * 0.15 } else { 1.0 };
        if options.fixed_min.is_none() {
            lo -= pad;
        }
        if options.fixed_max.is_none() {
            hi += pad;
        }
    } else if options.pad_ratio > 0.0 {
        let span = hi - lo;
        if options.fixed_min.is_none() && !(options.force_zero && lo == 0.0) {
            lo -= span * options.pad_ratio;
        }
        if options.fixed_max.is_none() && !(options.force_zero && hi == 0.0) {
            hi += span * options.pad_ratio;
        }
    }

    let count = target_ticks.clamp(2, 12);
    let nice_range = nice_number(hi - lo, false);
    let step = nice_number(nice_range / (count - 1) as f64, true).max(1e-9);
    let min = options.fixed_min.unwrap_or_else(|| (lo / step).floor() * step);
    let max = options.fixed_max.unwrap_or_else(|| (hi / step).ceil() * step);

    let mut ticks = Vec::new();
    let start = (min / step - 1e-9).ceil() * step;
    let mut v = start;
    while v <= max + step * 1e-6 && ticks.len() < 24 {
        let cleaned = if v.abs() < step * 1e-9 { 0.0 } else { v };
        ticks.push(cleaned);
        v += step;
    }
    if ticks.len() < 2 {
        let fixed_max = if max > min { max } else { min + 1.0 };
        return NiceScale {
            min,
            max: fixed_max,
            step: (fixed_max - min).max(1e-6),
            ticks: vec![min, fixed_max],
            kind: AxisScaleKind::Linear,
        };
    }
    NiceScale {
        min,
        max,
        step,
        ticks,
        kind: AxisScaleKind::Linear,
    }
}

fn compute_log_scale(raw_min: f64, raw_max: f64, options: ScaleOptions) -> NiceScale {
    let lo = options.fixed_min.unwrap_or(raw_min).max(1e-9);
    let hi = options.fixed_max.unwrap_or(raw_max).max(lo * 10.0);
    let min_exp = lo.log10().floor() as i32;
    let max_exp = hi.log10().ceil() as i32;
    let max_exp = if max_exp <= min_exp { min_exp + 1 } else { max_exp };
    let mut ticks = Vec::new();
    let stride = ((max_exp - min_exp) / 8).max(1);
    let mut e = min_exp;
    while e <= max_exp {
        ticks.push(10.0_f64.powi(e));
        e += stride;
    }
    let min = 10.0_f64.powi(min_exp);
    let max = 10.0_f64.powi(max_exp);
    NiceScale {
        min,
        max,
        step: 10.0,
        ticks,
        kind: AxisScaleKind::Log,
    }
}

impl NiceScale {
    /// Maps a data value to normalized `[0, 1]`.
    pub fn normalize(&self, value: f64) -> f64 {
        match self.kind {
            AxisScaleKind::Linear => {
                let span = (self.max - self.min).max(1e-12);
                (value - self.min) / span
            }
            AxisScaleKind::Log => {
                let lo = self.min.max(1e-12).log10();
                let hi = self.max.max(self.min * 1.0001).log10();
                let v = value.max(1e-12).log10();
                (v - lo) / (hi - lo).max(1e-12)
            }
        }
    }
}

/// Formats numbers concisely for axis labels and annotations.
pub fn format_number(value: f64, compact: bool) -> String {
    if !value.is_finite() {
        return "—".to_string();
    }
    let v = if value.abs() < 1e-12 { 0.0 } else { value };
    let abs = v.abs();
    if compact {
        if abs >= 1_000_000_000.0 {
            return trim_zeros(format!("{:.1}B", v / 1_000_000_000.0));
        }
        if abs >= 1_000_000.0 {
            return trim_zeros(format!("{:.1}M", v / 1_000_000.0));
        }
        if abs >= 10_000.0 {
            return trim_zeros(format!("{:.1}k", v / 1_000.0));
        }
    }
    if (v - v.round()).abs() < 1e-6 && abs < 1e9 {
        return format!("{}", v.round() as i64);
    }
    if abs >= 100.0 {
        trim_zeros(format!("{v:.1}"))
    } else if abs >= 1.0 {
        trim_zeros(format!("{v:.2}"))
    } else if abs >= 0.001 {
        trim_zeros(format!("{v:.3}"))
    } else {
        format!("{v:.1e}")
    }
}

fn trim_zeros(s: String) -> String {
    if let Some(suffix) = s.chars().last().filter(|c| matches!(c, 'k' | 'M' | 'B')) {
        let base = trim_zeros(s[..s.len() - 1].to_string());
        return format!("{base}{suffix}");
    }
    if !s.contains('.') || s.contains('e') {
        return s;
    }
    let trimmed = s.trim_end_matches('0').trim_end_matches('.');
    trimmed.to_string()
}
