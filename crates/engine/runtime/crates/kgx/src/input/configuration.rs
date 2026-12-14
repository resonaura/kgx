// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63264.

use crate::SharedString;

/// Semantic kind of focused text input control.
///
/// Browser backends switch between `<textarea>` (`Multiline`, the default so
/// existing multi-line editors keep newline fidelity) and `<input type="...">`
/// so password managers, autofill, and virtual keyboards recognize the field.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TextInputType {
    /// Multi-line text editor (`<textarea>`).
    #[default]
    Multiline,
    /// Single-line plain text (`<input type="text">`).
    Text,
    /// Masked secret input (`<input type="password">`).
    Password,
    /// Email address (`<input type="email">`).
    Email,
    /// URL (`<input type="url">`).
    Url,
    /// Telephone number (`<input type="tel">`).
    Tel,
    /// Search query (`<input type="search">`).
    Search,
    /// Numeric input (`<input type="number">`).
    Number,
    /// Date input (`<input type="date">`).
    Date,
    /// Time input (`<input type="time">`).
    Time,
    /// Local date & time (`<input type="datetime-local">`).
    DateTimeLocal,
}

/// Text-assistance and semantic field preferences for the focused input region.
///
/// Browser backends map these to the hidden IME element's attributes. Other
/// backends keep their existing text-assistance policies. The default disables
/// assistance and leaves the action key presentation to the platform.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TextInputConfiguration {
    /// Semantic field kind (single-line input type vs. multiline textarea).
    pub input_type: TextInputType,
    /// Optional HTML `autocomplete` token (e.g. `"current-password"`, `"email"`, `"one-time-code"`).
    pub autocomplete: Option<SharedString>,
    /// Optional HTML `inputmode` hint (e.g. `"numeric"`, `"decimal"`, `"email"`).
    pub input_mode: Option<SharedString>,
    /// Optional HTML `name` attribute for browser autofill heuristics.
    pub field_name: Option<SharedString>,
    /// Optional field placeholder forwarded to the mirror element.
    pub placeholder: Option<SharedString>,
    /// Optional accessible label forwarded to the mirror element.
    pub aria_label: Option<SharedString>,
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
