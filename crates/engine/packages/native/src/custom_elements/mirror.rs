// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `<mirror source="…">`: another element once more, as large as the mirror is.
//!
//! The source is a box with a `mirrorName`. What it painted is painted again, so that a mirror
//! shows every new frame of it, and costs no second tree of elements and no layout.

use std::hash::{Hash, Hasher};

use kgx::{
    canvas, div, prelude::*, AnyElement, App, Bounds, Element, ElementId, GlobalElementId,
    InspectorElementId, IntoElement, LayoutId, Pixels, Window,
};

use super::{custom_surface, CustomElement, CustomElementFactory, CustomRenderContext};

/// The property of a box that mirrors find it by.
pub(crate) const NAME: &str = "mirrorName";

fn span_of(name: &str) -> u64 {
    let mut hasher = rustc_hash::FxHasher::default();
    ("mirror", name).hash(&mut hasher);
    hasher.finish()
}

pub struct MirrorFactory;

impl CustomElementFactory for MirrorFactory {
    fn element_type(&self) -> &str {
        "mirror"
    }

    fn create(&self, _id: u64) -> Box<dyn CustomElement> {
        Box::new(MirrorElement::default())
    }
}

#[derive(Default)]
struct MirrorElement {
    source: Option<u64>,
}

impl CustomElement for MirrorElement {
    fn render(
        &mut self,
        ctx: CustomRenderContext,
        _window: &mut Window,
        _cx: &mut kgx::Context<crate::renderer::KazumiGXView>,
    ) -> AnyElement {
        let source = self.source;
        let id = kgx::SharedString::from(format!("__kazumigx_mirror_{}", ctx.id));
        custom_surface(div().id(id), &ctx)
            .child(
                canvas(
                    |_, _, _| (),
                    move |bounds, (), window, _| {
                        if let Some(source) = source {
                            window.mirror_span(source, bounds);
                        }
                    },
                )
                .absolute()
                .size_full(),
            )
            .into_any_element()
    }

    fn set_prop(&mut self, key: &str, value: serde_json::Value) {
        if key == "source" {
            self.source = value.as_str().map(span_of);
        }
    }

    fn supported_props(&self) -> &'static [&'static str] {
        &["source"]
    }

    fn supported_events(&self) -> &'static [&'static str] {
        &[]
    }

    fn destroy(&mut self) {}
}

/// Names what `inner` paints, for the mirrors of `name`.
pub(crate) fn mirrored(name: &str, inner: AnyElement) -> AnyElement {
    Mirrored {
        span: span_of(name),
        inner,
    }
    .into_any_element()
}

struct Mirrored {
    span: u64,
    inner: AnyElement,
}

impl Element for Mirrored {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (self.inner.request_layout(window, cx), ())
    }

    fn prepaint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        _bounds: Bounds<Pixels>,
        _request_layout: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        self.inner.prepaint(window, cx);
    }

    fn paint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut (),
        _prepaint: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let Self { span, inner } = self;
        window.with_paint_span(*span, bounds, |window| inner.paint(window, cx));
    }
}

impl IntoElement for Mirrored {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}
