/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

pub mod cartesian;
pub mod categorical;
pub mod distribution;
pub mod heatmap;

use crate::scales::{format_number, NiceScale};
use crate::scene::{ChartScene, DrawCommand, LegendItem, LinearGradient, Paint, PlotBounds, TextAlign};
use crate::spec::{ChartKind, ChartSpec};
use crate::theme::{ThemeColor, ThemeData};
use crate::ChartError;

pub(crate) struct ChartChrome {
    pub plot: PlotBounds,
    pub commands: Vec<DrawCommand>,
    pub gradients: Vec<LinearGradient>,
    pub legend: Vec<LegendItem>,
}

pub(crate) struct ChartColors {
    pub bg: ThemeColor,
    pub card: ThemeColor,
    pub border: ThemeColor,
    pub text_primary: ThemeColor,
    pub text_secondary: ThemeColor,
    pub text_muted: ThemeColor,
    pub grid: ThemeColor,
    pub axis: ThemeColor,
}

impl ChartColors {
    pub fn from_theme(theme: &ThemeData) -> Self {
        let dark = theme.is_dark();
        Self {
            bg: theme.color_or(
                "background",
                if dark { ThemeColor::rgba_u8(0, 0, 0, 1.0) } else { ThemeColor::rgba_u8(248, 248, 250, 1.0) },
            ),
            card: theme.color_or(
                "card",
                if dark { ThemeColor::rgba_u8(20, 20, 22, 1.0) } else { ThemeColor::rgba_u8(255, 255, 255, 1.0) },
            ),
            border: theme.color_or(
                "borderSubtle",
                if dark { ThemeColor::rgba_u8(255, 255, 255, 0.1) } else { ThemeColor::rgba_u8(0, 0, 0, 0.08) },
            ),
            text_primary: theme.color_or(
                "textPrimary",
                if dark { ThemeColor::rgba_u8(245, 245, 247, 1.0) } else { ThemeColor::rgba_u8(28, 28, 30, 1.0) },
            ),
            text_secondary: theme.color_or(
                "textSecondary",
                if dark { ThemeColor::rgba_u8(199, 199, 204, 1.0) } else { ThemeColor::rgba_u8(72, 72, 74, 1.0) },
            ),
            text_muted: theme.color_or(
                "textMuted",
                if dark { ThemeColor::rgba_u8(142, 142, 147, 1.0) } else { ThemeColor::rgba_u8(110, 110, 115, 1.0) },
            ),
            grid: theme.color_or(
                "chartGrid",
                if dark { ThemeColor::rgba_u8(255, 255, 255, 0.08) } else { ThemeColor::rgba_u8(0, 0, 0, 0.075) },
            ),
            axis: theme.color_or(
                "chartAxis",
                if dark { ThemeColor::rgba_u8(255, 255, 255, 0.16) } else { ThemeColor::rgba_u8(0, 0, 0, 0.14) },
            ),
        }
    }
}

pub(crate) fn init_chrome(
    spec: &ChartSpec,
    theme: &ThemeData,
    colors: &ChartColors,
    legend: Vec<LegendItem>,
    extra_left: f64,
) -> ChartChrome {
    let w = spec.width.max(120.0);
    let h = spec.height.max(60.0);
    let is_sparkline = spec.kind == ChartKind::Sparkline;
    let mut commands = Vec::new();

    if is_sparkline {
        if spec.card_frame {
            commands.push(DrawCommand::Rect {
                x: 0.5,
                y: 0.5,
                width: (w - 1.0).max(1.0),
                height: (h - 1.0).max(1.0),
                radius: theme.radii.control.min(12.0),
                fill: Some(Paint::Solid(colors.card.clone())),
                stroke: Some(colors.border.clone()),
                stroke_width: 1.0,
            });
        }
        return ChartChrome {
            plot: PlotBounds {
                left: 6.0,
                top: 6.0,
                width: (w - 12.0).max(10.0),
                height: (h - 12.0).max(10.0),
            },
            commands,
            gradients: Vec::new(),
            legend,
        };
    }

    let outer = if spec.card_frame { 8.0 } else { 0.0 };
    if spec.card_frame {
        commands.push(DrawCommand::Rect {
            x: 0.0,
            y: 0.0,
            width: w,
            height: h,
            radius: 0.0,
            fill: Some(Paint::Solid(colors.bg.clone())),
            stroke: None,
            stroke_width: 0.0,
        });
        commands.push(DrawCommand::Rect {
            x: outer,
            y: outer,
            width: (w - outer * 2.0).max(20.0),
            height: (h - outer * 2.0).max(20.0),
            radius: theme.radii.card.min(24.0),
            fill: Some(Paint::Solid(colors.card.clone())),
            stroke: Some(colors.border.clone()),
            stroke_width: 1.0,
        });
    } else {
        commands.push(DrawCommand::Rect {
            x: 0.0,
            y: 0.0,
            width: w,
            height: h,
            radius: 0.0,
            fill: Some(Paint::Solid(colors.card.clone())),
            stroke: None,
            stroke_width: 0.0,
        });
    }

    let mut top = outer + 20.0;
    let content_left = outer + 22.0;
    if let Some(title) = &spec.title {
        if !title.is_empty() {
            commands.push(DrawCommand::Text {
                x: content_left,
                y: top + 14.0,
                text: title.clone(),
                fill: colors.text_primary.clone(),
                size: 15.5,
                weight: 600,
                mono: false,
                align: TextAlign::Left,
                rotate_deg: None,
            });
            top += 22.0;
        }
    }
    if let Some(subtitle) = &spec.subtitle {
        if !subtitle.is_empty() {
            commands.push(DrawCommand::Text {
                x: content_left,
                y: top + 11.0,
                text: subtitle.clone(),
                fill: colors.text_secondary.clone(),
                size: 12.0,
                weight: 400,
                mono: false,
                align: TextAlign::Left,
                rotate_deg: None,
            });
            top += 18.0;
        }
    }

    let show_legend = spec.show_legend.unwrap_or(legend.len() > 1);
    if show_legend && !legend.is_empty() {
        let mut lx = content_left;
        let ly = top + 12.0;
        for item in &legend {
            commands.push(DrawCommand::Circle {
                cx: lx + 4.5,
                cy: ly - 3.5,
                r: 4.0,
                fill: Some(item.color.clone()),
                stroke: None,
                stroke_width: 0.0,
            });
            commands.push(DrawCommand::Text {
                x: lx + 13.0,
                y: ly,
                text: item.label.clone(),
                fill: colors.text_secondary.clone(),
                size: 11.5,
                weight: 500,
                mono: false,
                align: TextAlign::Left,
                rotate_deg: None,
            });
            lx += 26.0 + item.label.chars().count() as f64 * 6.8;
            if lx > w - outer - 60.0 {
                break;
            }
        }
        top += 24.0;
    } else if spec.title.is_some() || spec.subtitle.is_some() {
        top += 8.0;
    }

    let left = outer + 56.0 + extra_left + if spec.y_label.is_some() { 18.0 } else { 0.0 };
    let right_pad = outer + 24.0;
    let bottom_pad = outer + 36.0 + if spec.x_label.is_some() { 20.0 } else { 0.0 };
    let plot_w = (w - left - right_pad).max(40.0);
    let plot_h = (h - top - bottom_pad).max(30.0);
    let plot = PlotBounds {
        left,
        top,
        width: plot_w,
        height: plot_h,
    };

    if let Some(x_label) = &spec.x_label {
        if !x_label.is_empty() {
            commands.push(DrawCommand::Text {
                x: plot.left + plot.width * 0.5,
                y: h - outer - 12.0,
                text: x_label.clone(),
                fill: colors.text_secondary.clone(),
                size: 11.5,
                weight: 500,
                mono: false,
                align: TextAlign::Center,
                rotate_deg: None,
            });
        }
    }
    if let Some(y_label) = &spec.y_label {
        if !y_label.is_empty() {
            commands.push(DrawCommand::Text {
                x: outer + 18.0,
                y: plot.top + plot.height * 0.5,
                text: y_label.clone(),
                fill: colors.text_secondary.clone(),
                size: 11.5,
                weight: 500,
                mono: false,
                align: TextAlign::Center,
                rotate_deg: Some(-90.0),
            });
        }
    }

    ChartChrome {
        plot,
        commands,
        gradients: Vec::new(),
        legend,
    }
}

pub(crate) fn push_y_axis(
    chrome: &mut ChartChrome,
    scale: &NiceScale,
    colors: &ChartColors,
    show_grid: bool,
) {
    let p = chrome.plot;
    for &tick in &scale.ticks {
        let t = scale.normalize(tick);
        let y = p.bottom() - t * p.height;
        if y < p.top - 2.0 || y > p.bottom() + 2.0 {
            continue;
        }
        if show_grid {
            chrome.commands.push(DrawCommand::Line {
                x1: p.left,
                y1: y,
                x2: p.right(),
                y2: y,
                stroke: colors.grid.clone(),
                stroke_width: 1.0,
                dash: vec![3.0, 4.0],
            });
        }
        chrome.commands.push(DrawCommand::Text {
            x: p.left - 8.0,
            y: y + 3.5,
            text: format_number(tick, true),
            fill: colors.text_muted.clone(),
            size: 10.5,
            weight: 400,
            mono: true,
            align: TextAlign::Right,
            rotate_deg: None,
        });
    }
    chrome.commands.push(DrawCommand::Line {
        x1: p.left,
        y1: p.bottom(),
        x2: p.right(),
        y2: p.bottom(),
        stroke: colors.axis.clone(),
        stroke_width: 1.0,
        dash: Vec::new(),
    });
}

pub(crate) fn push_x_numeric_axis(
    chrome: &mut ChartChrome,
    scale: &NiceScale,
    colors: &ChartColors,
    show_grid: bool,
) {
    let p = chrome.plot;
    for &tick in &scale.ticks {
        let t = scale.normalize(tick);
        let x = p.left + t * p.width;
        if x < p.left - 2.0 || x > p.right() + 2.0 {
            continue;
        }
        if show_grid {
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
}

pub fn build_scene(spec: &ChartSpec, theme: &ThemeData) -> Result<ChartScene, ChartError> {
    if !spec.width.is_finite() || !spec.height.is_finite() || spec.width <= 0.0 || spec.height <= 0.0 {
        return Err(ChartError::InvalidInput(
            "chart width and height must be positive finite numbers".to_string(),
        ));
    }
    match spec.kind {
        ChartKind::Line | ChartKind::Area | ChartKind::Sparkline => {
            cartesian::build_line_scene(spec, theme)
        }
        ChartKind::Scatter => cartesian::build_scatter_scene(spec, theme),
        ChartKind::Bar => categorical::build_bar_scene(spec, theme),
        ChartKind::Histogram => distribution::build_histogram_scene(spec, theme),
        ChartKind::BoxPlot => distribution::build_boxplot_scene(spec, theme),
        ChartKind::Heatmap => heatmap::build_heatmap_scene(spec, theme),
    }
}

pub(crate) fn finish_scene(spec: &ChartSpec, theme: &ThemeData, chrome: ChartChrome) -> ChartScene {
    ChartScene {
        width: spec.width.max(120.0),
        height: spec.height.max(60.0),
        plot: chrome.plot,
        font_sans: theme.font_families.sans.clone(),
        font_mono: theme.font_families.mono.clone(),
        gradients: chrome.gradients,
        commands: chrome.commands,
        legend: chrome.legend,
    }
}

pub(crate) fn empty_message(chrome: &mut ChartChrome, colors: &ChartColors, msg: &str) {
    chrome.commands.push(DrawCommand::Text {
        x: chrome.plot.left + chrome.plot.width * 0.5,
        y: chrome.plot.top + chrome.plot.height * 0.5,
        text: msg.to_string(),
        fill: colors.text_muted.clone(),
        size: 12.5,
        weight: 500,
        mono: false,
        align: TextAlign::Center,
        rotate_deg: None,
    });
}
