/* SPDX-License-Identifier: Apache-2.0. */
use kgx_sdk::{
    card, chart_view, heading, hstack, text, vstack, FigureBuilder, ThemeData, Window, WindowConfig,
};

fn build_scene(theme: &ThemeData, counter: u32, label: &str) -> Result<kgx_sdk::UiNode, kgx_sdk::SdkError> {
    let chart = FigureBuilder::bar()
        .theme_data(theme.clone())
        .size(420.0, 200.0)
        .title("Rust SDK Composition")
        .series("events", vec![1.0, 2.0, 3.0], vec![12.0, 19.0 + f64::from(counter), 28.0])
        .build();

    Ok(vstack(
        12.0,
        vec![
            hstack(
                10.0,
                vec![
                    heading(format!("Rust Engine Panel ({label})"), theme),
                    text(format!("State counter: {counter}"), theme),
                ],
            ),
            card(theme, vec![chart_view(chart, 1.0)]),
        ],
    ))
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dark = ThemeData::mizu_dark().clone();
    let light = ThemeData::builtin("aero", Some("light"))?.clone();

    let mut win = Window::open(WindowConfig {
        title: "Rust Composition".to_string(),
        width: 720.0,
        height: 460.0,
        headless: true,
        theme: dark.clone(),
    })?;

    let scene1 = build_scene(&dark, 1, "mizu dark")?;
    win.mount(&scene1)?;
    let _ = win.tick()?;

    // Re-mount with updated application state and live theme switch.
    let scene2 = build_scene(&light, 5, "aero light")?;
    win.mount(&scene2)?;
    let _ = win.tick()?;

    let texts = win.get_text();
    assert!(texts.iter().any(|t| t.contains("aero light")));
    assert!(texts.iter().any(|t| t.contains("State counter: 5")));
    println!("Rust composition verified: {:?}", texts);
    win.stop_headless();
    Ok(())
}
