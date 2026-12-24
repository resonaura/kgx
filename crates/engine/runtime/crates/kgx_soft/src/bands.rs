// SPDX-License-Identifier: Apache-2.0

//! Frames cut into bands of rows, which threads draw side by side.

use std::borrow::Cow;
#[cfg(not(feature = "serial"))]
use std::sync::OnceLock;

#[cfg(not(feature = "serial"))]
use rayon::prelude::*;

use super::clip::{Band, ClipRect};

/// Fewer pixels than this are drawn sooner than another thread wakes up.
#[cfg(not(feature = "serial"))]
const WORTH_SHARING: usize = 16 * 1024;

/// Whether other cores can help. Machines with one core get no thread pool.
#[cfg(not(feature = "serial"))]
fn has_other_cores() -> bool {
    static MANY: OnceLock<bool> = OnceLock::new();
    *MANY.get_or_init(|| std::thread::available_parallelism().is_ok_and(|cores| cores.get() > 1))
}

/// Calls `draw` for bands of `rows` rows that together cover `clip`.
pub(crate) fn for_each_band(
    target: &mut [u8],
    stride: usize,
    clip: ClipRect,
    rows: usize,
    draw: impl Fn(Band<'_>) + Sync,
) {
    if clip.area() == 0 {
        return;
    }
    let pixels = &mut target[clip.y0 as usize * stride..clip.y1 as usize * stride];
    let draw_band = |(index, pixels): (usize, &mut [u8])| {
        let y0 = clip.y0 + (index * rows) as i32;
        let y1 = y0 + (pixels.len() / stride) as i32;
        draw(Band {
            pixels,
            stride,
            clip: ClipRect { y0, y1, ..clip },
        });
    };
    #[cfg(not(feature = "serial"))]
    if clip.area() >= WORTH_SHARING && pixels.len() > rows * stride && has_other_cores() {
        pixels
            .par_chunks_mut(rows * stride)
            .enumerate()
            .for_each(draw_band);
        return;
    }
    pixels
        .chunks_mut(rows * stride)
        .enumerate()
        .for_each(draw_band);
}

/// What has been drawn so far, as glass sees it: the frame with the open layers over it.
#[derive(Clone, Copy)]
pub(crate) struct Ground<'a> {
    /// Rows of the frame, from `top` on.
    pub(crate) pixels: &'a [u8],
    pub(crate) stride: usize,
    pub(crate) top: i32,
    /// How many rows the frame has.
    pub(crate) height: i32,
}

impl<'a> Ground<'a> {
    /// A row of the frame. Below its end the last one goes on.
    pub(crate) fn row(self, y: i32) -> &'a [u8] {
        let start = (y.min(self.height - 1) - self.top) as usize * self.stride;
        &self.pixels[start..start + self.stride]
    }
}

/// The rows of `region` with all `layers` over `frame`.
pub(crate) fn flattened<'a>(
    frame: &'a [u8],
    layers: &[Vec<u8>],
    stride: usize,
    region: ClipRect,
) -> Cow<'a, [u8]> {
    if layers.is_empty() {
        return Cow::Borrowed(frame);
    }
    let rows = region.y0 as usize * stride..region.y1 as usize * stride;
    let mut flat = frame[rows.clone()].to_vec();
    for layer in layers {
        for (below, above) in flat
            .chunks_exact_mut(4)
            .zip(layer[rows.clone()].chunks_exact(4))
        {
            let alpha = u32::from(above[3]);
            if alpha == 0 {
                continue;
            }
            for (below, above) in below.iter_mut().zip(above) {
                let shown = (u32::from(*below) * (255 - alpha) + 127) / 255;
                *below = (u32::from(*above) + shown).min(255) as u8;
            }
        }
    }
    Cow::Owned(flat)
}
