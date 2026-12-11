//! Text-heavy frames: a grid of text cells redrawn in full every iteration, so each frame
//! resolves fonts and paints every glyph again. Covers the per-window glyph and font caches.
//!
//! Run from `crates/engine/runtime/crates/kgx_platform`:
//! `cargo bench --features bench-support,runtime_shaders --bench text`.

use std::{borrow::Cow, fmt, time::Duration};

use kgx::{
    App, BenchAppContext, Context, Entity, IntoElement, ParentElement as _, Render, SharedString,
    Styled as _, Window, div, px, rgb, size,
};

static FONTS: &[&[u8]] = &[
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Regular.ttf"),
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-SemiBold.ttf"),
];

const COLUMNS: usize = 5;
const WORDS: &[&str] = &[
    "kitchen",
    "lights",
    "thermostat",
    "garage",
    "window",
    "sensor",
    "motion",
    "humidity",
    "camera",
    "doorbell",
    "battery",
    "offline",
    "scene",
    "evening",
    "bedroom",
    "hallway",
];

struct Grid {
    rows: Vec<[SharedString; COLUMNS]>,
}

impl Grid {
    fn new(rows: usize) -> Self {
        let cell = |row: usize, column: usize| -> SharedString {
            let word = |offset: usize| WORDS[(row * 7 + column * 3 + offset) % WORDS.len()];
            format!(
                "{} {} {}.{:02}",
                word(0),
                word(5),
                row * COLUMNS + column,
                row % 100
            )
            .into()
        };
        Self {
            rows: (0..rows)
                .map(|row| std::array::from_fn(|column| cell(row, column)))
                .collect(),
        }
    }
}

impl Render for Grid {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .flex_col()
            .font_family("IBM Plex Sans")
            .text_size(px(13.))
            .text_color(rgb(0x1f2937))
            .bg(rgb(0xffffff))
            .children(self.rows.iter().map(|row| {
                div()
                    .flex()
                    .flex_row()
                    .h(px(20.))
                    .children(row.iter().map(|cell| div().w(px(230.)).child(cell.clone())))
            }))
    }
}

#[derive(Clone, Copy)]
struct Scenario {
    rows: usize,
}

impl fmt::Display for Scenario {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        write!(formatter, "refresh-{}", self.rows)
    }
}

fn scenarios() -> Vec<Scenario> {
    [10, 40].into_iter().map(|rows| Scenario { rows }).collect()
}

#[kgx::bench(inputs = scenarios(), input_name = "frame", group = "Text", fps = 120)]
fn text(scenario: &Scenario, cx: &mut BenchAppContext) {
    cx.update(|cx: &mut App| {
        cx.text_system()
            .add_fonts(FONTS.iter().map(|font| Cow::Borrowed(*font)).collect())
    })
    .expect("failed to load fonts");

    let mut window = cx.add_empty_window();
    window.simulate_resize(size(px(1280.), px(900.)));
    let grid: Entity<Grid> =
        window.update(|window, cx| window.replace_root(cx, |_, _| Grid::new(scenario.rows)));
    cx.run_until_idle();
    window.update(|window, _| window.refresh());
    cx.run_until_idle();

    let glyphs = window.update(|window, _| window.rendered_glyph_sprites());
    assert!(
        glyphs > scenario.rows * COLUMNS * 10,
        "{scenario}: only {glyphs} glyphs drawn; a real platform text system is required"
    );

    cx.bench_renderer(grid, |_, window, cx| {
        window.refresh();
        cx.notify();
    });
}

kgx::bench_group! {
    name = benches;
    config = criterion::Criterion::default()
        .sample_size(20)
        .warm_up_time(Duration::from_millis(500))
        .measurement_time(Duration::from_secs(3))
        .without_plots();
    targets = text
}
kgx::bench_main!(benches);
