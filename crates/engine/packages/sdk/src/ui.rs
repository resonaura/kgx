/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use kgx_charts::{Chart, RasterImage, ThemeData};
use serde_json::{json, Value};

use crate::SdkError;

#[derive(Debug, Clone)]
pub struct WindowConfig {
    pub title: String,
    pub width: f64,
    pub height: f64,
    pub headless: bool,
    pub theme: ThemeData,
}

impl Default for WindowConfig {
    fn default() -> Self {
        Self {
            title: "KazumiGX".to_string(),
            width: 900.0,
            height: 600.0,
            headless: false,
            theme: ThemeData::mizu_dark().clone(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct UiNode {
    element_type: String,
    style: serde_json::Map<String, Value>,
    text: Option<String>,
    children: Vec<UiNode>,
    chart: Option<(Chart, f32)>,
}

impl UiNode {
    pub fn element(element_type: impl Into<String>) -> Self {
        Self {
            element_type: element_type.into(),
            style: serde_json::Map::new(),
            text: None,
            children: Vec::new(),
            chart: None,
        }
    }

    pub fn style(mut self, key: impl Into<String>, value: impl Into<Value>) -> Self {
        self.style.insert(key.into(), value.into());
        self
    }

    pub fn child(mut self, node: UiNode) -> Self {
        self.children.push(node);
        self
    }

    pub fn children(mut self, nodes: impl IntoIterator<Item = UiNode>) -> Self {
        self.children.extend(nodes);
        self
    }
}

pub fn vstack(gap: f64, children: Vec<UiNode>) -> UiNode {
    UiNode::element("div")
        .style("display", "flex")
        .style("flexDirection", "column")
        .style("gap", gap)
        .children(children)
}

pub fn hstack(gap: f64, children: Vec<UiNode>) -> UiNode {
    UiNode::element("div")
        .style("display", "flex")
        .style("flexDirection", "row")
        .style("alignItems", "center")
        .style("gap", gap)
        .children(children)
}

pub fn card(theme: &ThemeData, children: Vec<UiNode>) -> UiNode {
    let bg = theme.colors.get("card").map(|c| c.css.as_str()).unwrap_or("rgb(20, 20, 22)");
    let border = theme
        .colors
        .get("borderSubtle")
        .map(|c| c.css.as_str())
        .unwrap_or("rgba(255, 255, 255, 0.1)");
    UiNode::element("div")
        .style("display", "flex")
        .style("flexDirection", "column")
        .style("padding", 16.0)
        .style("gap", 10.0)
        .style("backgroundColor", bg)
        .style("borderColor", border)
        .style("borderWidth", 1.0)
        .style("borderRadius", theme.radii.card.min(24.0))
        .style("cornerSmoothing", 1.0)
        .children(children)
}

pub fn heading(content: impl Into<String>, theme: &ThemeData) -> UiNode {
    let fg = theme
        .colors
        .get("textPrimary")
        .map(|c| c.css.as_str())
        .unwrap_or("rgb(245, 245, 247)");
    let mut node = UiNode::element("text")
        .style("fontSize", 20.0)
        .style("fontWeight", 600)
        .style("color", fg);
    node.text = Some(content.into());
    node
}

pub fn text(content: impl Into<String>, theme: &ThemeData) -> UiNode {
    let fg = theme
        .colors
        .get("textSecondary")
        .map(|c| c.css.as_str())
        .unwrap_or("rgb(199, 199, 204)");
    let mut node = UiNode::element("text")
        .style("fontSize", 13.5)
        .style("color", fg);
    node.text = Some(content.into());
    node
}

pub fn chart_view(chart: Chart, scale: f32) -> UiNode {
    let w = chart.spec.width;
    let h = chart.spec.height;
    let mut node = UiNode::element("img").style("width", w).style("height", h);
    node.chart = Some((chart, scale));
    node
}

pub struct Window {
    theme: ThemeData,
    #[cfg(feature = "native-window")]
    renderer: kgx_native::EmbeddedKazumiGXRenderer,
    next_id: u64,
}

impl Window {
    pub fn open(config: WindowConfig) -> Result<Self, SdkError> {
        #[cfg(not(feature = "native-window"))]
        {
            let _ = config;
            Err(SdkError::Window("native-window feature is disabled".to_string()))
        }
        #[cfg(feature = "native-window")]
        {
            let renderer = if config.headless {
                kgx_native::EmbeddedKazumiGXRenderer::new_headless(None)
            } else {
                kgx_native::EmbeddedKazumiGXRenderer::new(None)
            };
            renderer
                .init(Some(kgx_native::WindowOptions {
                    title: Some(config.title),
                    width: Some(config.width),
                    height: Some(config.height),
                    ..Default::default()
                }))
                .map_err(SdkError::Window)?;
            Ok(Self {
                theme: config.theme,
                renderer,
                next_id: 1,
            })
        }
    }

    pub fn mount(&mut self, root: &UiNode) -> Result<Vec<u64>, SdkError> {
        let bg = self
            .theme
            .colors
            .get("background")
            .map(|c| c.css.as_str())
            .unwrap_or("rgb(0, 0, 0)");
        let container = UiNode::element("div")
            .style("display", "flex")
            .style("flexDirection", "column")
            .style("width", "100%")
            .style("height", "100%")
            .style("padding", 16.0)
            .style("backgroundColor", bg)
            .child(root.clone());

        let mut ops: Vec<Value> = Vec::new();
        let mut uploads: Vec<(u64, RasterImage)> = Vec::new();
        let root_id = self.emit(&container, &mut ops, &mut uploads)?;
        ops.push(json!(["setRoot", root_id]));

        let batch = serde_json::to_string(&ops)
            .map_err(|e| SdkError::Window(format!("failed to serialize batch: {e}")))?;

        #[cfg(feature = "native-window")]
        {
            self.renderer
                .apply_batch(&batch)
                .map_err(SdkError::Window)?;
            let mut chart_ids = Vec::with_capacity(uploads.len());
            for (elem_id, img) in uploads {
                self.renderer
                    .set_image_pixels(
                        elem_id as f64,
                        f64::from(img.width),
                        f64::from(img.height),
                        &img.rgba,
                        Some("rgba"),
                    )
                    .map_err(SdkError::Window)?;
                chart_ids.push(elem_id);
            }
            Ok(chart_ids)
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (batch, uploads);
            Err(SdkError::Window("native-window disabled".to_string()))
        }
    }

    fn emit(
        &mut self,
        node: &UiNode,
        ops: &mut Vec<Value>,
        uploads: &mut Vec<(u64, RasterImage)>,
    ) -> Result<u64, SdkError> {
        let id = self.next_id;
        self.next_id += 1;
        ops.push(json!(["createElement", id, node.element_type]));
        if !node.style.is_empty() {
            ops.push(json!(["setStyle", id, Value::Object(node.style.clone())]));
        }
        if let Some(ref content) = node.text {
            ops.push(json!(["setText", id, content]));
        }
        if let Some((ref chart, scale)) = node.chart {
            uploads.push((id, chart.to_rgba(scale)?));
        }
        for child in &node.children {
            let child_id = self.emit(child, ops, uploads)?;
            ops.push(json!(["appendChild", id, child_id]));
        }
        Ok(id)
    }

    pub fn get_text(&self) -> Vec<String> {
        #[cfg(feature = "native-window")]
        {
            self.renderer.get_all_text()
        }
        #[cfg(not(feature = "native-window"))]
        {
            Vec::new()
        }
    }

    pub fn tick(&self) -> Result<bool, SdkError> {
        #[cfg(feature = "native-window")]
        {
            self.renderer.tick().map_err(SdkError::Window)
        }
        #[cfg(not(feature = "native-window"))]
        {
            Ok(false)
        }
    }

    pub fn stop_headless(&self) {
        #[cfg(feature = "native-window")]
        self.renderer.stop_headless();
    }
}
