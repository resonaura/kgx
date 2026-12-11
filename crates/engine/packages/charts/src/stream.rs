/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

use crate::builders::build_scene;
use crate::decimate::DecimationMode;
use crate::render::{render_pdf, render_png, render_rgba, render_svg, RasterImage};
use crate::spec::{ChartKind, ChartSpec, SeriesSpec};
use crate::theme::ThemeData;
use crate::ChartError;

fn default_capacity() -> usize {
    512
}

fn default_width() -> f64 {
    720.0
}

fn default_height() -> f64 {
    380.0
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamSeriesConfig {
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub area_fill: bool,
    #[serde(default)]
    pub dashed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamConfig {
    #[serde(default = "default_capacity")]
    pub capacity: usize,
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
    #[serde(default = "default_true")]
    pub card_frame: bool,
    #[serde(default)]
    pub y_min: Option<f64>,
    #[serde(default)]
    pub y_max: Option<f64>,
    #[serde(default)]
    pub series: Vec<StreamSeriesConfig>,
}

impl Default for StreamConfig {
    fn default() -> Self {
        Self {
            capacity: default_capacity(),
            width: default_width(),
            height: default_height(),
            title: None,
            subtitle: None,
            x_label: None,
            y_label: None,
            show_grid: true,
            card_frame: true,
            y_min: None,
            y_max: None,
            series: vec![StreamSeriesConfig {
                name: "value".to_string(),
                color: None,
                area_fill: true,
                dashed: false,
            }],
        }
    }
}

#[derive(Debug, Clone)]
struct RingSeries {
    config: StreamSeriesConfig,
    x: VecDeque<f64>,
    y: VecDeque<f64>,
}

/// Fixed-capacity ring-buffer chart for live telemetry and ML training curves.
#[derive(Debug, Clone)]
pub struct StreamChart {
    config: StreamConfig,
    capacity: usize,
    theme: ThemeData,
    series: Vec<RingSeries>,
    next_x: Vec<f64>,
}

impl StreamChart {
    pub fn new(config: StreamConfig, theme: ThemeData) -> Self {
        let capacity = config.capacity.max(2);
        let defs = if config.series.is_empty() {
            vec![StreamSeriesConfig {
                name: "series 1".to_string(),
                color: None,
                area_fill: true,
                dashed: false,
            }]
        } else {
            config.series.clone()
        };
        let series = defs
            .into_iter()
            .map(|cfg| RingSeries {
                config: cfg,
                x: VecDeque::with_capacity(capacity),
                y: VecDeque::with_capacity(capacity),
            })
            .collect::<Vec<_>>();
        let next_x = vec![0.0; series.len()];
        Self {
            config,
            capacity,
            theme,
            series,
            next_x,
        }
    }

    pub fn set_theme(&mut self, theme: ThemeData) {
        self.theme = theme;
    }

    pub fn series_count(&self) -> usize {
        self.series.len()
    }

    pub fn len(&self, series_idx: usize) -> usize {
        self.series.get(series_idx).map(|s| s.y.len()).unwrap_or(0)
    }

    pub fn is_empty(&self) -> bool {
        self.series.iter().all(|s| s.y.is_empty())
    }

    pub fn push(&mut self, series_idx: usize, x: Option<f64>, y: f64) -> Result<(), ChartError> {
        let s = self
            .series
            .get_mut(series_idx)
            .ok_or_else(|| ChartError::InvalidInput(format!("invalid series index {series_idx}")))?;
        let xv = x.unwrap_or_else(|| {
            let cur = self.next_x[series_idx];
            self.next_x[series_idx] += 1.0;
            cur
        });
        if x.is_some() {
            self.next_x[series_idx] = xv + 1.0;
        }
        if s.x.len() >= self.capacity {
            s.x.pop_front();
            s.y.pop_front();
        }
        s.x.push_back(xv);
        s.y.push_back(y);
        Ok(())
    }

    pub fn push_batch(
        &mut self,
        series_idx: usize,
        xs: Option<&[f64]>,
        ys: &[f64],
    ) -> Result<(), ChartError> {
        for (i, &y) in ys.iter().enumerate() {
            let x = xs.and_then(|slice| slice.get(i).copied());
            self.push(series_idx, x, y)?;
        }
        Ok(())
    }

    pub fn clear(&mut self) {
        for s in &mut self.series {
            s.x.clear();
            s.y.clear();
        }
        for nx in &mut self.next_x {
            *nx = 0.0;
        }
    }

    pub fn to_spec(&self) -> ChartSpec {
        ChartSpec {
            kind: ChartKind::Line,
            width: self.config.width,
            height: self.config.height,
            title: self.config.title.clone(),
            subtitle: self.config.subtitle.clone(),
            x_label: self.config.x_label.clone(),
            y_label: self.config.y_label.clone(),
            show_grid: self.config.show_grid,
            show_legend: Some(self.series.len() > 1),
            card_frame: self.config.card_frame,
            y_min: self.config.y_min,
            y_max: self.config.y_max,
            decimation: DecimationMode::Auto,
            series: self
                .series
                .iter()
                .map(|s| SeriesSpec {
                    name: s.config.name.clone(),
                    x: s.x.iter().copied().collect(),
                    y: s.y.iter().copied().collect(),
                    color: s.config.color.clone(),
                    stroke_width: None,
                    dashed: s.config.dashed,
                    area_fill: s.config.area_fill,
                    show_points: false,
                    sizes: Vec::new(),
                    band_low: Vec::new(),
                    band_high: Vec::new(),
                })
                .collect(),
            ..ChartSpec::default()
        }
    }

    pub fn render_svg(&self) -> Result<String, ChartError> {
        let scene = build_scene(&self.to_spec(), &self.theme)?;
        Ok(render_svg(&scene))
    }

    pub fn render_rgba(&self, scale: f32) -> Result<RasterImage, ChartError> {
        let scene = build_scene(&self.to_spec(), &self.theme)?;
        render_rgba(&scene, scale)
    }

    pub fn render_png(&self, scale: f32) -> Result<Vec<u8>, ChartError> {
        let scene = build_scene(&self.to_spec(), &self.theme)?;
        render_png(&scene, scale)
    }

    pub fn render_pdf(&self) -> Result<Vec<u8>, ChartError> {
        let scene = build_scene(&self.to_spec(), &self.theme)?;
        Ok(render_pdf(&scene))
    }
}
