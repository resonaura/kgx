//! The hidden `<textarea>` that connects browser IMEs to KGX.
//!
//! IMEs (software keyboards, composition engines) decide what backspace,
//! autocorrect, and suggestions mean by inspecting the focused editable
//! element's value and selection. This module owns that element and keeps a
//! window of the document's text mirrored into it, so IME edits arrive as
//! interpretable events instead of operations against an empty field.
//!
//! The element's value and selection are only ever written by [`sync`],
//! reached through [`ImeMirror::schedule_sync`]: every write is observed by
//! the IME and makes the browser restart the IME's input connection, so
//! writes must be coalesced to at most one per browser event-loop turn,
//! landing only after the current gesture's events have all dispatched.
//! Keeping the element and its write path private to this module makes that
//! discipline a compile-time guarantee rather than a convention.

mod configuration;
mod consistency;
pub(crate) mod ranges;

use consistency::{is_consistent, move_selection_within_window};

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use wasm_bindgen::JsCast;

use crate::window::WebWindowInner;

/// UTF-16 code units of document text mirrored on each side of the
/// selection.
///
/// There is no demand-driven protocol to size this against: an IME's
/// context requests (e.g. Android's `getTextBeforeCursor`) are answered by
/// the browser from the element's current state, invisibly to the page, so
/// the window must be provisioned ahead of time. The lower bound is what
/// IMEs actually read — sentence-scale context, on the order of a hundred
/// units. The upper bound is that the window size is a per-keystroke cost,
/// not a one-time cost: every imported edit diffs the element's full value
/// against the stored mirror, and every rebuild writes the full window into
/// the element and re-snapshots it across the browser–IME boundary, all on
/// the main thread between frames. An IME that would read further than the
/// window simply sees text truncated at the window's edge — the same thing
/// it sees near the start of any short field — so oversizing buys nothing.
const CONTEXT_CHARS: usize = 512;

/// The element is left alone until the selection gets this close to the
/// mirrored window's edge (unless it desynchronizes outright). Must exceed
/// the span an IME plausibly reads or edits around the caret within a
/// single gesture (a long word plus autocorrect lookback); beyond that,
/// recentering lazily is strictly better, because every recenter is an
/// element write and therefore an IME restart.
const MIN_EDGE_CHARS: usize = 64;

/// The hidden `<textarea>` / `<input>` pair that connects browser IMEs,
/// password managers, and autofill to KGX, plus the bookkeeping that relates
/// the active element to the document.
///
/// The elements and every value/selection write on them are private to this
/// module; other code interacts through read accessors, focus and
/// read-only control, and [`ImeMirror::schedule_sync`].
pub(crate) struct ImeMirror {
    textarea: web_sys::HtmlTextAreaElement,
    input: web_sys::HtmlInputElement,
    active_is_input: Cell<bool>,
    is_password: Cell<bool>,
    read_only: Cell<bool>,
    last_bounds: Cell<Option<kgx::Bounds<kgx::Pixels>>>,
    /// The mirror text most recently synced to (or observed in) the hidden
    /// element. `input` events diff the element's new value against this to
    /// recover what edit the IME performed.
    text: RefCell<String>,
    /// The element's selection (in element-local UTF-16 offsets) as of the
    /// last sync or imported edit. Gives IME edits their position relative
    /// to the caret; deliberately element-local, never document
    /// coordinates, which go stale in a collaborative document.
    selection: Cell<(u32, u32)>,
    /// Document offset where the mirror window starts — as a *hint only*.
    /// It is never trusted for edits: every use first re-verifies the
    /// stored window text against the document at this alignment, so a
    /// stale hint costs a window rebuild instead of a misplaced edit.
    window_hint: Cell<usize>,
    /// Whether a coalesced sync is already scheduled for the next task.
    /// Multiple sync requests within one gesture must collapse into a
    /// single element write after the gesture: keyboards sample the field
    /// between writes, and a mid-gesture barrage desynchronizes their word
    /// model.
    sync_scheduled: Cell<bool>,
    /// A rejected selection import must yield to the app on the next sync.
    selection_import_rejected: Cell<bool>,
}

fn style_hidden_field(element: &web_sys::HtmlElement, visible: bool) -> anyhow::Result<()> {
    element
        .set_attribute("data-kgx-input", "")
        .map_err(|e| anyhow::anyhow!("Failed to mark the IME element: {e:?}"))?;
    let style = element.style();
    for (property, value) in [
        ("position", "fixed"),
        ("top", "0"),
        ("left", "0"),
        ("width", "1px"),
        ("height", "1px"),
        ("margin", "0"),
        ("padding", "0"),
        ("border", "0"),
        ("outline", "none"),
        ("opacity", "0"),
        ("overflow", "hidden"),
        ("background", "transparent"),
        ("caret-color", "transparent"),
        ("color", "transparent"),
        ("pointer-events", "none"),
        // Android Chrome zooms onto a focused field smaller than 16px.
        ("font-size", "16px"),
        ("display", if visible { "block" } else { "none" }),
    ] {
        style
            .set_property_with_priority(property, value, "important")
            .map_err(|e| {
                anyhow::anyhow!("Failed to hide the IME element ({property}): {e:?}")
            })?;
    }
    if visible {
        element.remove_attribute("aria-hidden").ok();
        element.set_attribute("tabindex", "0").ok();
    } else {
        element.set_attribute("aria-hidden", "true").ok();
        element.set_attribute("tabindex", "-1").ok();
    }
    Ok(())
}

impl ImeMirror {
    pub(crate) fn new(
        document: &web_sys::Document,
        body: &web_sys::HtmlElement,
    ) -> anyhow::Result<Self> {
        // A textarea for multiline editing (single-line inputs strip newlines)
        // paired with a semantic `<input>` for single-line fields so browsers
        // recognize password, email, search, url, tel, and autofill fields.
        let textarea: web_sys::HtmlTextAreaElement = document
            .create_element("textarea")
            .map_err(|e| anyhow::anyhow!("Failed to create textarea element: {e:?}"))?
            .dyn_into()
            .map_err(|e| anyhow::anyhow!("Created element is not a textarea: {e:?}"))?;
        let input: web_sys::HtmlInputElement = document
            .create_element("input")
            .map_err(|e| anyhow::anyhow!("Failed to create input element: {e:?}"))?
            .dyn_into()
            .map_err(|e| anyhow::anyhow!("Created element is not an input: {e:?}"))?;
        input.set_type("text");
        // Host `input`/`textarea` CSS must not unhide these. iOS also pops
        // the software keyboard for a focused 1px field unless it starts
        // read-only; a focused KGX text element explicitly activates it.
        style_hidden_field(textarea.as_ref(), true)?;
        style_hidden_field(input.as_ref(), false)?;
        textarea.set_read_only(true);
        input.set_read_only(true);
        let mirror = Self {
            textarea,
            input,
            active_is_input: Cell::new(false),
            is_password: Cell::new(false),
            read_only: Cell::new(true),
            last_bounds: Cell::new(None),
            text: RefCell::new(String::new()),
            selection: Cell::new((0, 0)),
            window_hint: Cell::new(0),
            sync_scheduled: Cell::new(false),
            selection_import_rejected: Cell::new(false),
        };
        mirror.apply_configuration(&kgx::TextInputConfiguration::default(), None)?;
        body.append_child(&mirror.textarea)
            .map_err(|e| anyhow::anyhow!("Failed to append textarea to body: {e:?}"))?;
        body.append_child(&mirror.input)
            .map_err(|e| anyhow::anyhow!("Failed to append input to body: {e:?}"))?;
        Ok(mirror)
    }

    pub(crate) fn event_targets(&self) -> [&web_sys::EventTarget; 2] {
        [self.textarea.as_ref(), self.input.as_ref()]
    }

    pub(super) fn active_html_element(&self) -> &web_sys::HtmlElement {
        if self.active_is_input.get() {
            self.input.as_ref()
        } else {
            self.textarea.as_ref()
        }
    }

    pub(super) fn active_element(&self) -> &web_sys::Element {
        if self.active_is_input.get() {
            self.input.as_ref()
        } else {
            self.textarea.as_ref()
        }
    }

    pub(crate) fn is_password(&self) -> bool {
        self.is_password.get()
    }

    pub(crate) fn focus(&self) {
        self.active_html_element().focus().ok();
    }

    pub(crate) fn is_focused(&self) -> bool {
        let textarea: &web_sys::Element = self.textarea.as_ref();
        let input: &web_sys::Element = self.input.as_ref();
        web_sys::window()
            .and_then(|window| window.document())
            .and_then(|document| document.active_element())
            .is_some_and(|active| &active == textarea || &active == input)
    }

    pub(crate) fn blur(&self) {
        self.textarea.blur().ok();
        self.input.blur().ok();
    }

    pub(crate) fn is_read_only(&self) -> bool {
        self.read_only.get()
    }

    pub(crate) fn set_read_only(&self, read_only: bool) {
        if self.read_only.replace(read_only) == read_only {
            return;
        }
        self.textarea.set_read_only(read_only);
        self.input.set_read_only(read_only);
    }

    /// Park the hidden field on the focused caret (viewport coordinates).
    /// iOS dismisses the keyboard if the focused control is a clipped 1px box
    /// at (0,0), and desktop password managers anchor autofill popups to it.
    pub(crate) fn set_caret_bounds(&self, bounds: kgx::Bounds<kgx::Pixels>) {
        self.last_bounds.set(Some(bounds));
        let style = self.active_html_element().style();
        let top = f32::from(bounds.origin.y).max(0.0);
        let left = f32::from(bounds.origin.x).max(0.0);
        let (min_width, min_height) = if self.active_is_input.get() {
            (120.0, 24.0)
        } else {
            (16.0, 16.0)
        };
        let width = f32::from(bounds.size.width).max(min_width);
        let height = f32::from(bounds.size.height).max(min_height);
        for (property, value) in [
            ("top", format!("{top}px")),
            ("left", format!("{left}px")),
            ("width", format!("{width}px")),
            ("height", format!("{height}px")),
        ] {
            style
                .set_property_with_priority(property, &value, "important")
                .ok();
        }
    }

    pub(crate) fn remove(&self) {
        let textarea: &web_sys::Element = self.textarea.as_ref();
        let input: &web_sys::Element = self.input.as_ref();
        textarea.remove();
        input.remove();
    }

    pub(crate) fn value(&self) -> String {
        if self.active_is_input.get() {
            self.input.value()
        } else {
            self.textarea.value()
        }
    }

    pub(super) fn set_value(&self, value: &str) {
        if self.active_is_input.get() {
            self.input.set_value(value);
        } else {
            self.textarea.set_value(value);
        }
    }

    pub(crate) fn selection_start(&self) -> Option<u32> {
        if self.active_is_input.get() {
            self.input.selection_start().ok().flatten()
        } else {
            self.textarea.selection_start().ok().flatten()
        }
    }

    pub(crate) fn element_selection_end(&self) -> Option<u32> {
        if self.active_is_input.get() {
            self.input.selection_end().ok().flatten()
        } else {
            self.textarea.selection_end().ok().flatten()
        }
    }

    pub(super) fn set_selection_range(&self, start: u32, end: u32) {
        if self.active_is_input.get() {
            self.input.set_selection_range(start, end).ok();
        } else {
            self.textarea.set_selection_range(start, end).ok();
        }
    }

    pub(crate) fn reject_selection_import(&self) {
        self.selection_import_rejected.set(true);
    }

    pub(crate) fn stored_text(&self) -> String {
        self.text.borrow().clone()
    }

    pub(crate) fn stored_selection(&self) -> (u32, u32) {
        self.selection.get()
    }

    /// Adopts the element's current value and selection as the mirror
    /// baseline without writing to the element. Used when the browser
    /// itself applied an edit (an imported IME edit, a composition commit):
    /// the element is already what the IME expects, and echoing a write
    /// back would restart the IME mid-gesture.
    pub(crate) fn adopt_element_state(&self) {
        *self.text.borrow_mut() = self.value();
        let selection_start = self.selection_start().unwrap_or(0);
        let selection_end = self.element_selection_end().unwrap_or(selection_start);
        self.selection.set((selection_start, selection_end));
    }

    /// Schedules a coalesced sync of the mirror for the next task.
    ///
    /// Event handlers must not write to the mirror element mid-gesture:
    /// every write (value, selection) is observed by the IME, and a
    /// sequence of writes inside one gesture desynchronizes its model of
    /// the field (every native-behaving reference — a plain textarea —
    /// performs at most one such change per gesture). Deferring to a
    /// zero-delay timeout coalesces all sync requests from one gesture into
    /// a single write that lands after the browser has finished processing
    /// the gesture's events.
    ///
    /// `sync` is deliberately nested here so that scheduling is the only
    /// way to reach it: a direct synchronous call would reintroduce the
    /// mid-gesture writes this indirection exists to prevent.
    pub(crate) fn schedule_sync(window: &Rc<WebWindowInner>) {
        if window.ime_mirror.sync_scheduled.replace(true) {
            return;
        }
        let closure = wasm_bindgen::closure::Closure::once_into_js({
            let window = Rc::clone(window);
            move || {
                window.ime_mirror.sync_scheduled.set(false);
                sync(&window);
            }
        });
        window
            .browser_window
            .set_timeout_with_callback(closure.unchecked_ref())
            .ok();

        /// Mirrors the text surrounding the selection into the hidden
        /// element.
        ///
        /// With an empty element, Gboard deletes against its private buffer
        /// (the keypress reaches the page only as an `"Unidentified"`
        /// placeholder) and its suggestion strip has no context. Mirroring
        /// a window of real text makes those operations arrive as
        /// interpretable `beforeinput` events.
        ///
        /// All offsets are UTF-16 code units on both sides: KGX's
        /// input-handler protocol and JavaScript string indexing agree by
        /// construction.
        ///
        /// Writing to the element is a last resort: any rewrite of its
        /// value or selection makes the browser restart the IME's input
        /// connection, which resets the keyboard's state — fatal in the
        /// middle of a keyboard's multi-step edit sequence (suggestion
        /// picks arrive as delete-then-insert pairs). After an imported
        /// edit, the element already *is* a faithful — if off-center —
        /// window of the document, so this first verifies the element
        /// against the document at its current alignment and skips every
        /// write while that holds. The window is rebuilt only when the app
        /// changed independently (caret moved by tap or keybinding, remote
        /// edit inside the window) or the selection drifted too close to
        /// the window's edge to give the IME context.
        fn sync(window: &WebWindowInner) {
            if window.is_composing.get() {
                return;
            }
            let mirror = &window.ime_mirror;
            let accepts_input = window
                .with_input_handler(|handler| handler.query_accepts_text_input())
                .unwrap_or(false);
            mirror.set_read_only(!accepts_input);
            let rejected = mirror.selection_import_rejected.replace(false);
            let live_start = mirror.selection_start().unwrap_or(0);
            let live_end = mirror.element_selection_end().unwrap_or(live_start);
            // selectionchange is asynchronous and may arrive after this sync.
            // The live selection belongs to that import until adopted/rejected.
            if ranges::defer_sync(
                mirror.is_focused(),
                rejected,
                *mirror.text.borrow() == mirror.value(),
                mirror.selection.get(),
                (live_start, live_end),
            ) {
                return;
            }
            let selection = window
                .with_input_handler(|handler| handler.selected_text_range(false))
                .flatten();
            let Some(selection) = selection else {
                if !mirror.text.borrow().is_empty() {
                    mirror.set_value("");
                    mirror.text.borrow_mut().clear();
                }
                mirror.selection.set((0, 0));
                return;
            };

            let editable_range = window
                .with_input_handler(|handler| handler.text_input_editable_range())
                .flatten();
            if is_consistent(
                window,
                &selection.range,
                editable_range.as_ref(),
                MIN_EDGE_CHARS,
            ) {
                return;
            }

            // A caret move within the existing window (a tap into nearby
            // text) must update only the element's selection, like a native
            // tap in a plain textarea. Rewriting the value restarts the IME
            // connection, which desynchronizes the keyboard's word model
            // right when it is about to act on the tapped word.
            if move_selection_within_window(
                window,
                &selection.range,
                editable_range.as_ref(),
                MIN_EDGE_CHARS,
            ) {
                return;
            }

            let window_range =
                ranges::context_window(&selection.range, editable_range.as_ref(), CONTEXT_CHARS);
            let mut adjusted = None;
            let mut text = window
                .with_input_handler(|handler| {
                    handler.text_for_range(window_range.clone(), &mut adjusted)
                })
                .flatten()
                .unwrap_or_default();
            let window_start = adjusted.unwrap_or(window_range).start;
            // A handler may expand a request to a surrogate boundary. Never
            // expose that expansion if it crosses the editable region.
            if !ranges::contains(editable_range.as_ref(), &selection.range)
                || !ranges::window_fits(
                    window_start,
                    text.encode_utf16().count(),
                    editable_range.as_ref(),
                )
            {
                text.clear();
            }

            if *mirror.text.borrow() != text || mirror.value() != text {
                mirror.set_value(&text);
                *mirror.text.borrow_mut() = text;
            }

            mirror.window_hint.set(window_start);
            let selection_start = selection.range.start.saturating_sub(window_start) as u32;
            let selection_end = selection.range.end.saturating_sub(window_start) as u32;
            if mirror.selection_start() != Some(selection_start)
                || mirror.element_selection_end() != Some(selection_end)
            {
                mirror.set_selection_range(selection_start, selection_end);
            }
            // Read the selection back rather than trusting the computed
            // values: the browser clamps out-of-bounds positions, and a
            // stored selection the element doesn't actually have would
            // corrupt the next diff.
            let actual_start = mirror.selection_start();
            let actual_end = mirror.element_selection_end();
            mirror.selection.set((
                actual_start.unwrap_or(selection_start),
                actual_end.unwrap_or(selection_end),
            ));
        }
    }
}
