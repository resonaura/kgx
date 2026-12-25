//! Lightweight geometry-preserving KGX element and style helpers for native
//! offscreen viewport virtualization.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

use kgx::{
    px, AbsoluteLength, AlignSelf, Along as _, App, Axis, Bounds, DefiniteLength, Display, Edges, Element, ElementId,
    FocusHandle, GlobalElementId, GridLocation, GridPlacement, InspectorElementId, IntoElement,
    LayoutId, Length, Pixels, Point, Position, Size, Style, Window,
};
use rustc_hash::FxHashSet;

use super::record::LeftOut;
use super::{ActiveScrollClip, ViewportCache};
use crate::retained_tree::{RetainedElement, RetainedTree};
use crate::style::StyleDesc;

/// Self-heal trigger band inside `Element::prepaint`. Strictly smaller than
/// `OVERSCAN_PX` so subpixel rounding near the build boundary cannot oscillate.
const SELF_HEAL_MARGIN_PX: f32 = 128.0;

pub(crate) fn clips_children(style: Option<&StyleDesc>) -> bool {
    let Some(s) = style else {
        return false;
    };
    let rx = s.overflow_x.as_deref().or(s.overflow.as_deref());
    let ry = s.overflow_y.as_deref().or(s.overflow.as_deref());
    matches!(rx, Some("hidden" | "scroll" | "clip"))
        && matches!(ry, Some("hidden" | "scroll" | "clip"))
}

pub(crate) fn visual_margin_of(style: Option<&StyleDesc>) -> Pixels {
    let Some(s) = style else {
        return px(0.0);
    };
    let mut margin: f32 = 0.0;
    if let Some(shadows) = s.box_shadow.as_ref() {
        for sh in shadows.as_slice() {
            if !sh.inset {
                let reach = (sh.spread_radius.max(0.0)
                    + sh.blur_radius.max(0.0) * 3.0
                    + sh.offset_x.abs().max(sh.offset_y.abs())
                    + 2.0) as f32;
                margin = margin.max(reach);
            }
        }
    }
    if let Some(glow) = s.glow.as_ref() {
        if !glow.inset {
            let reach = (glow.spread.unwrap_or(0.0).max(0.0) + glow.radius.max(0.0) * 3.0) as f32;
            margin = margin.max(reach);
        }
    }
    if let Some(blur) = s.blur {
        margin = margin.max((blur.max(0.0) * 3.0) as f32);
    }
    if let Some(ow) = s.outline_width {
        let reach = (ow.max(0.0) + s.outline_offset.unwrap_or(0.0).max(0.0)) as f32;
        margin = margin.max(reach);
    }
    if let Some(tx) = s.transform.as_ref() {
        let shift = tx
            .translate_x
            .unwrap_or(0.0)
            .abs()
            .max(tx.translate_y.unwrap_or(0.0).abs()) as f32;
        let mat_shift = tx
            .matrix
            .map(|m| m[4].abs().max(m[5].abs()) as f32)
            .unwrap_or(0.0);
        margin = margin.max(shift + mat_shift + 64.0);
    }
    px(margin)
}

pub(crate) fn margins_of(style: Option<&StyleDesc>) -> Edges<f32> {
    let Some(s) = style else {
        return Edges::default();
    };
    let base = s.margin.unwrap_or(0.0) as f32;
    Edges {
        top: s.margin_top.map(|v| v as f32).unwrap_or(base),
        right: s.margin_right.map(|v| v as f32).unwrap_or(base),
        bottom: s.margin_bottom.map(|v| v as f32).unwrap_or(base),
        left: s.margin_left.map(|v| v as f32).unwrap_or(base),
    }
}

pub(crate) fn has_negative_margin(m: Edges<f32>) -> bool {
    m.top < 0.0 || m.right < 0.0 || m.bottom < 0.0 || m.left < 0.0
}

pub(crate) fn grid_spacer_style(cols: usize, height: Pixels) -> Style {
    let mut style = Style::default();
    style.display = Display::Block;
    style.size.width = Length::Definite(DefiniteLength::Fraction(1.0));
    style.size.height = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(height)));
    style.min_size.height = style.size.height;
    // Use Span..Span (no definite Line) so CSS Grid auto-placement keeps the
    // spacer in exact DOM order rather than jumping ahead of auto-placed rows.
    style.grid_location = Some(GridLocation {
        row: GridPlacement::Auto..GridPlacement::Auto,
        column: GridPlacement::Span(cols as u16)..GridPlacement::Span(cols as u16),
    });
    style
}

pub(crate) fn flex_column_spacer_style(height: Pixels, width: Pixels) -> Style {
    let mut style = Style::default();
    style.display = Display::Block;
    style.size.height = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(height)));
    style.min_size.height = style.size.height;
    if width > px(0.0) {
        style.size.width = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(width)));
    }
    style.flex_shrink = 0.0;
    style
}

pub(crate) fn flex_row_spacer_style(width: Pixels, height: Pixels) -> Style {
    let mut style = Style::default();
    style.display = Display::Block;
    style.size.width = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(width)));
    style.min_size.width = style.size.width;
    if height > px(0.0) {
        style.size.height =
            Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(height)));
    }
    style.flex_shrink = 0.0;
    style
}

pub(crate) fn placeholder_style(desc: Option<&StyleDesc>, size: Size<Pixels>) -> Style {
    let mut style = Style::default();
    style.display = Display::Block;
    style.size.width = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(
        size.width,
    )));
    style.size.height = Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(
        size.height,
    )));
    style.min_size = style.size;
    style.flex_shrink = 0.0;

    if let Some(s) = desc {
        let m = margins_of(Some(s));
        style.margin = Edges {
            top: Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(px(m.top)))),
            right: Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(px(
                m.right,
            )))),
            bottom: Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(px(
                m.bottom,
            )))),
            left: Length::Definite(DefiniteLength::Absolute(AbsoluteLength::Pixels(px(m.left)))),
        };
        if s.position.as_deref() == Some("absolute") {
            style.position = Position::Absolute;
        }
        if let Some(ref top) = s.top {
            style.inset.top = top.length();
        }
        if let Some(ref right) = s.right {
            style.inset.right = right.length();
        }
        if let Some(ref bottom) = s.bottom {
            style.inset.bottom = bottom.length();
        }
        if let Some(ref left) = s.left {
            style.inset.left = left.length();
        }
        style.align_self = match s.align_self.as_deref() {
            Some("flex-start" | "start") => Some(AlignSelf::FlexStart),
            Some("flex-end" | "end") => Some(AlignSelf::FlexEnd),
            Some("center") => Some(AlignSelf::Center),
            Some("stretch") => Some(AlignSelf::Stretch),
            Some("baseline") => Some(AlignSelf::Baseline),
            _ => None,
        };
    }
    style
}

impl ViewportCache {
    pub(crate) fn make_single_placeholder(
        &mut self,
        child: &RetainedElement,
        tree: &RetainedTree,
        focus_handles: &HashMap<u64, FocusHandle>,
        clip: &ActiveScrollClip,
    ) -> Option<kgx::AnyElement> {
        let cached = self.boxes.get(&child.id)?.clone();
        self.culled_roots_this_frame.insert(cached.scroll_root_id);
        let style = placeholder_style(child.style.as_deref(), cached.size);
        let handles = if cached.contains_focusable {
            self.boundary_focus_handles(&[child.id], tree, focus_handles)
        } else {
            Vec::new()
        };
        Some(
            ViewportSpacerElement {
                id: ElementId::Integer(child.id),
                style,
                focus_handles: handles,
                scroll_root_id: cached.scroll_root_id,
                invalidated: self.invalidated_roots.clone(),
                counts: self.spacers.clone(),
                left_out: self.left_out(clip, child.parent, &[child.id], None, cached.content_origin),
            }
            .into_any_element(),
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn make_collapsed_run_spacer(
        &mut self,
        parent_id: u64,
        slot: u64,
        child_ids: &[u64],
        main: (Axis, f32),
        style: Style,
        clip: &ActiveScrollClip,
        has_focusable: bool,
        tree: &RetainedTree,
        focus_handles: &HashMap<u64, FocusHandle>,
    ) -> kgx::AnyElement {
        let scroll_root_id = clip.scroll_root_id;
        self.culled_roots_this_frame.insert(scroll_root_id);
        let handles = if has_focusable {
            self.boundary_focus_handles(child_ids, tree, focus_handles)
        } else {
            Vec::new()
        };
        let spacer_id =
            (1u64 << 63) ^ parent_id.wrapping_mul(0x9E37_79B9_7F4A_7C15).wrapping_add(slot);
        let start = Point::default().apply_along(main.0, |_| px(main.1));
        ViewportSpacerElement {
            id: ElementId::Integer(spacer_id),
            style,
            focus_handles: handles,
            scroll_root_id,
            invalidated: self.invalidated_roots.clone(),
            counts: self.spacers.clone(),
            left_out: self.left_out(clip, Some(parent_id), child_ids, Some(main.0), start),
        }
        .into_any_element()
    }
}

/// Counts spacers, so that a layer can tell which of them are in it.
#[derive(Default)]
pub(crate) struct SpacerCounts {
    /// Those that were prepainted, by themselves or in a replayed layer.
    pub prepainted: Cell<u64>,
    /// Those that stand where something should be seen.
    pub in_view: Cell<u64>,
}

pub(crate) struct ViewportSpacerElement {
    pub id: ElementId,
    pub style: Style,
    pub focus_handles: Vec<FocusHandle>,
    pub scroll_root_id: u64,
    pub invalidated: Rc<RefCell<FxHashSet<u64>>>,
    pub counts: Rc<SpacerCounts>,
    pub left_out: LeftOut,
}

impl IntoElement for ViewportSpacerElement {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

impl Element for ViewportSpacerElement {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        Some(self.id.clone())
    }

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        let layout_id = window.request_layout(self.style.clone(), None, cx);
        (layout_id, ())
    }

    fn prepaint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        _cx: &mut App,
    ) -> Self::PrepaintState {
        self.counts.prepainted.set(self.counts.prepainted.get() + 1);
        // Self-healing guard: if an upstream layout change moved this culled
        // placeholder into the viewport on this frame, invalidate the scroll
        // root's cached geometry and draw one more frame.
        // An empty content mask means an ancestor clip already hides this
        // entire region; never dilate an empty rect into a non-empty trigger.
        let mask = window.content_mask().bounds;
        if mask.is_empty() {
            return;
        }
        let trigger_zone = mask.dilate(px(SELF_HEAL_MARGIN_PX));
        if !bounds.intersect(&trigger_zone).is_empty() {
            self.invalidated.borrow_mut().insert(self.scroll_root_id);
            self.counts.in_view.set(self.counts.in_view.get() + 1);
            // A refresh asked for during a frame is lost.
            window.mark_faded_view(window.current_view());
        }
    }

    fn paint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        _prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        _cx: &mut App,
    ) {
        self.left_out.record(bounds);
        for handle in &self.focus_handles {
            window.register_tab_stop(handle);
        }
    }
}
