// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `<client-window window={id} radius={12} />`: the window of another program.

use kgx::prelude::*;
use kgx_compositor::{client_window, WindowId};

use crate::custom_elements::{
    custom_surface, CustomElement, CustomElementFactory, CustomRenderContext,
};

pub(crate) struct ClientWindowFactory;

impl CustomElementFactory for ClientWindowFactory {
    fn element_type(&self) -> &str {
        "client-window"
    }

    fn create(&self, _id: u64) -> Box<dyn CustomElement> {
        Box::new(ClientWindowElement::default())
    }
}

#[derive(Default)]
struct ClientWindowElement {
    window: Option<u64>,
    /// Of the corners that are cut from the picture of the client.
    radius: f32,
    smoothing: f32,
    /// When true, round only the bottom corners (e.g. below a server-drawn title bar).
    bottom_only: bool,
}

impl CustomElement for ClientWindowElement {
    fn render(
        &mut self,
        ctx: CustomRenderContext,
        _window: &mut kgx::Window,
        _cx: &mut kgx::Context<crate::renderer::KazumiGXView>,
    ) -> kgx::AnyElement {
        let surface = custom_surface(kgx::div().id(("client", ctx.id)), &ctx);
        let shown = self.window.zip(super::session::compositor());
        surface
            .children(shown.map(|(id, compositor)| {
                let el = client_window(&compositor, WindowId::from_raw(id));
                let el = if self.bottom_only {
                    el.rounded_bl(kgx::px(self.radius))
                        .rounded_br(kgx::px(self.radius))
                } else {
                    el.rounded(kgx::px(self.radius))
                };
                el.corner_smoothing(self.smoothing)
            }))
            .into_any_element()
    }

    fn set_prop(&mut self, key: &str, value: serde_json::Value) {
        let number = value.as_f64().filter(|number| number.is_finite());
        match key {
            "window" => self.window = value.as_u64(),
            "radius" => self.radius = number.unwrap_or(0.0).clamp(0.0, 512.0) as f32,
            "smoothing" => self.smoothing = number.unwrap_or(0.0).clamp(0.0, 1.0) as f32,
            "bottomOnly" => self.bottom_only = value.as_bool().unwrap_or(false),
            _ => {}
        }
    }

    fn supported_props(&self) -> &'static [&'static str] {
        &["window", "radius", "smoothing", "bottomOnly"]
    }

    fn supported_events(&self) -> &'static [&'static str] {
        &["mouseEnter", "mouseLeave"]
    }

    fn destroy(&mut self) {}

    /// The client draws when it likes, which no revision of the tree shows: a cached picture of
    /// it would stand still.
    fn has_active_transition_or_load(&self) -> bool {
        true
    }
}
