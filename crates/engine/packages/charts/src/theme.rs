/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::ChartError;

pub const THEME_DATA_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ThemeColor {
    pub rgba: [f64; 4],
    pub hex: String,
    pub css: String,
}

impl ThemeColor {
    pub fn rgba_u8(r: u8, g: u8, b: u8, a: f64) -> Self {
        let alpha = a.clamp(0.0, 1.0);
        let opaque = alpha >= 0.999;
        let hex = if opaque {
            format!("#{r:02x}{g:02x}{b:02x}")
        } else {
            let ab = (alpha * 255.0).round().clamp(0.0, 255.0) as u8;
            format!("#{r:02x}{g:02x}{b:02x}{ab:02x}")
        };
        let css = if opaque {
            format!("rgb({r}, {g}, {b})")
        } else {
            format!("rgba({r}, {g}, {b}, {:.3})", alpha)
        };
        Self {
            rgba: [f64::from(r), f64::from(g), f64::from(b), if opaque { 1.0 } else { alpha }],
            hex,
            css,
        }
    }

    pub fn from_css_or_hex(input: &str) -> Option<Self> {
        let s = input.trim();
        if let Some(hex) = s.strip_prefix('#') {
            return match hex.len() {
                3 => {
                    let r = u8::from_str_radix(&hex[0..1], 16).ok()? * 17;
                    let g = u8::from_str_radix(&hex[1..2], 16).ok()? * 17;
                    let b = u8::from_str_radix(&hex[2..3], 16).ok()? * 17;
                    Some(Self::rgba_u8(r, g, b, 1.0))
                }
                6 => {
                    let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                    let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                    let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                    Some(Self::rgba_u8(r, g, b, 1.0))
                }
                8 => {
                    let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                    let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                    let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                    let a = f64::from(u8::from_str_radix(&hex[6..8], 16).ok()?) / 255.0;
                    Some(Self::rgba_u8(r, g, b, a))
                }
                _ => None,
            };
        }
        if let Some(inner) = s
            .strip_prefix("rgba(")
            .or_else(|| s.strip_prefix("rgb("))
            .and_then(|rest| rest.strip_suffix(')'))
        {
            let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
            if parts.len() == 3 || parts.len() == 4 {
                let r = parts[0].parse::<f64>().ok()?.round().clamp(0.0, 255.0) as u8;
                let g = parts[1].parse::<f64>().ok()?.round().clamp(0.0, 255.0) as u8;
                let b = parts[2].parse::<f64>().ok()?.round().clamp(0.0, 255.0) as u8;
                let a = if parts.len() == 4 {
                    parts[3].parse::<f64>().ok()?.clamp(0.0, 1.0)
                } else {
                    1.0
                };
                return Some(Self::rgba_u8(r, g, b, a));
            }
        }
        None
    }

    pub fn with_alpha(&self, alpha: f64) -> Self {
        Self::rgba_u8(self.r_u8(), self.g_u8(), self.b_u8(), alpha)
    }

    pub fn mix(&self, other: &Self, ratio: f64) -> Self {
        let t = ratio.clamp(0.0, 1.0);
        let r = (self.rgba[0] + (other.rgba[0] - self.rgba[0]) * t).round().clamp(0.0, 255.0) as u8;
        let g = (self.rgba[1] + (other.rgba[1] - self.rgba[1]) * t).round().clamp(0.0, 255.0) as u8;
        let b = (self.rgba[2] + (other.rgba[2] - self.rgba[2]) * t).round().clamp(0.0, 255.0) as u8;
        let a = self.rgba[3] + (other.rgba[3] - self.rgba[3]) * t;
        Self::rgba_u8(r, g, b, a)
    }

    pub fn r_u8(&self) -> u8 {
        self.rgba[0].round().clamp(0.0, 255.0) as u8
    }

    pub fn g_u8(&self) -> u8 {
        self.rgba[1].round().clamp(0.0, 255.0) as u8
    }

    pub fn b_u8(&self) -> u8 {
        self.rgba[2].round().clamp(0.0, 255.0) as u8
    }

    pub fn alpha(&self) -> f64 {
        self.rgba[3].clamp(0.0, 1.0)
    }

    pub fn luminance(&self) -> f64 {
        (0.2126 * self.rgba[0] + 0.7152 * self.rgba[1] + 0.0722 * self.rgba[2]) / 255.0
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeFonts {
    pub sans: String,
    pub mono: String,
    pub display: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeRadii {
    pub control: f64,
    pub field: f64,
    pub inset: f64,
    pub card: f64,
    pub panel: f64,
    pub pill: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeBlur {
    pub sm: f64,
    pub md: f64,
    pub lg: f64,
    pub glass: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeDensity {
    pub scale: f64,
    #[serde(default)]
    pub min_hit_target: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeData {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub family: String,
    #[serde(default)]
    pub variant: Option<String>,
    pub appearance: String,
    pub palette_id: String,
    #[serde(default)]
    pub material_policy: Option<String>,
    #[serde(default)]
    pub overlay_policy: Option<String>,
    #[serde(default)]
    pub density_id: Option<String>,
    pub density: ThemeDensity,
    pub colors: BTreeMap<String, ThemeColor>,
    pub chart_series: Vec<ThemeColor>,
    pub font_families: ThemeFonts,
    pub radii: ThemeRadii,
    pub blur: ThemeBlur,
    #[serde(default)]
    pub overlay: Option<serde_json::Value>,
    #[serde(default)]
    pub materials: BTreeMap<String, serde_json::Value>,
    #[serde(default)]
    pub tokens: BTreeMap<String, serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct ThemeFamilyFile {
    entries: Vec<ThemeEntry>,
}

#[derive(Debug, Deserialize)]
struct ThemeEntry {
    slug: String,
    aliases: Vec<String>,
    data: ThemeData,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeSummary {
    pub slug: String,
    pub id: String,
    pub name: String,
    pub family: String,
    pub appearance: String,
    pub palette_id: String,
    pub aliases: Vec<String>,
}

struct ThemeCatalog {
    entries: Vec<(String, Vec<String>, ThemeData)>,
    lookup: BTreeMap<String, usize>,
}

const EMBEDDED_FAMILIES: &[&str] = &[
    include_str!("../themes/mizu.json"),
    include_str!("../themes/base.json"),
    include_str!("../themes/aero.json"),
    include_str!("../themes/classic.json"),
    include_str!("../themes/luna.json"),
    include_str!("../themes/metro.json"),
    include_str!("../themes/heroui.json"),
    include_str!("../themes/shadcn.json"),
];

fn catalog() -> &'static ThemeCatalog {
    static CATALOG: OnceLock<ThemeCatalog> = OnceLock::new();
    CATALOG.get_or_init(|| {
        let mut entries = Vec::new();
        let mut lookup = BTreeMap::new();
        for raw in EMBEDDED_FAMILIES {
            let file: ThemeFamilyFile =
                serde_json::from_str(raw).expect("embedded KGX theme snapshot must be valid JSON");
            for entry in file.entries {
                let idx = entries.len();
                lookup.insert(entry.slug.to_ascii_lowercase(), idx);
                for alias in &entry.aliases {
                    lookup.insert(alias.to_ascii_lowercase(), idx);
                }
                entries.push((entry.slug, entry.aliases, entry.data));
            }
        }
        ThemeCatalog { entries, lookup }
    })
}

impl ThemeData {
    /// Returns the default KGX theme (`mizu` dark).
    pub fn mizu_dark() -> &'static Self {
        Self::builtin("mizu", Some("dark")).expect("mizu-dark must exist in catalog")
    }

    /// Returns Mizu light.
    pub fn mizu_light() -> &'static Self {
        Self::builtin("mizu", Some("light")).expect("mizu-light must exist in catalog")
    }

    /// Looks up a built-in theme by slug/alias and optional appearance (`"dark"` or `"light"`).
    pub fn builtin(name: &str, appearance: Option<&str>) -> Result<&'static Self, ChartError> {
        let cat = catalog();
        let norm = name.trim().to_ascii_lowercase();
        let norm = if norm.is_empty() { "mizu".to_string() } else { norm };
        if let Some(app) = appearance {
            let app_norm = app.trim().to_ascii_lowercase();
            let candidates = [
                format!("{norm}:{app_norm}"),
                format!("{norm}-{app_norm}"),
                norm.clone(),
            ];
            for key in candidates {
                if let Some(&idx) = cat.lookup.get(&key) {
                    let theme = &cat.entries[idx].2;
                    if theme.appearance == app_norm {
                        return Ok(theme);
                    }
                }
            }
        }
        if let Some(&idx) = cat.lookup.get(&norm) {
            return Ok(&cat.entries[idx].2);
        }
        Err(ChartError::UnknownTheme(format!(
            "unknown theme '{name}' (appearance: {:?})",
            appearance
        )))
    }

    /// Parses an exported schema-v1 KGX theme JSON payload.
    pub fn from_json(json: &str) -> Result<Self, ChartError> {
        let parsed: Self = serde_json::from_str(json)
            .map_err(|e| ChartError::InvalidInput(format!("invalid theme JSON: {e}")))?;
        if parsed.schema_version != THEME_DATA_SCHEMA_VERSION {
            return Err(ChartError::InvalidInput(format!(
                "unsupported theme schemaVersion {} (expected {THEME_DATA_SCHEMA_VERSION})",
                parsed.schema_version
            )));
        }
        Ok(parsed)
    }

    pub fn to_json(&self) -> Result<String, ChartError> {
        serde_json::to_string(self)
            .map_err(|e| ChartError::Render(format!("failed to serialize theme: {e}")))
    }

    pub fn list_builtins() -> Vec<ThemeSummary> {
        catalog()
            .entries
            .iter()
            .map(|(slug, aliases, data)| ThemeSummary {
                slug: slug.clone(),
                id: data.id.clone(),
                name: data.name.clone(),
                family: data.family.clone(),
                appearance: data.appearance.clone(),
                palette_id: data.palette_id.clone(),
                aliases: aliases.clone(),
            })
            .collect()
    }

    pub fn is_dark(&self) -> bool {
        self.appearance == "dark"
    }

    pub fn color(&self, token: &str) -> Option<&ThemeColor> {
        self.colors.get(token)
    }

    pub fn color_or(&self, token: &str, fallback: ThemeColor) -> ThemeColor {
        self.colors.get(token).cloned().unwrap_or(fallback)
    }

    pub fn series_color(&self, index: usize) -> ThemeColor {
        if !self.chart_series.is_empty() {
            return self.chart_series[index % self.chart_series.len()].clone();
        }
        let key = format!("chart{}", (index % 8) + 1);
        self.color_or(&key, ThemeColor::rgba_u8(74, 158, 255, 1.0))
    }

    pub fn resolve_color(&self, input: &str, fallback: ThemeColor) -> ThemeColor {
        if let Some(tok) = self.colors.get(input) {
            return tok.clone();
        }
        ThemeColor::from_css_or_hex(input).unwrap_or(fallback)
    }
}
