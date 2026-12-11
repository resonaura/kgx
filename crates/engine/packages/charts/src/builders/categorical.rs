/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */
//! Bar charts: grouped, stacked and horizontal.

use crate::scales::{compute_nice_scale, format_number, ScaleOptions};
use crate::scene::{ChartScene, DrawCommand, LegendItem, Paint, TextAlign};
use crate::spec::{BarMode, ChartSpec};
use crate::theme::ThemeData;
use crate::ChartError;

use super::{empty_message, finish_scene, init_chrome, push_y_axis, ChartColors};

pub fn build_bar_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    let colors = ChartColors::from_theme(theme);
    let series_colors: Vec<_> = spec
        .series
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let fallback = theme.series_color(i);
            s.color
                .as_deref()
                .map(|c| theme.resolve_color(c, fallback.clone()))
                .unwrap_or(fallback)
        })
        .collect();

    let legend: Vec<LegendItem> = spec
        .series
        .iter()
        .enumerate()
        .map(|(i, s)| LegendItem {
            label: s.name.clone(),
            color: series_colors[i].clone(),
        })
        .collect();

    let cat_count = spec
        .categories
        .len()
        .max(spec.series.iter().map(|s| s.y.len()).max().unwrap_or(0));

    let extra_left = if spec.horizontal { 46.0 } else { 0.0 };
    let mut chrome = init_chrome(spec, theme, &colors, legend, extra_left);
    if cat_count == 0 || spec.series.is_empty() {
        empty_message(&mut chrome, &colors, "No bar data");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let mut min_v = 0.0_f64;
    let mut max_v = 0.0_f64;
    for c in 0..cat_count {
        match spec.bar_mode {
            BarMode::Grouped => {
                for s in &spec.series {
                    if let Some(&v) = s.y.get(c) {
                        if v.is_finite() {
                            min_v = min_v.min(v);
                            max_v = max_v.max(v);
                        }
                    }
                }
            }
            BarMode::Stacked => {
                let mut pos = 0.0;
                let mut neg = 0.0;
                for s in &spec.series {
                    if let Some(&v) = s.y.get(c) {
                        if v.is_finite() {
                            if v >= 0.0 {
                                pos += v;
                            } else {
                                neg += v;
                            }
                        }
                    }
                }
                max_v = max_v.max(pos);
                min_v = min_v.min(neg);
            }
        }
    }

    let val_scale = compute_nice_scale(
        min_v,
        max_v,
        5,
        ScaleOptions {
            force_zero: true,
            fixed_min: spec.y_min,
            fixed_max: spec.y_max,
            pad_ratio: 0.06,
            kind: spec.y_scale,
        },
    );

    let p = chrome.plot;
    if spec.horizontal {
        for &tick in &val_scale.ticks {
            let x = p.left + val_scale.normalize(tick) * p.width;
            if spec.show_grid {
                chrome.commands.push(DrawCommand::Line {
                    x1: x,
                    y1: p.top,
                    x2: x,
                    y2: p.bottom(),
                    stroke: colors.grid.clone(),
                    stroke_width: 1.0,
                    dash: vec![3.0, 4.0],
                });
            }
            chrome.commands.push(DrawCommand::Text {
                x,
                y: p.bottom() + 16.0,
                text: format_number(tick, true),
                fill: colors.text_muted.clone(),
                size: 10.5,
                weight: 400,
                mono: true,
                align: TextAlign::Center,
                rotate_deg: None,
            });
        }
        let slot_h = p.height / cat_count as f64;
        let group_h = (slot_h * 0.72).max(8.0);
        let zero_x = p.left + val_scale.normalize(0.0).clamp(0.0, 1.0) * p.width;

        for c in 0..cat_count {
            let label = spec
                .categories
                .get(c)
                .cloned()
                .unwrap_or_else(|| format!("{}", c + 1));
            let cy = p.top + c as f64 * slot_h + slot_h * 0.5;
            chrome.commands.push(DrawCommand::Text {
                x: p.left - 8.0,
                y: cy + 3.5,
                text: label,
                fill: colors.text_secondary.clone(),
                size: 11.0,
                weight: 400,
                mono: false,
                align: TextAlign::Right,
                rotate_deg: None,
            });
            let bar_h = match spec.bar_mode {
                BarMode::Grouped => (group_h / spec.series.len() as f64).max(4.0),
                BarMode::Stacked => group_h,
            };
            let mut acc_pos = 0.0;
            let mut acc_neg = 0.0;
            for (si, s) in spec.series.iter().enumerate() {
                let v = s.y.get(c).copied().unwrap_or(0.0);
                if !v.is_finite() {
                    continue;
                }
                let (x0, x1, y) = match spec.bar_mode {
                    BarMode::Grouped => {
                        let y = cy - group_h * 0.5 + si as f64 * bar_h;
                        let vx = p.left + val_scale.normalize(v) * p.width;
                        (zero_x.min(vx), zero_x.max(vx), y)
                    }
                    BarMode::Stacked => {
                        let (base, next) = if v >= 0.0 {
                            let b = acc_pos;
                            acc_pos += v;
                            (b, acc_pos)
                        } else {
                            let b = acc_neg;
                            acc_neg += v;
                            (acc_neg, b)
                        };
                        let x0 = p.left + val_scale.normalize(base) * p.width;
                        let x1 = p.left + val_scale.normalize(next) * p.width;
                        (x0.min(x1), x0.max(x1), cy - bar_h * 0.5)
                    }
                };
                chrome.commands.push(DrawCommand::Rect {
                    x: x0,
                    y: y + 1.0,
                    width: (x1 - x0).max(1.0),
                    height: (bar_h - 2.0).max(2.0),
                    radius: (bar_h * 0.25).min(5.0),
                    fill: Some(Paint::Solid(series_colors[si].clone())),
                    stroke: None,
                    stroke_width: 0.0,
                });
            }
        }
    } else {
        push_y_axis(&mut chrome, &val_scale, &colors, spec.show_grid);
        let slot_w = p.width / cat_count as f64;
        let group_w = (slot_w * 0.68).max(8.0);
        let zero_y = p.bottom() - val_scale.normalize(0.0).clamp(0.0, 1.0) * p.height;

        for c in 0..cat_count {
            let label = spec
                .categories
                .get(c)
                .cloned()
                .unwrap_or_else(|| format!("{}", c + 1));
            let cx = p.left + c as f64 * slot_w + slot_w * 0.5;
            chrome.commands.push(DrawCommand::Text {
                x: cx,
                y: p.bottom() + 16.0,
                text: label,
                fill: colors.text_muted.clone(),
                size: 10.5,
                weight: 400,
                mono: false,
                align: TextAlign::Center,
                rotate_deg: None,
            });
            let bar_w = match spec.bar_mode {
                BarMode::Grouped => (group_w / spec.series.len() as f64).max(4.0),
                BarMode::Stacked => group_w,
            };
            let mut acc_pos = 0.0;
            let mut acc_neg = 0.0;
            for (si, s) in spec.series.iter().enumerate() {
                let v = s.y.get(c).copied().unwrap_or(0.0);
                if !v.is_finite() {
                    continue;
                }
                let (x, y0, y1) = match spec.bar_mode {
                    BarMode::Grouped => {
                        let x = cx - group_w * 0.5 + si as f64 * bar_w;
                        let vy = p.bottom() - val_scale.normalize(v) * p.height;
                        (x, zero_y.min(vy), zero_y.max(vy))
                    }
                    BarMode::Stacked => {
                        let (base, next) = if v >= 0.0 {
                            let b = acc_pos;
                            acc_pos += v;
                            (b, acc_pos)
                        } else {
                            let b = acc_neg;
                            acc_neg += v;
                            (acc_neg, b)
                        };
                        let y_base = p.bottom() - val_scale.normalize(base) * p.height;
                        let y_next = p.bottom() - val_scale.normalize(next) * p.height;
                        (cx - bar_w * 0.5, y_base.min(y_next), y_base.max(y_next))
                    }
                };
                let fill = if spec.series.len() == 1 && spec.series[0].color.is_none() {
                    theme.series_color(0)
                } else {
                    series_colors[si].clone()
                };
                chrome.commands.push(DrawCommand::Rect {
                    x: x + 1.0,
                    y: y0,
                    width: (bar_w - 2.0).max(2.0),
                    height: (y1 - y0).max(1.0),
                    radius: (bar_w * 0.2).min(6.0),
                    fill: Some(Paint::Solid(fill)),
                    stroke: None,
                    stroke_width: 0.0,
                });
            }
        }
    }

    Ok(finish_scene(spec, theme, chrome))
}
