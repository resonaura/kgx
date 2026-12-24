// SPDX-License-Identifier: Apache-2.0

//! The part of a frame that is drawn.

use kgx::{Bounds, ScaledPixels};

/// Intersected integer pixel rectangle `[x0, x1) x [y0, y1)` within a clip.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct ClipRect {
    pub(crate) x0: i32,
    pub(crate) y0: i32,
    pub(crate) x1: i32,
    pub(crate) y1: i32,
}

impl ClipRect {
    #[inline]
    pub(crate) fn from_bounds(
        prim: &Bounds<ScaledPixels>,
        mask: &Bounds<ScaledPixels>,
        within: ClipRect,
    ) -> Option<Self> {
        let x0 = prim.origin.x.0.max(mask.origin.x.0).floor() as i32;
        let y0 = prim.origin.y.0.max(mask.origin.y.0).floor() as i32;
        let x1 = (prim.origin.x.0 + prim.size.width.0)
            .min(mask.origin.x.0 + mask.size.width.0)
            .ceil() as i32;
        let y1 = (prim.origin.y.0 + prim.size.height.0)
            .min(mask.origin.y.0 + mask.size.height.0)
            .ceil() as i32;

        within.intersect(Self { x0, y0, x1, y1 })
    }

    /// The whole of a frame.
    pub(crate) fn frame(width: u32, height: u32) -> Self {
        Self {
            x0: 0,
            y0: 0,
            x1: width as i32,
            y1: height as i32,
        }
    }

    /// The part both rectangles share, if there is one.
    pub(crate) fn intersect(self, other: Self) -> Option<Self> {
        let shared = Self {
            x0: self.x0.max(other.x0),
            y0: self.y0.max(other.y0),
            x1: self.x1.min(other.x1),
            y1: self.y1.min(other.y1),
        };
        (shared.x0 < shared.x1 && shared.y0 < shared.y1).then_some(shared)
    }

    /// The smallest rectangle around both.
    pub(crate) fn union(self, other: Self) -> Self {
        Self {
            x0: self.x0.min(other.x0),
            y0: self.y0.min(other.y0),
            x1: self.x1.max(other.x1),
            y1: self.y1.max(other.y1),
        }
    }

    pub(crate) fn dilate(self, by: i32) -> Self {
        Self {
            x0: self.x0 - by,
            y0: self.y0 - by,
            x1: self.x1 + by,
            y1: self.y1 + by,
        }
    }

    /// The pixels `bounds` touches.
    pub(crate) fn around(bounds: &Bounds<ScaledPixels>) -> Self {
        Self {
            x0: bounds.origin.x.0.floor() as i32,
            y0: bounds.origin.y.0.floor() as i32,
            x1: (bounds.origin.x.0 + bounds.size.width.0).ceil() as i32,
            y1: (bounds.origin.y.0 + bounds.size.height.0).ceil() as i32,
        }
    }

    pub(crate) fn contains(self, other: Self) -> bool {
        self.x0 <= other.x0 && self.y0 <= other.y0 && self.x1 >= other.x1 && self.y1 >= other.y1
    }

    pub(crate) fn area(self) -> usize {
        (self.x1 - self.x0).max(0) as usize * (self.y1 - self.y0).max(0) as usize
    }
}

/// Rows of a frame that one thread draws. Nothing outside `clip` is touched.
pub(crate) struct Band<'a> {
    /// Whole rows of the frame, from `clip.y0` on.
    pub(crate) pixels: &'a mut [u8],
    /// Bytes in a row.
    pub(crate) stride: usize,
    pub(crate) clip: ClipRect,
}

impl Band<'_> {
    #[inline(always)]
    pub(crate) fn row(&mut self, y: i32) -> &mut [u8] {
        let start = (y - self.clip.y0) as usize * self.stride;
        &mut self.pixels[start..start + self.stride]
    }
}
