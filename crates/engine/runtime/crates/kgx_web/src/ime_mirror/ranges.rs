// SPDX-License-Identifier: Apache-2.0
// Bounds and selection alignment adapted from zed-industries/zed#63294/#63311.

use std::ops::Range;

pub(crate) fn contains(bounds: Option<&Range<usize>>, range: &Range<usize>) -> bool {
    range.start <= range.end
        && bounds.is_none_or(|bounds| bounds.start <= range.start && range.end <= bounds.end)
}

pub(crate) fn window_fits(start: usize, length: usize, bounds: Option<&Range<usize>>) -> bool {
    start
        .checked_add(length)
        .is_some_and(|end| contains(bounds, &(start..end)))
}

pub(crate) fn context_window(
    selection: &Range<usize>,
    bounds: Option<&Range<usize>>,
    context: usize,
) -> Range<usize> {
    if !contains(bounds, selection) {
        let at = bounds.map_or(selection.start, |bounds| bounds.start.min(bounds.end));
        return at..at;
    }
    let start = selection.start.saturating_sub(context);
    let end = selection.end.saturating_add(context);
    match bounds {
        Some(bounds) => start.max(bounds.start)..end.min(bounds.end),
        None => start..end,
    }
}

pub(crate) fn map_selection(
    app: &Range<usize>,
    stored: (u32, u32),
    live: (u32, u32),
    bounds: Option<&Range<usize>>,
) -> Option<Range<usize>> {
    if app.start > app.end || stored.0 > stored.1 || live.0 > live.1 {
        return None;
    }
    let alignment = app.start.checked_sub(stored.0 as usize)?;
    if app.end.checked_sub(stored.1 as usize)? != alignment {
        return None;
    }
    let range = alignment.checked_add(live.0 as usize)?..alignment.checked_add(live.1 as usize)?;
    contains(bounds, &range).then_some(range)
}

pub(crate) fn defer_sync(
    focused: bool,
    rejected: bool,
    text_matches: bool,
    stored: (u32, u32),
    live: (u32, u32),
) -> bool {
    focused && !rejected && text_matches && stored != live
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn context_stays_inside_the_editable_region() {
        let bounds = 4..10;
        assert_eq!(context_window(&(6..8), Some(&bounds), 512), bounds);
        assert_eq!(context_window(&(4..4), Some(&bounds), 512), bounds);
        assert_eq!(context_window(&(10..10), Some(&bounds), 512), bounds);
        assert!(context_window(&(2..6), Some(&bounds), 512).is_empty());
        assert!(context_window(&(8..12), Some(&bounds), 512).is_empty());
        assert!(context_window(&(12..12), Some(&bounds), 512).is_empty());
        assert_eq!(context_window(&(6..8), None, 512), 0..520);
        assert_eq!(
            context_window(&(usize::MAX..usize::MAX), None, 512).end,
            usize::MAX
        );
    }

    #[test]
    fn an_adjusted_surrogate_range_must_not_expose_text_outside_the_region() {
        // The emoji occupies UTF-16 units 6..8, not 6..7.
        let text = "prefix😀suffix";
        assert_eq!(text.encode_utf16().count(), 14);
        assert!(window_fits(6, 2, Some(&(6..8))));
        assert!(!window_fits(6, 2, Some(&(7..8))));
        assert!(!window_fits(usize::MAX, 1, None));
        assert!(!contains(Some(&(10..4)), &(6..8)));
    }

    #[test]
    fn selection_moves_use_current_alignment_and_respect_the_region() {
        assert_eq!(
            map_selection(&(106..108), (6, 8), (4, 8), None),
            Some(104..108)
        );
        assert_eq!(
            map_selection(&(106..108), (6, 8), (4, 8), Some(&(105..110))),
            None
        );
        assert_eq!(map_selection(&(107..108), (6, 8), (4, 8), None), None);
        assert_eq!(map_selection(&(2..4), (6, 8), (4, 8), None), None);
        assert_eq!(map_selection(&(10..12), (6, 8), (9, 8), None), None);
        assert_eq!(
            map_selection(&(usize::MAX - 1..usize::MAX), (0, 1), (2, 3), None),
            None
        );
    }

    #[test]
    fn a_pending_selection_import_owns_the_mirror_until_adopted_or_rejected() {
        let stored = (8, 8);
        let ime_preview = (3, 8);
        assert!(defer_sync(true, false, true, stored, ime_preview));
        assert!(!defer_sync(true, false, true, ime_preview, ime_preview));
        assert!(!defer_sync(true, true, true, stored, ime_preview));
        assert!(!defer_sync(false, false, true, stored, ime_preview));
        assert!(!defer_sync(true, false, false, stored, ime_preview));
    }
}
