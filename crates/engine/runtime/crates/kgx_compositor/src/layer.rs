// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pixels of a window or of one of its popups as an element of KGX.

use kgx::{
    App, Bounds, ContentMask, CursorStyle, Element, ElementId, GlobalElementId, Hitbox,
    HitboxBehavior, InspectorElementId, IntoElement, LayoutId, Pixels, Point, Style,
    StyleRefinement, SurfaceCorners, Window, prelude::*, px,
};

use crate::paint::Layer;
use crate::picture::Picture;
use crate::pointer::Shared;
use crate::seat::Cursor;

/// How the shell cuts the window.
#[derive(Clone, Copy)]
pub(crate) struct Corners {
    radii: kgx::Corners<Pixels>,
    smoothing: f32,
}

impl Corners {
    /// Inside of the border and the padding, the corners are smaller.
    pub(crate) fn of(refinement: &StyleRefinement, window: &Window) -> Self {
        let mut style = Style::default();
        style.refine(refinement);
        let rem = window.rem_size();
        let border = style.border_widths.to_pixels(rem).max();
        let radii = style.corner_radii.to_pixels(rem);
        Self {
            radii: radii.map(|radius| (*radius - border).max(px(0.))),
            smoothing: style.corner_smoothing,
        }
    }

    fn is_square(&self) -> bool {
        self.radii.max() <= px(0.)
    }
}

/// The window itself, or one of its popups.
pub(crate) struct LayerElement {
    pub(crate) index: usize,
    pub(crate) layer: Layer,
    /// Those of the window.
    pub(crate) corners: Option<Corners>,
    pub(crate) shared: Shared,
}

impl IntoElement for LayerElement {
    type Element = Self;

    fn into_element(self) -> Self {
        self
    }
}

impl LayerElement {
    /// Where the corner of the window is, when the layer is there.
    fn window_corner(&self, bounds: Bounds<Pixels>) -> Point<Pixels> {
        bounds.origin - self.layer.area.origin
    }
}

impl Element for LayerElement {
    type RequestLayoutState = ();
    type PrepaintState = Option<Hitbox>;

    fn id(&self) -> Option<ElementId> {
        Some(("client-layer", self.index).into())
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        let area = self.layer.area;
        let mut style = Style::default();
        style.size = area.size.map(|length| length.into());
        style.flex_shrink = 0.;
        if self.corners.is_none() {
            style.position = kgx::Position::Absolute;
            style.inset.left = area.origin.x.into();
            style.inset.top = area.origin.y.into();
        }
        (window.request_layout(style, [], cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        (): &mut (),
        window: &mut Window,
        _: &mut App,
    ) -> Option<Hitbox> {
        let corner = self.window_corner(bounds);
        let input = self.layer.input?;
        // Around a window that frames itself are handles to resize it. They lie outside of the
        // element, which keeps the pointer away from what is behind it.
        let reaches_out = input.union(&self.layer.area) != self.layer.area;
        let behavior = if self.corners.is_none() || reaches_out {
            HitboxBehavior::BlockMouse
        } else {
            HitboxBehavior::Normal
        };
        let hitbox = window.insert_hitbox(input + corner, behavior);
        let mut targets = self.shared.targets.borrow_mut();
        targets.push((hitbox.clone(), corner));
        Some(hitbox)
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        (): &mut (),
        hitbox: &mut Option<Hitbox>,
        window: &mut Window,
        cx: &mut App,
    ) {
        let corner = self.window_corner(bounds);
        // What the client draws around its window, a shadow mostly, is not for corners the shell
        // has cut. Intersect with the enclosing clip (e.g. a 0.5pt-bordered WindowFrame) so the
        // surface shader's corner SDF matches the frame's interior and avoids an offscreen pass.
        let cut = self.corners.filter(|corners| !corners.is_square());
        let mask_bounds = window.content_mask().bounds;
        let corner_bounds = if !mask_bounds.is_empty() {
            bounds.intersect(&mask_bounds)
        } else {
            bounds
        };
        let corners = cut.map_or_else(SurfaceCorners::default, |corners| SurfaceCorners {
            bounds: corner_bounds,
            radii: corners.radii,
            smoothing: corners.smoothing,
        });
        let mask = cut.map(|_| ContentMask {
            bounds: corner_bounds,
        });
        window.with_content_mask(mask, |window| {
            for picture in self.layer.pictures.drain(..) {
                picture.paint(corner, corners, window);
            }
        });

        let compositor = self.shared.compositor.read(cx);
        if let Some(hitbox) = hitbox
            && compositor.has_pointer(self.shared.id)
        {
            window.set_cursor_style(cursor_style(compositor.cursor()), hitbox);
        }
        if self.corners.is_some() {
            self.shared.listen(window);
            let id = self.shared.id;
            self.shared
                .compositor
                .update(cx, |compositor, _| compositor.painted(id));
        }
    }
}

/// What a window brings along with the pointer, in front of everything.
pub(crate) struct PointerElement {
    pub(crate) pictures: Vec<Picture>,
    pub(crate) shared: Shared,
}

impl IntoElement for PointerElement {
    type Element = Self;

    fn into_element(self) -> Self {
        self
    }
}

impl Element for PointerElement {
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
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        let style = Style {
            position: kgx::Position::Absolute,
            ..Style::default()
        };
        (window.request_layout(style, [], cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        (): &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        (): &mut (),
        (): &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let pointer = self.shared.compositor.read(cx).state.pointer_in_shell;
        for picture in self.pictures.drain(..) {
            picture.paint(pointer, SurfaceCorners::default(), window);
        }
    }
}

/// KGX has no cursor for the ones that are left out. One that the client draws is painted by
/// [`PointerElement`].
fn cursor_style(cursor: Cursor) -> CursorStyle {
    let Cursor::Named(name) = cursor else {
        return CursorStyle::Hidden;
    };
    match name {
        "text" => CursorStyle::IBeam,
        "vertical-text" => CursorStyle::IBeamCursorForVerticalLayout,
        "pointer" => CursorStyle::PointingHand,
        "crosshair" | "cell" => CursorStyle::Crosshair,
        "grab" | "all-scroll" => CursorStyle::OpenHand,
        "grabbing" | "move" => CursorStyle::ClosedHand,
        "not-allowed" | "no-drop" => CursorStyle::OperationNotAllowed,
        "alias" => CursorStyle::DragLink,
        "copy" => CursorStyle::DragCopy,
        "context-menu" => CursorStyle::ContextualMenu,
        "w-resize" => CursorStyle::ResizeLeft,
        "e-resize" => CursorStyle::ResizeRight,
        "ew-resize" => CursorStyle::ResizeLeftRight,
        "n-resize" => CursorStyle::ResizeUp,
        "s-resize" => CursorStyle::ResizeDown,
        "ns-resize" => CursorStyle::ResizeUpDown,
        "nw-resize" | "se-resize" | "nwse-resize" => CursorStyle::ResizeUpLeftDownRight,
        "ne-resize" | "sw-resize" | "nesw-resize" => CursorStyle::ResizeUpRightDownLeft,
        "col-resize" => CursorStyle::ResizeColumn,
        "row-resize" => CursorStyle::ResizeRow,
        _ => CursorStyle::Arrow,
    }
}
