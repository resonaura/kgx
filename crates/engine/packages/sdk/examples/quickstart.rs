/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use kgx_sdk::{AxisScaleKind, FigureBuilder};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let chart = FigureBuilder::line()
        .title("Rust Mizu Loss Curve")
        .labels("Epoch", "Loss")
        .y_scale(AxisScaleKind::Log)
        .series("train", vec![1.0, 2.0, 3.0, 4.0], vec![1.9, 1.0, 0.52, 0.24])
        .series("val", vec![1.0, 2.0, 3.0, 4.0], vec![2.1, 1.2, 0.68, 0.36])
        .build();
    println!(
        "Rust kgx_sdk: SVG={} bytes, PNG={} bytes, PDF={} bytes",
        chart.to_svg()?.len(),
        chart.to_png(2.0)?.len(),
        chart.to_pdf()?.len(),
    );
    Ok(())
}
