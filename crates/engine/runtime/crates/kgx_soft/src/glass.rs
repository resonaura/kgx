// SPDX-License-Identifier: Apache-2.0

//! Frosted glass: the blurred ground inside the corners of an element.

use kgx::{Backdrop, BackdropTone};

use super::bands::for_each_band;
use super::blur::BlurredBackdrop;
use super::clip::ClipRect;
use super::color::{blend_bgra_over, blend_bgra_u8, div255_round, u8_from_norm};
use super::sdf::{QuadCornerShapes, rounded_rect_interior_span, rounded_rect_sdf_prepared};

/// Colours after CSS' `saturate()`, `brightness()`, `contrast()`, and optional frosted grain.
fn toned(rgb: [f32; 3], tone: &BackdropTone, px: f32, py: f32) -> [f32; 3] {
    let grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    let grain = if tone.noise > 0.0 {
        let ign = (52.9829189 * (px * 0.06711056 + py * 0.00583715).fract()).fract();
        (ign - 0.5) * 2.0 * tone.noise
    } else {
        0.0
    };
    rgb.map(|channel| {
        let color = (grey + (channel - grey) * tone.saturation).clamp(0.0, 1.0);
        let color = (color * tone.brightness).clamp(0.0, 1.0);
        let color = ((color - 0.5) * tone.contrast + 0.5).clamp(0.0, 1.0);
        (color + grain).clamp(0.0, 1.0)
    })
}

/// Rasterizes a KGX `Backdrop` primitive (blurred frosted backdrop behind an element).
pub(crate) fn rasterize_backdrop(
    backdrop: &Backdrop,
    captured: &BlurredBackdrop,
    fb: &mut [u8],
    stride: usize,
    within: ClipRect,
) {
    if backdrop.opacity <= 0.001 {
        return;
    }
    let Some(clip) = ClipRect::from_bounds(&backdrop.bounds, &backdrop.content_mask.bounds, within)
    else {
        return;
    };
    let cx = backdrop.bounds.origin.x.0 + backdrop.bounds.size.width.0 * 0.5;
    let cy = backdrop.bounds.origin.y.0 + backdrop.bounds.size.height.0 * 0.5;
    let hw = backdrop.bounds.size.width.0 * 0.5;
    let hh = backdrop.bounds.size.height.0 * 0.5;
    let shapes = QuadCornerShapes::new(backdrop.corner_radii, backdrop.corner_smoothing, hw, hh);
    let opacity = backdrop.opacity.clamp(0.0, 1.0);
    let op_u8 = u8_from_norm(opacity);
    let plain = backdrop.tone == BackdropTone::default();
    let direct_1x = plain && captured.scale_div == 1 && captured.width > 0 && captured.height > 0;

    for_each_band(fb, stride, clip, 32, |mut band| {
        for y in band.clip.y0..band.clip.y1 {
            let row = band.row(y);
            let py = y as f32 + 0.5;
            let (in_x0, in_x1) = rounded_rect_interior_span(
                py,
                cx,
                cy,
                hw,
                hh,
                shapes.max_extent,
                0.501,
                clip.x0,
                clip.x1,
            );
            let cy_idx = (y - captured.origin_y).clamp(0, captured.height as i32 - 1) as usize;
            let cap_row_off = cy_idx * (captured.width as usize) * 4;

            for x in clip.x0..clip.x1 {
                let px = x as f32 + 0.5;
                let cov = if x >= in_x0 && x < in_x1 {
                    1.0
                } else {
                    let dist = rounded_rect_sdf_prepared(px - cx, py - cy, hw, hh, &shapes);
                    (0.5 - dist).clamp(0.0, 1.0)
                };
                if cov <= 0.001 {
                    continue;
                }
                let dst = &mut row[(x as usize) * 4..(x as usize) * 4 + 4];
                if direct_1x {
                    let cx_idx =
                        (x - captured.origin_x).clamp(0, captured.width as i32 - 1) as usize;
                    let si = cap_row_off + cx_idx * 4;
                    let a = if cov >= 0.999 {
                        op_u8
                    } else {
                        div255_round(op_u8 as u32 * u8_from_norm(cov) as u32)
                    };
                    blend_bgra_u8(
                        dst,
                        captured.pixels[si + 2],
                        captured.pixels[si + 1],
                        captured.pixels[si],
                        a,
                    );
                } else {
                    let sample = captured.sample_screen_rgba(px, py);
                    let mut rgb = [sample[0], sample[1], sample[2]];
                    if !plain {
                        rgb = toned(rgb, &backdrop.tone, px, py);
                    }
                    blend_bgra_over(dst, rgb[0], rgb[1], rgb[2], opacity * cov);
                }
            }
        }
    });
}
