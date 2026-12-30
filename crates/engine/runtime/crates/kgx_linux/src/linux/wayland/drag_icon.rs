// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What hangs from the pointer while files are dragged to other programs: a sheet of paper, and
//! more of them behind it for more files.

use std::os::fd::AsFd as _;
use std::sync::{Arc, atomic::AtomicBool};

use wayland_client::protocol::{wl_shm, wl_surface};

use super::shm::Shared;
use crate::linux::Globals;

/// Pixels for one point: sharp on dense screens, and fine on others.
const SCALE: usize = 2;
/// The picture with its margins, in points. The pointer is at its corner.
const SIZE: (usize, usize) = (52, 56);
const SHEET: (f32, f32) = (26., 34.);
/// Where the front sheet begins, beside the pointer.
const AT: (f32, f32) = (11., 9.);
const FOLD: f32 = 9.;
const CORNER: f32 = 3.;

pub(super) struct DragIcon {
    pub(super) surface: wl_surface::WlSurface,
    /// The compositor reads it for as long as the drag goes on.
    _memory: Shared,
}

impl DragIcon {
    pub(super) fn new(globals: &Globals, count: usize) -> anyhow::Result<Self> {
        let (width, height) = (SIZE.0 * SCALE, SIZE.1 * SCALE);
        let len = width * height * 4;
        let mut memory = Shared::new(len)?;
        paint(memory.bytes(), width, count);
        let qh = &globals.qh;
        let pool = globals
            .shm
            .create_pool(memory.file.as_fd(), i32::try_from(len)?, qh, ());
        let buffer = pool.create_buffer(
            0,
            width as i32,
            height as i32,
            width as i32 * 4,
            wl_shm::Format::Argb8888,
            qh,
            Arc::new(AtomicBool::new(false)),
        );
        pool.destroy();
        let surface = globals.compositor.create_surface(qh, ());
        surface.set_buffer_scale(SCALE as i32);
        surface.attach(Some(&buffer), 0, 0);
        surface.damage_buffer(0, 0, width as i32, height as i32);
        Ok(Self {
            surface,
            _memory: memory,
        })
    }
}

impl Drop for DragIcon {
    fn drop(&mut self) {
        self.surface.destroy();
    }
}

/// How far a point is outside of a rectangle with round corners. Negative inside.
fn outside(x: f32, y: f32, size: (f32, f32), corner: f32) -> f32 {
    let (dx, dy) = (
        (x - size.0 / 2.).abs() - size.0 / 2. + corner,
        (y - size.1 / 2.).abs() - size.1 / 2. + corner,
    );
    dx.max(0.).hypot(dy.max(0.)) + dx.max(dy).min(0.) - corner
}

/// Premultiplied pixels, blue first.
fn paint(pixels: &mut [u8], width: usize, count: usize) {
    let sheets = count.clamp(1, 3);
    for (index, pixel) in pixels.chunks_exact_mut(4).enumerate() {
        let x = ((index % width) as f32 + 0.5) / SCALE as f32;
        let y = ((index / width) as f32 + 0.5) / SCALE as f32;
        let (mut light, mut alpha) = (0., 0.);
        let mut over = |tone: f32, cover: f32| {
            light = tone * cover + light * (1. - cover);
            alpha = cover + alpha * (1. - cover);
        };
        for behind in (0..sheets).rev() {
            let step = behind as f32 * 4.;
            let (sx, sy) = (x - AT.0 - step, y - AT.1 - step);
            // A soft shadow, a little below.
            let shadow = outside(sx, sy - 1.5, SHEET, CORNER);
            over(0., 0.24 * (1. - (shadow / 5.).clamp(0., 1.)).powi(2));
            // The corner at the top right is folded over.
            let cut = (sx - sy - (SHEET.0 - FOLD)) * std::f32::consts::FRAC_1_SQRT_2;
            let edge = outside(sx, sy, SHEET, CORNER).max(cut);
            let cover = |distance: f32| (0.5 - distance * SCALE as f32).clamp(0., 1.);
            over(0.72, cover(edge));
            over(0.985, cover(edge + 0.5));
            let flap = (SHEET.0 - FOLD - sx).max(sy - FOLD).max(edge);
            over(0.84, cover(flap));
        }
        let [light, alpha] = [light, alpha].map(|value: f32| (value * 255.).round() as u8);
        pixel.copy_from_slice(&[light, light, light, alpha]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sheet_hangs_beside_the_pointer() {
        let width = SIZE.0 * SCALE;
        let mut one = vec![0; width * SIZE.1 * SCALE * 4];
        let mut many = one.clone();
        paint(&mut one, width, 1);
        paint(&mut many, width, 9);
        let at = |pixels: &[u8], x: usize, y: usize| {
            let start = (y * SCALE * width + x * SCALE) * 4;
            [pixels[start], pixels[start + 3]]
        };
        assert_eq!(at(&one, 0, 0), [0, 0], "nothing under the pointer itself");
        assert_eq!(at(&one, 20, 30), [251, 255], "paper");
        assert!(at(&one, 36, 10)[1] < 80, "the corner is folded over");
        assert!(at(&one, 43, 49)[1] < 60);
        assert_eq!(at(&many, 43, 49)[1], 255, "more sheets behind it");
        let is_premultiplied = |pixel: &[u8]| pixel[0] <= pixel[3];
        assert!(many.chunks_exact(4).all(is_premultiplied));
    }
}
