/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Ergonomic safe Rust toolkit for KazumiGX themes, Mizu-styled plotting, and native GPU UI.

pub mod ui;

use std::path::Path;

use thiserror::Error;

pub use kgx_charts::{
    AxisScaleKind, BarMode, BoxGroupSpec, Chart, ChartError, ChartKind, ChartSpec, DecimationMode,
    HeatmapSpec, Point, RasterImage, SeriesSpec, StreamChart, StreamConfig, StreamSeriesConfig,
    ThemeColor, ThemeData, ThemeSummary,
};
pub use ui::{card, chart_view, heading, hstack, text, vstack, UiNode, Window, WindowConfig};

#[derive(Debug, Error)]
pub enum SdkError {
    #[error(transparent)]
    Chart(#[from] ChartError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("window error: {0}")]
    Window(String),
    #[error("unsupported file extension '{0}' (expected .svg, .png, or .pdf)")]
    UnsupportedExtension(String),
}

/// Fluent builder for constructing Mizu-themed figures in Rust.
#[derive(Debug, Clone)]
pub struct FigureBuilder {
    spec: ChartSpec,
    theme: ThemeData,
}

impl FigureBuilder {
    pub fn line() -> Self {
        Self::kind(ChartKind::Line)
    }

    pub fn area() -> Self {
        Self::kind(ChartKind::Area)
    }

    pub fn bar() -> Self {
        Self::kind(ChartKind::Bar)
    }

    pub fn scatter() -> Self {
        Self::kind(ChartKind::Scatter)
    }

    pub fn histogram(values: Vec<f64>) -> Self {
        let mut b = Self::kind(ChartKind::Histogram);
        b.spec.values = values;
        b
    }

    pub fn heatmap(rows: Vec<String>, cols: Vec<String>, values: Vec<Vec<f64>>) -> Self {
        let mut b = Self::kind(ChartKind::Heatmap);
        b.spec.heatmap = Some(HeatmapSpec {
            rows,
            cols,
            values,
            show_values: true,
        });
        b
    }

    pub fn kind(kind: ChartKind) -> Self {
        Self {
            spec: ChartSpec {
                kind,
                ..ChartSpec::default()
            },
            theme: ThemeData::mizu_dark().clone(),
        }
    }

    pub fn theme(mut self, name: &str, appearance: Option<&str>) -> Result<Self, SdkError> {
        self.theme = ThemeData::builtin(name, appearance)?.clone();
        Ok(self)
    }

    pub fn theme_data(mut self, theme: ThemeData) -> Self {
        self.theme = theme;
        self
    }

    pub fn size(mut self, width: f64, height: f64) -> Self {
        self.spec.width = width;
        self.spec.height = height;
        self
    }

    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.spec.title = Some(title.into());
        self
    }

    pub fn subtitle(mut self, subtitle: impl Into<String>) -> Self {
        self.spec.subtitle = Some(subtitle.into());
        self
    }

    pub fn labels(mut self, x: impl Into<String>, y: impl Into<String>) -> Self {
        self.spec.x_label = Some(x.into());
        self.spec.y_label = Some(y.into());
        self
    }

    pub fn y_scale(mut self, scale: AxisScaleKind) -> Self {
        self.spec.y_scale = scale;
        self
    }

    pub fn categories(mut self, categories: Vec<String>) -> Self {
        self.spec.categories = categories;
        self
    }

    pub fn trendline(mut self, enabled: bool) -> Self {
        self.spec.trendline = enabled;
        self
    }

    pub fn series(mut self, name: impl Into<String>, x: Vec<f64>, y: Vec<f64>) -> Self {
        self.spec.series.push(SeriesSpec {
            name: name.into(),
            x,
            y,
            color: None,
            stroke_width: None,
            dashed: false,
            area_fill: false,
            show_points: false,
            sizes: Vec::new(),
            band_low: Vec::new(),
            band_high: Vec::new(),
        });
        self
    }

    pub fn build(self) -> Chart {
        Chart::new(self.spec, self.theme)
    }
}

/// Saves any `Chart` to `.svg`, `.png`, or `.pdf` inferred from the file extension.
pub fn save_chart(chart: &Chart, path: impl AsRef<Path>, scale: f32) -> Result<(), SdkError> {
    let path = path.as_ref();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent)?;
    }
    match ext.as_str() {
        "svg" => std::fs::write(path, chart.to_svg()?)?,
        "png" => std::fs::write(path, chart.to_png(scale)?)?,
        "pdf" => std::fs::write(path, chart.to_pdf()?)?,
        other => return Err(SdkError::UnsupportedExtension(other.to_string())),
    }
    Ok(())
}
