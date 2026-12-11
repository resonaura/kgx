/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::os::raw::c_char;
use std::ptr;

use kgx_charts::{register_font_bytes, Chart, StreamChart, StreamConfig, ThemeData};

use crate::error::{
    c_str_opt, c_str_req, catch_bytes, catch_ptr, catch_rgba, catch_status, into_c_string,
    set_last_error, status_from_chart_error, KgxBytes, KgxRgba, KgxStatus, KGX_ERR_INVALID_ARG,
    KGX_OK,
};
use crate::theme::KgxTheme;

pub struct KgxChart {
    chart: Chart,
}

pub struct KgxStream {
    stream: StreamChart,
}

fn theme_or_default(theme: *const KgxTheme) -> ThemeData {
    match unsafe { theme.as_ref() } {
        Some(t) => t.data.clone(),
        None => ThemeData::mizu_dark().clone(),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_charts_register_font(bytes: *const u8, len: usize) -> KgxStatus {
    catch_status(|| {
        if bytes.is_null() || len == 0 {
            set_last_error("font buffer must be non-null and non-empty");
            return KGX_ERR_INVALID_ARG;
        }
        let slice = unsafe { std::slice::from_raw_parts(bytes, len) };
        register_font_bytes(slice.to_vec());
        KGX_OK
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_from_json(
    spec_json: *const c_char,
    theme: *const KgxTheme,
) -> *mut KgxChart {
    catch_ptr(|| {
        let raw = match unsafe { c_str_req(spec_json, "spec_json") } {
            Ok(s) => s,
            Err(e) => {
                set_last_error(e);
                return ptr::null_mut();
            }
        };
        let theme_data = theme_or_default(theme);
        match Chart::from_json(raw, theme_data) {
            Ok(chart) => Box::into_raw(Box::new(KgxChart { chart })),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_render_svg(chart: *const KgxChart) -> *mut c_char {
    catch_ptr(|| {
        let Some(chart) = (unsafe { chart.as_ref() }) else {
            set_last_error("chart handle is null");
            return ptr::null_mut();
        };
        match chart.chart.to_svg() {
            Ok(svg) => into_c_string(svg),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_render_png(chart: *const KgxChart, scale: f32) -> KgxBytes {
    catch_bytes(|| {
        let Some(chart) = (unsafe { chart.as_ref() }) else {
            set_last_error("chart handle is null");
            return KgxBytes::empty();
        };
        match chart.chart.to_png(scale) {
            Ok(png) => KgxBytes::from_vec(png),
            Err(err) => {
                status_from_chart_error(err);
                KgxBytes::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_render_rgba(chart: *const KgxChart, scale: f32) -> KgxRgba {
    catch_rgba(|| {
        let Some(chart) = (unsafe { chart.as_ref() }) else {
            set_last_error("chart handle is null");
            return KgxRgba::empty();
        };
        match chart.chart.to_rgba(scale) {
            Ok(img) => KgxRgba::from_parts(img.width, img.height, img.rgba),
            Err(err) => {
                status_from_chart_error(err);
                KgxRgba::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_render_pdf(chart: *const KgxChart) -> KgxBytes {
    catch_bytes(|| {
        let Some(chart) = (unsafe { chart.as_ref() }) else {
            set_last_error("chart handle is null");
            return KgxBytes::empty();
        };
        match chart.chart.to_pdf() {
            Ok(pdf) => KgxBytes::from_vec(pdf),
            Err(err) => {
                status_from_chart_error(err);
                KgxBytes::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_chart_free(chart: *mut KgxChart) {
    if !chart.is_null() {
        let _ = unsafe { Box::from_raw(chart) };
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_new(
    config_json: *const c_char,
    theme: *const KgxTheme,
) -> *mut KgxStream {
    catch_ptr(|| {
        let config = match unsafe { c_str_opt(config_json) } {
            Ok(Some(raw)) if !raw.trim().is_empty() => match serde_json::from_str::<StreamConfig>(raw)
            {
                Ok(cfg) => cfg,
                Err(e) => {
                    set_last_error(format!("invalid stream config JSON: {e}"));
                    return ptr::null_mut();
                }
            },
            Ok(_) => StreamConfig::default(),
            Err(e) => {
                set_last_error(e);
                return ptr::null_mut();
            }
        };
        let stream = StreamChart::new(config, theme_or_default(theme));
        Box::into_raw(Box::new(KgxStream { stream }))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_push(
    stream: *mut KgxStream,
    series_idx: usize,
    xs: *const f64,
    ys: *const f64,
    len: usize,
) -> KgxStatus {
    catch_status(|| {
        let Some(stream) = (unsafe { stream.as_mut() }) else {
            set_last_error("stream handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        if len == 0 {
            return KGX_OK;
        }
        if ys.is_null() {
            set_last_error("ys pointer must not be null when len > 0");
            return KGX_ERR_INVALID_ARG;
        }
        let y_slice = unsafe { std::slice::from_raw_parts(ys, len) };
        let x_slice = if xs.is_null() {
            None
        } else {
            Some(unsafe { std::slice::from_raw_parts(xs, len) })
        };
        match stream.stream.push_batch(series_idx, x_slice, y_slice) {
            Ok(()) => KGX_OK,
            Err(err) => status_from_chart_error(err),
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_len(stream: *const KgxStream, series_idx: usize) -> usize {
    match unsafe { stream.as_ref() } {
        Some(s) => s.stream.len(series_idx),
        None => 0,
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_clear(stream: *mut KgxStream) -> KgxStatus {
    catch_status(|| {
        let Some(stream) = (unsafe { stream.as_mut() }) else {
            set_last_error("stream handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        stream.stream.clear();
        KGX_OK
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_render_svg(stream: *const KgxStream) -> *mut c_char {
    catch_ptr(|| {
        let Some(stream) = (unsafe { stream.as_ref() }) else {
            set_last_error("stream handle is null");
            return ptr::null_mut();
        };
        match stream.stream.render_svg() {
            Ok(svg) => into_c_string(svg),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_render_png(stream: *const KgxStream, scale: f32) -> KgxBytes {
    catch_bytes(|| {
        let Some(stream) = (unsafe { stream.as_ref() }) else {
            set_last_error("stream handle is null");
            return KgxBytes::empty();
        };
        match stream.stream.render_png(scale) {
            Ok(png) => KgxBytes::from_vec(png),
            Err(err) => {
                status_from_chart_error(err);
                KgxBytes::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_render_rgba(stream: *const KgxStream, scale: f32) -> KgxRgba {
    catch_rgba(|| {
        let Some(stream) = (unsafe { stream.as_ref() }) else {
            set_last_error("stream handle is null");
            return KgxRgba::empty();
        };
        match stream.stream.render_rgba(scale) {
            Ok(img) => KgxRgba::from_parts(img.width, img.height, img.rgba),
            Err(err) => {
                status_from_chart_error(err);
                KgxRgba::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_render_pdf(stream: *const KgxStream) -> KgxBytes {
    catch_bytes(|| {
        let Some(stream) = (unsafe { stream.as_ref() }) else {
            set_last_error("stream handle is null");
            return KgxBytes::empty();
        };
        match stream.stream.render_pdf() {
            Ok(pdf) => KgxBytes::from_vec(pdf),
            Err(err) => {
                status_from_chart_error(err);
                KgxBytes::empty()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_stream_free(stream: *mut KgxStream) {
    if !stream.is_null() {
        let _ = unsafe { Box::from_raw(stream) };
    }
}
