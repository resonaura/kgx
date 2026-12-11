// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63264.

/// Text-assistance preferences for the focused input region.
///
/// Browser backends map these to the hidden IME element's attributes. Other
/// backends keep their existing text-assistance policies. The default disables
/// assistance and leaves the action key presentation to the platform.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TextInputConfiguration {
    /// Whether the platform may automatically correct entered text.
    pub autocorrect: bool,
    /// How software keyboards automatically capitalize entered text.
    pub autocapitalize: Autocapitalize,
    /// Whether software keyboards may offer word suggestions and spellcheck.
    pub suggestions: bool,
    /// The presentation of the software keyboard's confirm key.
    pub input_action: TextInputAction,
}

/// Automatic capitalization requested from software keyboards.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Autocapitalize {
    /// No automatic capitalization.
    #[default]
    None,
    /// Capitalize the first letter of each word.
    Words,
    /// Capitalize the first letter of each sentence.
    Sentences,
    /// Capitalize every letter.
    Characters,
}

/// Presentation requested for a software keyboard's confirm key.
///
/// This is a hint; the key continues to produce ordinary input events.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TextInputAction {
    /// Let the platform choose its default presentation.
    #[default]
    Unspecified,
    /// Insert a line break.
    Enter,
    /// Commit the field's value.
    Done,
    /// Navigate to the typed target.
    Go,
    /// Move to the next field.
    Next,
    /// Move to the previous field.
    Previous,
    /// Execute a search.
    Search,
    /// Send a message.
    Send,
}
