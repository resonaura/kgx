// SPDX-License-Identifier: Apache-2.0

//! Which part of a frame differs from the frame before.
//!
//! The frame is cut into tiles, and every primitive adds its fingerprint to the tiles it touches,
//! in the order of drawing. A tile that ends with the number of the last frame shows the same
//! pixels. Glass also adds the tiles its blur reads, so it changes with what lies under it.

use kgx::{Bounds, PrimitiveBatch, ScaledPixels, Scene};

use super::atlas::SoftwareAtlasState;
use super::blur::{Reach, backdrop_reach, blur_support, shader_reach};
use super::clip::ClipRect;
use super::fingerprint::{Fingerprint, each_print, effect_print};
use super::steps::{Step, sampling_shader};

const TILE: i32 = 32;
/// More rectangles than this cost more in walks through the scene than they save in pixels.
const MAX_RECTS: usize = 6;

#[derive(Clone, Default, PartialEq, Eq)]
pub(crate) struct TileMap {
    frame: (u32, u32),
    columns: i32,
    rows: i32,
    prints: Vec<u64>,
}

impl TileMap {
    /// The tiles of `scene`.
    pub(crate) fn of(
        scene: &Scene,
        steps: &[Step],
        atlas: &SoftwareAtlasState,
        frame: (u32, u32),
        clear: [u8; 4],
    ) -> Self {
        let (columns, rows) = (tiles_in(frame.0), tiles_in(frame.1));
        let ground = Fingerprint::new(u32::from_ne_bytes(clear)).value();
        let mut map = Self {
            frame,
            columns,
            rows,
            prints: vec![ground; (columns * rows) as usize],
        };
        let mut open: Vec<usize> = Vec::new();
        for step in steps {
            match step {
                Step::Open(layer) => open.push(layer.effect),
                Step::Merge(effect) => {
                    if let Some(last) = open.last_mut() {
                        *last = *effect;
                    }
                }
                Step::Close(_) => {
                    open.pop();
                }
                Step::Draw(batch) => map.add(scene, batch, &open, atlas),
            }
        }
        map
    }

    fn add(
        &mut self,
        scene: &Scene,
        batch: &PrimitiveBatch,
        open: &[usize],
        atlas: &SoftwareAtlasState,
    ) {
        let through = open.iter().fold(Fingerprint::new(0), |print, effect| {
            print.long(effect_print(&scene.effects[*effect]))
        });
        let moves = open
            .iter()
            .any(|effect| scene.effects[*effect].filter.transforms());
        let reach = match batch {
            PrimitiveBatch::Backdrops(range) => {
                Some(backdrop_reach(&scene.backdrops[range.clone()]))
            }
            PrimitiveBatch::Shaders { range, .. } => sampling_shader(scene, batch)
                .map(|classified| shader_reach(&scene.shaders[range.clone()], classified.kind)),
            _ => None,
        };
        // All glass of a batch reads one picture of the ground, taken before the first is drawn.
        let ground = reach.map(|_| self.prints.clone());
        each_print(scene, batch, atlas, |bounds, mask, print| {
            let Some(mut touched) = visible(bounds, mask) else {
                return;
            };
            for effect in open.iter().rev() {
                let layer = &scene.effects[*effect];
                if layer.filter.transforms() {
                    touched = layer
                        .filter
                        .transform_bounds(touched, layer.transform_origin)
                        .dilate(ScaledPixels(1.));
                }
                if layer.filter.blurs() {
                    touched = touched.dilate(ScaledPixels(blur_support(layer.filter.blur) as f32));
                }
            }
            let print = through.long(print);
            let Some(area) = self.tiles(ClipRect::around(&touched)) else {
                return;
            };
            match (reach, &ground) {
                (Some(reach), Some(ground)) => {
                    // A layer that moves shows a ground from somewhere else.
                    let reach = if moves { Reach::Everything } else { reach };
                    self.mix_ground(area, reach, ground, print);
                }
                _ => {
                    for row in area.y0..area.y1 {
                        let start = (row * self.columns) as usize;
                        let tiles = start + area.x0 as usize..start + area.x1 as usize;
                        for tile in &mut self.prints[tiles] {
                            *tile = print.long(*tile).value();
                        }
                    }
                }
            }
        });
    }

    /// Adds `print` and all tiles of `ground` within `reach` to the tiles of `area`.
    fn mix_ground(&mut self, area: ClipRect, reach: Reach, ground: &[u64], print: Fingerprint) {
        let at = |column: i32, row: i32| ground[(row * self.columns + column) as usize];
        match reach {
            Reach::Pixels(pixels) => {
                let around = pixels.div_euclid(TILE) + 1;
                let rows = (area.y0 - around).max(0)..(area.y1 + around).min(self.rows);
                // Along the rows first, then down the columns.
                let width = (area.x1 - area.x0) as usize;
                let mut across = Vec::with_capacity(rows.len() * width);
                for row in rows.clone() {
                    for column in area.x0..area.x1 {
                        let read =
                            (column - around).max(0)..(column + around + 1).min(self.columns);
                        across.push(
                            read.fold(Fingerprint::new(1), |all, column| all.long(at(column, row)))
                                .value(),
                        );
                    }
                }
                for row in area.y0..area.y1 {
                    for column in area.x0..area.x1 {
                        let read = (row - around).max(0)..(row + around + 1).min(self.rows);
                        let all = read.fold(print, |all, row| {
                            let line = (row - rows.start) as usize * width;
                            all.long(across[line + (column - area.x0) as usize])
                        });
                        let tile = &mut self.prints[(row * self.columns + column) as usize];
                        *tile = all.long(*tile).value();
                    }
                }
            }
            Reach::Element(pixels) => {
                let around = pixels.div_euclid(TILE) + 1;
                let mut all = print;
                for row in (area.y0 - around).max(0)..(area.y1 + around).min(self.rows) {
                    for column in (area.x0 - around).max(0)..(area.x1 + around).min(self.columns) {
                        all = all.long(at(column, row));
                    }
                }
                self.fill(area, all);
            }
            Reach::Everything => {
                let all = ground.iter().fold(print, |all, tile| all.long(*tile));
                self.fill(area, all);
            }
        }
    }

    fn fill(&mut self, area: ClipRect, print: Fingerprint) {
        for row in area.y0..area.y1 {
            for column in area.x0..area.x1 {
                let tile = &mut self.prints[(row * self.columns + column) as usize];
                *tile = print.long(*tile).value();
            }
        }
    }

    /// The tiles a rectangle of pixels touches.
    fn tiles(&self, pixels: ClipRect) -> Option<ClipRect> {
        let frame = ClipRect::frame(self.frame.0, self.frame.1);
        let shown = frame.intersect(pixels)?;
        Some(ClipRect {
            x0: shown.x0 / TILE,
            y0: shown.y0 / TILE,
            x1: (shown.x1 + TILE - 1) / TILE,
            y1: (shown.y1 + TILE - 1) / TILE,
        })
    }

    /// The pixels in which the frame of `self` may differ from the frame of `before`, as a few
    /// rectangles that share no pixel.
    pub(crate) fn changed_since(&self, before: &Self) -> Vec<ClipRect> {
        let frame = ClipRect::frame(self.frame.0, self.frame.1);
        if self.frame != before.frame || self.prints.len() != before.prints.len() {
            return vec![frame];
        }
        let mut rects: Vec<ClipRect> = Vec::new();
        for row in 0..self.rows {
            let mut column = 0;
            while column < self.columns {
                let differs = |column: i32| {
                    let tile = (row * self.columns + column) as usize;
                    self.prints[tile] != before.prints[tile]
                };
                if !differs(column) {
                    column += 1;
                    continue;
                }
                let start = column;
                while column < self.columns && differs(column) {
                    column += 1;
                }
                let run = ClipRect {
                    x0: start,
                    y0: row,
                    x1: column,
                    y1: row + 1,
                };
                // A run continues the rectangle above when it is as wide.
                match rects
                    .iter_mut()
                    .find(|rect| rect.y1 == row && rect.x0 == run.x0 && rect.x1 == run.x1)
                {
                    Some(above) => above.y1 = row + 1,
                    None => rects.push(run),
                }
            }
        }
        joined(rects)
            .into_iter()
            .filter_map(|rect| {
                frame.intersect(ClipRect {
                    x0: rect.x0 * TILE,
                    y0: rect.y0 * TILE,
                    x1: rect.x1 * TILE,
                    y1: rect.y1 * TILE,
                })
            })
            .collect()
    }
}

/// Joins rectangles until there are few and none overlap, those first that waste least.
fn joined(mut rects: Vec<ClipRect>) -> Vec<ClipRect> {
    // Many scattered runs would make the search below slow, and one rectangle serves them well.
    if rects.len() > 64 {
        return rects
            .into_iter()
            .reduce(ClipRect::union)
            .into_iter()
            .collect();
    }
    loop {
        let mut best: Option<(usize, usize, usize, bool)> = None;
        for first in 0..rects.len() {
            for second in first + 1..rects.len() {
                let (a, b) = (rects[first], rects[second]);
                let waste = a.union(b).area().saturating_sub(a.area() + b.area());
                let overlap = a.intersect(b).is_some();
                if best.is_none_or(|(_, _, least, other)| (overlap, least) > (other, waste)) {
                    best = Some((first, second, waste, overlap));
                }
            }
        }
        let Some((first, second, waste, overlap)) = best else {
            return rects;
        };
        // Four wasted tiles are cheaper than another walk through the scene.
        if !overlap && waste > 4 && rects.len() <= MAX_RECTS {
            return rects;
        }
        let other = rects.swap_remove(second);
        rects[first] = rects[first].union(other);
    }
}

fn tiles_in(pixels: u32) -> i32 {
    pixels.div_ceil(TILE as u32) as i32
}

fn visible(
    bounds: Bounds<ScaledPixels>,
    mask: Bounds<ScaledPixels>,
) -> Option<Bounds<ScaledPixels>> {
    let shown = bounds.intersect(&mask);
    (shown.size.width.0 > 0. && shown.size.height.0 > 0.).then_some(shown)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x0: i32, y0: i32, x1: i32, y1: i32) -> ClipRect {
        ClipRect { x0, y0, x1, y1 }
    }

    fn map(changed: &[(i32, i32)]) -> TileMap {
        let mut prints = vec![0; 100];
        for (column, row) in changed {
            prints[(row * 10 + column) as usize] = 1;
        }
        TileMap {
            frame: (310, 320),
            columns: 10,
            rows: 10,
            prints,
        }
    }

    #[test]
    fn equal_frames_have_no_damage() {
        assert!(map(&[(3, 3)]).changed_since(&map(&[(3, 3)])).is_empty());
    }

    #[test]
    fn damage_ends_at_the_frame() {
        assert_eq!(
            map(&[(9, 2), (9, 3)]).changed_since(&map(&[])),
            [rect(288, 64, 310, 128)]
        );
    }

    #[test]
    fn distant_changes_stay_apart_and_close_ones_join() {
        let damage = map(&[(0, 0), (9, 9)]).changed_since(&map(&[]));
        assert_eq!(damage, [rect(0, 0, 32, 32), rect(288, 288, 310, 320)]);
        let damage = map(&[(4, 4), (6, 5)]).changed_since(&map(&[]));
        assert_eq!(damage, [rect(128, 128, 224, 192)]);
    }

    #[test]
    fn another_size_is_all_new() {
        let mut other = map(&[]);
        other.frame = (300, 320);
        assert_eq!(map(&[]).changed_since(&other), [rect(0, 0, 310, 320)]);
    }

    #[test]
    fn joined_rectangles_are_few_and_never_overlap() {
        let scattered = (0..40)
            .map(|index| {
                rect(
                    index * 7 % 50,
                    index * 13 % 50,
                    index * 7 % 50 + 3,
                    index * 13 % 50 + 3,
                )
            })
            .collect();
        let joined = joined(scattered);
        assert!(joined.len() <= MAX_RECTS);
        for (index, first) in joined.iter().enumerate() {
            for second in &joined[index + 1..] {
                assert_eq!(first.intersect(*second), None);
            }
        }
    }
}
