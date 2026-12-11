// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63264.

use super::ImeMirror;
use kgx::{Autocapitalize, TextInputAction, TextInputConfiguration};

impl ImeMirror {
    /// Updates assistance attributes without touching the text, selection or focus.
    /// The window calls this only for changed configurations; rewriting attributes
    /// on every frame can restart an active IME connection.
    pub(crate) fn apply_configuration(
        &self,
        configuration: &TextInputConfiguration,
    ) -> anyhow::Result<()> {
        let element: &web_sys::Element = self.element.as_ref();
        self.element.set_spellcheck(configuration.suggestions);
        let on_off = |enabled| if enabled { "on" } else { "off" };
        for (attribute, value) in [
            ("autocomplete", on_off(configuration.suggestions)),
            ("autocorrect", on_off(configuration.autocorrect)),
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
        let hint = match configuration.input_action {
            TextInputAction::Unspecified => None,
            TextInputAction::Enter => Some("enter"),
            TextInputAction::Done => Some("done"),
            TextInputAction::Go => Some("go"),
            TextInputAction::Next => Some("next"),
            TextInputAction::Previous => Some("previous"),
            TextInputAction::Search => Some("search"),
            TextInputAction::Send => Some("send"),
        };
        match hint {
            Some(hint) => element.set_attribute("enterkeyhint", hint),
            None => element.remove_attribute("enterkeyhint"),
        }
        .map_err(|error| anyhow::anyhow!("failed to set IME enterkeyhint: {error:?}"))
    }
}
