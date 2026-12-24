/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Offscreen `LayerEffect` stack for `kgx_soft` supporting blur, rounded-corner
//! clipping (`clip_radii` + `clip_smoothing`), edge fade masks, and 2D affine transforms.

use kgx::{Bounds, LayerEffect, ScaledPixels};

use super::bands::for_each_band;
use super::blur::{blur_bgra_in_place, blur_support};
use super::clip::ClipRect;
use super::color::{div255_round, u8_from_norm};
use super::sdf::{QuadCornerShapes, rounded_rect_interior_span, rounded_rect_sdf_prepared};

/// Transparent buffers as large as the frame, for layers. Whoever returns one says where it was
/// drawn on, so that only this part has to be cleared.
pub(crate) struct LayerPool {
    buffers: Vec<Vec<u8>>,
}

impl LayerPool {
    pub(crate) fn new() -> Self {
        Self {
            buffers: Vec::new(),
        }
    }

    pub(crate) fn acquire(&mut self, byte_len: usize) -> Vec<u8> {
        match self.buffers.pop() {
            Some(buffer) if buffer.len() == byte_len => buffer,
            _ => vec![0; byte_len],
        }
    }

    pub(crate) fn release(&mut self, mut buffer: Vec<u8>, stride: usize, drawn: ClipRect) {
        if self.buffers.len() >= 4 || drawn.y1 as usize * stride > buffer.len() {
            return;
        }
        for y in drawn.y0..drawn.y1 {
            let row = y as usize * stride;
            buffer[row + drawn.x0 as usize * 4..row + drawn.x1 as usize * 4].fill(0);
        }
        self.buffers.push(buffer);
    }

    /// Lets go of all buffers, for a frame of another size or a window at rest.
    pub(crate) fn clear(&mut self) {
        self.buffers.clear();
    }
}

/// Where a layer has to be drawn so that it comes back right in `need` of what is under it.
pub(crate) fn content_clip(
    layer: &LayerEffect,
    clip: Bounds<ScaledPixels>,
    need: ClipRect,
    frame: ClipRect,
) -> ClipRect {
    let shown = sampled(layer, clip, need, frame);
    if shown.area() == 0 || !layer.filter.blurs() {
        return shown;
    }
    let blurred = shown.dilate(blur_support(layer.filter.blur));
    blurred.intersect(frame).unwrap_or(shown)
}

/// The pixels of a layer that are read to fill `need`, after its blur.
fn sampled(
    layer: &LayerEffect,
    clip: Bounds<ScaledPixels>,
    need: ClipRect,
    frame: ClipRect,
) -> ClipRect {
    let nothing = ClipRect { x1: frame.x0, y1: frame.y0, ..frame };
    let scissor = ClipRect::around(&layer.destination_scissor_bounds(clip));
    let Some(mut shown) = need.intersect(scissor) else {
        return nothing;
    };
    if layer.filter.transforms() {
        let inverse = layer.filter.inverse_matrix();
        let origin = (layer.transform_origin.x.0, layer.transform_origin.y.0);
        let shift = layer.filter.translate;
        let corners = [
            (shown.x0, shown.y0),
            (shown.x1, shown.y0),
            (shown.x0, shown.y1),
            (shown.x1, shown.y1),
        ]
        .map(|(x, y)| {
            let dx = x as f32 - shift.x.0 - origin.0;
            let dy = y as f32 - shift.y.0 - origin.1;
            let x = inverse[0][0] * dx + inverse[0][1] * dy + origin.0;
            let y = inverse[1][0] * dx + inverse[1][1] * dy + origin.1;
            ClipRect {
                x0: x.floor() as i32,
                y0: y.floor() as i32,
                x1: x.ceil() as i32,
                y1: y.ceil() as i32,
            }
        });
        // One pixel for the taps between pixels, one for what the corners lost to rounding.
        shown = corners[1..]
            .iter()
            .fold(corners[0], |all, corner| all.union(*corner))
            .dilate(2);
    }
    shown.intersect(frame).unwrap_or(nothing)
}

/// Bilinearly samples a premultiplied or straight BGRA8 layer buffer at `(fx, fy)`.
#[inline]
fn sample_layer_bilinear(src: &[u8], w: i32, h: i32, px: f32, py: f32) -> [f32; 4] {
    let fx = px - 0.5;
    let fy = py - 0.5;
    if fx < -0.5 || fy < -0.5 || fx > w as f32 - 0.5 || fy > h as f32 - 0.5 {
        return [0.0; 4];
    }
    let x0 = (fx.floor() as i32).clamp(0, w - 1);
    let y0 = (fy.floor() as i32).clamp(0, h - 1);
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let tx = (fx - x0 as f32).clamp(0.0, 1.0);
    let ty = (fy - y0 as f32).clamp(0.0, 1.0);
    let stride = w as usize;
    let inv255 = 1.0 / 255.0;
    let fetch = |x: i32, y: i32| -> [f32; 4] {
        let i = ((y as usize) * stride + (x as usize)) * 4;
        [
            src[i + 2] as f32 * inv255,
            src[i + 1] as f32 * inv255,
            src[i] as f32 * inv255,
            src[i + 3] as f32 * inv255,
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

/// Blurs `region` of a layer in place.
fn blur_layer(layer: &mut [u8], stride: usize, region: ClipRect, sigma: f32) {
    let width = (region.x1 - region.x0) as usize;
    let height = (region.y1 - region.y0) as usize;
    let row = |y: usize| {
        let start = (region.y0 as usize + y) * stride + region.x0 as usize * 4;
        start..start + width * 4
    };
    let mut pixels = Vec::with_capacity(width * height * 4);
    for y in 0..height {
        pixels.extend_from_slice(&layer[row(y)]);
    }
    blur_bgra_in_place(&mut pixels, width, height, sigma);
    for (y, blurred) in pixels.chunks_exact(width * 4).enumerate() {
        layer[row(y)].copy_from_slice(blurred);
    }
}

/// Lays a row of a layer over what is under it, `strength` of 255 strong.
fn blend_row(below: &mut [u8], above: &[u8], strength: u32) {
    if strength == 0 {
        return;
    }
    for (below, above) in below.chunks_exact_mut(4).zip(above.chunks_exact(4)) {
        let alpha = match strength {
            255 => u32::from(above[3]),
            _ => u32::from(div255_round(u32::from(above[3]) * strength)),
        };
        if alpha == 255 {
            below.copy_from_slice(above);
        } else if alpha != 0 {
            let through = 255 - alpha;
            for (below, above) in below.iter_mut().zip(above) {
                let above = match strength {
                    255 => u32::from(*above),
                    _ => u32::from(div255_round(u32::from(*above) * strength)),
                };
                let below_shown = u32::from(div255_round(u32::from(*below) * through));
                *below = (above + below_shown).min(255) as u8;
            }
        }
    }
}

/// Composites a completed offscreen `layer_buf` back onto `dst_buf`, applying
/// `layer.filter` (blur, corner clip, edge fade, 2D affine transform). `need`
/// is the part of `dst_buf` that has to come out right.
#[allow(clippy::too_many_arguments)]
pub(crate) fn composite_layer(
    layer: LayerEffect,
    clip: Bounds<ScaledPixels>,
    layer_buf: &mut [u8],
    dst_buf: &mut [u8],
    need: ClipRect,
    fb_w: u32,
    fb_h: u32,
) {
    let w = fb_w as i32;
    let h = fb_h as i32;
    if w <= 0 || h <= 0 {
        return;
    }

    let stride = (fb_w as usize) * 4;
    let frame = ClipRect::frame(fb_w, fb_h);
    if layer.filter.blurs()
        && let Some(source) = ClipRect::around(&layer.blur_bounds(clip)).intersect(frame)
    {
        let shown = sampled(&layer, clip, need, frame);
        if shown.area() > 0
            && let Some(region) = source.intersect(shown.dilate(blur_support(layer.filter.blur)))
        {
            blur_layer(layer_buf, stride, region, layer.filter.blur);
        }
    }

    let scissor = ClipRect::around(&layer.destination_scissor_bounds(clip));
    let Some(shown) = need.intersect(scissor) else {
        return;
    };
    let (x0, x1) = (shown.x0, shown.x1);

    let filter = layer.filter;
    let transforms = filter.transforms();
    let inv_mat = if transforms {
        filter.inverse_matrix()
    } else {
        [[1.0, 0.0], [0.0, 1.0]]
    };
    let origin_x = layer.transform_origin.x.0;
    let origin_y = layer.transform_origin.y.0;
    let tx = filter.translate.x.0;
    let ty = filter.translate.y.0;

    let clip_box = layer.clip_bounds;
    let cb_x0 = clip_box.origin.x.0;
    let cb_y0 = clip_box.origin.y.0;
    let cb_w = clip_box.size.width.0;
    let cb_h = clip_box.size.height.0;
    let cb_cx = cb_x0 + cb_w * 0.5;
    let cb_cy = cb_y0 + cb_h * 0.5;
    let cb_hw = cb_w * 0.5;
    let cb_hh = cb_h * 0.5;
    let clips_corners = filter.clips_corners();
    let clip_shapes = QuadCornerShapes::new(filter.clip_radii, filter.clip_smoothing, cb_hw, cb_hh);
    let fades = filter.fades();

    let src_ref: &[u8] = layer_buf;

    let composite_row = |y: i32, dst_row: &mut [u8]| {
        let py = y as f32 + 0.5;
        let (in_x0, in_x1) = if clips_corners && !transforms {
            rounded_rect_interior_span(
                py,
                cb_cx,
                cb_cy,
                cb_hw,
                cb_hh,
                clip_shapes.max_extent,
                0.501,
                x0,
                x1,
            )
        } else {
            (x1, x1)
        };
        let src_row_off = (y as usize) * stride;
        // Away from corners and fading sides a row is equally strong all along.
        let even = if transforms || filter.fade_left > 0.0 || filter.fade_right > 0.0 {
            x1..x1
        } else if clips_corners {
            in_x0..in_x1
        } else {
            x0..x1
        };
        if !even.is_empty() {
            let mut mask = 1.0f32;
            if filter.fade_top > 0.0 {
                mask *= ((py - cb_y0) / filter.fade_top).clamp(0.0, 1.0);
            }
            if filter.fade_bottom > 0.0 {
                mask *= ((cb_y0 + cb_h - py) / filter.fade_bottom).clamp(0.0, 1.0);
            }
            let strength = match mask {
                mask if mask >= 0.999 => 255,
                mask if mask <= 0.001 => 0,
                mask => u32::from(u8_from_norm(mask)),
            };
            let bytes = even.start as usize * 4..even.end as usize * 4;
            let above = &src_ref[src_row_off + bytes.start..src_row_off + bytes.end];
            blend_row(&mut dst_row[bytes], above, strength);
        }
        for x in (x0..even.start).chain(even.end..x1) {
            let di = (x as usize) * 4;
            if !transforms && src_ref[src_row_off + di + 3] == 0 {
                continue;
            }
            let px = x as f32 + 0.5;
            let (sx, sy) = if transforms {
                let dx = px - tx - origin_x;
                let dy = py - ty - origin_y;
                (
                    inv_mat[0][0] * dx + inv_mat[0][1] * dy + origin_x,
                    inv_mat[1][0] * dx + inv_mat[1][1] * dy + origin_y,
                )
            } else {
                (px, py)
            };

            let mut mask = 1.0f32;
            if clips_corners && (transforms || x < in_x0 || x >= in_x1) {
                let d = rounded_rect_sdf_prepared(sx - cb_cx, sy - cb_cy, cb_hw, cb_hh, &clip_shapes);
                mask *= (0.5 - d).clamp(0.0, 1.0);
                if mask <= 0.001 {
                    continue;
                }
            }
            if fades {
                if filter.fade_top > 0.0 {
                    mask *= ((sy - cb_y0) / filter.fade_top).clamp(0.0, 1.0);
                }
                if filter.fade_bottom > 0.0 {
                    mask *= ((cb_y0 + cb_h - sy) / filter.fade_bottom).clamp(0.0, 1.0);
                }
                if filter.fade_left > 0.0 {
                    mask *= ((sx - cb_x0) / filter.fade_left).clamp(0.0, 1.0);
                }
                if filter.fade_right > 0.0 {
                    mask *= ((cb_x0 + cb_w - sx) / filter.fade_right).clamp(0.0, 1.0);
                }
                if mask <= 0.001 {
                    continue;
                }
            }

            // Pure-integer fast path for untransformed layers (clip + fade + premultiplied over).
            if !transforms {
                let si = src_row_off + di;
                let m = if mask >= 0.999 { 255u32 } else { u8_from_norm(mask) as u32 };
                if m == 0 {
                    continue;
                }
                let sa = if m == 255 {
                    src_ref[si + 3] as u32
                } else {
                    div255_round(src_ref[si + 3] as u32 * m) as u32
                };
                if sa == 0 {
                    continue;
                }
                let inv = 255 - sa;
                let sb = if m == 255 { src_ref[si] as u32 } else { div255_round(src_ref[si] as u32 * m) as u32 };
                let sg = if m == 255 { src_ref[si + 1] as u32 } else { div255_round(src_ref[si + 1] as u32 * m) as u32 };
                let sr = if m == 255 { src_ref[si + 2] as u32 } else { div255_round(src_ref[si + 2] as u32 * m) as u32 };
                dst_row[di] = (sb + div255_round(dst_row[di] as u32 * inv) as u32).min(255) as u8;
                dst_row[di + 1] = (sg + div255_round(dst_row[di + 1] as u32 * inv) as u32).min(255) as u8;
                dst_row[di + 2] = (sr + div255_round(dst_row[di + 2] as u32 * inv) as u32).min(255) as u8;
                dst_row[di + 3] = (sa + div255_round(dst_row[di + 3] as u32 * inv) as u32).min(255) as u8;
                continue;
            }

            let sample = sample_layer_bilinear(src_ref, w, h, sx, sy);
            let alpha = (sample[3] * mask).clamp(0.0, 1.0);
            if alpha <= 0.001 {
                continue;
            }
            let inv = 1.0 - alpha;
            let inv255 = 1.0 / 255.0;
            let db = dst_row[di] as f32 * inv255;
            let dg = dst_row[di + 1] as f32 * inv255;
            let dr = dst_row[di + 2] as f32 * inv255;
            let da = dst_row[di + 3] as f32 * inv255;

            // Layer content was blended into a transparent buffer as straight-over-0 (premultiplied rgb).
            let out_r = (sample[0] * mask + dr * inv).clamp(0.0, 1.0);
            let out_g = (sample[1] * mask + dg * inv).clamp(0.0, 1.0);
            let out_b = (sample[2] * mask + db * inv).clamp(0.0, 1.0);
            let out_a = (alpha + da * inv).clamp(0.0, 1.0);
            dst_row[di] = u8_from_norm(out_b);
            dst_row[di + 1] = u8_from_norm(out_g);
            dst_row[di + 2] = u8_from_norm(out_r);
            dst_row[di + 3] = u8_from_norm(out_a);
        }
    };

    for_each_band(dst_buf, stride, shown, 16, |mut band| {
        for y in band.clip.y0..band.clip.y1 {
            composite_row(y, band.row(y));
        }
    });
}
