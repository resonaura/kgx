// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63294/#63311.

use super::EventListenerHandle;
use crate::{ime_mirror::ranges, window::WebWindowInner};
use std::rc::Rc;
use wasm_bindgen::JsValue;

/// Direct insertions (composition, paste and hardware text) also use the current
/// editable region, rather than trusting a mirror built before the region moved.
pub(super) fn accepts_edit(handler: &mut kgx::PlatformInputHandler) -> bool {
    let Some(bounds) = handler.text_input_editable_range() else {
        return true;
    };
    handler
        .marked_text_range()
        .or_else(|| {
            handler
                .selected_text_range(false)
                .map(|selection| selection.range)
        })
        .is_some_and(|range| ranges::contains(Some(&bounds), &range))
}

impl WebWindowInner {
    /// Imports a mirror selection preview without replacing its text. Chrome
    /// delivers text-control selectionchange on the document, asynchronously.
    pub(super) fn register_selection_change(self: &Rc<Self>) -> Option<EventListenerHandle> {
        let document = self.browser_window.document()?;
        let this = Rc::clone(self);
        Some(EventListenerHandle::add(
            document.as_ref(),
            "selectionchange",
            move |_: JsValue| {
                if this.is_composing.get()
                    || !this.ime_mirror.is_focused()
                    || this.ime_mirror.value() != this.ime_mirror.stored_text()
                {
                    return;
                }
                let Some(start) = this.ime_mirror.selection_start() else {
                    return;
                };
                let live = (
                    start,
                    this.ime_mirror.element_selection_end().unwrap_or(start),
                );
                let stored = this.ime_mirror.stored_selection();
                if live == stored {
                    return;
                }
                let applied = this.with_input_handler(|handler| {
                    let Some(selection) = handler.selected_text_range(false) else {
                        return false;
                    };
                    let editable = handler.text_input_editable_range();
                    let Some(range) =
                        ranges::map_selection(&selection.range, stored, live, editable.as_ref())
                    else {
                        return false;
                    };
                    handler.set_selected_text_range(range.clone());
                    // Older handlers may keep the default no-op setter; clamping
                    // handlers may also choose a different range. In either case
                    // the next sync must restore the app's actual selection.
                    handler
                        .selected_text_range(false)
                        .is_some_and(|selection| selection.range == range)
                });
                if applied == Some(true) {
                    this.ime_mirror.adopt_element_state();
                } else {
                    this.ime_mirror.reject_selection_import();
                    this.schedule_ime_mirror_sync();
                }
            },
        ))
    }
}
