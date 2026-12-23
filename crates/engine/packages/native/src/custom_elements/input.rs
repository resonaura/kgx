//! Native single-line and multiline text editors with platform IME support.
//!
//! The editor follows KGX's input example:
//! Upstream input example credited in the engine notices.
//! Caret blinking, double-click, drag autoscroll, and bounded undo follow
//! Comet's composer (MIT). Use Comet only as a generic editor behavior
//! reference; its composer contains app-specific code.
//! Upstream: https://github.com/zeronsh/comet/blob/main/crates/ui/src/composer.rs
//! Reviewed at: https://github.com/zeronsh/comet/blob/b3fa51872f70c8f973c241b659cf0c166766f4f5/crates/ui/src/composer.rs

use std::collections::VecDeque;
use std::ops::Range;
use std::time::Duration;

use kgx::{
    actions, div, fill, point, prelude::*, px, relative, size, App, Axis, Bounds, ClipboardItem, Context,
    CursorStyle, DispatchPhase, ElementInputHandler, Entity, EntityInputHandler, FocusHandle,
    GlobalElementId, KeyBinding, LayoutId, MouseButton, MouseDownEvent, MouseMoveEvent,
    MouseUpEvent, OverscrollHandle, PaintQuad, Pixels, Point, ScrollWheelEvent, SharedString, Style, TextRun,
    TextStyle, UTF16Selection, UnderlineStyle, Window, WrappedLine,
};
use unicode_segmentation::UnicodeSegmentation;
use web_time::Instant;

use super::{CustomElement, CustomElementFactory, CustomRenderContext};
use crate::caret::{CaretStyle, CaretVariant};
use crate::renderer::{emit_event_full, emit_key_event, EventCallback};
use crate::theme::Theme;

actions!(
    kazumigx_text_editor,
    [
        Backspace,
        Delete,
        Left,
        Right,
        Up,
        Down,
        SelectLeft,
        SelectRight,
        SelectUp,
        SelectDown,
        SelectAll,
        Home,
        End,
        DocStart,
        DocEnd,
        SelectHome,
        SelectEnd,
        SelectDocStart,
        SelectDocEnd,
        WordLeft,
        WordRight,
        SelectWordLeft,
        SelectWordRight,
        DeleteWordLeft,
        DeleteWordRight,
        DeleteToLineStart,
        DeleteToLineEnd,
        Copy,
        Cut,
        Paste,
        Undo,
        Redo,
        Newline,
        Submit,
    ]
);

const INPUT_KEY_CONTEXT: &str = "KazumiGXInput";
const TEXTAREA_KEY_CONTEXT: &str = "KazumiGXTextarea";
const TEXTAREA_SUBMIT_KEY_CONTEXT: &str = "KazumiGXTextareaSubmit";
#[cfg(test)]
const CARET_BLINK_MS: u64 = 500;
const CARET_WIDTH: Pixels = px(2.0);
const DRAG_SCROLL_FRAME_MS: u64 = 16;
const UNDO_COALESCE: Duration = Duration::from_millis(700);
const UNDO_LIMIT: usize = 200;

/// Outer-to-inner halo shells: `(share of glow radius, share of glow opacity)`.
const GLOW_LAYERS: [(f32, f32); 8] = [(1.0, 0.025), (0.88, 0.03), (0.76, 0.04), (0.64, 0.05), (0.52, 0.06), (0.40, 0.07), (0.28, 0.09), (0.16, 0.11)];

#[cfg(test)]
fn caret_visible(ms_since_activity: u64) -> bool {
    (ms_since_activity / CARET_BLINK_MS) % 2 == 0
}

// Chrome paints the caret at line height, not font size. Firefox uses the em
// square after you type. Match Chrome so a 14/20 composer bar is 20px tall.
fn caret_rect(origin: Point<Pixels>, line_height: Pixels) -> Bounds<Pixels> {
    Bounds::new(origin, size(CARET_WIDTH, line_height))
}

/// Build the caret paint quads for the active style at a given opacity and
/// prismatic clock. Returns outer halo layers first and the core bar last.
fn caret_quads(
    origin: Point<Pixels>,
    line_height: Pixels,
    style: &CaretStyle,
    theme_caret: kgx::Hsla,

    light_appearance: bool,
    opacity: f32,
    prismatic_elapsed_ms: f64,
) -> Vec<PaintQuad> {
    let opacity = opacity.clamp(0.0, 1.0);
    if opacity <= 0.001 {
        return Vec::new();
    }
    let bounds = Bounds::new(origin, size(px(style.width), line_height));
    let radius = px(style.resolved_radius());
    let mut quads = Vec::new();
    match style.variant {
        CaretVariant::Plain => {
            let color = style.resolved_color(theme_caret).opacity(opacity);
            quads.push(fill(bounds, color).corner_radii(radius));
        }
        CaretVariant::Glow => {
            let color = style.resolved_color(theme_caret);
            let glow = style.resolved_glow_color(theme_caret);
            push_glow_quads(&mut quads, bounds, radius, glow, None, style, opacity);
            quads.push(fill(bounds, color.opacity(opacity)).corner_radii(radius));
        }
        CaretVariant::Prismatic => {
            let (top, bottom) = style.prismatic_colors(light_appearance, prismatic_elapsed_ms);
            push_glow_quads(&mut quads, bounds, radius, top, Some(bottom), style, opacity);
            push_prismatic_details(&mut quads, bounds, radius, top, bottom, style, opacity);
            quads.push(fill(bounds, style.resolved_color(theme_caret).opacity(opacity)).corner_radii(radius));
        }
    }
    quads
}

fn push_prismatic_details(
  quads: &mut Vec<PaintQuad>,
  bounds: Bounds<Pixels>,
  radius: Pixels,
  top: kgx::Hsla,
  bottom: kgx::Hsla,
  style: &CaretStyle,
  opacity: f32,
  ) {
    if style.glow_radius <= 0.0 || style.glow_intensity <= 0.0 || opacity <= 0.0 { return; }
    for (direction, color) in [(-1.0, top), (1.0, bottom)] {
        let expand = px(style.glow_radius * 0.55);
        let shift = px(style.glow_radius * direction * 0.24);
        let lobe = Bounds::new(point(bounds.origin.x + shift - expand, bounds.origin.y - expand), size(bounds.size.width + expand * 2.0, bounds.size.height + expand * 2.0));
        let alpha = (style.glow_intensity * opacity * 0.035).clamp(0.0, 1.0);
        quads.push(fill(lobe, color.opacity(alpha)).corner_radii(radius + expand));

    }
    let spread = style.glow_radius * 0.65;
    for i in 0..20 {
      let x = ((i * 37 % 101) as f32 / 100.0 - 0.5) * 2.0;
      let y = (i * 61 % 101) as f32 / 100.0;
      let fade = (1.0 - x.abs()).max(0.0);
      let dot = Bounds::new(point(bounds.origin.x + bounds.size.width * 0.5 + px(x * spread), bounds.origin.y + bounds.size.height * y), size(px(0.65), px(0.65)));
      let color = if y < 0.5 { top } else { bottom };
      let alpha = (style.glow_intensity * opacity * fade * 0.045).clamp(0.0, 1.0);
      quads.push(fill(dot, color.opacity(alpha)).corner_radii(px(0.32)));

  }
}

fn push_glow_quads(
    quads: &mut Vec<PaintQuad>,
    bounds: Bounds<Pixels>,
    radius: Pixels,
    glow: kgx::Hsla,
    glow_bottom: Option<kgx::Hsla>,
    style: &CaretStyle,
    opacity: f32,
) {
    if style.glow_radius <= 0.0 || style.glow_intensity <= 0.0 || opacity <= 0.0 {
        return;
    }
    let radius_f = f32::from(radius);
    for (spread, weight) in GLOW_LAYERS {
        let expand_f = style.glow_radius * spread;
        let strength = (style.glow_intensity * weight * opacity).clamp(0.0, 1.0);
        if strength <= 0.0005 {
            continue;
        }
        let expand = px(expand_f);
        let expanded = Bounds::new(
            point(bounds.origin.x - expand, bounds.origin.y - expand),
            size(
                bounds.size.width + expand * 2.0,
                bounds.size.height + expand * 2.0,
            ),
        );
        let quad = match glow_bottom {
          Some(bottom) => fill(
              expanded,
              kgx::linear_gradient(
                  style.angle,
                  kgx::linear_color_stop(glow.opacity(strength), 0.0),
                  kgx::linear_color_stop(bottom.opacity(strength), 1.0),
              ).color_space(kgx::ColorSpace::Oklab),
          ),
          None => fill(expanded, glow.opacity(strength)),
        };
        quads.push(quad.corner_radii(px(radius_f + expand_f)));
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PressIntent {
    SelectAll,
    SelectWord,
    ExtendSelection,
    PlaceCaret,
}

impl PressIntent {
    fn arms_drag(self) -> bool {
        matches!(self, Self::ExtendSelection | Self::PlaceCaret)
    }
}

fn press_intent(click_count: usize, shift: bool) -> PressIntent {
    match click_count {
        n if n >= 3 => PressIntent::SelectAll,
        2 => PressIntent::SelectWord,
        _ if shift => PressIntent::ExtendSelection,
        _ => PressIntent::PlaceCaret,
    }
}

fn drag_scroll_delta(
    pointer_y: f32,
    viewport_top: f32,
    viewport_bottom: f32,
    line_height: f32,
) -> f32 {
    let distance = if pointer_y < viewport_top {
        pointer_y - viewport_top
    } else if pointer_y > viewport_bottom {
        pointer_y - viewport_bottom
    } else {
        return 0.0;
    };
    distance.signum() * (distance.abs() * 0.2).clamp(1.0, line_height)
}

fn utf16_offset_to_utf8(text: &str, offset: usize) -> usize {
    let mut utf8_offset = 0;
    let mut utf16_count = 0;
    for character in text.chars() {
        if utf16_count >= offset {
            break;
        }
        utf16_count += character.len_utf16();
        utf8_offset += character.len_utf8();
    }
    utf8_offset
}

fn single_line_text(text: &str) -> String {
    text.replace("\r\n", " ").replace(['\r', '\n'], " ")
}

fn parse_text_input_type(raw: &str) -> kgx::TextInputType {
    match raw {
        "password" => kgx::TextInputType::Password,
        "email" => kgx::TextInputType::Email,
        "url" => kgx::TextInputType::Url,
        "tel" => kgx::TextInputType::Tel,
        "search" => kgx::TextInputType::Search,
        "number" => kgx::TextInputType::Number,
        "date" => kgx::TextInputType::Date,
        "time" => kgx::TextInputType::Time,
        "datetime-local" => kgx::TextInputType::DateTimeLocal,
        _ => kgx::TextInputType::Text,
    }
}

/// Maps a UTF-8 byte offset in `content` to the byte/char index in an
/// ASCII single-byte-per-char mask string (`"o".repeat(chars)`).
fn content_offset_to_mask_offset(content: &str, byte_offset: usize) -> usize {
    let clamped = byte_offset.min(content.len());
    content
        .char_indices()
        .take_while(|(idx, _)| *idx < clamped)
        .count()
}

/// Maps an index in the mask string back to the corresponding UTF-8 byte
/// offset in `content`.
fn mask_offset_to_content_offset(content: &str, mask_index: usize) -> usize {
    content
        .char_indices()
        .nth(mask_index)
        .map(|(idx, _)| idx)
        .unwrap_or(content.len())
}

pub fn init(cx: &mut App) {
    let word_navigation_uses_alt = word_navigation_uses_alt();
    let bind_paste_shortcut = !cfg!(all(target_arch = "wasm32", target_os = "unknown"));
    let mut bindings = text_editor_bindings(
        INPUT_KEY_CONTEXT,
        false,
        true,
        word_navigation_uses_alt,
        bind_paste_shortcut,
    );
    bindings.extend(text_editor_bindings(
        TEXTAREA_KEY_CONTEXT,
        true,
        false,
        word_navigation_uses_alt,
        bind_paste_shortcut,
    ));
    bindings.extend(text_editor_bindings(
        TEXTAREA_SUBMIT_KEY_CONTEXT,
        true,
        true,
        word_navigation_uses_alt,
        bind_paste_shortcut,
    ));
    cx.bind_keys(bindings);
}

/// A terminal app quits on ctrl-c. Unbinding the text field's ctrl-c copy lets
/// the keystroke reach the terminal platform while a field has focus.
pub fn init_terminal(cx: &mut App) {
    cx.bind_keys(
        [INPUT_KEY_CONTEXT, TEXTAREA_KEY_CONTEXT, TEXTAREA_SUBMIT_KEY_CONTEXT]
            .map(|context| KeyBinding::new("ctrl-c", kgx::NoAction, Some(context))),
    );
}

fn text_editor_bindings(
    context: &'static str,
    multiline: bool,
    enter_submits: bool,
    word_navigation_uses_alt: bool,
    bind_paste_shortcut: bool,
) -> Vec<KeyBinding> {
    let context = Some(context);
    let mut bindings = vec![
        if enter_submits {
            KeyBinding::new("enter", Submit, context)
        } else {
            KeyBinding::new("enter", Newline, context)
        },
        KeyBinding::new("shift-enter", Newline, context),
        KeyBinding::new("backspace", Backspace, context),
        KeyBinding::new("delete", Delete, context),
        KeyBinding::new("left", Left, context),
        KeyBinding::new("right", Right, context),
        KeyBinding::new("shift-left", SelectLeft, context),
        KeyBinding::new("shift-right", SelectRight, context),
        KeyBinding::new("home", Home, context),
        KeyBinding::new("end", End, context),
        KeyBinding::new("shift-home", SelectHome, context),
        KeyBinding::new("shift-end", SelectEnd, context),
        KeyBinding::new("cmd-left", Home, context),
        KeyBinding::new("cmd-right", End, context),
        KeyBinding::new("cmd-backspace", DeleteToLineStart, context),
        KeyBinding::new("cmd-delete", DeleteToLineEnd, context),
        KeyBinding::new("cmd-up", DocStart, context),
        KeyBinding::new("cmd-down", DocEnd, context),
        KeyBinding::new("shift-cmd-left", SelectHome, context),
        KeyBinding::new("shift-cmd-right", SelectEnd, context),
        KeyBinding::new("shift-cmd-up", SelectDocStart, context),
        KeyBinding::new("shift-cmd-down", SelectDocEnd, context),
    ];
    if multiline {
        bindings.extend([
            KeyBinding::new("up", Up, context),
            KeyBinding::new("down", Down, context),
            KeyBinding::new("shift-up", SelectUp, context),
            KeyBinding::new("shift-down", SelectDown, context),
        ]);
    }

    let word_prefix = if word_navigation_uses_alt {
        "alt"
    } else {
        "ctrl"
    };
    bindings.extend([
        KeyBinding::new(&format!("{word_prefix}-backspace"), DeleteWordLeft, context),
        KeyBinding::new(&format!("{word_prefix}-delete"), DeleteWordRight, context),
        KeyBinding::new(&format!("{word_prefix}-left"), WordLeft, context),
        KeyBinding::new(&format!("{word_prefix}-right"), WordRight, context),
        KeyBinding::new(
            &format!("shift-{word_prefix}-left"),
            SelectWordLeft,
            context,
        ),
        KeyBinding::new(
            &format!("shift-{word_prefix}-right"),
            SelectWordRight,
            context,
        ),
    ]);
    for prefix in ["cmd", "ctrl"] {
        bindings.extend([
            KeyBinding::new(&format!("{prefix}-a"), SelectAll, context),
            KeyBinding::new(&format!("{prefix}-c"), Copy, context),
            KeyBinding::new(&format!("{prefix}-x"), Cut, context),
            KeyBinding::new(&format!("{prefix}-z"), Undo, context),
            KeyBinding::new(&format!("shift-{prefix}-z"), Redo, context),
        ]);
        if bind_paste_shortcut {
            bindings.push(KeyBinding::new(&format!("{prefix}-v"), Paste, context));
        }
    }
    bindings
}

fn browser_platform_is_macos(platform: &str, user_agent: &str) -> bool {
    platform.starts_with("Mac")
        || user_agent.contains("Macintosh")
        || user_agent.contains("Mac OS X")
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn word_navigation_uses_alt() -> bool {
    let Some(window) = web_sys::window() else {
        return false;
    };
    let navigator = window.navigator();
    let platform = navigator.platform().unwrap_or_default();
    let user_agent = navigator.user_agent().unwrap_or_default();
    browser_platform_is_macos(&platform, &user_agent)
}

#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
fn word_navigation_uses_alt() -> bool {
    cfg!(target_os = "macos")
}

pub struct InputFactory;

impl CustomElementFactory for InputFactory {
    fn element_type(&self) -> &str {
        "input"
    }

    fn create(&self, _id: u64) -> Box<dyn CustomElement> {
        Box::new(TextEditorElement::new(false))
    }
}

pub struct TextareaFactory;

impl CustomElementFactory for TextareaFactory {
    fn element_type(&self) -> &str {
        "textarea"
    }

    fn create(&self, _id: u64) -> Box<dyn CustomElement> {
        Box::new(TextEditorElement::new(true))
    }
}

struct TextEditorElement {
    multiline: bool,
    value: String,
    placeholder: String,
    read_only: bool,
    input_type: String,
    auto_complete: Option<String>,
    input_mode: Option<String>,
    field_name: Option<String>,
    spell_check: Option<bool>,
    auto_capitalize: Option<String>,
    min_rows: usize,
    max_rows: usize,
    last_prop_value: Option<String>,
    theme: Theme,
    state: Option<Entity<TextEditorState>>,
}

impl TextEditorElement {
    fn new(multiline: bool) -> Self {
        Self {
            multiline,
            value: String::new(),
            placeholder: String::new(),
            read_only: false,
            input_type: String::new(),
            auto_complete: None,
            input_mode: None,
            field_name: None,
            spell_check: None,
            auto_capitalize: None,
            min_rows: 1,
            max_rows: if multiline { 10 } else { 1 },
            last_prop_value: None,
            theme: Theme::dark(),
            state: None,
        }
    }
}

impl CustomElement for TextEditorElement {
    fn render(
        &mut self,
        ctx: CustomRenderContext,
        _window: &mut Window,
        cx: &mut Context<crate::renderer::KazumiGXView>,
    ) -> kgx::AnyElement {
        let focus_handle = ctx
            .focus_handle
            .cloned()
            .unwrap_or_else(|| cx.focus_handle());
        let emits_change = ctx.events.contains("change");
        let emits_submit = ctx.events.contains("submit");
        let emits_key_down = ctx.events.contains("keyDown");
        let emits_key_up = ctx.events.contains("keyUp");
        let callback = ctx.event_callback.clone();

        let aria_label = ctx
            .props
            .get("aria-label")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let state = self
            .state
            .get_or_insert_with(|| {
                let value = self.value.clone();
                let placeholder = self.placeholder.clone();
                let multiline = self.multiline;
                let read_only = self.read_only;
                let input_type = self.input_type.clone();
                let auto_complete = self.auto_complete.clone();
                let input_mode = self.input_mode.clone();
                let field_name = self.field_name.clone();
                let spell_check = self.spell_check;
                let auto_capitalize = self.auto_capitalize.clone();
                let aria_label_init = aria_label.clone();
                let min_rows = self.min_rows;
                let max_rows = self.max_rows;
                let caret_color = self.theme.caret;
                let selection_color = self.theme.selection;
                let caret_style = self.theme.caret_style.clone();
                let light_appearance = self.theme.is_light();
                let callback = callback.clone();
                let id = ctx.id;
                let cursor = value.len();
                let state_focus_handle = focus_handle.clone();
                let now = cx.background_executor().now();
                cx.new(move |_cx| TextEditorState {
                    element_id: id,
                    callback,
                    emits_change,
                    emits_submit,
                    emits_key_down,
                    emits_key_up,
                    focus_handle: state_focus_handle,
                    content: value,
                    placeholder: placeholder.into(),
                    multiline,
                    read_only,
                    input_type,
                    auto_complete,
                    input_mode,
                    field_name,
                    spell_check,
                    auto_capitalize,
                    aria_label: aria_label_init,
                    min_rows,
                    max_rows,
                    selected_range: cursor..cursor,
                    selection_reversed: false,
                    marked_range: None,
                    is_selecting: false,
                    drag_position: None,
                    drag_generation: 0,
                    drag_autoscroll_active: false,
                    scroll_top: 0.0,
                    overscroll: OverscrollHandle::default(),
                    displacement: 0.0,
                    scroll_left: 0.0,
                    follow_cursor: true,
                    last_lines: Vec::new(),
                    line_starts: vec![0],
                    last_bounds: None,
                    last_ime_sync: None,
                    line_height: px(20.0),
                    font_size: px(16.0),
                    content_height: 20.0,
                    content_width: 0.0,
                    display_is_placeholder: false,
                    text_color: kgx::rgba(0xffffffff).into(),
                    caret_color,
                    selection_color,
                    caret_style,
                    light_appearance,
                    caret_origin: now,
                    blink_anchor: now,
                    caret_was_active: false,
                    pending_values: VecDeque::new(),
                    undo_stack: VecDeque::new(),
                    redo_stack: Vec::new(),
                    last_edit: None,
                })
            })
            .clone();

        let prop_changed = self.last_prop_value.as_ref() != Some(&self.value);
        state.update(cx, |state, cx| {
            state.callback = callback;
            state.emits_change = emits_change;
            if state.emits_submit != emits_submit {
                state.emits_submit = emits_submit;
                cx.notify();
            }
            state.emits_key_down = emits_key_down;
            state.emits_key_up = emits_key_up;
            state.placeholder = self.placeholder.clone().into();
            state.read_only = self.read_only;
            if state.input_type != self.input_type {
                state.input_type = self.input_type.clone();
                cx.notify();
            }
            state.auto_complete = self.auto_complete.clone();
            state.input_mode = self.input_mode.clone();
            state.field_name = self.field_name.clone();
            state.spell_check = self.spell_check;
            state.auto_capitalize = self.auto_capitalize.clone();
            state.aria_label = aria_label;
            state.min_rows = self.min_rows.max(1);
            state.max_rows = self.max_rows.max(state.min_rows);
            if state.selection_color != self.theme.selection {
                state.selection_color = self.theme.selection;
                cx.notify();
            }
            if state.caret_color != self.theme.caret {
                state.caret_color = self.theme.caret;
                cx.notify();
            }
            if state.caret_style != self.theme.caret_style {
                state.caret_style = self.theme.caret_style.clone();
                cx.notify();
            }
            let light_appearance = self.theme.is_light();
            if state.light_appearance != light_appearance {
                state.light_appearance = light_appearance;
                cx.notify();
            }
            if prop_changed {
                state.sync_prop_value(self.value.clone(), cx);
            }
        });
        self.last_prop_value = Some(self.value.clone());

        let element_id = kgx::SharedString::from(format!("__kazumigx_editor_{}", ctx.id));
        let mut editor = div()
            .id(element_id)
            .flex()
            .min_w_0()
            .w_full()
            .track_focus(&focus_handle)
            .child(state);
        // Single-line inputs center text vertically when given extra height.
        if !self.multiline {
            editor = editor.items_center();
        }
        if let Some(style) = ctx.style {
            editor = crate::renderer::apply_interactive_styles(editor, style);
            editor = crate::renderer::apply_layer_occlusion(editor, style);
            // Clip text to rounded corners, matching HTML input behavior.
            if style.border_radius.is_some() {
                editor = editor.overflow_hidden();
            }
        }
        editor = crate::renderer::apply_focus_visible(
            editor,
            ctx.id,
            ctx.style,
            ctx.keyboard_focus.as_deref(),
        );
        if ctx
            .style
            .and_then(|style| style.position.as_deref())
            .is_none()
        {
            editor = editor.relative();
        }
        let default_role = if self.multiline {
            kgx::Role::MultilineTextInput
        } else {
            kgx::Role::TextInput
        };
        editor = crate::accessibility::apply_accessibility(editor, ctx.props, Some(default_role));
        let is_password = !self.multiline && self.input_type == "password";
        if ctx.props.get("aria-valuetext").is_none() && !self.value.is_empty() && !is_password {
            editor = editor.aria_value(self.value.clone());
        }
        if !self.placeholder.is_empty() {
            editor = editor.aria_placeholder(self.placeholder.clone());
        }
        // Custom elements paint themselves, so nothing registers their box for
        // automation unless the builder does it. Without this, a locator on an
        // editor fails with "Element has no painted bounds" and `click()` has
        // no target. `<div>` and `<text>` get this from `build_element`.
        //
        // `Some(false)` also claims the same box as a non-selectable
        // selection-start region: a drag inside an editor must move the caret,
        // not start a document selection.
        editor = editor.child(crate::automation::bounds_tracker(ctx.id, Some(false)));
        if ctx.events.contains("click") {
            editor = crate::renderer::wire_primary_click(
                editor,
                ctx.id,
                ctx.event_callback.clone(),
                ctx.click_press.clone(),
                false,
                false,
            );
        }
        if ctx.events.contains("fileDrop") {
            let callback = ctx.event_callback.clone();
            let id = ctx.id;
            editor = editor.on_drop(move |dropped: &kgx::ExternalPaths, window, _cx| {
                crate::renderer::emit_file_drop(&callback, id, dropped, window.mouse_position());
            });
        }
        editor =
            crate::accessibility::apply_a11y_click(editor, ctx.events, ctx.id, ctx.event_callback);
        editor.into_any_element()
    }

    fn set_prop(&mut self, key: &str, value: serde_json::Value) {
        match key {
            "value" => self.value = value.as_str().unwrap_or_default().to_string(),
            "placeholder" => self.placeholder = value.as_str().unwrap_or_default().to_string(),
            "readOnly" => self.read_only = value.as_bool().unwrap_or(false),
            "inputType" => {
                self.input_type = value
                    .as_str()
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase()
            }
            "autoComplete" => {
                self.auto_complete = value
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            }
            "inputMode" => {
                self.input_mode = value
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            }
            "name" => {
                self.field_name = value
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            }
            "spellCheck" => self.spell_check = value.as_bool(),
            "autoCapitalize" => {
                self.auto_capitalize = value
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            }
            "minRows" => self.min_rows = value.as_u64().unwrap_or(1) as usize,
            "maxRows" => {
                self.max_rows = value
                    .as_u64()
                    .unwrap_or(if self.multiline { 10 } else { 1 })
                    as usize
            }
            "theme" => self.theme = Theme::from_prop(Some(&value)),
            _ => {}
        }
    }

    fn supported_props(&self) -> &'static [&'static str] {
        &[
            "value",
            "placeholder",
            "readOnly",
            "inputType",
            "autoComplete",
            "inputMode",
            "name",
            "spellCheck",
            "autoCapitalize",
            "minRows",
            "maxRows",
            "theme",
        ]
    }

    fn supported_events(&self) -> &'static [&'static str] {
        &[
            "change", "submit", "click", "keyDown", "keyUp", "focus", "blur", "fileDrop",
        ]
    }

    fn destroy(&mut self) {
        self.state = None;
    }
}

#[derive(Clone)]
struct EditSnapshot {
    content: String,
    selected_range: Range<usize>,
    selection_reversed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EditKind {
    Insert,
    DeleteBackward,
    DeleteForward,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct CoalescingEdit {
    kind: EditKind,
    anchor: usize,
}

#[derive(Clone, Copy)]
struct LastEdit {
    edit: CoalescingEdit,
    when: Instant,
}

fn coalescing_edit(
    range: &Range<usize>,
    new_text: &str,
    selection_reversed: bool,
) -> Option<CoalescingEdit> {
    if new_text.is_empty() {
        if range.is_empty() {
            return None;
        }
        return Some(CoalescingEdit {
            kind: if selection_reversed {
                EditKind::DeleteBackward
            } else {
                EditKind::DeleteForward
            },
            anchor: range.start,
        });
    }

    let mut characters = new_text.chars();
    let character = characters.next()?;
    (range.is_empty() && characters.next().is_none() && !character.is_whitespace()).then_some(
        CoalescingEdit {
            kind: EditKind::Insert,
            anchor: range.start + new_text.len(),
        },
    )
}

fn edits_coalesce(
    previous: CoalescingEdit,
    current: Option<CoalescingEdit>,
    range: &Range<usize>,
    elapsed: Duration,
) -> bool {
    let Some(current) = current else {
        return false;
    };
    if previous.kind != current.kind || elapsed >= UNDO_COALESCE {
        return false;
    }
    match current.kind {
        EditKind::Insert | EditKind::DeleteForward => range.start == previous.anchor,
        EditKind::DeleteBackward => range.end == previous.anchor,
    }
}

fn push_undo_snapshot(history: &mut VecDeque<EditSnapshot>, snapshot: EditSnapshot) {
    if history.len() == UNDO_LIMIT {
        history.pop_front();
    }
    history.push_back(snapshot);
}

struct TextEditorState {
    element_id: u64,
    callback: Option<EventCallback>,
    emits_change: bool,
    emits_submit: bool,
    emits_key_down: bool,
    emits_key_up: bool,
    focus_handle: FocusHandle,
    content: String,
    placeholder: SharedString,
    multiline: bool,
    read_only: bool,
    input_type: String,
    auto_complete: Option<String>,
    input_mode: Option<String>,
    field_name: Option<String>,
    spell_check: Option<bool>,
    auto_capitalize: Option<String>,
    aria_label: Option<String>,
    min_rows: usize,
    max_rows: usize,
    selected_range: Range<usize>,
    selection_reversed: bool,
    marked_range: Option<Range<usize>>,
    is_selecting: bool,
    drag_position: Option<Point<Pixels>>,
    drag_generation: u64,
    drag_autoscroll_active: bool,
    scroll_top: f32,
    overscroll: OverscrollHandle,
    /// How far the lines are painted past an edge in this frame.
    displacement: f32,
    scroll_left: f32,
    follow_cursor: bool,
    last_lines: Vec<WrappedLine>,
    line_starts: Vec<usize>,
    last_bounds: Option<Bounds<Pixels>>,
    last_ime_sync: Option<(Bounds<Pixels>, Range<usize>)>,
    line_height: Pixels,
    font_size: Pixels,
    content_height: f32,
    content_width: f32,
    display_is_placeholder: bool,
    text_color: kgx::Hsla,
    caret_color: kgx::Hsla,
    selection_color: kgx::Hsla,
    caret_style: CaretStyle,
    light_appearance: bool,
    /// Stable clock for the prismatic hue so typing does not reset the rainbow.
    caret_origin: Instant,
    blink_anchor: Instant,
    caret_was_active: bool,
    pending_values: VecDeque<String>,
    undo_stack: VecDeque<EditSnapshot>,
    redo_stack: Vec<EditSnapshot>,
    last_edit: Option<LastEdit>,
}

impl TextEditorState {
    fn reset_blink(&mut self, cx: &Context<Self>) {
        self.blink_anchor = cx.background_executor().now();
    }

    fn caret_active(&self, window: &Window) -> bool {
        self.focus_handle.is_focused(window) && window.is_window_active()
    }

    fn snapshot(&self) -> EditSnapshot {
        EditSnapshot {
            content: self.content.clone(),
            selected_range: self.selected_range.clone(),
            selection_reversed: self.selection_reversed,
        }
    }

    fn sync_prop_value(&mut self, value: String, cx: &mut Context<Self>) {
        if let Some(index) = self
            .pending_values
            .iter()
            .rposition(|pending| pending == &value)
        {
            self.pending_values.drain(..=index);
            return;
        }
        self.pending_values.clear();
        self.set_external_text(value, cx);
    }

    fn set_external_text(&mut self, value: String, cx: &mut Context<Self>) {
        if self.content == value {
            return;
        }
        self.content = value;
        let end = self.content.len();
        self.selected_range = end..end;
        self.selection_reversed = false;
        self.marked_range = None;
        self.scroll_top = 0.0;
        self.overscroll.cancel();
        self.scroll_left = 0.0;
        self.follow_cursor = true;
        self.reset_blink(cx);
        self.undo_stack.clear();
        self.redo_stack.clear();
        self.last_edit = None;
        cx.notify();
    }

    fn emit_change(&mut self) {
        if self.emits_change {
            self.pending_values.push_back(self.content.clone());
            while self.pending_values.len() > 32 {
                self.pending_values.pop_front();
            }
            emit_event_full(&self.callback, self.element_id, "change", |payload| {
                payload.value = Some(self.content.clone());
            });
        }
    }

    fn emit_submit(&self) {
        if self.emits_submit {
            emit_event_full(&self.callback, self.element_id, "submit", |payload| {
                payload.value = Some(self.content.clone());
            });
        }
    }

    fn restore(&mut self, snapshot: EditSnapshot, cx: &mut Context<Self>) {
        self.content = snapshot.content;
        self.selected_range = snapshot.selected_range;
        self.selection_reversed = snapshot.selection_reversed;
        self.marked_range = None;
        self.follow_cursor = true;
        self.last_edit = None;
        self.reset_blink(cx);
        self.emit_change();
        cx.notify();
    }

    fn record_edit(&mut self, range: &Range<usize>, new_text: &str, now: Instant) {
        let current = coalescing_edit(range, new_text, self.selection_reversed);
        let mergeable = self.last_edit.is_some_and(|previous| {
            edits_coalesce(
                previous.edit,
                current,
                range,
                now.duration_since(previous.when),
            )
        });
        if !mergeable {
            let snapshot = self.snapshot();
            push_undo_snapshot(&mut self.undo_stack, snapshot);
        }
        self.redo_stack.clear();
        self.last_edit = current.map(|edit| LastEdit { edit, when: now });
    }

    fn cursor_offset(&self) -> usize {
        if self.selection_reversed {
            self.selected_range.start
        } else {
            self.selected_range.end
        }
    }

    fn move_to(&mut self, offset: usize, cx: &mut Context<Self>) {
        let offset = offset.min(self.content.len());
        self.selected_range = offset..offset;
        self.selection_reversed = false;
        self.follow_cursor = true;
        self.reset_blink(cx);
        cx.notify();
    }

    fn select_to(&mut self, offset: usize, cx: &mut Context<Self>) {
        let offset = offset.min(self.content.len());
        if self.selection_reversed {
            self.selected_range.start = offset;
        } else {
            self.selected_range.end = offset;
        }
        if self.selected_range.end < self.selected_range.start {
            self.selection_reversed = !self.selection_reversed;
            self.selected_range = self.selected_range.end..self.selected_range.start;
        }
        self.follow_cursor = true;
        self.reset_blink(cx);
        cx.notify();
    }

    fn previous_boundary(&self, offset: usize) -> usize {
        self.content
            .grapheme_indices(true)
            .rev()
            .find_map(|(index, _)| (index < offset).then_some(index))
            .unwrap_or(0)
    }

    fn next_boundary(&self, offset: usize) -> usize {
        self.content
            .grapheme_indices(true)
            .find_map(|(index, _)| (index > offset).then_some(index))
            .unwrap_or(self.content.len())
    }

    fn previous_word_boundary(&self, offset: usize) -> usize {
        self.content
            .split_word_bound_indices()
            .rev()
            .find_map(|(index, word)| (index < offset && !word.trim().is_empty()).then_some(index))
            .unwrap_or(0)
    }

    fn next_word_boundary(&self, offset: usize) -> usize {
        self.content
            .split_word_bound_indices()
            .find_map(|(index, word)| {
                let end = index + word.len();
                (end > offset && !word.trim().is_empty()).then_some(end)
            })
            .unwrap_or(self.content.len())
    }

    fn line_range_at(&self, offset: usize) -> Range<usize> {
        let start = self.content[..offset]
            .rfind('\n')
            .map(|index| index + 1)
            .unwrap_or(0);
        let end = self.content[offset..]
            .find('\n')
            .map(|index| offset + index)
            .unwrap_or(self.content.len());
        start..end
    }

    fn visual_line_boundary(&self, end: bool) -> usize {
        let Some(cursor) = self.point_for_index(self.cursor_offset()) else {
            let line = self.line_range_at(self.cursor_offset());
            return if end { line.end } else { line.start };
        };
        self.index_for_point(point(
            if end { px(1_000_000.0) } else { px(0.0) },
            cursor.y + px(0.5),
        ))
    }

    fn backspace(&mut self, _: &Backspace, window: &mut Window, cx: &mut Context<Self>) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            let previous = self.previous_boundary(self.cursor_offset());
            if previous == self.cursor_offset() {
                return;
            }
            self.select_to(previous, cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn delete(&mut self, _: &Delete, window: &mut Window, cx: &mut Context<Self>) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            let next = self.next_boundary(self.cursor_offset());
            if next == self.cursor_offset() {
                return;
            }
            self.select_to(next, cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn left(&mut self, _: &Left, _: &mut Window, cx: &mut Context<Self>) {
        let offset = if self.selected_range.is_empty() {
            self.previous_boundary(self.cursor_offset())
        } else {
            self.selected_range.start
        };
        self.move_to(offset, cx);
    }

    fn right(&mut self, _: &Right, _: &mut Window, cx: &mut Context<Self>) {
        let offset = if self.selected_range.is_empty() {
            self.next_boundary(self.cursor_offset())
        } else {
            self.selected_range.end
        };
        self.move_to(offset, cx);
    }

    fn up(&mut self, _: &Up, _: &mut Window, cx: &mut Context<Self>) {
        if let Some(offset) = self.vertical_target(-1.0) {
            self.move_to(offset, cx);
        }
    }

    fn down(&mut self, _: &Down, _: &mut Window, cx: &mut Context<Self>) {
        if let Some(offset) = self.vertical_target(1.0) {
            self.move_to(offset, cx);
        }
    }

    fn select_left(&mut self, _: &SelectLeft, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.previous_boundary(self.cursor_offset()), cx);
    }

    fn select_right(&mut self, _: &SelectRight, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.next_boundary(self.cursor_offset()), cx);
    }

    fn select_up(&mut self, _: &SelectUp, _: &mut Window, cx: &mut Context<Self>) {
        if let Some(offset) = self.vertical_target(-1.0) {
            self.select_to(offset, cx);
        }
    }

    fn select_down(&mut self, _: &SelectDown, _: &mut Window, cx: &mut Context<Self>) {
        if let Some(offset) = self.vertical_target(1.0) {
            self.select_to(offset, cx);
        }
    }

    fn select_all(&mut self, _: &SelectAll, _: &mut Window, cx: &mut Context<Self>) {
        self.selected_range = 0..self.content.len();
        self.selection_reversed = false;
        self.reset_blink(cx);
        cx.notify();
    }

    fn home(&mut self, _: &Home, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(self.visual_line_boundary(false), cx);
    }

    fn end(&mut self, _: &End, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(self.visual_line_boundary(true), cx);
    }

    fn doc_start(&mut self, _: &DocStart, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(0, cx);
    }

    fn doc_end(&mut self, _: &DocEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(self.content.len(), cx);
    }

    fn select_home(&mut self, _: &SelectHome, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.visual_line_boundary(false), cx);
    }

    fn select_end(&mut self, _: &SelectEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.visual_line_boundary(true), cx);
    }

    fn select_doc_start(&mut self, _: &SelectDocStart, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(0, cx);
    }

    fn select_doc_end(&mut self, _: &SelectDocEnd, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.content.len(), cx);
    }

    fn word_left(&mut self, _: &WordLeft, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(self.previous_word_boundary(self.cursor_offset()), cx);
    }

    fn word_right(&mut self, _: &WordRight, _: &mut Window, cx: &mut Context<Self>) {
        self.move_to(self.next_word_boundary(self.cursor_offset()), cx);
    }

    fn select_word_left(&mut self, _: &SelectWordLeft, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.previous_word_boundary(self.cursor_offset()), cx);
    }

    fn select_word_right(&mut self, _: &SelectWordRight, _: &mut Window, cx: &mut Context<Self>) {
        self.select_to(self.next_word_boundary(self.cursor_offset()), cx);
    }

    fn delete_word_left(
        &mut self,
        _: &DeleteWordLeft,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            self.select_to(self.previous_word_boundary(self.cursor_offset()), cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn delete_word_right(
        &mut self,
        _: &DeleteWordRight,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            self.select_to(self.next_word_boundary(self.cursor_offset()), cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn delete_to_line_start(
        &mut self,
        _: &DeleteToLineStart,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            let start = self.line_range_at(self.cursor_offset()).start;
            if start == self.cursor_offset() {
                return;
            }
            self.select_to(start, cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn delete_to_line_end(
        &mut self,
        _: &DeleteToLineEnd,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        if self.selected_range.is_empty() {
            let end = self.line_range_at(self.cursor_offset()).end;
            if end == self.cursor_offset() {
                return;
            }
            self.select_to(end, cx);
        }
        self.replace_text_in_range(None, "", window, cx);
    }

    fn is_password(&self) -> bool {
        !self.multiline && self.input_type == "password"
    }

    fn content_offset_to_display(&self, offset: usize) -> usize {
        if self.is_password() && !self.display_is_placeholder {
            content_offset_to_mask_offset(&self.content, offset)
        } else {
            offset
        }
    }

    fn display_offset_to_content(&self, display_offset: usize) -> usize {
        if self.is_password() && !self.display_is_placeholder {
            mask_offset_to_content_offset(&self.content, display_offset)
        } else {
            display_offset.min(self.content.len())
        }
    }

    fn copy(&mut self, _: &Copy, _: &mut Window, cx: &mut Context<Self>) {
        if self.is_password() {
            return;
        }
        if !self.selected_range.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(
                self.content[self.selected_range.clone()].to_string(),
            ));
        }
    }

    fn cut(&mut self, _: &Cut, window: &mut Window, cx: &mut Context<Self>) {
        if self.read_only || self.selected_range.is_empty() || self.is_password() {
            return;
        }
        self.copy(&Copy, window, cx);
        self.replace_text_in_range(None, "", window, cx);
    }

    fn paste(&mut self, _: &Paste, window: &mut Window, cx: &mut Context<Self>) {
        if self.read_only {
            cx.propagate();
            return;
        }
        let Some(text) = crate::clipboard::paste_text(cx.read_from_clipboard()) else {
            cx.propagate();
            return;
        };
        self.replace_text_in_range(None, &text, window, cx);
    }

    fn undo(&mut self, _: &Undo, _: &mut Window, cx: &mut Context<Self>) {
        if self.read_only {
            return;
        }
        if let Some(previous) = self.undo_stack.pop_back() {
            self.redo_stack.push(self.snapshot());
            self.restore(previous, cx);
        }
    }

    fn redo(&mut self, _: &Redo, _: &mut Window, cx: &mut Context<Self>) {
        if self.read_only {
            return;
        }
        if let Some(next) = self.redo_stack.pop() {
            let snapshot = self.snapshot();
            push_undo_snapshot(&mut self.undo_stack, snapshot);
            self.restore(next, cx);
        }
    }

    fn newline(&mut self, _: &Newline, window: &mut Window, cx: &mut Context<Self>) {
        if self.multiline && !self.read_only {
            self.replace_text_in_range(None, "\n", window, cx);
        }
    }

    fn submit(&mut self, _: &Submit, _: &mut Window, _: &mut Context<Self>) {
        self.emit_submit();
    }

    fn vertical_target(&self, direction: f32) -> Option<usize> {
        let current = self.point_for_index(self.cursor_offset())?;
        let target_y = f32::from(current.y) + direction * f32::from(self.line_height);
        if target_y < 0.0 {
            return Some(0);
        }
        if target_y >= self.content_height {
            return Some(self.content.len());
        }
        Some(self.index_for_point(point(current.x, px(target_y))))
    }

    fn point_for_index(&self, index: usize) -> Option<Point<Pixels>> {
        let index = self.content_offset_to_display(index);
        for (line_index, line) in self.last_lines.iter().enumerate() {
            let line_start = *self.line_starts.get(line_index)?;
            if index < line_start || index > line_start + line.len() {
                continue;
            }
            let local = line.position_for_index(index - line_start, self.line_height)?;
            let y_offset: Pixels = self
                .last_lines
                .iter()
                .take(line_index)
                .map(|line| line.size(self.line_height).height)
                .sum();
            return Some(point(local.x, local.y + y_offset));
        }
        None
    }

    fn index_for_point(&self, position: Point<Pixels>) -> usize {
        if self.display_is_placeholder {
            return 0;
        }
        let mut y = f32::from(position.y).max(0.0);
        for (line_index, line) in self.last_lines.iter().enumerate() {
            let height = f32::from(line.size(self.line_height).height);
            let line_start = self.line_starts.get(line_index).copied().unwrap_or(0);
            if y < height || line_index + 1 == self.last_lines.len() {
                let local = point(position.x, px(y.min(height - 1.0).max(0.0)));
                let index = line
                    .closest_index_for_position(local, self.line_height)
                    .unwrap_or_else(|index| index);
                return self.display_offset_to_content(line_start + index);
            }
            y -= height;
        }
        self.content.len()
    }

    fn index_for_mouse_position(&self, position: Point<Pixels>) -> usize {
        let Some(bounds) = self.last_bounds else {
            return 0;
        };
        self.index_for_point(point(
            position.x - bounds.left() + px(self.scroll_left),
            position.y - bounds.top() + px(self.scroll_top - self.displacement),
        ))
    }

    fn on_mouse_down(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if !self.read_only {
            window.request_text_input();
        }
        window.focus(&self.focus_handle, cx);
        let intent = press_intent(event.click_count, event.modifiers.shift);
        self.is_selecting = intent.arms_drag();
        self.drag_position = intent.arms_drag().then_some(event.position);
        self.drag_generation = self.drag_generation.wrapping_add(1);
        self.drag_autoscroll_active = false;
        match intent {
            PressIntent::SelectAll => {
                self.move_to(0, cx);
                self.select_to(self.content.len(), cx);
            }
            PressIntent::SelectWord => {
                let index = self.index_for_mouse_position(event.position);
                let range = crate::text::selection::word_range(&self.content, index);
                self.move_to(range.start, cx);
                self.select_to(range.end, cx);
            }
            PressIntent::ExtendSelection => {
                self.select_to(self.index_for_mouse_position(event.position), cx);
            }
            PressIntent::PlaceCaret => {
                self.move_to(self.index_for_mouse_position(event.position), cx);
            }
        }
    }

    fn on_mouse_up(&mut self, _: &MouseUpEvent, _: &mut Window, _: &mut Context<Self>) {
        self.is_selecting = false;
        self.drag_position = None;
        self.drag_generation = self.drag_generation.wrapping_add(1);
        self.drag_autoscroll_active = false;
    }

    fn on_mouse_move(&mut self, event: &MouseMoveEvent, cx: &mut Context<Self>) {
        if self.is_selecting {
            self.drag_position = Some(event.position);
            let position = self.drag_selection_position(event.position);
            self.select_to(self.index_for_mouse_position(position), cx);
            if self.multiline
                && self.drag_scroll_delta(event.position) != 0.0
                && !self.drag_autoscroll_active
            {
                self.start_drag_autoscroll(cx);
            }
        }
    }

    fn start_drag_autoscroll(&mut self, cx: &mut Context<Self>) {
        self.drag_autoscroll_active = true;
        let generation = self.drag_generation;
        cx.spawn(async move |this, cx| loop {
            cx.background_executor()
                .timer(Duration::from_millis(DRAG_SCROLL_FRAME_MS))
                .await;
            let keep_running = this
                .update(cx, |input, cx| input.drag_autoscroll_tick(generation, cx))
                .unwrap_or(false);
            if !keep_running {
                break;
            }
        })
        .detach();
    }

    fn drag_selection_position(&self, position: Point<Pixels>) -> Point<Pixels> {
        let Some(bounds) = self.last_bounds else {
            return position;
        };
        let x = if self.multiline {
            position.x.clamp(bounds.left(), bounds.right() - px(0.5))
        } else {
            position.x
        };
        point(x, position.y.clamp(bounds.top(), bounds.bottom() - px(0.5)))
    }

    fn drag_scroll_delta(&self, position: Point<Pixels>) -> f32 {
        let Some(bounds) = self.last_bounds else {
            return 0.0;
        };
        drag_scroll_delta(
            f32::from(position.y),
            f32::from(bounds.top()),
            f32::from(bounds.bottom()),
            f32::from(self.line_height),
        )
    }

    fn drag_autoscroll_tick(&mut self, generation: u64, cx: &mut Context<Self>) -> bool {
        if !self.multiline || !self.is_selecting || self.drag_generation != generation {
            return false;
        }
        let (Some(position), Some(bounds)) = (self.drag_position, self.last_bounds) else {
            self.drag_autoscroll_active = false;
            return false;
        };
        let delta = self.drag_scroll_delta(position);
        if delta == 0.0 {
            self.drag_autoscroll_active = false;
            return false;
        }
        let max_scroll = (self.content_height - f32::from(bounds.size.height)).max(0.0);
        let next = (self.scroll_top + delta).clamp(0.0, max_scroll);
        if next == self.scroll_top {
            self.drag_autoscroll_active = false;
            return false;
        }
        self.scroll_top = next;
        let edge_position = self.drag_selection_position(position);
        self.select_to(self.index_for_mouse_position(edge_position), cx);
        self.follow_cursor = false;
        true
    }

    fn on_scroll_wheel(
        &mut self,
        event: &ScrollWheelEvent,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(bounds) = self.last_bounds else {
            return;
        };
        let viewport_height = f32::from(bounds.size.height);
        let max_scroll = (self.content_height - viewport_height).max(0.0);
        if max_scroll == 0.0 {
            return;
        }
        let delta = event.delta.pixel_delta(self.line_height).y;
        let next = -f32::from(self.overscroll.scroll(
            event,
            Axis::Vertical,
            delta,
            px(-self.scroll_top),
            px(max_scroll),
            px(viewport_height),
            cx,
        ));
        if next == self.scroll_top && !self.overscroll.is_overscrolling() {
            if delta != px(0.0) {
                cx.stop_propagation();
            }
            return;
        }
        if next != self.scroll_top {
            self.scroll_top = next;
            self.follow_cursor = false;
        }
        cx.stop_propagation();
        cx.notify();
    }

    fn offset_from_utf16(&self, offset: usize) -> usize {
        let mut utf8_offset = 0;
        let mut utf16_count = 0;
        for character in self.content.chars() {
            if utf16_count >= offset {
                break;
            }
            utf16_count += character.len_utf16();
            utf8_offset += character.len_utf8();
        }
        utf8_offset
    }

    fn offset_to_utf16(&self, offset: usize) -> usize {
        let mut utf16_offset = 0;
        let mut utf8_count = 0;
        for character in self.content.chars() {
            if utf8_count >= offset {
                break;
            }
            utf8_count += character.len_utf8();
            utf16_offset += character.len_utf16();
        }
        utf16_offset
    }

    fn range_to_utf16(&self, range: &Range<usize>) -> Range<usize> {
        self.offset_to_utf16(range.start)..self.offset_to_utf16(range.end)
    }

    fn range_from_utf16(&self, range: &Range<usize>) -> Range<usize> {
        self.offset_from_utf16(range.start)..self.offset_from_utf16(range.end)
    }

    fn layout_text(&mut self, width: Pixels, style: &TextStyle, window: &mut Window) -> f32 {
        let is_masked = self.is_password() && !self.content.is_empty();
        let (display, is_placeholder) = if self.content.is_empty() {
            (self.placeholder.clone(), true)
        } else if is_masked {
            // Shape an ASCII advance stand-in transparently so selection quads,
            // caret coordinates, horizontal scrolling, and hit testing match
            // the vector password dots painted in `EditorTextElement::paint`.
            (SharedString::from("o".repeat(self.content.chars().count())), false)
        } else {
            (SharedString::from(self.content.clone()), false)
        };
        let rem_size = window.rem_size();
        let font_size = style.font_size.to_pixels(rem_size);
        self.font_size = font_size;
        self.text_color = style.color;
        // Taffy measures after parent `with_text_style` is gone, so
        // `window.line_height()` is always 16×φ. Use the style captured during
        // request_layout instead.
        self.line_height = style.line_height_in_pixels(rem_size);
        let color = if is_placeholder {
            kgx::rgba(0x8f8f8fff).into()
        } else if is_masked {
            kgx::rgba(0x00000000).into()
        } else {
            style.color
        };
        let underline_color = if is_masked { style.color } else { color };
        let run = |len: usize, underline: bool| TextRun {
            len,
            font: style.font(),
            color,
            background_color: None,
            underline: underline.then_some(UnderlineStyle {
                color: Some(underline_color),
                thickness: px(1.0),
                wavy: false,
            }),
            strikethrough: None,
            letter_spacing: style.letter_spacing,
        };
        let runs = match self.marked_range.as_ref() {
            Some(marked) if !is_placeholder => {
                let start = if is_masked {
                    content_offset_to_mask_offset(&self.content, marked.start)
                } else {
                    marked.start
                }
                .min(display.len());
                let end = if is_masked {
                    content_offset_to_mask_offset(&self.content, marked.end)
                } else {
                    marked.end
                }
                .clamp(start, display.len());
                vec![
                    run(start, false),
                    run(end - start, true),
                    run(display.len() - end, false),
                ]
                .into_iter()
                .filter(|run| run.len > 0)
                .collect()
            }
            _ => vec![run(display.len(), false)],
        };
        let wrap_width = self.multiline.then_some(width);
        let lines = window
            .text_system()
            .shape_text(display, font_size, &runs, wrap_width, None)
            .map(|lines| lines.into_vec())
            .unwrap_or_default();
        let mut line_starts = Vec::with_capacity(lines.len());
        let mut offset = 0;
        for line in &lines {
            line_starts.push(offset);
            offset += line.len() + 1;
        }
        if line_starts.is_empty() {
            line_starts.push(0);
        }
        self.content_height = lines
            .iter()
            .map(|line| f32::from(line.size(self.line_height).height))
            .sum::<f32>()
            .max(f32::from(self.line_height));
        self.content_width = lines
            .iter()
            .map(|line| f32::from(line.unwrapped_layout.width))
            .fold(0.0, f32::max);
        self.display_is_placeholder = is_placeholder;
        self.last_lines = lines;
        self.line_starts = line_starts;
        self.content_height
    }

    fn clamp_scroll(&mut self, viewport_width: f32, viewport_height: f32) {
        if self.follow_cursor {
            if let Some(cursor) = self.point_for_index(self.cursor_offset()) {
                let cursor_top = f32::from(cursor.y);
                if cursor_top < self.scroll_top {
                    self.scroll_top = cursor_top;
                } else if cursor_top + f32::from(self.line_height)
                    > self.scroll_top + viewport_height
                {
                    self.scroll_top = cursor_top + f32::from(self.line_height) - viewport_height;
                }
                if !self.multiline {
                    let cursor_left = f32::from(cursor.x);
                    if cursor_left < self.scroll_left {
                        self.scroll_left = cursor_left;
                    } else if cursor_left + 2.0 > self.scroll_left + viewport_width {
                        self.scroll_left = cursor_left + 2.0 - viewport_width;
                    }
                }
            }
        }
        self.scroll_top = self
            .scroll_top
            .clamp(0.0, (self.content_height - viewport_height).max(0.0));
        self.scroll_left = if self.multiline {
            0.0
        } else {
            self.scroll_left
                .clamp(0.0, (self.content_width + 2.0 - viewport_width).max(0.0))
        };
    }
}

impl EntityInputHandler for TextEditorState {
    fn text_for_range(
        &mut self,
        range_utf16: Range<usize>,
        actual_range: &mut Option<Range<usize>>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<String> {
        let range = self.range_from_utf16(&range_utf16);
        actual_range.replace(self.range_to_utf16(&range));
        self.content.get(range).map(str::to_string)
    }

    fn selected_text_range(
        &mut self,
        _: bool,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<UTF16Selection> {
        Some(UTF16Selection {
            range: self.range_to_utf16(&self.selected_range),
            reversed: self.selection_reversed,
        })
    }

    fn marked_text_range(&self, _: &mut Window, _: &mut Context<Self>) -> Option<Range<usize>> {
        self.marked_range
            .as_ref()
            .map(|range| self.range_to_utf16(range))
    }

    fn unmark_text(&mut self, _: &mut Window, cx: &mut Context<Self>) {
        self.marked_range = None;
        cx.notify();
    }

    fn replace_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        new_text: &str,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        let range = range_utf16
            .as_ref()
            .map(|range| self.range_from_utf16(range))
            .or(self.marked_range.clone())
            .unwrap_or(self.selected_range.clone());
        let replacement = if self.multiline {
            new_text.to_string()
        } else {
            single_line_text(new_text)
        };
        if self.marked_range.is_none() {
            self.record_edit(&range, &replacement, cx.background_executor().now());
        }
        self.content =
            self.content[..range.start].to_owned() + &replacement + &self.content[range.end..];
        let cursor = range.start + replacement.len();
        self.selected_range = cursor..cursor;
        self.selection_reversed = false;
        self.marked_range = None;
        self.follow_cursor = true;
        self.reset_blink(cx);
        self.emit_change();
        cx.notify();
    }

    fn replace_and_mark_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        new_text: &str,
        new_selected_range_utf16: Option<Range<usize>>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.read_only {
            return;
        }
        let range = range_utf16
            .as_ref()
            .map(|range| self.range_from_utf16(range))
            .or(self.marked_range.clone())
            .unwrap_or(self.selected_range.clone());
        if self.marked_range.is_none() {
            let snapshot = self.snapshot();
            push_undo_snapshot(&mut self.undo_stack, snapshot);
            self.redo_stack.clear();
            self.last_edit = None;
        }
        let replacement = if self.multiline {
            new_text.to_string()
        } else {
            single_line_text(new_text)
        };
        self.content =
            self.content[..range.start].to_owned() + &replacement + &self.content[range.end..];
        self.marked_range =
            (!replacement.is_empty()).then_some(range.start..range.start + replacement.len());
        self.selected_range = new_selected_range_utf16
            .as_ref()
            .map(|selected| {
                range.start + utf16_offset_to_utf8(&replacement, selected.start)
                    ..range.start + utf16_offset_to_utf8(&replacement, selected.end)
            })
            .unwrap_or_else(|| range.start + replacement.len()..range.start + replacement.len());
        self.follow_cursor = true;
        self.reset_blink(cx);
        self.emit_change();
        cx.notify();
    }

    fn bounds_for_range(
        &mut self,
        range_utf16: Range<usize>,
        bounds: Bounds<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        let range = self.range_from_utf16(&range_utf16);
        let start = self.point_for_index(range.start)?;
        Some(caret_rect(
            point(
                bounds.left() + start.x - px(self.scroll_left),
                bounds.top() + start.y - px(self.scroll_top - self.displacement),
            ),
            self.line_height,
        ))
    }

    fn character_index_for_point(
        &mut self,
        position: Point<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<usize> {
        Some(self.offset_to_utf16(self.index_for_mouse_position(position)))
    }

    fn set_selected_text_range(
        &mut self,
        range_utf16: Range<usize>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.selected_range = self.range_from_utf16(&range_utf16);
        self.selection_reversed = false;
        self.follow_cursor = true;
        self.reset_blink(cx);
        cx.notify();
    }

    fn text_length_utf16(&mut self, _: &mut Window, _: &mut Context<Self>) -> Option<usize> {
        Some(self.content.encode_utf16().count())
    }

    fn accepts_text_input(&self, _: &mut Window, _: &mut Context<Self>) -> bool {
        !self.read_only
    }

    fn text_input_configuration(
        &mut self,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> kgx::TextInputConfiguration {
        let input_type = if self.multiline {
            kgx::TextInputType::Multiline
        } else {
            parse_text_input_type(&self.input_type)
        };
        let is_password = input_type == kgx::TextInputType::Password;
        let suggestions = self.spell_check.unwrap_or(!is_password);
        let autocorrect = self.spell_check.unwrap_or(!is_password);
        let autocapitalize = match self.auto_capitalize.as_deref() {
            Some("words") => kgx::Autocapitalize::Words,
            Some("sentences") => kgx::Autocapitalize::Sentences,
            Some("characters") => kgx::Autocapitalize::Characters,
            Some("none" | "off") => kgx::Autocapitalize::None,
            _ if is_password
                || matches!(
                    input_type,
                    kgx::TextInputType::Email | kgx::TextInputType::Url
                ) =>
            {
                kgx::Autocapitalize::None
            }
            _ => kgx::Autocapitalize::Sentences,
        };
        let input_action = if input_type == kgx::TextInputType::Search {
            kgx::TextInputAction::Search
        } else if self.emits_submit {
            kgx::TextInputAction::Done
        } else {
            kgx::TextInputAction::Unspecified
        };
        kgx::TextInputConfiguration {
            suggestions,
            autocorrect,
            autocapitalize,
            input_action,
            input_type,
            autocomplete: self.auto_complete.clone().map(SharedString::from),
            input_mode: self.input_mode.clone().map(SharedString::from),
            field_name: self.field_name.clone().map(SharedString::from),
            placeholder: (!self.placeholder.is_empty()).then(|| self.placeholder.clone()),
            aria_label: self.aria_label.clone().map(SharedString::from),
        }
    }
}

impl kgx::Render for TextEditorState {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let key_down_callback = self.callback.clone();
        let key_up_callback = self.callback.clone();
        let element_id = self.element_id;
        div()
            .key_context(if !self.multiline {
                INPUT_KEY_CONTEXT
            } else if self.emits_submit {
                TEXTAREA_SUBMIT_KEY_CONTEXT
            } else {
                TEXTAREA_KEY_CONTEXT
            })
            .track_focus(&self.focus_handle)
            .cursor(CursorStyle::IBeam)
            .on_action(cx.listener(Self::backspace))
            .on_action(cx.listener(Self::delete))
            .on_action(cx.listener(Self::left))
            .on_action(cx.listener(Self::right))
            .on_action(cx.listener(Self::up))
            .on_action(cx.listener(Self::down))
            .on_action(cx.listener(Self::select_left))
            .on_action(cx.listener(Self::select_right))
            .on_action(cx.listener(Self::select_up))
            .on_action(cx.listener(Self::select_down))
            .on_action(cx.listener(Self::select_all))
            .on_action(cx.listener(Self::home))
            .on_action(cx.listener(Self::end))
            .on_action(cx.listener(Self::doc_start))
            .on_action(cx.listener(Self::doc_end))
            .on_action(cx.listener(Self::select_home))
            .on_action(cx.listener(Self::select_end))
            .on_action(cx.listener(Self::select_doc_start))
            .on_action(cx.listener(Self::select_doc_end))
            .on_action(cx.listener(Self::word_left))
            .on_action(cx.listener(Self::word_right))
            .on_action(cx.listener(Self::select_word_left))
            .on_action(cx.listener(Self::select_word_right))
            .on_action(cx.listener(Self::delete_word_left))
            .on_action(cx.listener(Self::delete_word_right))
            .on_action(cx.listener(Self::delete_to_line_start))
            .on_action(cx.listener(Self::delete_to_line_end))
            .on_action(cx.listener(Self::copy))
            .on_action(cx.listener(Self::cut))
            .on_action(cx.listener(Self::paste))
            .on_action(cx.listener(Self::undo))
            .on_action(cx.listener(Self::redo))
            .on_action(cx.listener(Self::newline))
            .on_action(cx.listener(Self::submit))
            .on_mouse_down(MouseButton::Left, cx.listener(Self::on_mouse_down))
            .on_mouse_up(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_up_out(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_scroll_wheel(cx.listener(Self::on_scroll_wheel))
            .when(self.emits_key_down, move |editor| {
                editor.on_key_down(move |event, _window, _cx| {
                    emit_key_event(
                        &key_down_callback,
                        element_id,
                        "keyDown",
                        &event.keystroke,
                        Some(event.is_held),
                    );
                })
            })
            .when(self.emits_key_up, move |editor| {
                editor.on_key_up(move |event, _window, _cx| {
                    emit_key_event(&key_up_callback, element_id, "keyUp", &event.keystroke, None);
                })
            })
            .w_full()
            .min_w_0()
            .child(EditorTextElement {
                input: cx.entity(),
                min_rows: self.min_rows,
                max_rows: self.max_rows,
            })
    }
}

struct EditorTextElement {
    input: Entity<TextEditorState>,
    min_rows: usize,
    max_rows: usize,
}

struct EditorPrepaint {
    caret_origin: Option<Point<Pixels>>,
    caret_line_height: Pixels,
    selection: Vec<PaintQuad>,
}

impl kgx::Element for EditorTextElement {
    type RequestLayoutState = ();
    type PrepaintState = EditorPrepaint;

    fn id(&self) -> Option<kgx::ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        window: &mut Window,
        _: &mut App,
    ) -> (LayoutId, ()) {
        let mut style = Style::default();
        style.size.width = relative(1.0).into();
        let input = self.input.clone();
        let text_style = window.text_style();
        let min_rows = self.min_rows;
        let max_rows = self.max_rows.max(min_rows);
        let layout = window.request_measured_layout(style, move |known, available, window, cx| {
            let width = known.width.unwrap_or(match available.width {
                kgx::AvailableSpace::Definite(width) => width,
                _ => px(320.0),
            });
            let (content_height, line_height) = input.update(cx, |input, _| {
                let content_height = input.layout_text(width, &text_style, window);
                (content_height, f32::from(input.line_height))
            });
            let height =
                content_height.clamp(min_rows as f32 * line_height, max_rows as f32 * line_height);
            size(width, px(height))
        });
        (layout, ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) -> EditorPrepaint {
        self.input.update(cx, |input, cx| {
            input.last_bounds = Some(bounds);
            input.clamp_scroll(f32::from(bounds.size.width), f32::from(bounds.size.height));
            input.displacement = f32::from(input.overscroll.sample(window, cx).y);
        });
        let input = self.input.read(cx);
        let origin = point(
            bounds.left() - px(input.scroll_left),
            bounds.top() - px(input.scroll_top - input.displacement),
        );
        let mut selection = Vec::new();
        let mut caret_origin = None;
        if input.selected_range.is_empty() || input.display_is_placeholder {
            let caret_point = input
                .point_for_index(input.cursor_offset())
                .unwrap_or(point(px(0.0), px(0.0)));
            caret_origin = Some(point(origin.x + caret_point.x, origin.y + caret_point.y));
        } else if let (Some(start), Some(end)) = (
            input.point_for_index(input.selected_range.start),
            input.point_for_index(input.selected_range.end),
        ) {
            let color = input.selection_color;
            if start.y == end.y {
                selection.push(fill(
                    Bounds::from_corners(
                        point(origin.x + start.x, origin.y + start.y),
                        point(origin.x + end.x, origin.y + start.y + input.line_height),
                    ),
                    color,
                ));
            } else {
                selection.push(fill(
                    Bounds::from_corners(
                        point(origin.x + start.x, origin.y + start.y),
                        point(bounds.right(), origin.y + start.y + input.line_height),
                    ),
                    color,
                ));
                if end.y > start.y + input.line_height {
                    selection.push(fill(
                        Bounds::from_corners(
                            point(origin.x, origin.y + start.y + input.line_height),
                            point(bounds.right(), origin.y + end.y),
                        ),
                        color,
                    ));
                }
                selection.push(fill(
                    Bounds::from_corners(
                        point(origin.x, origin.y + end.y),
                        point(origin.x + end.x, origin.y + end.y + input.line_height),
                    ),
                    color,
                ));
            }
        }
        EditorPrepaint {
            caret_origin,
            caret_line_height: input.line_height,
            selection,
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        prepaint: &mut EditorPrepaint,
        window: &mut Window,
        cx: &mut App,
    ) {
        let focus_handle = self.input.read(cx).focus_handle.clone();
        window.handle_input(
            &focus_handle,
            ElementInputHandler::new(bounds, self.input.clone()),
            cx,
        );
        if focus_handle.is_focused(window) {
            let needs_ime_sync = self.input.update(cx, |input, _| {
                let key = (bounds, input.selected_range.clone());
                if input.last_ime_sync.as_ref() != Some(&key) {
                    input.last_ime_sync = Some(key);
                    true
                } else {
                    false
                }
            });
            if needs_ime_sync {
                window.invalidate_character_coordinates();
            }
        }
        self.input.read(cx).overscroll.clone().listen(window);
        let input = self.input.clone();
        window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
            if phase == DispatchPhase::Bubble && event.pressed_button == Some(MouseButton::Left) {
                input.update(cx, |input, cx| input.on_mouse_move(event, cx));
            }
        });
        window.with_content_mask(Some(kgx::ContentMask { bounds }), |window| {
            for quad in prepaint.selection.drain(..) {
                window.paint_quad(quad);
            }
            let (
                lines,
                line_height,
                font_size,
                scroll_top,
                scroll_left,
                display,
                masked_count,
                text_color,
            ) = self.input.update(cx, |input, _| {
                let is_masked = input.is_password() && !input.content.is_empty();
                let masked_count = if is_masked {
                    input.content.chars().count()
                } else {
                    0
                };
                let display = if input.content.is_empty() {
                    input.placeholder.clone()
                } else if is_masked {
                    SharedString::from("•".repeat(masked_count))
                } else {
                    input.content.clone().into()
                };
                (
                    std::mem::take(&mut input.last_lines),
                    input.line_height,
                    input.font_size,
                    input.scroll_top - input.displacement,
                    input.scroll_left,
                    display,
                    masked_count,
                    input.text_color,
                )
            });
            crate::text::log_painted_text(window, display);
            let mut y = bounds.top() - px(scroll_top);
            for line in &lines {
                let height = line.size(line_height).height;
                line.paint(
                    point(bounds.left() - px(scroll_left), y),
                    line_height,
                    kgx::TextAlign::Left,
                    Some(bounds),
                    window,
                    cx,
                )
                .ok();
                y += height;
            }
            if masked_count > 0 {
                if let Some(line) = lines.first() {
                    let diameter = (f32::from(font_size) * 0.44).clamp(5.0, 9.0);
                    let radius = diameter * 0.5;
                    let base_x = f32::from(bounds.left()) - scroll_left;
                    let center_y =
                        f32::from(bounds.top()) - scroll_top + f32::from(line_height) * 0.5;
                    let fallback_step = f32::from(font_size) * 0.55;
                    for index in 0..masked_count {
                        let x0 = line
                            .position_for_index(index, line_height)
                            .map(|p| f32::from(p.x))
                            .unwrap_or(index as f32 * fallback_step);
                        let x1 = line
                            .position_for_index(index + 1, line_height)
                            .map(|p| f32::from(p.x))
                            .unwrap_or(x0 + fallback_step);
                        let cx_pos = base_x + (x0 + x1) * 0.5;
                        let dot = Bounds::new(
                            point(px(cx_pos - radius), px(center_y - radius)),
                            size(px(diameter), px(diameter)),
                        );
                        window.paint_quad(fill(dot, text_color).corner_radii(px(radius)));
                    }
                }
            }
            self.input.update(cx, |input, _| input.last_lines = lines);
        });
        if let Some(caret_origin) = prepaint.caret_origin.take() {
            let active = self.input.read(cx).caret_active(window);
            if !active {
                self.input.update(cx, |input, _| {
                    input.caret_was_active = false;
                });
            } else {
                let reduce_motion = cx.reduce_motion();
                let (style, theme_caret, light_appearance, opacity, prismatic_ms) =
                    self.input.update(cx, |input, cx| {
                        if !input.caret_was_active {
                            input.caret_was_active = true;
                            input.reset_blink(cx);
                        }
                        let opacity_ms = input.blink_anchor.elapsed().as_secs_f64() * 1000.0;
                        let prismatic_ms = input.caret_origin.elapsed().as_secs_f64() * 1000.0;
                        let opacity = input.caret_style.opacity_at(opacity_ms, reduce_motion);
                        (
                            input.caret_style.clone(),
                            input.caret_color,
                            input.light_appearance,
                            opacity,
                            prismatic_ms,
                        )
                    });
                let quads = caret_quads(
                    caret_origin,
                    prepaint.caret_line_height,
                    &style,
                    theme_caret,
                    light_appearance,
                    opacity,
                    prismatic_ms,
                );
                // Let the halo escape on visible axes, but keep scrolled-off carets clipped.
                let pad = if caret_origin.y >= bounds.top() && caret_origin.y + prepaint.caret_line_height <= bounds.bottom() { px(style.glow_radius.max(0.0)) } else { px(0.0) };
                let pad_x = if caret_origin.x >= bounds.left() && caret_origin.x <= bounds.right() { px(style.glow_radius.max(0.0)) } else { px(0.0) };
                let caret_mask = Bounds::from_corners(point(bounds.left() - pad_x, bounds.top() - pad), point(bounds.right() + pad_x, bounds.bottom() + pad));
                window.with_content_mask(Some(kgx::ContentMask { bounds: caret_mask }), |window| {
                    for quad in quads {
                        window.paint_quad(quad);
                    }
                });
                if style.needs_continuous_frames(reduce_motion) {
                    // Weak: a frame that never comes must not keep the editor of a closed app.
                    let input = self.input.downgrade();
                    window.on_next_frame(move |_, cx| {
                        input.update(cx, |_, cx| cx.notify()).ok();
                    });
                    window.request_animation_frame();
                }
            }
        }
    }
}

impl kgx::IntoElement for EditorTextElement {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn has_binding(bindings: &[KeyBinding], keystroke: &str, action: &dyn kgx::Action) -> bool {
        let keystroke = kgx::Keystroke::parse(keystroke).unwrap();
        bindings.iter().any(|binding| {
            binding.match_keystrokes(std::slice::from_ref(&keystroke)) == Some(false)
                && binding.action().partial_eq(action)
        })
    }

    #[test]
    fn macos_word_navigation_uses_alt() {
        let bindings = text_editor_bindings(INPUT_KEY_CONTEXT, false, true, true, true);

        assert!(has_binding(&bindings, "alt-left", &WordLeft));
        assert!(has_binding(&bindings, "alt-right", &WordRight));
        assert!(!has_binding(&bindings, "ctrl-left", &WordLeft));
        assert!(!has_binding(&bindings, "ctrl-right", &WordRight));
    }

    #[test]
    fn non_macos_word_navigation_uses_control() {
        let bindings = text_editor_bindings(INPUT_KEY_CONTEXT, false, true, false, true);

        assert!(has_binding(&bindings, "ctrl-left", &WordLeft));
        assert!(has_binding(&bindings, "ctrl-right", &WordRight));
        assert!(!has_binding(&bindings, "alt-left", &WordLeft));
        assert!(!has_binding(&bindings, "alt-right", &WordRight));
    }

    #[test]
    fn browser_paste_stays_with_the_dom_event() {
        let bindings = text_editor_bindings(INPUT_KEY_CONTEXT, false, true, true, false);

        assert!(!has_binding(&bindings, "cmd-v", &Paste));
        assert!(!has_binding(&bindings, "ctrl-v", &Paste));
    }

    #[test]
    fn desktop_paste_uses_the_platform_clipboard_action() {
        let bindings = text_editor_bindings(INPUT_KEY_CONTEXT, false, true, true, true);

        assert!(has_binding(&bindings, "cmd-v", &Paste));
        assert!(has_binding(&bindings, "ctrl-v", &Paste));
    }

    #[test]
    fn textarea_enter_inserts_a_newline_unless_on_submit_is_set() {
        let textarea = text_editor_bindings(TEXTAREA_KEY_CONTEXT, true, false, true, true);
        assert!(has_binding(&textarea, "enter", &Newline));
        assert!(has_binding(&textarea, "shift-enter", &Newline));
        assert!(!has_binding(&textarea, "enter", &Submit));

        let composer = text_editor_bindings(TEXTAREA_SUBMIT_KEY_CONTEXT, true, true, true, true);
        assert!(has_binding(&composer, "enter", &Submit));
        assert!(has_binding(&composer, "shift-enter", &Newline));
        assert!(!has_binding(&composer, "enter", &Newline));

        let input = text_editor_bindings(INPUT_KEY_CONTEXT, false, true, true, true);
        assert!(has_binding(&input, "enter", &Submit));
        assert!(!has_binding(&input, "enter", &Newline));
    }

    #[test]
    fn browser_platform_detection_recognizes_macos() {
        assert!(browser_platform_is_macos("MacIntel", ""));
        assert!(browser_platform_is_macos(
            "Unknown",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
        ));
        assert!(!browser_platform_is_macos(
            "Win32",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
        ));
        assert!(!browser_platform_is_macos(
            "Linux x86_64",
            "Mozilla/5.0 (X11; Linux x86_64)"
        ));
    }

    #[test]
    fn ime_offsets_are_relative_to_replacement_text() {
        assert_eq!(utf16_offset_to_utf8("é🙂", 0), 0);
        assert_eq!(utf16_offset_to_utf8("é🙂", 1), "é".len());
        assert_eq!(utf16_offset_to_utf8("é🙂", 3), "é🙂".len());
    }

    #[test]
    fn single_line_newlines_become_one_space() {
        assert_eq!(single_line_text("a\r\nb\nc\rd"), "a b c d");
    }

    #[test]
    fn caret_blink_phase() {
        assert!(caret_visible(0));
        assert!(caret_visible(CARET_BLINK_MS - 1));
        assert!(!caret_visible(CARET_BLINK_MS));
        assert!(!caret_visible(2 * CARET_BLINK_MS - 1));
        assert!(caret_visible(2 * CARET_BLINK_MS));
    }

    #[test]
    fn caret_matches_the_line_height() {
        let bounds = caret_rect(point(px(10.0), px(4.0)), px(20.0));
        assert_eq!(bounds.origin, point(px(10.0), px(4.0)));
        assert_eq!(bounds.size, size(px(2.0), px(20.0)));
    }

    #[test]
    fn caret_color_comes_from_the_input_theme() {
        let mut input = TextEditorElement::new(false);
        input.set_prop("theme", serde_json::json!({ "caret": "#22c55e" }));
        assert_eq!(input.theme.caret, kgx::rgba(0x22c55eff).into());
    }

    #[test]
    fn caret_style_and_selection_come_from_the_input_theme() {
        let mut input = TextEditorElement::new(false);
        input.set_prop(
            "theme",
            serde_json::json!({
                "appearance": "light",
                "selection": "#12345680",
                "caretStyle": { "variant": "prismatic", "animation": "steady" }
            }),
        );
        assert_eq!(input.theme.selection, kgx::rgba(0x12345680).into());
        assert_eq!(input.theme.caret_style.variant, CaretVariant::Prismatic);
        assert!(input.theme.is_light());
    }

    #[test]
    fn caret_quads_plain_glow_and_prismatic() {
        let origin = point(px(10.0), px(4.0));
        let line_height = px(20.0);
        let theme_caret: kgx::Hsla = kgx::rgba(0x22c55eff).into();

        let plain = CaretStyle {
            variant: CaretVariant::Plain,
            ..CaretStyle::default()
        };
        let quads = caret_quads(origin, line_height, &plain, theme_caret, false, 0.5, 0.0);
        assert_eq!(quads.len(), 1);
        assert_eq!(quads[0].bounds.origin, origin);
        assert_eq!(quads[0].bounds.size, size(px(2.0), line_height));
        assert_eq!(
            quads[0].background.as_solid(),
            Some(theme_caret.opacity(0.5))
        );
        assert_eq!(quads[0].corner_radii, kgx::Corners::all(px(1.0)));

        let glow = CaretStyle {
            variant: CaretVariant::Glow,
            ..CaretStyle::default()
        };
        let quads = caret_quads(origin, line_height, &glow, theme_caret, false, 1.0, 0.0);
        assert!(quads.len() > 1);
        let core = quads.last().unwrap();
        assert_eq!(core.background.as_solid(), Some(theme_caret));
        let halo = &quads[0];
        assert!(halo.bounds.size.width > core.bounds.size.width);
        assert!(halo.background.as_solid().unwrap().a < theme_caret.a);

        let prismatic = CaretStyle {
            variant: CaretVariant::Prismatic,
            animation: crate::caret::CaretAnimation::Steady,
            ..CaretStyle::default()
        };
        let quads = caret_quads(
            origin,
            line_height,
            &prismatic,
            theme_caret,
            false,
            1.0,
            0.0,
        );
        assert!(quads.len() > 1);
        assert!(quads[..quads.len() - 1].iter().any(|quad| quad.background.as_solid().is_none()));
        assert_eq!(quads.iter().filter(|quad| quad.bounds.size == size(px(0.65), px(0.65))).count(), 20);
        assert_eq!(quads.last().unwrap().bounds.size.width, px(2.0));
        assert_eq!(quads.last().unwrap().background.as_solid(), Some(theme_caret));

        let blink_off = CaretStyle {
            variant: CaretVariant::Plain,
            animation: crate::caret::CaretAnimation::Blink,
            period_ms: 1000.0,
            ..CaretStyle::default()
        };
        assert!(caret_quads(
            origin,
            line_height,
            &blink_off,
            theme_caret,
            false,
            0.0,
            0.0
        )
        .is_empty());
    }

    #[test]
    fn reduced_motion_paints_a_static_full_opacity_caret() {
        let style = CaretStyle::default();
        assert_eq!(style.opacity_at(530.0, true), 1.0);
        assert!(!style.needs_continuous_frames(true));
    }

    #[test]
    fn insertion_undo_coalescing_requires_one_contiguous_non_whitespace_character() {
        let insert_at_one = CoalescingEdit {
            kind: EditKind::Insert,
            anchor: 1,
        };

        assert_eq!(coalescing_edit(&(0..0), "a", false), Some(insert_at_one));
        assert!(edits_coalesce(
            insert_at_one,
            coalescing_edit(&(1..1), "b", false),
            &(1..1),
            Duration::from_millis(699),
        ));
        assert!(!edits_coalesce(
            insert_at_one,
            coalescing_edit(&(2..2), "b", false),
            &(2..2),
            Duration::from_millis(699),
        ));
        assert_eq!(coalescing_edit(&(0..1), "a", false), None);
        assert_eq!(coalescing_edit(&(1..1), "ab", false), None);
        assert_eq!(coalescing_edit(&(1..1), " ", false), None);
        assert_eq!(coalescing_edit(&(1..1), "\n", false), None);
        assert_eq!(coalescing_edit(&(1..1), "\t", false), None);
        assert_eq!(coalescing_edit(&(1..1), "\u{2003}", false), None);
        assert!(!edits_coalesce(
            insert_at_one,
            coalescing_edit(&(1..1), "b", false),
            &(1..1),
            UNDO_COALESCE,
        ));
        assert!(!edits_coalesce(
            CoalescingEdit {
                kind: EditKind::DeleteBackward,
                anchor: 1,
            },
            coalescing_edit(&(1..1), "b", false),
            &(1..1),
            Duration::from_millis(1),
        ));
        assert!(!edits_coalesce(
            insert_at_one,
            None,
            &(1..1),
            Duration::from_millis(1),
        ));
    }

    #[test]
    fn backward_and_forward_deletions_use_their_own_contiguity_rules() {
        let backward = CoalescingEdit {
            kind: EditKind::DeleteBackward,
            anchor: 3,
        };
        assert_eq!(
            coalescing_edit(&(2..3), "", true),
            Some(CoalescingEdit {
                kind: EditKind::DeleteBackward,
                anchor: 2,
            })
        );
        assert!(edits_coalesce(
            backward,
            coalescing_edit(&(2..3), "", true),
            &(2..3),
            Duration::from_millis(699),
        ));
        assert!(!edits_coalesce(
            backward,
            coalescing_edit(&(1..2), "", true),
            &(1..2),
            Duration::from_millis(699),
        ));

        let forward = CoalescingEdit {
            kind: EditKind::DeleteForward,
            anchor: 2,
        };
        assert_eq!(coalescing_edit(&(2..3), "", false), Some(forward));
        assert!(edits_coalesce(
            forward,
            coalescing_edit(&(2..3), "", false),
            &(2..3),
            Duration::from_millis(699),
        ));
        assert!(!edits_coalesce(
            forward,
            coalescing_edit(&(3..4), "", false),
            &(3..4),
            Duration::from_millis(699),
        ));
        assert!(!edits_coalesce(
            forward,
            coalescing_edit(&(2..3), "", false),
            &(2..3),
            UNDO_COALESCE,
        ));
        assert_eq!(coalescing_edit(&(2..2), "", false), None);
    }

    #[test]
    fn undo_history_discards_only_the_oldest_snapshot_at_the_limit() {
        let mut history = VecDeque::new();
        for index in 0..=UNDO_LIMIT {
            push_undo_snapshot(
                &mut history,
                EditSnapshot {
                    content: index.to_string(),
                    selected_range: index..index,
                    selection_reversed: false,
                },
            );
        }

        assert_eq!(history.len(), UNDO_LIMIT);
        assert_eq!(history.front().unwrap().content, "1");
        assert_eq!(history.back().unwrap().content, UNDO_LIMIT.to_string());
    }

    #[test]
    fn drag_autoscroll_is_edge_proportional_and_capped_to_one_line() {
        let line_height = 20.0;
        assert_eq!(drag_scroll_delta(200.0, 100.0, 300.0, line_height), 0.0);
        assert_eq!(drag_scroll_delta(90.0, 100.0, 300.0, line_height), -2.0);
        assert_eq!(drag_scroll_delta(315.0, 100.0, 300.0, line_height), 3.0);
        assert_eq!(drag_scroll_delta(-100.0, 100.0, 300.0, line_height), -20.0);
        assert_eq!(drag_scroll_delta(500.0, 100.0, 300.0, line_height), 20.0);
    }

    #[test]
    fn multi_click_selects_word_then_all_and_does_not_arm_drag() {
        assert_eq!(press_intent(1, false), PressIntent::PlaceCaret);
        assert_eq!(press_intent(1, true), PressIntent::ExtendSelection);
        assert_eq!(press_intent(2, false), PressIntent::SelectWord);
        assert_eq!(press_intent(2, true), PressIntent::SelectWord);
        assert_eq!(press_intent(3, false), PressIntent::SelectAll);
        assert!(press_intent(1, false).arms_drag());
        assert!(press_intent(1, true).arms_drag());
        assert!(!press_intent(2, false).arms_drag());
        assert!(!press_intent(3, false).arms_drag());
    }

    #[test]
    fn password_mask_offsets_roundtrip_cyrillic_and_emoji() {
        let secret = "пароль🔒!";
        let offsets: Vec<usize> = secret
            .char_indices()
            .map(|(idx, _)| idx)
            .chain(std::iter::once(secret.len()))
            .collect();
        for (char_ix, &byte_ix) in offsets.iter().enumerate() {
            assert_eq!(content_offset_to_mask_offset(secret, byte_ix), char_ix);
            assert_eq!(mask_offset_to_content_offset(secret, char_ix), byte_ix);
        }
        assert_eq!(
            mask_offset_to_content_offset(secret, 99),
            secret.len()
        );
    }

    #[test]
    fn parse_text_input_type_maps_known_and_unknown_types() {
        assert_eq!(parse_text_input_type("password"), kgx::TextInputType::Password);
        assert_eq!(parse_text_input_type("email"), kgx::TextInputType::Email);
        assert_eq!(parse_text_input_type("search"), kgx::TextInputType::Search);
        assert_eq!(parse_text_input_type("tel"), kgx::TextInputType::Tel);
        assert_eq!(parse_text_input_type("url"), kgx::TextInputType::Url);
        assert_eq!(parse_text_input_type("number"), kgx::TextInputType::Number);
        assert_eq!(parse_text_input_type("date"), kgx::TextInputType::Date);
        assert_eq!(parse_text_input_type("time"), kgx::TextInputType::Time);
        assert_eq!(
            parse_text_input_type("datetime-local"),
            kgx::TextInputType::DateTimeLocal
        );
        assert_eq!(parse_text_input_type(""), kgx::TextInputType::Text);
        assert_eq!(parse_text_input_type("unknown"), kgx::TextInputType::Text);
    }

    #[test]
    fn semantic_input_props_are_stored_and_normalized() {
        let mut input = TextEditorElement::new(false);
        input.set_prop("inputType", serde_json::json!("  PASSWORD "));
        input.set_prop("autoComplete", serde_json::json!("current-password"));
        input.set_prop("inputMode", serde_json::json!("text"));
        input.set_prop("name", serde_json::json!("account_password"));
        input.set_prop("spellCheck", serde_json::json!(false));
        input.set_prop("autoCapitalize", serde_json::json!("none"));
        assert_eq!(input.input_type, "password");
        assert_eq!(input.auto_complete.as_deref(), Some("current-password"));
        assert_eq!(input.input_mode.as_deref(), Some("text"));
        assert_eq!(input.field_name.as_deref(), Some("account_password"));
        assert_eq!(input.spell_check, Some(false));
        assert_eq!(input.auto_capitalize.as_deref(), Some("none"));
    }
}
