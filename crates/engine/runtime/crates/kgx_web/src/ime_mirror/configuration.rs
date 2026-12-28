// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63264.

use std::cell::Cell;

use super::ImeMirror;
use kgx::{Autocapitalize, TextInputAction, TextInputConfiguration, TextInputType};

fn set_optional_attr(
    element: &web_sys::Element,
    name: &str,
    value: Option<&str>,
) -> anyhow::Result<()> {
    match value.filter(|v| !v.is_empty()) {
        Some(value) => element.set_attribute(name, value),
        None => element.remove_attribute(name),
    }
    .map_err(|error| anyhow::anyhow!("failed to set IME {name}: {error:?}"))
}

fn default_inputmode(input_type: TextInputType) -> Option<&'static str> {
    match input_type {
        TextInputType::Email => Some("email"),
        TextInputType::Url => Some("url"),
        TextInputType::Tel => Some("tel"),
        TextInputType::Search => Some("search"),
        TextInputType::Number => Some("decimal"),
        TextInputType::Date | TextInputType::Time | TextInputType::DateTimeLocal => Some("numeric"),
        TextInputType::Multiline | TextInputType::Text | TextInputType::Password => None,
    }
}

fn default_autocomplete(configuration: &TextInputConfiguration) -> &str {
    if let Some(explicit) = configuration.autocomplete.as_deref().filter(|s| !s.is_empty()) {
        return explicit;
    }
    match configuration.input_type {
        TextInputType::Password => "current-password",
        TextInputType::Email => "email",
        TextInputType::Tel => "tel",
        TextInputType::Url => "url",
        _ => {
            if configuration.suggestions {
                "on"
            } else {
                "off"
            }
        }
    }
}

impl ImeMirror {
    /// Updates semantic field type and assistance attributes without
    /// unnecessarily resetting IME state. When switching between `<textarea>`
    /// (multiline) and `<input>` (single-line semantic fields), focus and
    /// bounds transfer silently under `suppress_focus`.
    pub(crate) fn apply_configuration(
        &self,
        configuration: &TextInputConfiguration,
        suppress_focus: Option<&Cell<bool>>,
    ) -> anyhow::Result<()> {
        let want_input = configuration.input_type != TextInputType::Multiline;
        let is_password = configuration.input_type == TextInputType::Password;
        // Never transfer a password to the shared plain-text IME buffer or change
        // an input's type to text while it still contains the previous password.
        if self.is_password.replace(is_password) != is_password {
            self.input.set_value("");
            self.textarea.set_value("");
            self.text.borrow_mut().clear();
            self.selection.set((0, 0));
            self.window_hint.set(0);
            self.selection_import_rejected.set(false);
        }

        if want_input != self.active_is_input.get() {
            let was_focused = self.is_focused();
            let prev_value = self.value();
            let prev_sel = (
                self.selection_start().unwrap_or(0),
                self.element_selection_end().unwrap_or(0),
            );
            // Hiding the focused element already blurs it, and the app is in the middle of an
            // update that such an event cannot enter.
            if let Some(flag) = suppress_focus {
                flag.set(true);
            }
            let prev_html: &web_sys::HtmlElement = self.active_html_element();
            prev_html
                .style()
                .set_property_with_priority("display", "none", "important")
                .ok();
            prev_html.set_attribute("aria-hidden", "true").ok();
            prev_html.set_attribute("tabindex", "-1").ok();

            self.active_is_input.set(want_input);
            let next_html: &web_sys::HtmlElement = self.active_html_element();
            next_html
                .style()
                .set_property_with_priority("display", "block", "important")
                .ok();
            next_html.remove_attribute("aria-hidden").ok();
            next_html.set_attribute("tabindex", "0").ok();

            if let Some(bounds) = self.last_bounds.get() {
                self.set_caret_bounds(bounds);
            }
            if want_input {
                self.input.set_value(&prev_value);
                self.input.set_selection_range(prev_sel.0, prev_sel.1).ok();
                self.textarea.set_value("");
            } else {
                self.textarea.set_value(&prev_value);
                self.textarea
                    .set_selection_range(prev_sel.0, prev_sel.1)
                    .ok();
                self.input.set_value("");
            }
            if was_focused {
                self.focus();
            }
            if let Some(flag) = suppress_focus {
                flag.set(false);
            }
        }

        if want_input {
            // Restrict the DOM `type` to the five WHATWG text-control types that
            // support `selectionStart`/`setSelectionRange`; pair with `inputmode`
            // and `autocomplete` so email/numeric/date keyboards and autofill work
            // without breaking IME selection sync.
            let html_type = match configuration.input_type {
                TextInputType::Password => "password",
                TextInputType::Search => "search",
                TextInputType::Url => "url",
                TextInputType::Tel => "tel",
                _ => "text",
            };
            if self.input.type_() != html_type {
                self.input.set_type(html_type);
            }
        }

        let html = self.active_html_element();
        let element = self.active_element();
        html.set_spellcheck(configuration.suggestions && !is_password);

        let on_off = |enabled| if enabled { "on" } else { "off" };
        for (attribute, value) in [
            ("autocomplete", default_autocomplete(configuration)),
            ("autocorrect", on_off(configuration.autocorrect && !is_password)),
            (
                "autocapitalize",
                match configuration.autocapitalize {
                    Autocapitalize::None => "off",
                    Autocapitalize::Words => "words",
                    Autocapitalize::Sentences => "sentences",
                    Autocapitalize::Characters => "characters",
                },
            ),
        ] {
            element
                .set_attribute(attribute, value)
                .map_err(|error| anyhow::anyhow!("failed to set IME {attribute}: {error:?}"))?;
        }

        let inputmode = configuration
            .input_mode
            .as_deref()
            .filter(|s| !s.is_empty())
            .or_else(|| default_inputmode(configuration.input_type));
        set_optional_attr(element, "inputmode", inputmode)?;
        set_optional_attr(element, "name", configuration.field_name.as_deref())?;
        set_optional_attr(element, "placeholder", configuration.placeholder.as_deref())?;
        set_optional_attr(element, "aria-label", configuration.aria_label.as_deref())?;

        let hint = match configuration.input_action {
            TextInputAction::Unspecified => {
                (configuration.input_type == TextInputType::Search).then_some("search")
            }
            TextInputAction::Enter => Some("enter"),
            TextInputAction::Done => Some("done"),
            TextInputAction::Go => Some("go"),
            TextInputAction::Next => Some("next"),
            TextInputAction::Previous => Some("previous"),
            TextInputAction::Search => Some("search"),
            TextInputAction::Send => Some("send"),
        };
        set_optional_attr(element, "enterkeyhint", hint)
    }
}
