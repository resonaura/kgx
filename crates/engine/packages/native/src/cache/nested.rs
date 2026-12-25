//! Keeps the records of the layers inside a replayed layer.
//!
//! A replayed layer copies its part of the last frame, and the layers in it are in that copy. When
//! it is an exact copy, their records only have to learn where they are now. Otherwise they would
//! be lost, and the first step of a scroll after a still frame would build the whole page again.

use std::ops::Range;

use kgx::{PaintIndex, PrepaintStateIndex, Window};

use super::subtree::{SubtreeCache, SubtreeRecord};
use crate::text::paint::TextPaintCheckpoint;

/// Where a layer was in the paint of the last frame, and where the copy of it is in this one.
pub(crate) struct PaintCopy {
    pub paint: (Range<PaintIndex>, Range<PaintIndex>),
    pub bounds: (Range<usize>, Range<usize>),
    pub text: (TextRange, TextRange),
}

type TextRange = (TextPaintCheckpoint, TextPaintCheckpoint);

impl SubtreeCache {
    /// Follows the layers in `old`, the prepaint of a layer recorded at `frame`, to its exact copy
    /// `new`. Returns them, so that their paint can be followed as well.
    pub fn follow_prepaint(
        &mut self,
        outer: u64,
        frame: u64,
        old: &Range<PrepaintStateIndex>,
        new: &Range<PrepaintStateIndex>,
        window: &Window,
    ) -> Vec<u64> {
        let mut nested = Vec::new();
        for (&id, record) in &mut self.records {
            if id == outer || record.recorded_frame != frame || record.painted_frame != Some(frame) {
                continue;
            }
            let range = &record.prepaint_range;
            let (Some(start), Some(end)) =
                (range.start.in_copy(old, new), range.end.in_copy(old, new))
            else {
                continue;
            };
            record.prepaint_range = start..end;
            record.recorded_frame = window.drawn_frames();
            record.layout = window.held_layout(record.layout.layout_id());
            nested.push(id);
        }
        nested
    }

    /// Follows the paint of the layers that [`Self::follow_prepaint`] found. A layer that is not
    /// followed stays unpainted, and is built the next time.
    pub fn follow_paint(&mut self, nested: &[u64], copy: &PaintCopy, window: &Window) {
        for id in nested {
            if let Some(record) = self.records.get_mut(id) {
                if follow(record, copy).is_some() {
                    record.painted_frame = Some(window.drawn_frames());
                }
            }
        }
    }
}

fn follow(record: &mut SubtreeRecord, copy: &PaintCopy) -> Option<()> {
    let (old, new) = &copy.paint;
    let paint = record.paint_range.start.in_copy(old, new)?..record.paint_range.end.in_copy(old, new)?;
    let (old, new) = &copy.bounds;
    let bounds = index_in_copy(record.bounds_log_range.start, old, new)?
        ..index_in_copy(record.bounds_log_range.end, old, new)?;
    let (start, end) = record.text_paint_range;
    let text = (text_in_copy(start, &copy.text)?, text_in_copy(end, &copy.text)?);
    record.paint_range = paint;
    record.bounds_log_range = bounds;
    record.text_paint_range = text;
    Some(())
}

fn index_in_copy(at: usize, old: &Range<usize>, new: &Range<usize>) -> Option<usize> {
    let inside = old.start <= at && at <= old.end;
    (inside && old.len() == new.len()).then(|| new.start + (at - old.start))
}

fn text_in_copy(
    at: TextPaintCheckpoint,
    (old, new): &(TextRange, TextRange),
) -> Option<TextPaintCheckpoint> {
    let part = |of: fn(&TextPaintCheckpoint) -> usize| {
        index_in_copy(of(&at), &(of(&old.0)..of(&old.1)), &(of(&new.0)..of(&new.1)))
    };
    Some(TextPaintCheckpoint {
        registry: part(|c| c.registry)?,
        start_regions: part(|c| c.start_regions)?,
        painted: part(|c| c.painted)?,
        highlights: part(|c| c.highlights)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_place_is_followed_only_into_an_exact_copy() {
        assert_eq!(index_in_copy(7, &(5..9), &(20..24)), Some(22));
        assert_eq!(index_in_copy(9, &(5..9), &(0..4)), Some(4));
        assert_eq!(index_in_copy(4, &(5..9), &(20..24)), None);
        assert_eq!(index_in_copy(10, &(5..9), &(20..24)), None);
        assert_eq!(index_in_copy(7, &(5..9), &(20..23)), None);
    }

    #[test]
    fn a_text_place_is_followed_in_every_list() {
        let at = |registry, painted| TextPaintCheckpoint {
            registry,
            painted,
            ..Default::default()
        };
        let copy = ((at(2, 10), at(6, 20)), (at(0, 30), at(4, 40)));
        let place = text_in_copy(at(3, 15), &copy).expect("inside");
        assert_eq!((place.registry, place.painted), (1, 35));
        assert!(text_in_copy(at(3, 9), &copy).is_none());
    }
}
