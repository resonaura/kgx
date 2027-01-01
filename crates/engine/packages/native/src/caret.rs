//! Caret styling and animation for native text editors.
//!
//! The caret is painted by the native input/textarea element from a
//! [`CaretStyle`]. Every visual knob is optional and overridable from JS via
//! [`CaretStyleOverride`], so themes and host apps can tune it without a native
//! rebuild. Invalid values are ignored with a warning, matching
//! [`crate::theme::ThemeOverride`].

use kgx::Hsla;
use serde::Deserialize;
use std::time::Duration;

/// Maximum OKLCH chroma used by the prismatic variant at `saturation = 1`.
const PRISMATIC_MAX_CHROMA: f32 = 0.30;

/// The least change of opacity that is worth a frame.
const OPACITY_STEP: f32 = 1.0 / 16.0;
const FRAME_MS: f64 = 1000.0 / 60.0;
/// Steady hold after typing/activity before `Pulse` begins breathing down from 1.0, preventing
/// visible caret flicker while typing continuously.
const TYPING_HOLD_MS: f64 = 450.0;
/// The colours of the prismatic caret turn slowly: half the frames show the same.
const PRISMATIC_FRAME_MS: u64 = 33;

/// How the caret is shaped and coloured.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaretVariant {
    /// A solid bar in the caret colour.
    Plain,
    /// A solid bar with a soft halo in the glow colour.
    Glow,
    /// An animated iridescent gradient bar with a soft halo.
    Prismatic,
}

/// How the caret's opacity changes over time.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaretAnimation {
    /// Smooth cosine breathing between `min_opacity` and full opacity.
    Pulse,
    /// Hard alternation between full opacity and hidden.
    Blink,
    /// No opacity animation.
    Steady,
}

/// What the size of the caret goes by.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaretFit {
    /// The size of the letters: bigger text has a taller and thicker caret.
    Text,
    /// The height of the line, with the same width everywhere.
    Line,
}

/// The letters `width`, `radius` and `glow_radius` are given for.
const FIT_FONT_SIZE: f32 = 14.0;
/// Of the letters, from the top of the tallest to the bottom of the lowest.
const FIT_HEIGHT: f32 = 1.25;

/// Resolved caret style. See [`CaretStyleOverride`] for the JS-facing shape.
#[derive(Debug, Clone, PartialEq)]
pub struct CaretStyle {
    pub variant: CaretVariant,
    pub fit: CaretFit,
    /// Overrides the theme's caret colour when present.
    pub color: Option<Hsla>,
    /// Glow colour for `glow`/`prismatic`; defaults to the caret colour.
    pub glow_color: Option<Hsla>,
    /// Halo spread in pixels.
    pub glow_radius: f32,
    /// Halo opacity multiplier (0 hides the halo).
    pub glow_intensity: f32,
    /// Caret bar width in pixels.
    pub width: f32,
    /// Corner radius in pixels; `None` rounds into a pill (`width / 2`).
    pub radius: Option<f32>,
    pub animation: CaretAnimation,
    /// Full pulse/blink period in milliseconds.
    pub period_ms: f32,
    /// Lowest opacity reached by the pulse animation.
    pub min_opacity: f32,
    /// Duration of one full prismatic hue rotation in milliseconds.
    pub cycle_ms: f32,
    /// Starting hue in degrees for the prismatic gradient.
    pub hue_start: f32,
    /// Hue difference between the top and bottom gradient stops.
    pub hue_span: f32,
    /// Saturation (0..1) mapped to OKLCH chroma for the prismatic gradient.
    pub saturation: f32,
    /// OKLCH lightness override; resolved per appearance when `None`.
    pub lightness: Option<f32>,
    /// Gradient angle in degrees; 180 is top-to-bottom.
    pub angle: f32,
}

impl Default for CaretStyle {
    fn default() -> Self {
        Self {
            variant: CaretVariant::Plain,
            fit: CaretFit::Text,
            color: None,
            glow_color: None,
            glow_radius: 6.0,
            glow_intensity: 0.55,
            width: 2.0,
            radius: None,
            animation: CaretAnimation::Pulse,
            period_ms: 1060.0,
            min_opacity: 0.0,
            cycle_ms: 2400.0,
            hue_start: 240.0,
            hue_span: -160.0,
            saturation: 0.85,
            lightness: None,
            angle: 180.0,
        }
    }
}

impl CaretStyle {
    /// Apply a JS-supplied override, ignoring invalid entries with a warning.
    pub fn apply_override(&mut self, o: &CaretStyleOverride) {
        if let Some(raw) = &o.variant {
            match normalize_key(raw).as_str() {
                "plain" | "solid" | "bar" => self.variant = CaretVariant::Plain,
                "glow" | "glowing" => self.variant = CaretVariant::Glow,
                "prismatic" | "prism" | "iridescent" | "rainbow" => {
                    self.variant = CaretVariant::Prismatic
                }
                _ => log::warn!("ignoring invalid caret style variant: {raw}"),
            }
        }
        if let Some(raw) = &o.fit {
            match normalize_key(raw).as_str() {
                "text" => self.fit = CaretFit::Text,
                "line" => self.fit = CaretFit::Line,
                _ => log::warn!("ignoring invalid caret style fit: {raw}"),
            }
        }
        override_color(&mut self.color, &o.color, "color");
        override_color(&mut self.glow_color, &o.glow_color, "glowColor");
        override_number(
            &mut self.glow_radius,
            o.glow_radius,
            0.0..=64.0,
            "glowRadius",
        );
        override_number(
            &mut self.glow_intensity,
            o.glow_intensity,
            0.0..=2.0,
            "glowIntensity",
        );
        override_number(&mut self.width, o.width, 0.5..=32.0, "width");
        if let Some(raw) = o.radius {
            if raw.is_finite() && (0.0..=64.0).contains(&raw) {
                self.radius = Some(raw);
            } else {
                log::warn!("ignoring invalid caret style radius: {raw}");
            }
        }
        if let Some(raw) = &o.animation {
            match normalize_key(raw).as_str() {
                "pulse" | "breathe" | "breathing" => self.animation = CaretAnimation::Pulse,
                "blink" | "hardblink" | "strobe" => self.animation = CaretAnimation::Blink,
                "steady" | "solid" | "static" | "none" => self.animation = CaretAnimation::Steady,
                _ => log::warn!("ignoring invalid caret style animation: {raw}"),
            }
        }
        override_number(
            &mut self.period_ms,
            o.period_ms,
            100.0..=60_000.0,
            "periodMs",
        );
        override_number(
            &mut self.min_opacity,
            o.min_opacity,
            0.0..=1.0,
            "minOpacity",
        );
        override_number(&mut self.cycle_ms, o.cycle_ms, 200.0..=60_000.0, "cycleMs");
        if let Some(raw) = o.hue_start {
            if raw.is_finite() {
                self.hue_start = raw.rem_euclid(360.0);
            } else {
                log::warn!("ignoring invalid caret style hueStart: {raw}");
            }
        }
        override_number(&mut self.hue_span, o.hue_span, -360.0..=360.0, "hueSpan");
        override_number(&mut self.saturation, o.saturation, 0.0..=1.0, "saturation");
        if let Some(raw) = o.lightness {
            if raw.is_finite() && (0.0..=1.0).contains(&raw) {
                self.lightness = Some(raw);
            } else {
                log::warn!("ignoring invalid caret style lightness: {raw}");
            }
        }
        if let Some(raw) = o.angle {
            if raw.is_finite() {
                self.angle = raw.rem_euclid(360.0);
            } else {
                log::warn!("ignoring invalid caret style angle: {raw}");
            }
        }
    }

    /// Caret colour for plain/glow; falls back to the theme's caret colour.
    pub fn resolved_color(&self, theme_caret: Hsla) -> Hsla {
        self.color.unwrap_or(theme_caret)
    }

    /// Glow colour; falls back to the resolved caret colour.
    pub fn resolved_glow_color(&self, theme_caret: Hsla) -> Hsla {
        self.glow_color
            .unwrap_or_else(|| self.resolved_color(theme_caret))
    }

    /// The style for letters of a size, the space above the caret in its line, and its height.
    pub fn fitted(&self, font_size: f32, line_height: f32) -> (Self, f32, f32) {
        let mut style = self.clone();
        if self.fit == CaretFit::Line {
            return (style, 0.0, line_height);
        }
        let scale = (font_size / FIT_FONT_SIZE).clamp(0.5, 16.0);
        style.width *= scale;
        style.glow_radius *= scale;
        style.radius = self.radius.map(|radius| radius * scale);
        let height = (font_size * FIT_HEIGHT).min(line_height);
        (style, (line_height - height) * 0.5, height)
    }

    /// Corner radius: the pill default is half the bar width.
    pub fn resolved_radius(&self) -> f32 {
        self.radius.unwrap_or(self.width * 0.5)
    }

    /// Prismatic lightness resolved against the active appearance.
    pub fn resolved_lightness(&self, light_appearance: bool) -> f32 {
        self.lightness
            .unwrap_or(if light_appearance { 0.48 } else { 0.78 })
    }

    /// Opacity at `elapsed_ms` since activity. Reduced motion and `Steady`
    /// stay at full opacity.
    pub fn opacity_at(&self, elapsed_ms: f64, reduced_motion: bool) -> f32 {
        if reduced_motion {
            return 1.0;
        }
        match self.animation {
            CaretAnimation::Steady => 1.0,
            CaretAnimation::Pulse => {
                if elapsed_ms < TYPING_HOLD_MS {
                    return 1.0;
                }
                let period = f64::from(self.period_ms.max(1.0));
                let phase = ((elapsed_ms - TYPING_HOLD_MS) / period).rem_euclid(1.0);
                let wave = 0.5 * (1.0 + (std::f64::consts::TAU * phase).cos());
                self.min_opacity + (1.0 - self.min_opacity) * wave as f32
            }
            CaretAnimation::Blink => {
                let half = f64::from(self.period_ms.max(1.0)) * 0.5;
                if ((elapsed_ms / half).floor() as i64).rem_euclid(2) == 0 {
                    1.0
                } else {
                    0.0
                }
            }
        }
    }

    /// How long the caret looks the same, or `None` when it never changes. A caret is a thin bar: a
    /// step of its opacity below [`OPACITY_STEP`] is seen by nobody, and costs a frame of the window.
    pub fn next_change(&self, elapsed_ms: f64, reduced_motion: bool) -> Option<Duration> {
        if !self.needs_continuous_frames(reduced_motion) {
            return None;
        }
        if self.variant == CaretVariant::Prismatic {
            return Some(Duration::from_millis(PRISMATIC_FRAME_MS));
        }
        let half = f64::from(self.period_ms.max(1.0)) * 0.5;
        let wait = if self.animation == CaretAnimation::Blink {
            half - elapsed_ms.rem_euclid(half)
        } else if elapsed_ms < TYPING_HOLD_MS {
            TYPING_HOLD_MS - elapsed_ms
        } else {
            let now = self.opacity_at(elapsed_ms, false);
            let mut wait = FRAME_MS;
            while wait < half
                && (self.opacity_at(elapsed_ms + wait, false) - now).abs() < OPACITY_STEP
            {
                wait += 1.0;
            }
            wait
        };
        Some(Duration::from_secs_f64(wait.max(FRAME_MS) / 1000.0))
    }

    /// Whether the caret changes by itself while focused.
    pub fn needs_continuous_frames(&self, reduced_motion: bool) -> bool {
        !reduced_motion
            && (self.variant == CaretVariant::Prismatic || self.animation != CaretAnimation::Steady)
    }

    /// Top and bottom gradient colours for the prismatic caret at `elapsed_ms`.
    pub fn prismatic_colors(&self, light_appearance: bool, elapsed_ms: f64) -> (Hsla, Hsla) {
        let cycle = f64::from(self.cycle_ms.max(1.0));
        let progress = (elapsed_ms / cycle).rem_euclid(1.0) as f32;
        let hue = self.hue_start + (progress * std::f32::consts::TAU).sin() * 12.0;
        let chroma = self.saturation.clamp(0.0, 1.0) * PRISMATIC_MAX_CHROMA;
        let lightness = self.resolved_lightness(light_appearance);
        let top = prismatic_oklch(lightness, chroma, hue);
        let bottom = prismatic_oklch(
            (lightness * 0.9).clamp(0.05, 1.0),
            chroma,
            hue + self.hue_span,
        );
        (top, bottom)
    }

    /// Mid-gradient hue used for the prismatic halo.
    pub fn prismatic_glow_color(&self, light_appearance: bool, elapsed_ms: f64) -> Hsla {
        let cycle = f64::from(self.cycle_ms.max(1.0));
        let progress = (elapsed_ms / cycle).rem_euclid(1.0) as f32;
        let hue = self.hue_start + (progress * std::f32::consts::TAU).sin() * 12.0 + self.hue_span * 0.5;
        let chroma = self.saturation.clamp(0.0, 1.0) * PRISMATIC_MAX_CHROMA;
        prismatic_oklch(self.resolved_lightness(light_appearance), chroma, hue)
    }
}

fn prismatic_oklch(lightness: f32, chroma: f32, hue: f32) -> Hsla {
    crate::theme::oklch(lightness.clamp(0.0, 1.0), chroma.max(0.0), hue)
}

fn normalize_key(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn override_color(slot: &mut Option<Hsla>, value: &Option<String>, name: &str) {
    let Some(raw) = value.as_deref() else {
        return;
    };
    match crate::color::parse_color_rgba(raw) {
        Some(color) => *slot = Some(color.into()),
        None => log::warn!("ignoring invalid caret style {name}: {raw}"),
    }
}

fn override_number(
    slot: &mut f32,
    value: Option<f32>,
    range: std::ops::RangeInclusive<f32>,
    name: &str,
) {
    let Some(raw) = value else {
        return;
    };
    if raw.is_finite() && range.contains(&raw) {
        *slot = raw;
    } else {
        log::warn!("ignoring invalid caret style {name}: {raw}");
    }
}

/// A `caretStyle` object from JS. Every field is optional.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CaretStyleOverride {
    /// `"plain" | "glow" | "prismatic"`.
    pub variant: Option<String>,
    /// `"text" | "line"`.
    pub fit: Option<String>,
    pub color: Option<String>,
    pub glow_color: Option<String>,
    pub glow_radius: Option<f32>,
    pub glow_intensity: Option<f32>,
    pub width: Option<f32>,
    pub radius: Option<f32>,
    /// `"pulse" | "blink" | "steady"`.
    pub animation: Option<String>,
    pub period_ms: Option<f32>,
    pub min_opacity: Option<f32>,
    pub cycle_ms: Option<f32>,
    pub hue_start: Option<f32>,
    pub hue_span: Option<f32>,
    pub saturation: Option<f32>,
    pub lightness: Option<f32>,
    pub angle: Option<f32>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_caret_goes_by_the_letters_or_by_the_line() {
        let style = CaretStyle::default();
        let (same, rise, height) = style.fitted(14.0, 20.0);
        assert_eq!((same.width, rise, height), (2.0, 1.25, 17.5));
        let (big, _, height) = style.fitted(28.0, 40.0);
        assert_eq!((big.width, big.glow_radius, height), (4.0, 12.0, 35.0));
        // It never leaves its line.
        assert_eq!(style.fitted(28.0, 30.0).2, 30.0);

        let mut line = CaretStyle::default();
        line.apply_override(&CaretStyleOverride {
            fit: Some("line".into()),
            ..CaretStyleOverride::default()
        });
        assert_eq!(line.fitted(28.0, 40.0), (line.clone(), 0.0, 40.0));
    }

    #[test]
    fn defaults_match_the_documented_caret() {
        let style = CaretStyle::default();
        assert_eq!(style.variant, CaretVariant::Plain);
        assert_eq!(style.opacity_at(200.0, false), 1.0);
        assert_eq!(style.opacity_at(TYPING_HOLD_MS + 530.0, false), 0.0);
        assert_eq!(style.animation, CaretAnimation::Pulse);
        assert_eq!(style.width, 2.0);
        assert_eq!(style.resolved_radius(), 1.0);
        assert_eq!(style.glow_intensity, 0.55);
        assert_eq!(style.min_opacity, 0.0);
        assert!(style.needs_continuous_frames(false));
        assert!(!style.needs_continuous_frames(true));
    }

    #[test]
    fn override_parses_aliases_and_ignores_invalid_values() {
        let mut style = CaretStyle::default();
        let o: CaretStyleOverride = serde_json::from_str(
            r##"{
              "variant": "Iridescent",
              "color": "#22c55e",
              "glowColor": "not-a-color",
              "glowRadius": 999,
              "glowIntensity": 0.8,
              "width": 3,
              "radius": 1.5,
              "animation": "hard-blink",
              "periodMs": 800,
              "minOpacity": 2,
              "cycleMs": 3000,
              "hueStart": -30,
              "hueSpan": 120,
              "saturation": 0.6,
              "lightness": 0.7,
              "angle": 190
            }"##,
        )
        .unwrap();
        style.apply_override(&o);
        assert_eq!(style.variant, CaretVariant::Prismatic);
        assert_eq!(style.color, Some(kgx::rgba(0x22c55eff).into()));
        assert_eq!(style.glow_color, None);
        assert_eq!(style.glow_radius, 6.0);
        assert_eq!(style.glow_intensity, 0.8);
        assert_eq!(style.width, 3.0);
        assert_eq!(style.radius, Some(1.5));
        assert_eq!(style.animation, CaretAnimation::Blink);
        assert_eq!(style.period_ms, 800.0);
        assert_eq!(style.min_opacity, 0.0);
        assert_eq!(style.cycle_ms, 3000.0);
        assert_eq!(style.hue_start, 330.0);
        assert_eq!(style.hue_span, 120.0);
        assert_eq!(style.saturation, 0.6);
        assert_eq!(style.lightness, Some(0.7));
        assert_eq!(style.angle, 190.0);
    }

    #[test]
    fn opacity_animations_respect_period_and_reduced_motion() {
        let mut style = CaretStyle::default();
        style.period_ms = 1000.0;
        style.min_opacity = 0.2;
        assert!((style.opacity_at(0.0, false) - 1.0).abs() < 1e-5);
        assert!((style.opacity_at(TYPING_HOLD_MS - 1.0, false) - 1.0).abs() < 1e-5);
        assert!((style.opacity_at(TYPING_HOLD_MS + 500.0, false) - 0.2).abs() < 1e-5);
        assert!((style.opacity_at(TYPING_HOLD_MS + 250.0, false) - 0.6).abs() < 1e-5);
        assert!((style.opacity_at(TYPING_HOLD_MS + 1000.0, false) - 1.0).abs() < 1e-5);

        style.animation = CaretAnimation::Blink;
        assert_eq!(style.opacity_at(0.0, false), 1.0);
        assert_eq!(style.opacity_at(499.0, false), 1.0);
        assert_eq!(style.opacity_at(500.0, false), 0.0);
        assert_eq!(style.opacity_at(999.0, false), 0.0);
        assert_eq!(style.opacity_at(1000.0, false), 1.0);

        style.animation = CaretAnimation::Steady;
        assert_eq!(style.opacity_at(250.0, false), 1.0);

        style.animation = CaretAnimation::Pulse;
        assert_eq!(style.opacity_at(TYPING_HOLD_MS + 500.0, true), 1.0);
    }

    #[test]
    fn a_caret_asks_for_a_frame_only_when_it_changes() {
        let mut style = CaretStyle::default();
        assert_eq!(
            style.next_change(100.0, false).unwrap().as_millis(),
            (TYPING_HOLD_MS - 100.0) as u128
        );
        let (mut at, mut frames, mut last) =
            (TYPING_HOLD_MS, 0, style.opacity_at(TYPING_HOLD_MS, false));
        while at < TYPING_HOLD_MS + f64::from(style.period_ms) {
            at += style.next_change(at, false).unwrap().as_secs_f64() * 1000.0;
            let opacity = style.opacity_at(at, false);
            assert!((opacity - last).abs() < 0.13, "a jump at {at}: {last} to {opacity}");
            last = opacity;
            frames += 1;
        }
        assert!((20..=34).contains(&frames), "{frames} frames in a pulse");

        style.animation = CaretAnimation::Blink;
        style.period_ms = 1000.0;
        assert_eq!(style.next_change(400.0, false).unwrap().as_millis(), 100);
        assert_eq!(style.next_change(400.0, true), None);
        style.animation = CaretAnimation::Steady;
        assert_eq!(style.next_change(400.0, false), None);
    }

    #[test]
    fn prismatic_colors_cycle_over_the_cycle_and_track_appearance() {
        let style = CaretStyle::default();
        let (top0, bottom0) = style.prismatic_colors(false, 0.0);
        let (top_full, bottom_full) = style.prismatic_colors(false, 2400.0);
        let (top_quarter, bottom_quarter) = style.prismatic_colors(false, 600.0);
        assert_eq!(top0, top_full);
        assert_eq!(bottom0, bottom_full);
        assert_ne!(top0, top_quarter);
        assert_ne!(bottom0, bottom_quarter);
        assert_ne!(top0, bottom0);
        let (light_top, _) = style.prismatic_colors(true, 0.0);
        assert_ne!(top0, light_top);
        assert!(style.resolved_lightness(true) < style.resolved_lightness(false));
    }

    #[test]
    fn prismatic_steady_still_needs_frames_but_reduced_motion_does_not() {
        let mut style = CaretStyle::default();
        style.variant = CaretVariant::Prismatic;
        style.animation = CaretAnimation::Steady;
        assert!(style.needs_continuous_frames(false));
        assert!(!style.needs_continuous_frames(true));

        style.variant = CaretVariant::Plain;
        assert!(!style.needs_continuous_frames(false));
        style.animation = CaretAnimation::Pulse;
        assert!(style.needs_continuous_frames(false));
    }

    #[test]
    fn resolved_colors_fall_back_to_theme_caret() {
        let mut style = CaretStyle::default();
        let theme_caret: Hsla = kgx::rgba(0x22c55eff).into();
        assert_eq!(style.resolved_color(theme_caret), theme_caret);
        assert_eq!(style.resolved_glow_color(theme_caret), theme_caret);
        let glow: Hsla = kgx::rgba(0x0000ffff).into();
        style.glow_color = Some(glow);
        assert_eq!(style.resolved_glow_color(theme_caret), glow);
        let color: Hsla = kgx::rgba(0xff0000ff).into();
        style.color = Some(color);
        assert_eq!(style.resolved_color(theme_caret), color);
        assert_eq!(style.resolved_glow_color(theme_caret), glow);
    }
}
