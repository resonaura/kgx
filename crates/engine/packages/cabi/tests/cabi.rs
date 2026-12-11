/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::ffi::{CStr, CString};
use std::ptr;

use kgx_c::chart::{
    kgx_chart_free, kgx_chart_from_json, kgx_chart_render_pdf, kgx_chart_render_png,
    kgx_chart_render_rgba, kgx_chart_render_svg, kgx_stream_clear, kgx_stream_free,
    kgx_stream_len, kgx_stream_new, kgx_stream_push, kgx_stream_render_svg,
};
use kgx_c::error::{kgx_bytes_free, kgx_last_error, kgx_rgba_free, kgx_string_free, KGX_OK};
use kgx_c::kgx_abi_version;
use kgx_c::theme::{
    kgx_theme_color_rgba, kgx_theme_free, kgx_theme_from_json, kgx_theme_list_json, kgx_theme_load,
    kgx_theme_to_json,
};
use kgx_c::window::{
    kgx_window_apply_batch, kgx_window_free, kgx_window_get_size, kgx_window_get_text_json,
    kgx_window_list_fonts_json, kgx_window_new, kgx_window_set_image_rgba,
    kgx_window_stop_headless, kgx_window_tick,
};

#[test]
fn cabi_themes_charts_streams_and_headless_window() {
    assert_eq!(kgx_abi_version(), 1);

    unsafe {
        // Themes
        let list_ptr = kgx_theme_list_json();
        assert!(!list_ptr.is_null());
        let list_str = CStr::from_ptr(list_ptr).to_str().unwrap().to_string();
        kgx_string_free(list_ptr);
        assert!(list_str.contains("mizu-dark"));

        let name = CString::new("mizu").unwrap();
        let app = CString::new("dark").unwrap();
        let theme = kgx_theme_load(name.as_ptr(), app.as_ptr());
        assert!(!theme.is_null());

        let token = CString::new("background").unwrap();
        let (mut r, mut g, mut b, mut a) = (99u8, 99u8, 99u8, 0.0f64);
        assert_eq!(
            kgx_theme_color_rgba(theme, token.as_ptr(), &mut r, &mut g, &mut b, &mut a),
            KGX_OK
        );
        assert_eq!((r, g, b), (0, 0, 0));
        assert!((a - 1.0).abs() < 1e-6);

        let json_ptr = kgx_theme_to_json(theme);
        let roundtrip = kgx_theme_from_json(json_ptr);
        assert!(!roundtrip.is_null());
        kgx_string_free(json_ptr);
        kgx_theme_free(roundtrip);

        // Static chart SVG/PNG/RGBA/PDF
        let spec = CString::new(
            r#"{"kind":"line","width":360,"height":220,"title":"Loss","series":[{"name":"train","y":[1.4,0.9,0.5,0.3]}]}"#,
        )
        .unwrap();
        let chart = kgx_chart_from_json(spec.as_ptr(), theme);
        assert!(!chart.is_null());

        let svg_ptr = kgx_chart_render_svg(chart);
        assert!(!svg_ptr.is_null());
        let svg = CStr::from_ptr(svg_ptr).to_str().unwrap();
        assert!(svg.contains("<svg ") && svg.contains("Loss"));
        kgx_string_free(svg_ptr);

        let png = kgx_chart_render_png(chart, 1.0);
        assert!(!png.data.is_null() && png.len > 64);
        let png_slice = std::slice::from_raw_parts(png.data, png.len);
        assert_eq!(&png_slice[0..8], b"\x89PNG\r\n\x1a\n");
        kgx_bytes_free(png);

        let rgba = kgx_chart_render_rgba(chart, 1.0);
        assert_eq!((rgba.width, rgba.height), (360, 220));
        assert_eq!(rgba.len, 360 * 220 * 4);

        let pdf = kgx_chart_render_pdf(chart);
        let pdf_slice = std::slice::from_raw_parts(pdf.data, pdf.len);
        assert!(pdf_slice.starts_with(b"%PDF-1.4\n"));
        kgx_bytes_free(pdf);

        // Streaming chart
        let cfg = CString::new(r#"{"capacity":16,"title":"Stream"}"#).unwrap();
        let stream = kgx_stream_new(cfg.as_ptr(), theme);
        assert!(!stream.is_null());
        let ys = [1.0, 2.0, 3.0, 4.0];
        assert_eq!(
            kgx_stream_push(stream, 0, ptr::null(), ys.as_ptr(), ys.len()),
            KGX_OK
        );
        assert_eq!(kgx_stream_len(stream, 0), 4);
        let s_svg = kgx_stream_render_svg(stream);
        assert!(!s_svg.is_null());
        kgx_string_free(s_svg);
        assert_eq!(kgx_stream_clear(stream), KGX_OK);
        assert_eq!(kgx_stream_len(stream, 0), 0);
        kgx_stream_free(stream);

        // Headless window + retained batch + GPU texture upload + text inspection
        let win_opts = CString::new(r#"{"title":"C ABI Test","width":640,"height":400}"#).unwrap();
        let win = kgx_window_new(win_opts.as_ptr(), true);
        assert!(!win.is_null(), "last_error: {:?}", CStr::from_ptr(kgx_last_error()));

        let (mut w, mut h) = (0.0, 0.0);
        assert_eq!(kgx_window_get_size(win, &mut w, &mut h), KGX_OK);
        assert_eq!((w, h), (640.0, 400.0));

        let batch = CString::new(
            r#"[["createElement",1,"div"],["createElement",2,"text"],["setText",2,"Hello C ABI"],["createElement",3,"img"],["appendChild",1,2],["appendChild",1,3],["setRoot",1]]"#,
        )
        .unwrap();
        assert_eq!(kgx_window_apply_batch(win, batch.as_ptr()), KGX_OK);
        assert_eq!(
            kgx_window_set_image_rgba(win, 3, rgba.width, rgba.height, rgba.data, rgba.len),
            KGX_OK
        );
        kgx_rgba_free(rgba);

        let text_ptr = kgx_window_get_text_json(win);
        let texts = CStr::from_ptr(text_ptr).to_str().unwrap();
        assert!(texts.contains("Hello C ABI"));
        kgx_string_free(text_ptr);

        let fonts_ptr = kgx_window_list_fonts_json(win);
        assert!(!fonts_ptr.is_null());
        kgx_string_free(fonts_ptr);

        assert_eq!(kgx_window_tick(win), 1);
        kgx_window_stop_headless(win);
        assert_eq!(kgx_window_tick(win), 0);

        kgx_window_free(win);
        kgx_chart_free(chart);
        kgx_theme_free(theme);
    }
}
