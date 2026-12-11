/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */
//! Heatmaps.

use crate::scales::format_number;
use crate::scene::{ChartScene, DrawCommand, Paint, TextAlign};
use crate::spec::ChartSpec;
use crate::theme::{ThemeColor, ThemeData};
use crate::ChartError;

use super::{empty_message, finish_scene, init_chrome, ChartColors};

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
