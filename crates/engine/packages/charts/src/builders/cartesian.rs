/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use crate::decimate::{decimate_runs, Point};
use crate::scales::{compute_nice_scale, format_number, ScaleOptions};
use crate::scene::{ChartScene, DrawCommand, GradientStop, LegendItem, LinearGradient, Paint, TextAlign};
use crate::spec::{ChartKind, ChartSpec};
use crate::stats::linear_regression;
use crate::theme::ThemeData;
use crate::ChartError;

use super::{
    empty_message, finish_scene, init_chrome, push_x_numeric_axis, push_y_axis, ChartColors,
};

pub fn build_line_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    let colors = ChartColors::from_theme(theme);
    let is_sparkline = spec.kind == ChartKind::Sparkline;
    let is_area = spec.kind == ChartKind::Area;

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

    let mut chrome = init_chrome(spec, theme, &colors, legend, 0.0);
    let p = chrome.plot;

    let mut min_x = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    let mut any_point = false;

    for s in &spec.series {
        for (i, &y) in s.y.iter().enumerate() {
            let x = if i < s.x.len() { s.x[i] } else { i as f64 };
            if x.is_finite() && y.is_finite() {
                any_point = true;
                min_x = min_x.min(x);
                max_x = max_x.max(x);
                min_y = min_y.min(y);
                max_y = max_y.max(y);
            }
            if i < s.band_low.len() && s.band_low[i].is_finite() {
                min_y = min_y.min(s.band_low[i]);
            }
            if i < s.band_high.len() && s.band_high[i].is_finite() {
                max_y = max_y.max(s.band_high[i]);
            }
        }
    }

    if !any_point {
        empty_message(&mut chrome, &colors, "No data to plot");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let x_scale = compute_nice_scale(
        min_x,
        max_x,
        6,
        ScaleOptions {
            force_zero: false,
            fixed_min: spec.x_min.or(Some(min_x)),
            fixed_max: spec.x_max.or(Some(max_x)),
            pad_ratio: 0.0,
            kind: spec.x_scale,
        },
    );
    let y_scale = compute_nice_scale(
        min_y,
        max_y,
        5,
        ScaleOptions {
            force_zero: false,
            fixed_min: spec.y_min,
            fixed_max: spec.y_max,
            pad_ratio: if is_sparkline { 0.06 } else { 0.08 },
            kind: spec.y_scale,
        },
    );

    if !is_sparkline {
        push_y_axis(&mut chrome, &y_scale, &colors, spec.show_grid);
        push_x_numeric_axis(&mut chrome, &x_scale, &colors, false);
    }

    let budget = spec
        .max_points
        .unwrap_or_else(|| ((p.width * 1.5).round() as usize).clamp(160, 1200));

    chrome.commands.push(DrawCommand::ClipRect {
        id: "plot-clip".to_string(),
        x: p.left,
        y: p.top,
        width: p.width,
        height: p.height,
        radius: 0.0,
    });

    for (idx, s) in spec.series.iter().enumerate() {
        let color = &series_colors[idx];
        let raw = s.points();
        let runs = decimate_runs(&raw, budget, spec.decimation);

        // Optional confidence/error band polygon
        if !s.band_low.is_empty() && s.band_low.len() == s.y.len() && s.band_high.len() == s.y.len()
        {
            let mut poly = Vec::with_capacity(s.y.len() * 2);
            for i in 0..s.y.len() {
                let x = if i < s.x.len() { s.x[i] } else { i as f64 };
                if x.is_finite() && s.band_high[i].is_finite() {
                    let sx = p.left + x_scale.normalize(x) * p.width;
                    let sy = p.bottom() - y_scale.normalize(s.band_high[i]) * p.height;
                    poly.push((sx, sy));
                }
            }
            for i in (0..s.y.len()).rev() {
                let x = if i < s.x.len() { s.x[i] } else { i as f64 };
                if x.is_finite() && s.band_low[i].is_finite() {
                    let sx = p.left + x_scale.normalize(x) * p.width;
                    let sy = p.bottom() - y_scale.normalize(s.band_low[i]) * p.height;
                    poly.push((sx, sy));
                }
            }
            if poly.len() >= 3 {
                chrome.commands.push(DrawCommand::Polyline {
                    points: poly,
                    fill: Some(Paint::Solid(color.with_alpha(0.18))),
                    stroke: None,
                    stroke_width: 0.0,
                    dash: Vec::new(),
                    closed: true,
                });
            }
        }

        let want_area = is_area || is_sparkline || s.area_fill;
        let grad_id = format!("area-grad-{idx}");
        if want_area {
            chrome.gradients.push(LinearGradient {
                id: grad_id.clone(),
                x1: 0.0,
                y1: p.top,
                x2: 0.0,
                y2: p.bottom(),
                stops: vec![
                    GradientStop {
                        offset: 0.0,
                        color: color.with_alpha(if theme.is_dark() { 0.34 } else { 0.26 }),
                    },
                    GradientStop {
                        offset: 1.0,
                        color: color.with_alpha(0.02),
                    },
                ],
            });
        }

        for run in runs {
            if run.is_empty() {
                continue;
            }
            let screen_pts: Vec<(f64, f64)> = run
                .iter()
                .map(|pt| {
                    (
                        p.left + x_scale.normalize(pt.x) * p.width,
                        p.bottom() - y_scale.normalize(pt.y) * p.height,
                    )
                })
                .collect();

            if want_area && screen_pts.len() >= 2 {
                let mut area_pts = Vec::with_capacity(screen_pts.len() + 2);
                area_pts.extend_from_slice(&screen_pts);
                area_pts.push((screen_pts[screen_pts.len() - 1].0, p.bottom()));
                area_pts.push((screen_pts[0].0, p.bottom()));
                chrome.commands.push(DrawCommand::Polyline {
                    points: area_pts,
                    fill: Some(Paint::Gradient(grad_id.clone())),
                    stroke: None,
                    stroke_width: 0.0,
                    dash: Vec::new(),
                    closed: true,
                });
            }

            if screen_pts.len() >= 2 {
                chrome.commands.push(DrawCommand::Polyline {
                    points: screen_pts.clone(),
                    fill: None,
                    stroke: Some(color.clone()),
                    stroke_width: s.stroke_width.unwrap_or(if is_sparkline { 1.8 } else { 2.2 }),
                    dash: if s.dashed { vec![6.0, 4.0] } else { Vec::new() },
                    closed: false,
                });
            }

            if (s.show_points || screen_pts.len() == 1) && screen_pts.len() <= 200 {
                for &(cx, cy) in &screen_pts {
                    chrome.commands.push(DrawCommand::Circle {
                        cx,
                        cy,
                        r: 3.2,
                        fill: Some(color.clone()),
                        stroke: Some(colors.card.clone()),
                        stroke_width: 1.2,
                    });
                }
            }
        }
    }

    chrome.commands.push(DrawCommand::ClipPop);
    Ok(finish_scene(spec, theme, chrome))
}

pub fn build_scatter_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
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

    let mut chrome = init_chrome(spec, theme, &colors, legend, 0.0);
    let p = chrome.plot;

    let mut min_x = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    let mut all_pts = Vec::new();

    for s in &spec.series {
        for pt in s.points() {
            if pt.is_valid() {
                min_x = min_x.min(pt.x);
                max_x = max_x.max(pt.x);
                min_y = min_y.min(pt.y);
                max_y = max_y.max(pt.y);
                all_pts.push(pt);
            }
        }
    }

    if all_pts.is_empty() {
        empty_message(&mut chrome, &colors, "No scatter points");
        return Ok(finish_scene(spec, theme, chrome));
    }

    let x_scale = compute_nice_scale(
        min_x,
        max_x,
        6,
        ScaleOptions {
            force_zero: false,
            fixed_min: spec.x_min,
            fixed_max: spec.x_max,
            pad_ratio: 0.06,
            kind: spec.x_scale,
        },
    );
    let y_scale = compute_nice_scale(
        min_y,
        max_y,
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
    push_x_numeric_axis(&mut chrome, &x_scale, &colors, spec.show_grid);

    chrome.commands.push(DrawCommand::ClipRect {
        id: "scatter-clip".to_string(),
        x: p.left,
        y: p.top,
        width: p.width,
        height: p.height,
        radius: 0.0,
    });

    for (idx, s) in spec.series.iter().enumerate() {
        let color = &series_colors[idx];
        let pts = s.points();
        let stride = (pts.len() / 2_500).max(1);
        for (i, pt) in pts.iter().enumerate().step_by(stride) {
            if !pt.is_valid() {
                continue;
            }
            let cx = p.left + x_scale.normalize(pt.x) * p.width;
            let cy = p.bottom() - y_scale.normalize(pt.y) * p.height;
            let r = s.sizes.get(i).copied().unwrap_or(4.2).clamp(1.5, 24.0);
            chrome.commands.push(DrawCommand::Circle {
                cx,
                cy,
                r,
                fill: Some(color.with_alpha(0.78)),
                stroke: Some(color.clone()),
                stroke_width: 1.0,
            });
        }
    }

    if spec.trendline {
        if let Some(reg) = linear_regression(&all_pts) {
            let x0 = x_scale.min;
            let x1 = x_scale.max;
            let y0 = reg.slope * x0 + reg.intercept;
            let y1 = reg.slope * x1 + reg.intercept;
            let sx0 = p.left + x_scale.normalize(x0) * p.width;
            let sy0 = p.bottom() - y_scale.normalize(y0) * p.height;
            let sx1 = p.left + x_scale.normalize(x1) * p.width;
            let sy1 = p.bottom() - y_scale.normalize(y1) * p.height;
            chrome.commands.push(DrawCommand::Line {
                x1: sx0,
                y1: sy0,
                x2: sx1,
                y2: sy1,
                stroke: colors.text_secondary.clone(),
                stroke_width: 1.8,
                dash: vec![6.0, 4.0],
            });
            let label = format!("R² = {}", format_number(reg.r2, false));
            chrome.commands.push(DrawCommand::Text {
                x: p.right() - 8.0,
                y: p.top + 16.0,
                text: label,
                fill: colors.text_secondary.clone(),
                size: 11.0,
                weight: 500,
                mono: true,
                align: TextAlign::Right,
                rotate_deg: None,
            });
        }
    }

    chrome.commands.push(DrawCommand::ClipPop);
    Ok(finish_scene(spec, theme, chrome))
}

#[allow(dead_code)]
fn _point_marker(_: Point) {}
