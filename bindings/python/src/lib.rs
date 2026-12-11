/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use kgx_charts::{
    register_font_bytes, Chart, ChartError, StreamChart, StreamConfig, ThemeData,
};
use pyo3::exceptions::{PyRuntimeError, PyValueError};
use pyo3::prelude::*;
use pyo3::types::PyBytes;
use serde::Deserialize;

fn map_chart_err(err: ChartError) -> PyErr {
    match err {
        ChartError::UnknownTheme(m) | ChartError::InvalidInput(m) => PyValueError::new_err(m),
        ChartError::Render(m) => PyRuntimeError::new_err(m),
    }
}

fn resolve_theme(
    theme_name: Option<&str>,
    appearance: Option<&str>,
    theme_json: Option<&str>,
) -> PyResult<ThemeData> {
    if let Some(raw) = theme_json {
        return ThemeData::from_json(raw).map_err(map_chart_err);
    }
    let name = theme_name.unwrap_or("mizu");
    ThemeData::builtin(name, appearance)
        .cloned()
        .map_err(map_chart_err)
}

#[pyfunction]
fn list_themes_json() -> PyResult<String> {
    serde_json::to_string(&ThemeData::list_builtins())
        .map_err(|e| PyRuntimeError::new_err(format!("failed to serialize themes: {e}")))
}

#[pyfunction]
#[pyo3(signature = (name = "mizu", appearance = None))]
fn load_theme_json(name: &str, appearance: Option<&str>) -> PyResult<String> {
    let theme = ThemeData::builtin(name, appearance).map_err(map_chart_err)?;
    theme.to_json().map_err(map_chart_err)
}

#[pyfunction]
fn validate_theme_json(raw_json: &str) -> PyResult<String> {
    let theme = ThemeData::from_json(raw_json).map_err(map_chart_err)?;
    theme.to_json().map_err(map_chart_err)
}

#[pyfunction]
fn register_chart_font(bytes: &[u8]) -> PyResult<()> {
    if bytes.is_empty() {
        return Err(PyValueError::new_err("font bytes must not be empty"));
    }
    register_font_bytes(bytes.to_vec());
    Ok(())
}

#[pyclass(name = "NativeChart")]
struct PyChart {
    inner: Chart,
}

#[pymethods]
impl PyChart {
    #[new]
    #[pyo3(signature = (spec_json, theme_name = None, appearance = None, theme_json = None))]
    fn new(
        spec_json: &str,
        theme_name: Option<&str>,
        appearance: Option<&str>,
        theme_json: Option<&str>,
    ) -> PyResult<Self> {
        let theme = resolve_theme(theme_name, appearance, theme_json)?;
        let inner = Chart::from_json(spec_json, theme).map_err(map_chart_err)?;
        Ok(Self { inner })
    }

    fn to_svg(&self) -> PyResult<String> {
        self.inner.to_svg().map_err(map_chart_err)
    }

    #[pyo3(signature = (scale = 2.0))]
    fn to_png<'py>(&self, py: Python<'py>, scale: f32) -> PyResult<Bound<'py, PyBytes>> {
        let bytes = py
            .allow_threads(|| self.inner.to_png(scale))
            .map_err(map_chart_err)?;
        Ok(PyBytes::new(py, &bytes))
    }

    #[pyo3(signature = (scale = 2.0))]
    fn to_rgba<'py>(
        &self,
        py: Python<'py>,
        scale: f32,
    ) -> PyResult<(u32, u32, Bound<'py, PyBytes>)> {
        let img = py
            .allow_threads(|| self.inner.to_rgba(scale))
            .map_err(map_chart_err)?;
        Ok((img.width, img.height, PyBytes::new(py, &img.rgba)))
    }

    fn to_pdf<'py>(&self, py: Python<'py>) -> PyResult<Bound<'py, PyBytes>> {
        let bytes = py
            .allow_threads(|| self.inner.to_pdf())
            .map_err(map_chart_err)?;
        Ok(PyBytes::new(py, &bytes))
    }
}

#[pyclass(name = "NativeStream")]
struct PyStream {
    inner: StreamChart,
}

#[pymethods]
impl PyStream {
    #[new]
    #[pyo3(signature = (config_json = None, theme_name = None, appearance = None, theme_json = None))]
    fn new(
        config_json: Option<&str>,
        theme_name: Option<&str>,
        appearance: Option<&str>,
        theme_json: Option<&str>,
    ) -> PyResult<Self> {
        let config = match config_json {
            Some(raw) if !raw.trim().is_empty() => serde_json::from_str::<StreamConfig>(raw)
                .map_err(|e| PyValueError::new_err(format!("invalid stream config JSON: {e}")))?,
            _ => StreamConfig::default(),
        };
        let theme = resolve_theme(theme_name, appearance, theme_json)?;
        Ok(Self {
            inner: StreamChart::new(config, theme),
        })
    }

    #[pyo3(signature = (series_idx, ys, xs = None))]
    fn push(&mut self, series_idx: usize, ys: Vec<f64>, xs: Option<Vec<f64>>) -> PyResult<()> {
        self.inner
            .push_batch(series_idx, xs.as_deref(), &ys)
            .map_err(map_chart_err)
    }

    #[pyo3(signature = (series_idx = 0))]
    fn len(&self, series_idx: usize) -> usize {
        self.inner.len(series_idx)
    }

    fn clear(&mut self) {
        self.inner.clear();
    }

    fn to_svg(&self) -> PyResult<String> {
        self.inner.render_svg().map_err(map_chart_err)
    }

    #[pyo3(signature = (scale = 2.0))]
    fn to_png<'py>(&self, py: Python<'py>, scale: f32) -> PyResult<Bound<'py, PyBytes>> {
        let bytes = py
            .allow_threads(|| self.inner.render_png(scale))
            .map_err(map_chart_err)?;
        Ok(PyBytes::new(py, &bytes))
    }

    #[pyo3(signature = (scale = 2.0))]
    fn to_rgba<'py>(
        &self,
        py: Python<'py>,
        scale: f32,
    ) -> PyResult<(u32, u32, Bound<'py, PyBytes>)> {
        let img = py
            .allow_threads(|| self.inner.render_rgba(scale))
            .map_err(map_chart_err)?;
        Ok((img.width, img.height, PyBytes::new(py, &img.rgba)))
    }

    fn to_pdf<'py>(&self, py: Python<'py>) -> PyResult<Bound<'py, PyBytes>> {
        let bytes = py
            .allow_threads(|| self.inner.render_pdf())
            .map_err(map_chart_err)?;
        Ok(PyBytes::new(py, &bytes))
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PyWindowOptions {
    title: Option<String>,
    width: Option<f64>,
    height: Option<f64>,
    resizable: Option<bool>,
    transparent: Option<bool>,
    focus: Option<bool>,
    show: Option<bool>,
}

#[pyclass(name = "NativeWindow", unsendable)]
struct PyWindow {
    #[cfg(feature = "native-window")]
    renderer: kgx_native::EmbeddedKazumiGXRenderer,
    events: Arc<Mutex<VecDeque<String>>>,
}

#[pymethods]
impl PyWindow {
    #[new]
    #[pyo3(signature = (options_json = None, headless = false))]
    fn new(options_json: Option<&str>, headless: bool) -> PyResult<Self> {
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (options_json, headless);
            Err(PyRuntimeError::new_err(
                "kgx._native was built without the 'native-window' feature",
            ))
        }
        #[cfg(feature = "native-window")]
        {
            let opts = match options_json {
                Some(raw) if !raw.trim().is_empty() => {
                    let parsed: PyWindowOptions = serde_json::from_str(raw).map_err(|e| {
                        PyValueError::new_err(format!("invalid window options JSON: {e}"))
                    })?;
                    Some(kgx_native::WindowOptions {
                        title: parsed.title,
                        app_name: None,
                        width: parsed.width,
                        height: parsed.height,
                        min_width: None,
                        min_height: None,
                        resizable: parsed.resizable,
                        maximized: None,
                        fullscreen: None,
                        transparent: parsed.transparent,
                        titlebar_transparent: None,
                        window_background: None,
                        traffic_light_x: None,
                        traffic_light_y: None,
                        focus: parsed.focus,
                        show: parsed.show,
                        app_id: None,
                        layer_shell: None,
                        terminal: None,
                    })
                }
                _ => None,
            };

            let events = Arc::new(Mutex::new(VecDeque::new()));
            let events_ref = events.clone();
            let cb: kgx_native::EventCallback = Arc::new(move |payload| {
                if let Ok(json) = serde_json::to_string(&payload) {
                    if let Ok(mut queue) = events_ref.lock() {
                        if queue.len() < 4096 {
                            queue.push_back(json);
                        }
                    }
                }
            });

            let renderer = if headless {
                kgx_native::EmbeddedKazumiGXRenderer::new_headless(Some(cb))
            } else {
                kgx_native::EmbeddedKazumiGXRenderer::new(Some(cb))
            };
            renderer.init(opts).map_err(PyRuntimeError::new_err)?;
            Ok(Self { renderer, events })
        }
    }

    fn apply_batch(&self, batch_json: &str) -> PyResult<()> {
        #[cfg(feature = "native-window")]
        {
            self.renderer
                .apply_batch(batch_json)
                .map(|_| ())
                .map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = batch_json;
            Err(PyRuntimeError::new_err("native-window disabled"))
        }
    }

    fn set_image_rgba(
        &self,
        element_id: u64,
        width: u32,
        height: u32,
        rgba: &[u8],
    ) -> PyResult<()> {
        #[cfg(feature = "native-window")]
        {
            self.renderer
                .set_image_pixels(
                    element_id as f64,
                    f64::from(width),
                    f64::from(height),
                    rgba,
                    Some("rgba"),
                )
                .map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (element_id, width, height, rgba);
            Err(PyRuntimeError::new_err("native-window disabled"))
        }
    }

    fn set_image_encoded(&self, element_id: u64, bytes: &[u8]) -> PyResult<()> {
        #[cfg(feature = "native-window")]
        {
            self.renderer
                .set_image(element_id as f64, bytes.to_vec())
                .map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (element_id, bytes);
            Err(PyRuntimeError::new_err("native-window disabled"))
        }
    }

    fn register_font(&self, bytes: &[u8]) -> PyResult<()> {
        #[cfg(feature = "native-window")]
        {
            self.renderer
                .register_font(bytes.to_vec())
                .map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = bytes;
            Err(PyRuntimeError::new_err("native-window disabled"))
        }
    }

    fn list_fonts(&self) -> PyResult<Vec<String>> {
        #[cfg(feature = "native-window")]
        {
            self.renderer.list_fonts().map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            Ok(Vec::new())
        }
    }

    fn get_text(&self) -> Vec<String> {
        #[cfg(feature = "native-window")]
        {
            self.renderer.get_all_text()
        }
        #[cfg(not(feature = "native-window"))]
        {
            Vec::new()
        }
    }

    fn size(&self) -> PyResult<(f64, f64)> {
        #[cfg(feature = "native-window")]
        {
            let s = self
                .renderer
                .get_window_size(None)
                .map_err(PyRuntimeError::new_err)?;
            Ok((s.width, s.height))
        }
        #[cfg(not(feature = "native-window"))]
        {
            Ok((0.0, 0.0))
        }
    }

    fn set_title(&self, title: &str) -> PyResult<()> {
        #[cfg(feature = "native-window")]
        {
            self.renderer
                .set_window_title(title.to_string())
                .map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = title;
            Ok(())
        }
    }

    fn tick(&self) -> PyResult<bool> {
        #[cfg(feature = "native-window")]
        {
            self.renderer.tick().map_err(PyRuntimeError::new_err)
        }
        #[cfg(not(feature = "native-window"))]
        {
            Ok(false)
        }
    }

    fn poll_events_json(&self) -> Vec<String> {
        let mut queue = self.events.lock().unwrap();
        queue.drain(..).collect()
    }

    fn stop_headless(&self) {
        #[cfg(feature = "native-window")]
        self.renderer.stop_headless();
    }
}

#[pymodule]
fn _native(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(list_themes_json, m)?)?;
    m.add_function(wrap_pyfunction!(load_theme_json, m)?)?;
    m.add_function(wrap_pyfunction!(validate_theme_json, m)?)?;
    m.add_function(wrap_pyfunction!(register_chart_font, m)?)?;
    m.add_class::<PyChart>()?;
    m.add_class::<PyStream>()?;
    m.add_class::<PyWindow>()?;
    Ok(())
}
