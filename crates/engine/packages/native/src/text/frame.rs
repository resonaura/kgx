// SPDX-License-Identifier: Apache-2.0.
//! Window-owned text paint and replay data. Original selection implementation: Comet (MIT).
//! Upstream: https://github.com/zeronsh/comet/blob/main/crates/ui/src/markdown/render.rs
use super::paint::{LinkPressState, PaintedHighlight, RegEntry, StartRegion};
use kgx::{point, px, Bounds, SharedString, Window};
use std::cell::RefCell;

#[derive(Default)]
pub(super) struct TextFrame {
    registry: RefCell<Vec<RegEntry>>,
    previous_registry: RefCell<Vec<RegEntry>>,
    starts: RefCell<Vec<StartRegion>>,
    previous_starts: RefCell<Vec<StartRegion>>,
    links: RefCell<LinkPressState>,
    painted: RefCell<Vec<SharedString>>,
    previous_painted: RefCell<Vec<SharedString>>,
    highlights: RefCell<Vec<PaintedHighlight>>,
    previous_highlights: RefCell<Vec<PaintedHighlight>>,
}

use crate::renderer::local::WindowField;
pub(super) const REGISTRY: WindowField<TextFrame, Vec<RegEntry>> =
    WindowField::new(|s| &s.registry);
pub(super) const PREV_REGISTRY: WindowField<TextFrame, Vec<RegEntry>> =
    WindowField::new(|s| &s.previous_registry);
pub(super) const START_REGIONS: WindowField<TextFrame, Vec<StartRegion>> =
    WindowField::new(|s| &s.starts);
pub(super) const PREV_START_REGIONS: WindowField<TextFrame, Vec<StartRegion>> =
    WindowField::new(|s| &s.previous_starts);
pub(super) const LINK_PRESS: WindowField<TextFrame, LinkPressState> =
    WindowField::new(|s| &s.links);
pub(super) const PAINTED: WindowField<TextFrame, Vec<SharedString>> =
    WindowField::new(|s| &s.painted);
pub(super) const PREV_PAINTED: WindowField<TextFrame, Vec<SharedString>> =
    WindowField::new(|s| &s.previous_painted);
pub(super) const HIGHLIGHTS: WindowField<TextFrame, Vec<PaintedHighlight>> =
    WindowField::new(|s| &s.highlights);
pub(super) const PREV_HIGHLIGHTS: WindowField<TextFrame, Vec<PaintedHighlight>> =
    WindowField::new(|s| &s.previous_highlights);

#[derive(Clone, Copy, Debug, Default)]
pub struct TextPaintCheckpoint {
    pub registry: usize,
    pub start_regions: usize,
    pub painted: usize,
    pub highlights: usize,
}

pub fn text_paint_checkpoint(window: &Window) -> TextPaintCheckpoint {
    TextPaintCheckpoint {
        registry: REGISTRY.with(window, |r| r.borrow().len()),
        start_regions: START_REGIONS.with(window, |r| r.borrow().len()),
        painted: PAINTED.with(window, |p| p.borrow().len()),
        highlights: HIGHLIGHTS.with(window, |h| h.borrow().len()),
    }
}

pub fn replay_text_paint_range_translated(
    window: &Window,
    start: &TextPaintCheckpoint,
    end: &TextPaintCheckpoint,
    dx: f32,
    dy: f32,
) -> (TextPaintCheckpoint, TextPaintCheckpoint) {
    let translated = dx != 0.0 || dy != 0.0;
    let delta = point(px(dx), px(dy));
    let new_start = text_paint_checkpoint(window);
    PREV_REGISTRY.with(window, |prev| {
        let prev = prev.borrow();
        if start.registry <= end.registry && end.registry <= prev.len() {
            let slice = &prev[start.registry..end.registry];
            REGISTRY.with(window, |curr| {
                let mut curr = curr.borrow_mut();
                if !translated {
                    curr.extend_from_slice(slice);
                } else {
                    curr.reserve(slice.len());
                    for entry in slice {
                        let mut moved = entry.clone();
                        moved.offset = moved.offset + delta;
                        if let Some(hb) = &mut moved.hitbox {
                            hb.bounds.origin = hb.bounds.origin + delta;
                        }
                        curr.push(moved);
                    }
                }
            });
        }
    });
    PREV_START_REGIONS.with(window, |prev| {
        let prev = prev.borrow();
        if start.start_regions <= end.start_regions && end.start_regions <= prev.len() {
            let slice = &prev[start.start_regions..end.start_regions];
            START_REGIONS.with(window, |curr| {
                let mut curr = curr.borrow_mut();
                if !translated {
                    curr.extend_from_slice(slice);
                } else {
                    curr.reserve(slice.len());
                    for region in slice {
                        curr.push(StartRegion {
                            bounds: Bounds {
                                origin: region.bounds.origin + delta,
                                size: region.bounds.size,
                            },
                            selectable: region.selectable,
                        });
                    }
                }
            });
        }
    });
    PREV_PAINTED.with(window, |prev| {
        let prev = prev.borrow();
        if start.painted <= end.painted && end.painted <= prev.len() {
            PAINTED.with(window, |curr| {
                curr.borrow_mut()
                    .extend_from_slice(&prev[start.painted..end.painted]);
            });
        }
    });
    PREV_HIGHLIGHTS.with(window, |prev| {
        let prev = prev.borrow();
        if start.highlights <= end.highlights && end.highlights <= prev.len() {
            let slice = &prev[start.highlights..end.highlights];
            HIGHLIGHTS.with(window, |curr| {
                let mut curr = curr.borrow_mut();
                if !translated {
                    curr.extend_from_slice(slice);
                } else {
                    curr.reserve(slice.len());
                    for hl in slice {
                        let mut moved = hl.clone();
                        for rect in &mut moved.rects {
                            rect.0 += dx;
                            rect.1 += dy;
                        }
                        curr.push(moved);
                    }
                }
            });
        }
    });
    let new_end = text_paint_checkpoint(window);
    (new_start, new_end)
}

pub(super) fn swap_and_clear<T>(curr: &RefCell<Vec<T>>, prev: &RefCell<Vec<T>>) {
    let mut curr = curr.borrow_mut();
    let mut prev = prev.borrow_mut();
    std::mem::swap(&mut *curr, &mut *prev);
    curr.clear();
}
