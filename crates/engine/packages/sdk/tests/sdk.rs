/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use kgx_sdk::{
    card, chart_view, heading, save_chart, text, vstack, FigureBuilder, ThemeData, Window,
    WindowConfig,
};

#[test]
fn sdk_builds_charts_saves_files_and_mounts_headless_window() {
    let theme = ThemeData::mizu_dark().clone();
    let chart = FigureBuilder::line()
        .title("SDK Test")
        .size(400.0, 240.0)
        .series("train", vec![1.0, 2.0, 3.0], vec![1.0, 0.5, 0.2])
        .build();

    let dir = std::env::temp_dir().join(format!("kgx-sdk-test-{}", std::process::id()));
    save_chart(&chart, dir.join("out.svg"), 1.0).unwrap();
    save_chart(&chart, dir.join("out.png"), 1.0).unwrap();
    save_chart(&chart, dir.join("out.pdf"), 1.0).unwrap();
    assert!(std::fs::read_to_string(dir.join("out.svg"))
        .unwrap()
        .contains("SDK Test"));
    assert!(std::fs::read(dir.join("out.png"))
        .unwrap()
        .starts_with(b"\x89PNG\r\n\x1a\n"));
    assert!(std::fs::read(dir.join("out.pdf"))
        .unwrap()
        .starts_with(b"%PDF-1.4\n"));
    let _ = std::fs::remove_dir_all(&dir);

    let mut win = Window::open(WindowConfig {
        title: "Rust SDK Window".into(),
        width: 800.0,
        height: 500.0,
        headless: true,
        theme: theme.clone(),
    })
    .unwrap();

    let chart_ids = win
        .mount(&vstack(
            12.0,
            vec![
                heading("Rust Dashboard", &theme),
                text("Powered by KazumiGX", &theme),
                card(&theme, vec![chart_view(chart, 1.0)]),
            ],
        ))
        .unwrap();
    assert_eq!(chart_ids.len(), 1);
    assert!(win.get_text().iter().any(|t| t == "Rust Dashboard"));
    assert!(win.tick().unwrap());
    win.stop_headless();
    assert!(!win.tick().unwrap());
}
