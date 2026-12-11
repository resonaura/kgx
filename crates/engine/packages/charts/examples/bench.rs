/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Head-to-head benchmark harness for ADR 0005 (`kgx_charts` Rust vs `@kgx/charts` TS).

use std::hint::black_box;
use std::time::Instant;

use kgx_charts::{
    build_scene, lttb_range, render_svg, smart_extrema_range, ChartKind, ChartSpec, DecimationMode,
    Point, SeriesSpec, ThemeData,
};

fn median_ms(samples: &mut [f64]) -> f64 {
    samples.sort_by(f64::total_cmp);
    samples[samples.len() / 2]
}

fn bench<F: FnMut()>(warmup: usize, iters: usize, mut f: F) -> f64 {
    for _ in 0..warmup {
        f();
    }
    let mut times = Vec::with_capacity(iters);
    for _ in 0..iters {
        let t0 = Instant::now();
        f();
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    median_ms(&mut times)
}

fn main() {
    let n = 100_000usize;
    let budget = 500usize;
    let points: Vec<Point> = (0..n)
        .map(|i| {
            let x = i as f64;
            let y = (x * 0.003).sin() * 40.0 + (x * 0.041).cos() * 7.5 + (i % 97) as f64 * 0.05;
            Point::new(x, y)
        })
        .collect();

    let lttb_ms = bench(3, 15, || {
        let out = lttb_range(black_box(&points), 0, n, budget);
        black_box(out.len());
    });

    let smart_ms = bench(3, 15, || {
        let out = smart_extrema_range(black_box(&points), 0, n, budget);
        black_box(out.len());
    });

    let xs: Vec<f64> = (0..n).map(|i| i as f64).collect();
    let ys1: Vec<f64> = points.iter().map(|p| p.y).collect();
    let ys2: Vec<f64> = points.iter().map(|p| p.y * 0.8 + 5.0).collect();
    let ys3: Vec<f64> = points.iter().map(|p| -p.y * 0.6 + 12.0).collect();

    let spec = ChartSpec {
        kind: ChartKind::Line,
        width: 800.0,
        height: 420.0,
        title: Some("Benchmark 3x100k".into()),
        decimation: DecimationMode::Smart,
        max_points: Some(budget),
        series: vec![
            SeriesSpec {
                name: "s1".into(),
                x: xs.clone(),
                y: ys1,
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
                name: "s2".into(),
                x: xs.clone(),
                y: ys2,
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
                name: "s3".into(),
                x: xs,
                y: ys3,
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
    };
    let theme = ThemeData::mizu_dark();

    let scene_svg_ms = bench(2, 10, || {
        let scene = build_scene(black_box(&spec), theme).unwrap();
        let svg = render_svg(&scene);
        black_box(svg.len());
    });

    println!(
        "{{\"lttb_100k_ms\":{lttb_ms:.3},\"smart_100k_ms\":{smart_ms:.3},\"scene_svg_3x100k_ms\":{scene_svg_ms:.3}}}"
    );
}
