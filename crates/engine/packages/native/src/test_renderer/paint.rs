// SPDX-License-Identifier: Apache-2.0.
//! Paint queries always identify the GPU test window that owns their frame.
use super::TestKazumiGXRenderer;
use crate::renderer::to_element_id;
use napi::bindgen_prelude::*;
use napi_derive::napi;

#[napi]
impl TestKazumiGXRenderer {
    /// Every string painted in the last frame, in paint order.
    ///
    /// `getAllText()` only sees `<text>` nodes in the retained tree. Native
    /// elements such as `<code>` and `<diff>` draw their text inside kgx, so
    /// this is the only way to assert on what they actually rendered.
    #[napi]
    pub fn get_painted_text(&self) -> Result<Vec<String>> {
        self.flush()?;
        self.with_state(|cx, handle, _| {
            cx.update_window(handle, |_, window, _| crate::text::painted_text(window))
                .map_err(|error| Error::from_reason(error.to_string()))
        })
    }

    /// Every highlight wash painted in the last frame, in paint order.
    ///
    /// A quad is invisible to `getPaintedText()`, so this is the only way to
    /// assert on `highlight` without a screenshot. Each entry carries its rects,
    /// so a soft-wrapped match is provably two boxes.
    #[napi]
    pub fn get_painted_highlights(&self) -> Result<Vec<crate::element_tree::HighlightMatch>> {
        self.flush()?;
        self.with_state(|cx, handle, _| {
            cx.update_window(handle, |_, window, _| {
                crate::text::painted_highlights(window)
                    .into_iter()
                    .map(Into::into)
                    .collect()
            })
            .map_err(|error| Error::from_reason(error.to_string()))
        })
    }

    /// Tree JSON with last-paint bounds. Used by the automation locators.
    #[napi]
    pub fn get_automation_tree(&self) -> Result<String> {
        self.flush()?;
        let tree = self.tree.lock().unwrap();
        let bounds = self.with_state(|cx, handle, _| {
            cx.update_window(handle, |_, window, _| crate::automation::all_bounds(window))
                .map_err(|error| Error::from_reason(error.to_string()))
        })?;
        let json = tree.to_automation_json(&bounds);
        serde_json::to_string(&json)
            .map_err(|e| Error::from_reason(format!("JSON serialization failed: {}", e)))
    }

    /// Last painted bounds for an element, or null if it was not painted.
    #[napi]
    pub fn get_element_bounds(&self, id: f64) -> Result<Option<crate::renderer::ElementBounds>> {
        let id = to_element_id(id)?;
        self.flush()?;
        self.with_state(|cx, handle, _| {
            cx.update_window(handle, |_, window, _| {
                crate::automation::get_bounds(window, id)
                    .map(crate::renderer::ElementBounds::from_painted)
            })
            .map_err(|error| Error::from_reason(error.to_string()))
        })
    }

    /// Where the last frame laid an element out: its painted bounds, or, for an element of a
    /// scroll container that was left out of the frame as too far from what is in view, the
    /// place it would be painted at. Null when it is hidden or not laid out yet.
    #[napi]
    pub fn get_layout_bounds(&self, id: f64) -> Result<Option<crate::renderer::ElementBounds>> {
        let id = to_element_id(id)?;
        self.flush()?;
        self.with_state(|cx, handle, view| {
            let view = view.clone();
            cx.update_window(handle, |_, window, app| {
                view.update(app, |view, _| view.layout_bounds(id, window))
                    .map(crate::renderer::ElementBounds::from_painted)
            })
            .map_err(|error| Error::from_reason(error.to_string()))
        })
    }

    /// Bounds from the frame the view last published, without painting a new
    /// one. This is what `KazumiGXRenderer.getElementBounds` returns on Windows
    /// and Linux.
    #[napi]
    pub fn get_published_element_bounds(
        &self,
        id: f64,
    ) -> Result<Option<crate::renderer::ElementBounds>> {
        let id = to_element_id(id)?;
        Ok(self
            .painted_frame
            .bounds(id)
            .map(crate::renderer::ElementBounds::from_painted))
    }

    /// Ids under the window point, topmost first. See the live renderer.
    #[napi]
    pub fn get_elements_at(&self, x: f64, y: f64) -> Result<Vec<f64>> {
        self.flush()?;
        let tree = self.tree.lock().unwrap();
        self.with_state(|cx, handle, _| {
            cx.update_window(handle, |_, window, _| {
                tree.elements_at(x, y, &|id| crate::automation::get_bounds(window, id))
                    .into_iter()
                    .map(|id| id as f64)
                    .collect()
            })
            .map_err(|error| Error::from_reason(error.to_string()))
        })
    }
}
