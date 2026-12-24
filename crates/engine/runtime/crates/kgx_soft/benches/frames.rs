// SPDX-License-Identifier: Apache-2.0

//! How long the CPU rasterizer needs for the frames of an app.
//!
//! `cargo bench -p kgx_soft --bench frames -- [width] [height] [scale]`, or with
//! `KGX_PICTURES=<folder>` to keep the last frame of every case.

mod scenes;

use std::time::{Duration, Instant};

use kgx::{DevicePixels, size};
use kgx_soft::SoftwareRenderer;
use scenes::{CASES, Screen};

fn main() {
    let numbers: Vec<f32> = std::env::args()
        .filter_map(|word| word.parse().ok())
        .collect();
    let side = |index: usize, or: f32| numbers.get(index).copied().unwrap_or(or);
    let (width, height, scale) = (side(0, 1280.), side(1, 800.), side(2, 1.));
    let frame = size(DevicePixels(width as i32), DevicePixels(height as i32));
    println!(
        "{width}x{height} at {scale}, {} threads",
        std::thread::available_parallelism().map_or(1, usize::from)
    );

    for (name, moment) in CASES {
        let mut renderer = SoftwareRenderer::new();
        renderer.resize(frame);
        let screen = Screen::new(renderer.sprite_atlas(), frame, scale);
        renderer.draw_changes(&screen.at(moment(0)));
        let mut times: Vec<Duration> = (1..=20)
            .map(|step| {
                let scene = screen.at(moment(step));
                let start = Instant::now();
                renderer.draw_changes(&scene);
                start.elapsed()
            })
            .collect();
        times.sort_unstable();
        // The fastest frame says what the code costs, the median what a busy machine makes of it.
        println!(
            "{name:22} {:9.3} ms fastest {:9.3} ms median",
            ms(times[0]),
            ms(times[times.len() / 2])
        );
        if let Some(folder) = std::env::var_os("KGX_PICTURES") {
            let path =
                std::path::Path::new(&folder).join(format!("{}.png", name.replace(' ', "-")));
            image::RgbaImage::from_raw(
                renderer.width(),
                renderer.height(),
                renderer.to_rgba_bytes(),
            )
            .expect("a whole frame")
            .save(path)
            .expect("the folder of the pictures");
        }
    }
}

fn ms(time: Duration) -> f64 {
    time.as_secs_f64() * 1000.
}
