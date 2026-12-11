/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Shared KazumiGX chart core, theme catalog, and static/realtime renderers (SVG, PNG, RGBA, PDF).

pub mod builders;
pub mod decimate;
pub mod render;
pub mod scales;
pub mod scene;
pub mod spec;
pub mod stats;
pub mod stream;
pub mod theme;

use thiserror::Error;

pub use builders::build_scene;
pub use decimate::{
    decimate_runs, lttb_range, minmax_range, smart_extrema_range, DecimatedPoint, DecimationMode,
    Point,
};
pub use render::{
    register_font_bytes, render_pdf, render_png, render_rgba, render_svg, RasterImage,
};
pub use scales::{compute_nice_scale, format_number, AxisScaleKind, NiceScale, ScaleOptions};
pub use scene::{ChartScene, DrawCommand, LegendItem, PlotBounds};
pub use spec::{BarMode, BoxGroupSpec, ChartKind, ChartSpec, HeatmapSpec, SeriesSpec};
pub use stats::{
    compute_box_plot_stats, compute_histogram_bins, linear_regression, rolling_mean, BoxPlotStats,
    HistogramBin, LinearRegression,
};
pub use stream::{StreamChart, StreamConfig, StreamSeriesConfig};
pub use theme::{ThemeColor, ThemeData, ThemeSummary, THEME_DATA_SCHEMA_VERSION};

#[derive(Debug, Error)]
pub enum ChartError {
    #[error("unknown theme: {0}")]
    UnknownTheme(String),
    #[error("invalid input: {0}")]
    InvalidInput(String),
    #[error("render error: {0}")]
    Render(String),
}

/// High-level figure pairing a `ChartSpec` with a resolved `ThemeData`.
#[derive(Debug, Clone)]
pub struct Chart {
    pub spec: ChartSpec,
    pub theme: ThemeData,
}

impl Chart {
    pub fn new(spec: ChartSpec, theme: ThemeData) -> Self {
        Self { spec, theme }
    }

    pub fn from_json(spec_json: &str, theme: ThemeData) -> Result<Self, ChartError> {
        let spec: ChartSpec = serde_json::from_str(spec_json)
            .map_err(|e| ChartError::InvalidInput(format!("invalid chart spec JSON: {e}")))?;
        Ok(Self { spec, theme })
    }

    pub fn build_scene(&self) -> Result<ChartScene, ChartError> {
        build_scene(&self.spec, &self.theme)
    }

    pub fn to_svg(&self) -> Result<String, ChartError> {
        Ok(render_svg(&self.build_scene()?))
    }

    pub fn to_rgba(&self, scale: f32) -> Result<RasterImage, ChartError> {
        render_rgba(&self.build_scene()?, scale)
    }

    pub fn to_png(&self, scale: f32) -> Result<Vec<u8>, ChartError> {
        render_png(&self.build_scene()?, scale)
    }

    pub fn to_pdf(&self) -> Result<Vec<u8>, ChartError> {
        Ok(render_pdf(&self.build_scene()?))
    }
}
