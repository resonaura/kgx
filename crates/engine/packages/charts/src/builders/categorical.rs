/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use crate::scales::{compute_nice_scale, format_number, ScaleOptions};
use crate::scene::{ChartScene, DrawCommand, LegendItem, Paint, TextAlign};
use crate::spec::{BarMode, ChartSpec};
use crate::stats::{compute_box_plot_stats, compute_histogram_bins};
use crate::theme::{ThemeColor, ThemeData};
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

pub fn build_histogram_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    let colors = ChartColors::from_theme(theme);
    let fill_color = spec
        .series
        .first()
        .and_then(|s| s.color.as_deref())
        .map(|c| theme.resolve_color(c, theme.series_color(0)))
        .unwrap_or_else(|| theme.series_color(0));

    let mut chrome = init_chrome(spec, theme, &colors, Vec::new(), 0.0);
    let values: &[f64] = if !spec.values.is_empty() {
        spec.values.as_slice()
    } else if let Some(first) = spec.series.first() {
        first.y.as_slice()
    } else {
        &[]
    };
    let bins = compute_histogram_bins(values, spec.bins);
    if bins.is_empty() {
        empty_message(&mut chrome, &colors, "No histogram values");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let max_count = bins.iter().map(|b| b.count).max().unwrap_or(1) as f64;
    let y_scale = compute_nice_scale(
        0.0,
        max_count,
        5,
        ScaleOptions {
            force_zero: true,
            fixed_min: Some(0.0),
            fixed_max: spec.y_max,
            pad_ratio: 0.08,
            kind: spec.y_scale,
        },
    );
    push_y_axis(&mut chrome, &y_scale, &colors, spec.show_grid);

    let p = chrome.plot;
    let bin_w = p.width / bins.len() as f64;
    let label_step = (bins.len() / 6).max(1);

    for (i, bin) in bins.iter().enumerate() {
        let x = p.left + i as f64 * bin_w;
        let y = p.bottom() - y_scale.normalize(bin.count as f64) * p.height;
        let h = (p.bottom() - y).max(0.5);
        chrome.commands.push(DrawCommand::Rect {
            x: x + 1.5,
            y,
            width: (bin_w - 3.0).max(2.0),
            height: h,
            radius: 3.5,
            fill: Some(Paint::Solid(fill_color.with_alpha(0.84))),
            stroke: Some(fill_color.clone()),
            stroke_width: 1.0,
        });
        if i % label_step == 0 || i == bins.len() - 1 {
            chrome.commands.push(DrawCommand::Text {
                x: x + bin_w * 0.5,
                y: p.bottom() + 16.0,
                text: format_number((bin.start + bin.end) * 0.5, true),
                fill: colors.text_muted.clone(),
                size: 10.0,
                weight: 400,
                mono: true,
                align: TextAlign::Center,
                rotate_deg: None,
            });
        }
    }

    Ok(finish_scene(spec, theme, chrome))
}

pub fn build_boxplot_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    let colors = ChartColors::from_theme(theme);
    let computed: Vec<_> = spec
        .groups
        .iter()
        .enumerate()
        .filter_map(|(idx, g)| {
            let stats = compute_box_plot_stats(&g.values)?;
            let fallback = theme.series_color(idx);
            let color = g
                .color
                .as_deref()
                .map(|c| theme.resolve_color(c, fallback.clone()))
                .unwrap_or(fallback);
            Some((g.label.clone(), stats, color))
        })
        .collect();

    let legend: Vec<LegendItem> = computed
        .iter()
        .map(|(label, _, color)| LegendItem {
            label: label.clone(),
            color: color.clone(),
        })
        .collect();

    let mut chrome = init_chrome(spec, theme, &colors, legend, 0.0);
    if computed.is_empty() {
        empty_message(&mut chrome, &colors, "No distribution data");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let mut lo = f64::INFINITY;
    let mut hi = f64::NEG_INFINITY;
    for (_, stats, _) in &computed {
        lo = lo.min(stats.min);
        hi = hi.max(stats.max);
        for &o in &stats.outliers {
            lo = lo.min(o);
            hi = hi.max(o);
        }
    }
    let y_scale = compute_nice_scale(
        lo,
        hi,
        5,
        ScaleOptions {
            force_zero: false,
            fixed_min: spec.y_min,
            fixed_max: spec.y_max,
            pad_ratio: 0.08,
            kind: spec.y_scale,
        },
    );
    push_y_axis(&mut chrome, &y_scale, &colors, spec.show_grid);

    let p = chrome.plot;
    let slot_w = p.width / computed.len() as f64;
    let box_w = (slot_w * 0.46).clamp(16.0, 56.0);
    let cap_w = box_w * 0.56;

    for (idx, (label, stats, color)) in computed.iter().enumerate() {
        let cx = p.left + idx as f64 * slot_w + slot_w * 0.5;
        let map_y = |v: f64| p.bottom() - y_scale.normalize(v) * p.height;
        let y_min = map_y(stats.min);
        let y_q1 = map_y(stats.q1);
        let y_med = map_y(stats.median);
        let y_q3 = map_y(stats.q3);
        let y_max = map_y(stats.max);

        // Whiskers
        chrome.commands.push(DrawCommand::Line {
            x1: cx,
            y1: y_max,
            x2: cx,
            y2: y_q3,
            stroke: color.clone(),
            stroke_width: 1.6,
            dash: Vec::new(),
        });
        chrome.commands.push(DrawCommand::Line {
            x1: cx,
            y1: y_q1,
            x2: cx,
            y2: y_min,
            stroke: color.clone(),
            stroke_width: 1.6,
            dash: Vec::new(),
        });
        for wy in [y_max, y_min] {
            chrome.commands.push(DrawCommand::Line {
                x1: cx - cap_w * 0.5,
                y1: wy,
                x2: cx + cap_w * 0.5,
                y2: wy,
                stroke: color.clone(),
                stroke_width: 1.6,
                dash: Vec::new(),
            });
        }

        // IQR box
        chrome.commands.push(DrawCommand::Rect {
            x: cx - box_w * 0.5,
            y: y_q3,
            width: box_w,
            height: (y_q1 - y_q3).max(2.0),
            radius: 4.0,
            fill: Some(Paint::Solid(color.with_alpha(0.28))),
            stroke: Some(color.clone()),
            stroke_width: 1.8,
        });

        // Median bar
        chrome.commands.push(DrawCommand::Line {
            x1: cx - box_w * 0.5,
            y1: y_med,
            x2: cx + box_w * 0.5,
            y2: y_med,
            stroke: color.clone(),
            stroke_width: 2.5,
            dash: Vec::new(),
        });

        // Outliers
        for &o in &stats.outliers {
            chrome.commands.push(DrawCommand::Circle {
                cx,
                cy: map_y(o),
                r: 3.0,
                fill: Some(colors.card.clone()),
                stroke: Some(color.clone()),
                stroke_width: 1.5,
            });
        }

        chrome.commands.push(DrawCommand::Text {
            x: cx,
            y: p.bottom() + 16.0,
            text: label.clone(),
            fill: colors.text_secondary.clone(),
            size: 11.0,
            weight: 500,
            mono: false,
            align: TextAlign::Center,
            rotate_deg: None,
        });
    }

    Ok(finish_scene(spec, theme, chrome))
}

pub fn build_heatmap_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    let colors = ChartColors::from_theme(theme);
    let mut chrome = init_chrome(spec, theme, &colors, Vec::new(), 36.0);
    let Some(hm) = &spec.heatmap else {
        empty_message(&mut chrome, &colors, "No heatmap matrix");
        return Ok(finish_scene(spec, theme, chrome));
    };
    let n_rows = hm.values.len();
    let n_cols = hm.values.iter().map(Vec::len).max().unwrap_or(0);
    if n_rows == 0 || n_cols == 0 {
        empty_message(&mut chrome, &colors, "Empty heatmap matrix");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let mut min_v = f64::INFINITY;
    let mut max_v = f64::NEG_INFINITY;
    for row in &hm.values {
        for &v in row {
            if v.is_finite() {
                min_v = min_v.min(v);
                max_v = max_v.max(v);
            }
        }
    }
    let span = (max_v - min_v).max(1e-9);
    let p = chrome.plot;
    let cell_w = p.width / n_cols as f64;
    let cell_h = p.height / n_rows as f64;
    let low_col = colors.card.mix(&theme.series_color(0), 0.14);
    let high_col = theme.series_color(0);

    for (r, row) in hm.values.iter().enumerate() {
        let row_label = hm.rows.get(r).cloned().unwrap_or_else(|| format!("R{r}"));
        chrome.commands.push(DrawCommand::Text {
            x: p.left - 8.0,
            y: p.top + r as f64 * cell_h + cell_h * 0.5 + 3.5,
            text: row_label,
            fill: colors.text_secondary.clone(),
            size: 10.5,
            weight: 500,
            mono: false,
            align: TextAlign::Right,
            rotate_deg: None,
        });
        for (c, &val) in row.iter().enumerate() {
            let t = if val.is_finite() {
                ((val - min_v) / span).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let fill = low_col.mix(&high_col, t);
            let x = p.left + c as f64 * cell_w;
            let y = p.top + r as f64 * cell_h;
            chrome.commands.push(DrawCommand::Rect {
                x: x + 1.5,
                y: y + 1.5,
                width: (cell_w - 3.0).max(2.0),
                height: (cell_h - 3.0).max(2.0),
                radius: 4.0,
                fill: Some(Paint::Solid(fill.clone())),
                stroke: None,
                stroke_width: 0.0,
            });
            if hm.show_values && cell_w >= 26.0 && cell_h >= 18.0 && val.is_finite() {
                let ink = if fill.luminance() > 0.55 {
                    ThemeColor::rgba_u8(17, 17, 20, 1.0)
                } else {
                    ThemeColor::rgba_u8(255, 255, 255, 1.0)
                };
                chrome.commands.push(DrawCommand::Text {
                    x: x + cell_w * 0.5,
                    y: y + cell_h * 0.5 + 3.5,
                    text: format_number(val, false),
                    fill: ink,
                    size: 10.5,
                    weight: 600,
                    mono: true,
                    align: TextAlign::Center,
                    rotate_deg: None,
                });
            }
        }
    }

    for c in 0..n_cols {
        let col_label = hm.cols.get(c).cloned().unwrap_or_else(|| format!("C{c}"));
        chrome.commands.push(DrawCommand::Text {
            x: p.left + c as f64 * cell_w + cell_w * 0.5,
            y: p.bottom() + 16.0,
            text: col_label,
            fill: colors.text_secondary.clone(),
            size: 10.5,
            weight: 500,
            mono: false,
            align: TextAlign::Center,
            rotate_deg: None,
        });
    }

    Ok(finish_scene(spec, theme, chrome))
}
