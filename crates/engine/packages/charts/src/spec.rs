/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use serde::{Deserialize, Serialize};

use crate::decimate::{DecimationMode, Point};
use crate::scales::AxisScaleKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChartKind {
    #[default]
    Line,
    Area,
    Bar,
    Scatter,
    Histogram,
    BoxPlot,
    Heatmap,
    Sparkline,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BarMode {
    #[default]
    Grouped,
    Stacked,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesSpec {
    pub name: String,
    #[serde(default)]
    pub x: Vec<f64>,
    #[serde(default)]
    pub y: Vec<f64>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub stroke_width: Option<f64>,
    #[serde(default)]
    pub dashed: bool,
    #[serde(default)]
    pub area_fill: bool,
    #[serde(default)]
    pub show_points: bool,
    /// Optional per-point sizes (used by scatter / bubble plots).
    #[serde(default)]
    pub sizes: Vec<f64>,
    /// Optional confidence/error band bounds `(lower, upper)` matching `y`.
    #[serde(default)]
    pub band_low: Vec<f64>,
    #[serde(default)]
    pub band_high: Vec<f64>,
}

impl SeriesSpec {
    pub fn points(&self) -> Vec<Point> {
        let len = self.y.len();
        let mut pts = Vec::with_capacity(len);
        for i in 0..len {
            let x = if i < self.x.len() { self.x[i] } else { i as f64 };
            pts.push(Point::new(x, self.y[i]));
        }
        pts
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoxGroupSpec {
    pub label: String,
    pub values: Vec<f64>,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeatmapSpec {
    pub rows: Vec<String>,
    pub cols: Vec<String>,
    /// Row-major matrix `values[row][col]`.
    pub values: Vec<Vec<f64>>,
    #[serde(default = "default_true")]
    pub show_values: bool,
}

fn default_true() -> bool {
    true
}

fn default_width() -> f64 {
    720.0
}

fn default_height() -> f64 {
    420.0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChartSpec {
    #[serde(default)]
    pub kind: ChartKind,
    #[serde(default = "default_width")]
    pub width: f64,
    #[serde(default = "default_height")]
    pub height: f64,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub x_label: Option<String>,
    #[serde(default)]
    pub y_label: Option<String>,
    #[serde(default = "default_true")]
    pub show_grid: bool,
    #[serde(default)]
    pub show_legend: Option<bool>,
    #[serde(default = "default_true")]
    pub card_frame: bool,
    #[serde(default)]
    pub x_scale: AxisScaleKind,
    #[serde(default)]
    pub y_scale: AxisScaleKind,
    #[serde(default)]
    pub x_min: Option<f64>,
    #[serde(default)]
    pub x_max: Option<f64>,
    #[serde(default)]
    pub y_min: Option<f64>,
    #[serde(default)]
    pub y_max: Option<f64>,
    #[serde(default)]
    pub decimation: DecimationMode,
    #[serde(default)]
    pub max_points: Option<usize>,
    /// Line / Area / Bar / Scatter / Sparkline series.
    #[serde(default)]
    pub series: Vec<SeriesSpec>,
    /// Category labels for bar charts.
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub bar_mode: BarMode,
    #[serde(default)]
    pub horizontal: bool,
    /// Optional linear regression trendline on scatter plots.
    #[serde(default)]
    pub trendline: bool,
    /// Raw values for histogram charts.
    #[serde(default)]
    pub values: Vec<f64>,
    #[serde(default)]
    pub bins: Option<usize>,
    /// Groups for boxplot charts.
    #[serde(default)]
    pub groups: Vec<BoxGroupSpec>,
    /// Matrix for heatmap / confusion matrix charts.
    #[serde(default)]
    pub heatmap: Option<HeatmapSpec>,
}

impl Default for ChartSpec {
    fn default() -> Self {
        Self {
            kind: ChartKind::Line,
            width: default_width(),
            height: default_height(),
            title: None,
            subtitle: None,
            x_label: None,
            y_label: None,
            show_grid: true,
            show_legend: None,
            card_frame: true,
            x_scale: AxisScaleKind::Linear,
            y_scale: AxisScaleKind::Linear,
            x_min: None,
            x_max: None,
            y_min: None,
            y_max: None,
            decimation: DecimationMode::Auto,
            max_points: None,
            series: Vec::new(),
            categories: Vec::new(),
            bar_mode: BarMode::Grouped,
            horizontal: false,
            trendline: false,
            values: Vec::new(),
            bins: None,
            groups: Vec::new(),
            heatmap: None,
        }
    }
}
