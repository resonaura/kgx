// SPDX-License-Identifier: Apache-2.0.
//! Screenshot capture must exercise the same incremental frame path as normal drawing.
use super::KazumiGXView;

pub(super) fn save(window: &mut kgx::Window, cx: &mut kgx::App, path: &str) -> Result<(), String> {
    let root = window
        .root::<KazumiGXView>()
        .flatten()
        .ok_or_else(|| "The screenshot window has no KazumiGX view".to_string())?;
    cx.notify(root.entity_id());
    if window.drawn_frames() == 0 || !kgx::incremental_rendering_enabled() {
        window.refresh();
    }
    window.draw(cx).clear(cx);
    window
        .render_to_image()
        .map_err(|error| format!("Screenshot capture failed: {error}"))?
        .save(path)
        .map_err(|error| format!("Failed to save screenshot: {error}"))
}
