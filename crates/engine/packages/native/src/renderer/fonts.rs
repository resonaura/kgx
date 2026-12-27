/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Fonts an app registers at run time, and the families the text system can draw.

use super::KazumiGXView;
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
use super::WebKazumiGXRenderer;

impl KazumiGXView {
    /// Adds the fonts in `bytes` to the text system and repaints, so text that
    /// names one of them picks it up.
    pub(crate) fn register_font(
        &mut self,
        bytes: Vec<u8>,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> std::result::Result<(), String> {
        check_font(&bytes)?;
        window
            .text_system()
            .add_fonts(vec![std::borrow::Cow::Owned(bytes)])
            .map_err(|error| error.to_string())?;
        self.subtree_cache.borrow_mut().clear();
        window.invalidate_layout_cache();
        cx.notify();
        window.refresh();
        Ok(())
    }

    /// Lists every font family known to the platform text system (system + registered).
    pub(crate) fn list_fonts(&self, window: &kgx::Window) -> Vec<String> {
        window.text_system().all_font_names()
    }
}

/// Rejects fonts KGX's text system cannot load. It unwraps the family, full and
/// PostScript name records and aborts the whole process when one is missing.
/// Color emoji and single-script fonts (Arabic, CJK, etc.) without a Latin "m"
/// are accepted as long as they declare valid color tables or Unicode glyphs.
fn check_font(bytes: &[u8]) -> std::result::Result<(), String> {
    use ttf_parser::name_id::{FAMILY, FULL_NAME, POST_SCRIPT_NAME};

    let face = ttf_parser::Face::parse(bytes, 0)
        .map_err(|error| format!("not a TrueType or OpenType font: {error}"))?;
    for (id, what) in [
        (FAMILY, "family"),
        (FULL_NAME, "full"),
        (POST_SCRIPT_NAME, "PostScript"),
    ] {
        let named = face
            .names()
            .into_iter()
            .any(|name| name.name_id == id && name.to_string().is_some());
        if !named {
            return Err(format!("font has no {what} name"));
        }
    }
    let tables = face.tables();
    let is_color_font = tables.cbdt.is_some()
        || tables.sbix.is_some()
        || tables.colr.is_some()
        || tables.svg.is_some();
    if face.glyph_index('m').is_none() && !is_color_font && face.number_of_glyphs() <= 1 {
        return Err("font has no usable glyphs".to_string());
    }
    Ok(())
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
#[wasm_bindgen::prelude::wasm_bindgen(js_class = KazumiGXRenderer)]
impl WebKazumiGXRenderer {
    #[wasm_bindgen::prelude::wasm_bindgen(js_name = registerFont)]
    pub fn register_font(&self, data: &[u8]) -> Result<(), wasm_bindgen::JsValue> {
        let bytes = data.to_vec();
        super::update_web_window(move |view, window, cx| view.register_font(bytes, window, cx))?
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = listFonts)]
    pub fn list_fonts(&self) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let names = super::update_web_window(|view, window, _cx| view.list_fonts(window))?;
        Ok(super::web_string_array(names))
    }
}
