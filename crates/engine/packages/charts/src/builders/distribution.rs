/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */
//! Distribution charts: histograms and box plots.

use crate::scales::{compute_nice_scale, format_number, ScaleOptions};
use crate::scene::{ChartScene, DrawCommand, LegendItem, Paint, TextAlign};
use crate::spec::ChartSpec;
use crate::stats::{compute_box_plot_stats, compute_histogram_bins};
use crate::theme::ThemeData;
use crate::ChartError;

use super::{empty_message, finish_scene, init_chrome, push_y_axis, ChartColors};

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
