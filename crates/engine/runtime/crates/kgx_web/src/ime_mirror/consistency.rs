// SPDX-License-Identifier: Apache-2.0

use super::{WebWindowInner, ranges};

/// Attempts to represent a changed app selection as a pure element
/// selection move within the existing mirror window.
///
/// The stored window-start hint is re-verified textually against the
/// document before use, so a stale hint (remote edit, any drift) fails
/// verification and falls through to a full window rebuild rather than
/// mispositioning the selection.
pub(super) fn move_selection_within_window(
    window: &WebWindowInner,
    app_selection: &std::ops::Range<usize>,
    editable_range: Option<&std::ops::Range<usize>>,
    min_edge: usize,
) -> bool {
    let mirror = &window.ime_mirror;
    let stored_text = mirror.text.borrow().clone();
    let stored_length = stored_text.encode_utf16().count();
    if stored_length == 0 || mirror.element.value() != stored_text {
        return false;
    }
    let window_start = mirror.window_hint.get();
    if !ranges::window_fits(window_start, stored_length, editable_range) {
        return false;
    }
    let window_end = window_start + stored_length;

    // The new selection must sit inside the window with enough context
    // on both sides — except where the window is pinned to a document or editable
    // boundary, where less context is all the context there is. This is
    // the common case: a chat thread's caret usually sits at the end of
    // the document, where the window has no right margin at all.
    let Some(selection_start) = app_selection.start.checked_sub(window_start) else {
        return false;
    };
    let Some(selection_end) = app_selection.end.checked_sub(window_start) else {
        return false;
    };
    if selection_end < selection_start {
        return false;
    }
    if selection_end > stored_length {
        return false;
    }
    if selection_start < min_edge && window_start != editable_range.map_or(0, |range| range.start) {
        return false;
    }

    // Verify the hint: the stored window text must still equal the
    // document at this alignment. Asking for one unit extra also
    // determines whether the window reaches the document's end, which
    // excuses a missing right margin.
    let mut adjusted = None;
    let document_text = window
        .with_input_handler(|handler| {
            handler.text_for_range(
                window_start..editable_range.map_or(window_end.saturating_add(1), |range| {
                    range.end.min(window_end.saturating_add(1))
                }),
                &mut adjusted,
            )
        })
        .flatten()
        .unwrap_or_default();
    let document_text_length = document_text.encode_utf16().count();
    if adjusted
        .as_ref()
        .is_some_and(|range| range.start != window_start)
    {
        return false;
    }
    let window_at_right_boundary = document_text_length == stored_length
        || editable_range.is_some_and(|range| window_end == range.end);
    if selection_end + min_edge > stored_length && !window_at_right_boundary {
        return false;
    }
    if !document_text.starts_with(stored_text.as_str()) || document_text_length > stored_length + 1
    {
        return false;
    }

    mirror
        .element
        .set_selection_range(selection_start as u32, selection_end as u32)
        .ok();
    let actual_start = mirror.element.selection_start().ok().flatten();
    let actual_end = mirror.element.selection_end().ok().flatten();
    if actual_start != Some(selection_start as u32) || actual_end != Some(selection_end as u32) {
        return false;
    }
    mirror
        .selection
        .set((selection_start as u32, selection_end as u32));
    true
}

/// Whether the hidden element, at its current window alignment, is still
/// an accurate mirror of the document around the app selection with
/// enough context on both sides. When this holds, a sync must not touch
/// the element, because writes restart the IME connection.
pub(super) fn is_consistent(
    window: &WebWindowInner,
    app_selection: &std::ops::Range<usize>,
    editable_range: Option<&std::ops::Range<usize>>,
    min_edge: usize,
) -> bool {
    let mirror = &window.ime_mirror;
    let (element_selection_start, element_selection_end) = mirror.selection.get();
    let element_selection_start = element_selection_start as usize;
    let element_selection_end = element_selection_end as usize;
    let stored_text = mirror.text.borrow().clone();
    let stored_length = stored_text.encode_utf16().count();

    if stored_length == 0 {
        return false;
    }
    // The element's real selection must match what we believe it is.
    if mirror.element.selection_start().ok().flatten() != Some(element_selection_start as u32)
        || mirror.element.selection_end().ok().flatten() != Some(element_selection_end as u32)
    {
        return false;
    }
    // Enough context on both sides of the selection, unless the window
    // is pinned to a document boundary (start of window at document
    // offset 0, or window end at document end — approximated by the
    // stored window being shorter than requested on that side).
    let app_window_start = match app_selection.start.checked_sub(element_selection_start) {
        Some(start) => start,
        None => return false,
    };
    if !ranges::window_fits(app_window_start, stored_length, editable_range) {
        return false;
    }
    let window_end = app_window_start + stored_length;
    let has_left_context = element_selection_start >= min_edge
        || app_window_start == editable_range.map_or(0, |range| range.start);
    let right_context = stored_length.saturating_sub(element_selection_end);
    if !has_left_context || right_context < min_edge {
        // A short right side is fine when the window genuinely reaches
        // the end of the document; verify by asking for one unit past
        // the stored window.
        let mut adjusted = None;
        let past_end = window_end;
        let at_editable_end = editable_range.is_some_and(|range| past_end == range.end);
        let more = window
            .with_input_handler(|handler| {
                handler.text_for_range(
                    past_end..past_end.saturating_add(usize::from(!at_editable_end)),
                    &mut adjusted,
                )
            })
            .flatten()
            .unwrap_or_default();
        if !has_left_context || !more.is_empty() {
            return false;
        }
    }
    // The stored window must still equal the document at this alignment
    // (a remote edit inside the window invalidates it), and the element
    // must still hold exactly the stored text.
    let mut adjusted = None;
    let document_text = window
        .with_input_handler(|handler| {
            handler.text_for_range(
                app_window_start..app_window_start + stored_length,
                &mut adjusted,
            )
        })
        .flatten()
        .unwrap_or_default();
    if adjusted
        .as_ref()
        .is_some_and(|range| range.start != app_window_start)
        || document_text != stored_text
    {
        return false;
    }
    if mirror.element.value() != stored_text {
        return false;
    }
    // The element selection corresponds to the app selection end too?
    app_selection.end.checked_sub(app_window_start) == Some(element_selection_end)
}
