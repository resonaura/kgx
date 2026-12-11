/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use crate::theme::ThemeColor;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlotBounds {
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}

impl PlotBounds {
    pub fn right(self) -> f64 {
        self.left + self.width
    }

    pub fn bottom(self) -> f64 {
        self.top + self.height
    }
}

#[derive(Debug, Clone)]
pub struct GradientStop {
    pub offset: f64,
    pub color: ThemeColor,
}

#[derive(Debug, Clone)]
pub struct LinearGradient {
    pub id: String,
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
    pub stops: Vec<GradientStop>,
}

#[derive(Debug, Clone)]
pub enum Paint {
    Solid(ThemeColor),
    Gradient(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone)]
pub enum DrawCommand {
    Rect {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        radius: f64,
        fill: Option<Paint>,
        stroke: Option<ThemeColor>,
        stroke_width: f64,
    },
    Line {
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        stroke: ThemeColor,
        stroke_width: f64,
        dash: Vec<f64>,
    },
    Polyline {
        points: Vec<(f64, f64)>,
        fill: Option<Paint>,
        stroke: Option<ThemeColor>,
        stroke_width: f64,
        dash: Vec<f64>,
        closed: bool,
    },
    Circle {
        cx: f64,
        cy: f64,
        r: f64,
        fill: Option<ThemeColor>,
        stroke: Option<ThemeColor>,
        stroke_width: f64,
    },
    Text {
        x: f64,
        y: f64,
        text: String,
        fill: ThemeColor,
        size: f64,
        weight: u16,
        mono: bool,
        align: TextAlign,
        rotate_deg: Option<f64>,
    },
    ClipRect {
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        radius: f64,
    },
    ClipPop,
}

#[derive(Debug, Clone)]
pub struct LegendItem {
    pub label: String,
    pub color: ThemeColor,
}

#[derive(Debug, Clone)]
pub struct ChartScene {
    pub width: f64,
    pub height: f64,
    pub plot: PlotBounds,
    pub font_sans: String,
    pub font_mono: String,
    pub gradients: Vec<LinearGradient>,
    pub commands: Vec<DrawCommand>,
    pub legend: Vec<LegendItem>,
}
