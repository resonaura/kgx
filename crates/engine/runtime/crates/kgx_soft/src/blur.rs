/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! What glass shows of the ground: three sliding boxes instead of a Gaussian, over no more of the
//! ground than the pixels that are drawn read.

use kgx::{Backdrop, BlurPasses, ShaderQuad};

use crate::program::HausShaderKind;

use super::bands::{Ground, for_each_band};
use super::clip::ClipRect;

const HALF_RES_SIGMA_THRESHOLD: f32 = 4.0;

/// A captured (and optionally blurred) region of the framebuffer in BGRA8 format.
pub(crate) struct BlurredBackdrop {
    /// Top-left origin of the captured region in framebuffer device pixels.
    pub(crate) origin_x: i32,
    pub(crate) origin_y: i32,
    /// Dimensions of `pixels` (already divided by `scale_div`).
    pub(crate) width: u32,
    pub(crate) height: u32,
    /// `1` for full resolution, `2` for half-resolution blurred backdrops.
    pub(crate) scale_div: u32,
    pub(crate) pixels: Vec<u8>,
}

impl BlurredBackdrop {
    /// Bilinearly samples the captured backdrop at framebuffer device pixel `(screen_x, screen_y)`,
    /// returning straight `[r, g, b, a]` in `0.0..=1.0`.
    #[inline]
    pub(crate) fn sample_screen_rgba(&self, screen_x: f32, screen_y: f32) -> [f32; 4] {
        if self.width == 0 || self.height == 0 {
            return [0.0, 0.0, 0.0, 1.0];
        }
        let inv_scale = 1.0 / (self.scale_div as f32);
        let fx = (screen_x - self.origin_x as f32) * inv_scale - 0.5;
        let fy = (screen_y - self.origin_y as f32) * inv_scale - 0.5;
        let max_x = (self.width as i32) - 1;
        let max_y = (self.height as i32) - 1;

        let x0 = (fx.floor() as i32).clamp(0, max_x);
        let y0 = (fy.floor() as i32).clamp(0, max_y);
        let tx = (fx - x0 as f32).clamp(0.0, 1.0);
        let ty = (fy - y0 as f32).clamp(0.0, 1.0);
        let w = self.width as usize;
        let inv255 = 1.0 / 255.0;

        // Fast 1-tap direct fetch when pixel-aligned (unrefracted Backdrop/LiquidGlass interior).
        if tx <= 1e-4 && ty <= 1e-4 {
            let i = ((y0 as usize) * w + (x0 as usize)) * 4;
            return [
                self.pixels[i + 2] as f32 * inv255,
                self.pixels[i + 1] as f32 * inv255,
                self.pixels[i] as f32 * inv255,
                self.pixels[i + 3] as f32 * inv255,
            ];
        }

        let x1 = (x0 + 1).min(max_x);
        let y1 = (y0 + 1).min(max_y);
        let fetch = |x: i32, y: i32| -> [f32; 4] {
            let i = ((y as usize) * w + (x as usize)) * 4;
            [
                self.pixels[i + 2] as f32 * inv255, // R
                self.pixels[i + 1] as f32 * inv255, // G
                self.pixels[i] as f32 * inv255,     // B
                self.pixels[i + 3] as f32 * inv255, // A
            ]
        };
        let c00 = fetch(x0, y0);
        let c10 = fetch(x1, y0);
        let c01 = fetch(x0, y1);
        let c11 = fetch(x1, y1);

        let w00 = (1.0 - tx) * (1.0 - ty);
        let w10 = tx * (1.0 - ty);
        let w01 = (1.0 - tx) * ty;
        let w11 = tx * ty;
        [
            c00[0] * w00 + c10[0] * w10 + c01[0] * w01 + c11[0] * w11,
            c00[1] * w00 + c10[1] * w10 + c01[1] * w01 + c11[1] * w11,
            c00[2] * w00 + c10[2] * w10 + c01[2] * w01 + c11[2] * w11,
            c00[3] * w00 + c10[3] * w10 + c01[3] * w01 + c11[3] * w11,
        ]
    }
}

/// Computes the 3 ideal integer box-blur radii whose 3-pass convolution matches a
/// Gaussian kernel of standard deviation `sigma` (Peter Kovesi / Ivan Kutskir formula).
fn ideal_box_radii(sigma: f32) -> [usize; 3] {
    if sigma <= 0.1 {
        return [0, 0, 0];
    }
    let w_ideal = ((12.0 * sigma * sigma / 3.0) + 1.0).sqrt();
    let mut wl = w_ideal.floor() as i32;
    if wl % 2 == 0 {
        wl -= 1;
    }
    let wl = wl.max(1);
    let wu = wl + 2;
    let m_ideal = (12.0 * sigma * sigma - 3.0 * (wl * wl) as f32 - 12.0 * wl as f32 - 9.0)
        / (-4.0 * wl as f32 - 4.0);
    let m = (m_ideal.round() as i32).clamp(0, 3);
    let mut radii = [0usize; 3];
    for (i, slot) in radii.iter_mut().enumerate() {
        let width = if (i as i32) < m { wl } else { wu };
        *slot = ((width - 1) / 2).max(0) as usize;
    }
    radii
}

/// How far beyond its element a shader may read the ground, before any blur.
pub(crate) const REFRACTION: f32 = 64.0;

/// How far around a pixel of glass the ground shows in it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reach {
    /// This many pixels to every side.
    Pixels(i32),
    /// The whole element, and this many pixels around it.
    Element(i32),
    /// The whole frame.
    Everything,
}

impl Reach {
    /// The ground that `shown`, a part of `element`, reads.
    pub(crate) fn around(self, shown: ClipRect, element: ClipRect, frame: ClipRect) -> ClipRect {
        match self {
            Self::Pixels(pixels) => shown.dilate(pixels),
            Self::Element(pixels) => element.dilate(pixels),
            Self::Everything => frame,
        }
    }
}

/// How far the frosted glass of one batch reads.
pub(crate) fn backdrop_reach(backdrops: &[Backdrop]) -> Reach {
    let sigma = backdrops
        .iter()
        .fold(0_f32, |widest, glass| widest.max(glass.blur));
    Reach::Pixels(blur_support(sigma))
}

/// How far the shaders of one batch read.
pub(crate) fn shader_reach(quads: &[ShaderQuad], kind: HausShaderKind) -> Reach {
    let sigma = quads
        .iter()
        .fold(0_f32, |widest, quad| widest.max(quad.backdrop_blur_radius));
    let blur = blur_support(sigma);
    // All that is ever captured for the element.
    let margin = REFRACTION + BlurPasses::for_sigma(sigma).source_margin().0;
    let all = Reach::Element(blur.max(margin.ceil() as i32));
    match kind {
        HausShaderKind::ProgressiveBlur => Reach::Pixels(blur),
        HausShaderKind::LiquidGlass => {
            // It bends light at its edge, and a lens that enlarges moves it any distance.
            let magnifies = quads
                .iter()
                .any(|quad| quad.params[12] > 0.01 && (quad.params[12] - 1.).abs() > 1e-4);
            if magnifies {
                return all;
            }
            let bend = quads.iter().fold(0_f32, |widest, quad| {
                let dial = quad.params[3].abs().max(1.);
                let dispersion = 1. + quad.params[4].abs();
                widest.max(32. * dial * dispersion * quad.scale_factor.max(1.))
            });
            Reach::Pixels(blur + bend.ceil() as i32)
        }
        HausShaderKind::Gradient | HausShaderKind::GlassRim | HausShaderKind::Unknown => all,
    }
}

fn scale_of(sigma: f32) -> i32 {
    if sigma > HALF_RES_SIGMA_THRESHOLD {
        2
    } else {
        1
    }
}

/// How many pixels to every side a blur of `sigma` reads, at full or at half size, with the taps
/// that enlarge it again.
pub(crate) fn blur_support(sigma: f32) -> i32 {
    let scale = scale_of(sigma);
    let reach = |sigma: f32| ideal_box_radii(sigma).iter().sum::<usize>() as i32;
    reach(sigma).max(reach(sigma / scale as f32) * scale) + scale * 2 + 2
}

/// The part of `source` a blur has to read so that every pixel of `need` comes out as if all of
/// `source` had been read. It keeps the grid on which `source` is halved.
pub(crate) fn blur_region(source: ClipRect, need: ClipRect, sigma: f32) -> ClipRect {
    let Some(mut region) = source.intersect(need.dilate(blur_support(sigma))) else {
        return ClipRect {
            x1: source.x0,
            y1: source.y0,
            ..source
        };
    };
    let scale = scale_of(sigma);
    region.x0 -= (region.x0 - source.x0) % scale;
    region.y0 -= (region.y0 - source.y0) % scale;
    region
}

/// Takes `region` out of the ground and blurs it: three sliding boxes, each a constant cost per
/// pixel however wide, at half the size when the blur is wide enough to hide it.
pub(crate) fn capture_and_blur(
    ground: Ground<'_>,
    region: ClipRect,
    sigma: f32,
) -> BlurredBackdrop {
    kgx::record_backdrop_pass();
    let full_w = (region.x1 - region.x0).max(1) as usize;
    let full_h = (region.y1 - region.y0).max(1) as usize;
    let scale = if full_w >= 4 && full_h >= 4 {
        scale_of(sigma) as usize
    } else {
        1
    };
    let (w, h) = (full_w.div_ceil(scale), full_h.div_ceil(scale));
    let stride = w * 4;

    let mut pixels = vec![0u8; stride * h];
    let whole = ClipRect::frame(w as u32, h as u32);
    for_each_band(&mut pixels, stride, whole, 32, |mut band| {
        for y in band.clip.y0..band.clip.y1 {
            let above = region.y0 + y * scale as i32;
            if scale == 1 {
                let row = ground.row(above);
                let start = region.x0 as usize * 4;
                band.row(y).copy_from_slice(&row[start..start + stride]);
                continue;
            }
            halve_row(
                ground.row(above),
                ground.row(above + 1),
                region.x0 as usize,
                band.row(y),
            );
        }
    });

    if sigma > 0.25 {
        blur_bgra_in_place(&mut pixels, w, h, sigma / scale as f32);
    }
    BlurredBackdrop {
        origin_x: region.x0,
        origin_y: region.y0,
        width: w as u32,
        height: h as u32,
        scale_div: scale as u32,
        pixels,
    }
}

/// Averages squares of four pixels, from column `x0` of the two rows on.
fn halve_row(above: &[u8], below: &[u8], x0: usize, out: &mut [u8]) {
    let last = above.len() / 4 - 1;
    for (index, pixel) in out.chunks_exact_mut(4).enumerate() {
        let left = (x0 + index * 2).min(last) * 4;
        let right = (x0 + index * 2 + 1).min(last) * 4;
        for (channel, value) in pixel.iter_mut().enumerate() {
            let sum = u32::from(above[left + channel])
                + u32::from(above[right + channel])
                + u32::from(below[left + channel])
                + u32::from(below[right + channel]);
            *value = ((sum + 2) >> 2) as u8;
        }
    }
}

/// Applies in-place 3-pass sliding-window Gaussian blur to an entire BGRA8 buffer.
pub(crate) fn blur_bgra_in_place(buf: &mut [u8], w: usize, h: usize, sigma: f32) {
    if sigma <= 0.25 || w == 0 || h == 0 {
        return;
    }
    let radii = ideal_box_radii(sigma);
    let mut scratch = vec![0u8; buf.len()];
    for r in radii {
        if r > 0 {
            box_blur_horizontal(buf, &mut scratch, w, h, r);
            box_blur_vertical(&scratch, buf, w, h, r);
        }
    }
}

/// One divided by the width of a box, in 20 bits after the point. A sum of 8-bit values over the
/// box times this stays below 2^28.
fn box_share(radius: usize) -> u32 {
    let width = radius as u32 * 2 + 1;
    ((1 << 20) + width / 2) / width
}

#[inline(always)]
fn box_mean(sum: u32, share: u32) -> u8 {
    ((sum * share + (1 << 19)) >> 20).min(255) as u8
}

fn box_blur_horizontal(src: &[u8], dst: &mut [u8], w: usize, h: usize, radius: usize) {
    let share = box_share(radius);
    let stride = w * 4;
    let max_x = w - 1;
    for_each_band(
        dst,
        stride,
        ClipRect::frame(w as u32, h as u32),
        32,
        |mut band| {
            for y in band.clip.y0..band.clip.y1 {
                let src_row = &src[y as usize * stride..(y as usize + 1) * stride];
                let pixel = |x: usize| -> [u32; 4] {
                    let at = &src_row[x * 4..x * 4 + 4];
                    [at[0].into(), at[1].into(), at[2].into(), at[3].into()]
                };
                let mut sum = pixel(0).map(|value| value * (radius as u32 + 1));
                for x in 1..=radius {
                    let added = pixel(x.min(max_x));
                    for channel in 0..4 {
                        sum[channel] += added[channel];
                    }
                }
                for (x, out) in band.row(y).chunks_exact_mut(4).enumerate() {
                    let added = pixel((x + radius + 1).min(max_x));
                    let gone = pixel(x.saturating_sub(radius));
                    for channel in 0..4 {
                        out[channel] = box_mean(sum[channel], share);
                        sum[channel] = sum[channel] + added[channel] - gone[channel];
                    }
                }
            }
        },
    );
}

fn box_blur_vertical(src: &[u8], dst: &mut [u8], w: usize, h: usize, radius: usize) {
    let share = box_share(radius);
    let stride = w * 4;
    let max_y = h - 1;
    let row = |y: usize| &src[y.min(max_y) * stride..(y.min(max_y) + 1) * stride];
    // Every band sums up its own first box, so bands are tall next to common radii.
    let rows = (radius * 4).max(64);
    for_each_band(
        dst,
        stride,
        ClipRect::frame(w as u32, h as u32),
        rows,
        |mut band| {
            let first = band.clip.y0 as usize;
            let mut sums = vec![0u32; stride];
            for offset in 0..=radius * 2 {
                for (sum, value) in sums
                    .iter_mut()
                    .zip(row((first + offset).saturating_sub(radius)))
                {
                    *sum += u32::from(*value);
                }
            }
            for y in band.clip.y0..band.clip.y1 {
                let added = row(y as usize + radius + 1);
                let gone = row((y as usize).saturating_sub(radius));
                for (((out, sum), added), gone) in
                    band.row(y).iter_mut().zip(&mut sums).zip(added).zip(gone)
                {
                    *out = box_mean(*sum, share);
                    *sum = *sum + u32::from(*added) - u32::from(*gone);
                }
            }
        },
    );
}
