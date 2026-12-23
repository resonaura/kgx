/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use kgx_charts::{
    compute_box_plot_stats, compute_histogram_bins, decimate_runs, linear_regression, lttb_range,
    minmax_range, rolling_mean, smart_extrema_range, AxisScaleKind, BarMode, BoxGroupSpec, Chart,
    ChartKind, ChartSpec, DecimationMode, HeatmapSpec, Point, SeriesSpec, StreamChart,
    StreamConfig, StreamSeriesConfig, ThemeData,
};

#[test]
fn embedded_theme_catalog_loads_all_families_and_mizu_default() {
    let list = ThemeData::list_builtins();
    assert_eq!(list.len(), 32);

    let mizu_dark = ThemeData::mizu_dark();
    assert_eq!(mizu_dark.id, "mizu");
    assert_eq!(mizu_dark.appearance, "dark");
    assert_eq!(mizu_dark.colors["background"].hex, "#000000");
    assert!(!mizu_dark.chart_series.is_empty());

    let mizu_light = ThemeData::builtin("mizu", Some("light")).unwrap();
    assert_eq!(mizu_light.appearance, "light");
    assert_ne!(
        mizu_dark.colors["background"].hex,
        mizu_light.colors["background"].hex
    );

    for name in [
        "mizu",
        "mizu:ocean",
        "base",
        "aero",
        "aero-vista",
        "aero-seven",
        "aero-dark",
        "classic-95",
        "classic-2000",
        "luna-blue",
        "luna-olive",
        "metro",
        "silk",
        "rivet",
        "meadow",
        "frutiger-aero",
        "mosaic",
    ] {
        let loaded = ThemeData::builtin(name, None).unwrap();
        assert_eq!(loaded.schema_version, 1);
        for mode in ["light", "dark"] {
            assert_eq!(ThemeData::builtin(name, Some(mode)).unwrap().appearance, mode);
        }
    }

    let roundtrip = ThemeData::from_json(&mizu_dark.to_json().unwrap()).unwrap();
    assert_eq!(roundtrip.id, mizu_dark.id);
    assert_eq!(roundtrip.colors["card"], mizu_dark.colors["card"]);
}

#[test]
fn decimation_preserves_endpoints_and_global_extrema() {
    let mut pts: Vec<Point> = (0..10_000)
        .map(|i| Point::new(i as f64, (i as f64 * 0.01).sin()))
        .collect();
    pts[3_333].y = 42.0; // sharp spike
    pts[7_777].y = -37.0; // sharp trough

    let lttb = lttb_range(&pts, 0, pts.len(), 200);
    assert_eq!(lttb.len(), 200);
    assert_eq!(lttb.first().unwrap().original_index, 0);
    assert_eq!(lttb.last().unwrap().original_index, 9_999);

    let mm = minmax_range(&pts, 0, pts.len(), 200);
    assert!(mm.iter().any(|p| p.original_index == 3_333));
    assert!(mm.iter().any(|p| p.original_index == 7_777));

    let smart = smart_extrema_range(&pts, 0, pts.len(), 200);
    assert!(smart.len() <= 202);
    assert!(smart.iter().any(|p| p.original_index == 3_333));
    assert!(smart.iter().any(|p| p.original_index == 7_777));

    // Gap splitting across NaN values
    let gapped = vec![
        Point::new(0.0, 1.0),
        Point::new(1.0, 2.0),
        Point::new(2.0, f64::NAN),
        Point::new(3.0, 4.0),
        Point::new(4.0, 5.0),
    ];
    let runs = decimate_runs(&gapped, 100, DecimationMode::Auto);
    assert_eq!(runs.len(), 2);
    assert_eq!(runs[0].len(), 2);
    assert_eq!(runs[1].len(), 2);
}

#[test]
fn stats_histogram_boxplot_regression_and_rolling() {
    let data = vec![1.0, 2.0, 2.5, 3.0, 3.2, 3.5, 4.0, 4.5, 5.0, 19.0];
    let bins = compute_histogram_bins(&data, Some(5));
    assert_eq!(bins.len(), 5);
    assert_eq!(bins.iter().map(|b| b.count).sum::<usize>(), data.len());

    let bp = compute_box_plot_stats(&data).unwrap();
    assert!(bp.q1 <= bp.median && bp.median <= bp.q3);
    assert!(bp.outliers.contains(&19.0));

    let line_pts: Vec<Point> = (0..20)
        .map(|i| Point::new(i as f64, 2.5 * i as f64 + 1.0))
        .collect();
    let reg = linear_regression(&line_pts).unwrap();
    assert!((reg.slope - 2.5).abs() < 1e-6);
    assert!((reg.intercept - 1.0).abs() < 1e-6);
    assert!((reg.r2 - 1.0).abs() < 1e-6);

    let rolled = rolling_mean(&[1.0, 2.0, 3.0, 4.0], 2);
    assert!((rolled[0] - 1.0).abs() < 1e-9);
    assert!((rolled[1] - 1.5).abs() < 1e-9);
    assert!((rolled[2] - 2.5).abs() < 1e-9);
    assert!((rolled[3] - 3.5).abs() < 1e-9);
}

fn assert_valid_outputs(chart: &Chart, expected_w: u32, expected_h: u32) {
    let svg = chart.to_svg().unwrap();
    assert!(svg.starts_with("<svg "), "svg should start with <svg");
    assert!(svg.contains("</svg>"));

    let png_bytes = chart.to_png(1.0).unwrap();
    assert_eq!(&png_bytes[0..8], b"\x89PNG\r\n\x1a\n");
    let decoder = png::Decoder::new(&png_bytes[..]);
    let mut reader = decoder.read_info().unwrap();
    assert_eq!(reader.info().width, expected_w);
    assert_eq!(reader.info().height, expected_h);
    let mut buf = vec![0u8; reader.output_buffer_size()];
    reader.next_frame(&mut buf).unwrap();
    assert!(buf.iter().any(|&b| b != 0), "rendered PNG should not be all zeros");

    let pdf_bytes = chart.to_pdf().unwrap();
    let pdf_str = String::from_utf8_lossy(&pdf_bytes);
    assert!(pdf_str.starts_with("%PDF-1.4\n"));
    assert!(pdf_str.contains("\nxref\n"));
    assert!(pdf_str.ends_with("%%EOF\n"));
}

#[test]
fn renders_all_chart_kinds_to_svg_png_and_pdf() {
    let theme = ThemeData::mizu_dark().clone();

    // 1. Multi-series line with confidence band & log y-axis
    let line = Chart::new(
        ChartSpec {
            kind: ChartKind::Line,
            width: 480.0,
            height: 280.0,
            title: Some("Training Loss".into()),
            subtitle: Some("Mizu Dark".into()),
            x_label: Some("Epoch".into()),
            y_label: Some("Loss".into()),
            y_scale: AxisScaleKind::Log,
            series: vec![
                SeriesSpec {
                    name: "train".into(),
                    x: vec![1.0, 2.0, 3.0, 4.0, 5.0],
                    y: vec![2.4, 1.3, 0.72, 0.41, 0.25],
                    color: None,
                    stroke_width: None,
                    dashed: false,
                    area_fill: true,
                    show_points: true,
                    sizes: vec![],
                    band_low: vec![2.1, 1.1, 0.62, 0.35, 0.20],
                    band_high: vec![2.7, 1.5, 0.85, 0.48, 0.31],
                },
                SeriesSpec {
                    name: "val".into(),
                    x: vec![1.0, 2.0, 3.0, 4.0, 5.0],
                    y: vec![2.6, 1.5, 0.88, 0.55, 0.38],
                    color: None,
                    stroke_width: None,
                    dashed: true,
                    area_fill: false,
                    show_points: false,
                    sizes: vec![],
                    band_low: vec![],
                    band_high: vec![],
                },
            ],
            ..ChartSpec::default()
        },
        theme.clone(),
    );
    assert_valid_outputs(&line, 480, 280);

    // 2. Grouped & stacked & horizontal bar
    for (bar_mode, horizontal) in [
        (BarMode::Grouped, false),
        (BarMode::Stacked, false),
        (BarMode::Grouped, true),
    ] {
        let bar = Chart::new(
            ChartSpec {
                kind: ChartKind::Bar,
                width: 420.0,
                height: 260.0,
                title: Some("Throughput".into()),
                categories: vec!["A".into(), "B".into(), "C".into()],
                bar_mode,
                horizontal,
                series: vec![
                    SeriesSpec {
                        name: "v1".into(),
                        x: vec![],
                        y: vec![12.0, 28.0, 19.0],
                        color: None,
                        stroke_width: None,
                        dashed: false,
                        area_fill: false,
                        show_points: false,
                        sizes: vec![],
                        band_low: vec![],
                        band_high: vec![],
                    },
                    SeriesSpec {
                        name: "v2".into(),
                        x: vec![],
                        y: vec![18.0, 34.0, 24.0],
                        color: None,
                        stroke_width: None,
                        dashed: false,
                        area_fill: false,
                        show_points: false,
                        sizes: vec![],
                        band_low: vec![],
                        band_high: vec![],
                    },
                ],
                ..ChartSpec::default()
            },
            theme.clone(),
        );
        assert_valid_outputs(&bar, 420, 260);
    }

    // 3. Scatter with trendline
    let scatter = Chart::new(
        ChartSpec {
            kind: ChartKind::Scatter,
            width: 400.0,
            height: 260.0,
            title: Some("Latency vs Batch".into()),
            trendline: true,
            series: vec![SeriesSpec {
                name: "runs".into(),
                x: vec![1.0, 2.0, 4.0, 8.0, 16.0],
                y: vec![3.1, 4.4, 7.2, 12.1, 21.8],
                color: None,
                stroke_width: None,
                dashed: false,
                area_fill: false,
                show_points: true,
                sizes: vec![3.0, 4.0, 5.0, 6.0, 7.0],
                band_low: vec![],
                band_high: vec![],
            }],
            ..ChartSpec::default()
        },
        ThemeData::mizu_light().clone(),
    );
    assert_valid_outputs(&scatter, 400, 260);

    // 4. Histogram
    let hist = Chart::new(
        ChartSpec {
            kind: ChartKind::Histogram,
            width: 400.0,
            height: 240.0,
            title: Some("Residuals".into()),
            values: (0..200).map(|i| ((i as f64) * 0.13).sin() * 2.0).collect(),
            bins: Some(12),
            ..ChartSpec::default()
        },
        theme.clone(),
    );
    assert_valid_outputs(&hist, 400, 240);

    // 5. BoxPlot
    let boxplot = Chart::new(
        ChartSpec {
            kind: ChartKind::BoxPlot,
            width: 400.0,
            height: 240.0,
            title: Some("Model Accuracy".into()),
            groups: vec![
                BoxGroupSpec {
                    label: "CNN".into(),
                    values: vec![0.81, 0.84, 0.85, 0.86, 0.87, 0.90, 0.72],
                    color: None,
                },
                BoxGroupSpec {
                    label: "ViT".into(),
                    values: vec![0.88, 0.89, 0.90, 0.91, 0.92, 0.93],
                    color: None,
                },
            ],
            ..ChartSpec::default()
        },
        theme.clone(),
    );
    assert_valid_outputs(&boxplot, 400, 240);

    // 6. Heatmap (confusion matrix)
    let heatmap = Chart::new(
        ChartSpec {
            kind: ChartKind::Heatmap,
            width: 360.0,
            height: 280.0,
            title: Some("Confusion Matrix".into()),
            heatmap: Some(HeatmapSpec {
                rows: vec!["Cat".into(), "Dog".into()],
                cols: vec!["Cat".into(), "Dog".into()],
                values: vec![vec![45.0, 3.0], vec![2.0, 50.0]],
                show_values: true,
            }),
            ..ChartSpec::default()
        },
        theme.clone(),
    );
    assert_valid_outputs(&heatmap, 360, 280);

    // 7. Sparkline
    let spark = Chart::new(
        ChartSpec {
            kind: ChartKind::Sparkline,
            width: 180.0,
            height: 60.0,
            series: vec![SeriesSpec {
                name: "gpu".into(),
                x: vec![],
                y: vec![42.0, 55.0, 61.0, 58.0, 74.0, 81.0],
                color: None,
                stroke_width: None,
                dashed: false,
                area_fill: true,
                show_points: false,
                sizes: vec![],
                band_low: vec![],
                band_high: vec![],
            }],
            ..ChartSpec::default()
        },
        theme,
    );
    assert_valid_outputs(&spark, 180, 60);
}

#[test]
fn stream_chart_ring_buffer_caps_at_capacity_and_renders() {
    let mut stream = StreamChart::new(
        StreamConfig {
            capacity: 32,
            width: 360.0,
            height: 200.0,
            title: Some("Live Loss".into()),
            series: vec![
                StreamSeriesConfig {
                    name: "train".into(),
                    color: None,
                    area_fill: true,
                    dashed: false,
                },
                StreamSeriesConfig {
                    name: "val".into(),
                    color: None,
                    area_fill: false,
                    dashed: true,
                },
            ],
            ..StreamConfig::default()
        },
        ThemeData::mizu_dark().clone(),
    );

    for step in 0..80 {
        stream
            .push(0, Some(step as f64), (-0.05 * step as f64).exp())
            .unwrap();
        stream
            .push(1, Some(step as f64), (-0.04 * step as f64).exp() + 0.05)
            .unwrap();
    }
    assert_eq!(stream.len(0), 32);
    assert_eq!(stream.len(1), 32);

    let svg = stream.render_svg().unwrap();
    assert!(svg.contains("Live Loss"));
    let rgba = stream.render_rgba(1.0).unwrap();
    assert_eq!(rgba.width, 360);
    assert_eq!(rgba.height, 200);
    assert_eq!(rgba.rgba.len(), 360 * 200 * 4);
}
