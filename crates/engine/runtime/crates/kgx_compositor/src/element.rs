// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The window of a client as an element of KGX.

use std::cell::RefCell;
use std::rc::Rc;

use kgx::{
    App, Bounds, Capslock, ContentMask, CursorStyle, DispatchPhase, Element, ElementId, Entity,
    FocusHandle, GlobalElementId, Hitbox, HitboxBehavior, InspectorElementId, IntoElement,
    KeyDownEvent, KeyUpEvent, LayoutId, Modifiers, ModifiersChangedEvent, MouseButton,
    MouseDownEvent, MouseExitEvent, MouseMoveEvent, MouseUpEvent, NavigationDirection, Pixels,
    Point, RenderOnce, ScrollDelta, ScrollWheelEvent, Style, StyleRefinement, Styled,
    SurfaceCorners, TouchPhase, Window, deferred, div, point, prelude::*, px,
};

use crate::compositor::Compositor;
use crate::input::Input;
use crate::paint::Layer;
use crate::seat::Cursor;
use crate::windows::WindowId;

/// Shows a window with its popups, and hands on to its client what the user does there.
///
/// It is as large as the client made the window, and has the styles of any element: rounded
/// corners cut the pixels of the client, shadows and borders go around them, and an element that
/// is painted later, a shader for example, goes over them.
pub fn client_window(compositor: &Entity<Compositor>, id: WindowId) -> ClientWindow {
    ClientWindow {
        compositor: compositor.clone(),
        id,
        style: StyleRefinement::default(),
    }
}

/// See [`client_window`].
#[derive(IntoElement)]
pub struct ClientWindow {
    compositor: Entity<Compositor>,
    id: WindowId,
    style: StyleRefinement,
}

impl Styled for ClientWindow {
    fn style(&mut self) -> &mut StyleRefinement {
        &mut self.style
    }
}

/// Who had the keyboard when the element was last rendered.
struct Keyboard {
    handle: FocusHandle,
    client: bool,
    element: bool,
}

impl ClientWindow {
    /// The focus of KGX and that of the clients follow each other.
    fn follow_focus(&self, window: &mut Window, cx: &mut App) -> FocusHandle {
        let id = self.id;
        let keyboard = window.use_keyed_state(("client-keyboard", id.0), cx, |_, cx| Keyboard {
            handle: cx.focus_handle(),
            client: false,
            element: false,
        });
        let client = self.compositor.read(cx).state.focused == Some(id);
        let handle = keyboard.read(cx).handle.clone();
        let element = handle.is_focused(window);
        let before = keyboard.update(cx, |keyboard, _| {
            let before = (keyboard.client, keyboard.element);
            (keyboard.client, keyboard.element) = (client, element);
            before
        });
        // Not now, in the middle of a frame.
        let compositor = self.compositor.clone();
        let change = move |cx: &mut App, change: fn(&mut Compositor, WindowId)| {
            compositor.update(cx, |compositor, cx| {
                change(compositor, id);
                notify_if_changed(compositor, cx);
            });
        };
        match (before, (client, element)) {
            ((false, _), (true, false)) => {
                let handle = handle.clone();
                window.defer(cx, move |window, cx| window.focus(&handle, cx));
            }
            ((_, false), (false, true)) => window.defer(cx, move |_, cx| {
                change(cx, |compositor, id| {
                    compositor.focus(id);
                });
            }),
            ((_, true), (true, false)) => {
                window.defer(cx, move |_, cx| change(cx, Compositor::blur));
            }
            _ => {}
        }
        handle
    }
}

impl RenderOnce for ClientWindow {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let id = self.id;
        let handle = self.follow_focus(window, cx);
        let compositor = self.compositor.read(cx);
        let state = &compositor.state;
        let mut layers = state.layers(id).into_iter();
        let position = state.window(id).map(|window| window.position);
        let position = position.unwrap_or_default();
        let corners = Corners::of(&self.style, window);
        let shared = Shared {
            compositor: self.compositor.clone(),
            id,
            position: point(px(position.x as f32), px(position.y as f32)),
            targets: Rc::default(),
            focus: handle.clone(),
        };
        let element = |index: usize, layer: Layer, corners: Option<Corners>| LayerElement {
            index,
            layer,
            corners,
            shared: shared.clone(),
        };
        let main = layers.next().map(|layer| element(0, layer, Some(corners)));
        let popups = layers
            .enumerate()
            .map(|(index, layer)| deferred(element(index + 1, layer, None)));
        let popups: Vec<_> = popups.collect();

        let (down, up, modifiers) = (
            self.compositor.clone(),
            self.compositor.clone(),
            self.compositor.clone(),
        );
        let mut root = div()
            .id(("client-window", id.0))
            .relative()
            .flex()
            .flex_none()
            .occlude()
            .track_focus(&handle);
        root.style().refine(&self.style);
        root.on_key_down(move |event: &KeyDownEvent, window, cx| {
            // The client repeats a key that is held by itself.
            if event.is_held || press(&down, &event.keystroke.key, true, window, cx) {
                cx.stop_propagation();
            }
        })
        .on_key_up(move |event: &KeyUpEvent, window, cx| {
            if press(&up, &event.keystroke.key, false, window, cx) {
                cx.stop_propagation();
            }
        })
        .on_modifiers_changed(move |event: &ModifiersChangedEvent, _, cx| {
            hold(&modifiers, event.modifiers, event.capslock, cx);
        })
        .children(main)
        .children(popups)
    }
}

fn press(
    compositor: &Entity<Compositor>,
    key: &str,
    pressed: bool,
    window: &Window,
    cx: &mut App,
) -> bool {
    hold(compositor, window.modifiers(), window.capslock(), cx);
    compositor.update(cx, |compositor, cx| {
        let known = compositor.key(key, pressed);
        notify_if_changed(compositor, cx);
        known
    })
}

fn hold(compositor: &Entity<Compositor>, modifiers: Modifiers, capslock: Capslock, cx: &mut App) {
    compositor.update(cx, |compositor, _| {
        compositor.hold_modifiers(modifiers, capslock);
    });
}

fn notify_if_changed(compositor: &mut Compositor, cx: &mut kgx::Context<Compositor>) {
    if compositor.take_changed() {
        cx.notify();
    }
}

/// How the shell cuts the window.
#[derive(Clone, Copy)]
struct Corners {
    radii: kgx::Corners<Pixels>,
    smoothing: f32,
}

impl Corners {
    /// Inside of the border and the padding, the corners are smaller.
    fn of(refinement: &StyleRefinement, window: &Window) -> Self {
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

/// What the layers of a window have in common.
#[derive(Clone)]
struct Shared {
    compositor: Entity<Compositor>,
    id: WindowId,
    /// Where the compositor had the window when it was rendered.
    position: Point<Pixels>,
    /// Where the layers are, from the back to the front, with the corner of the window in each.
    targets: Rc<RefCell<Vec<(Hitbox, Point<Pixels>)>>>,
    focus: FocusHandle,
}

impl Shared {
    /// What the pointer is on, or what has captured it, and where that is for the compositor.
    fn under(&self, position: Point<Pixels>, window: &Window) -> Option<(Hitbox, (f64, f64))> {
        let targets = self.targets.borrow();
        let captured = window.captured_hitbox();
        let (hitbox, corner) = targets.iter().rev().find(|(hitbox, _)| match captured {
            Some(captured) => hitbox.id == captured,
            None => hitbox.is_under_pointer(window),
        })?;
        let place = hitbox.untransformed(position)? - *corner + self.position;
        Some((hitbox.clone(), (place.x.into(), place.y.into())))
    }

    fn send(&self, inputs: &[Input], on: Option<WindowId>, cx: &mut App) {
        self.compositor.update(cx, |compositor, cx| {
            for input in inputs {
                compositor.input_on(on, *input);
            }
            notify_if_changed(compositor, cx);
        });
    }

    fn leave(&self, cx: &mut App) {
        if self.compositor.read(cx).has_pointer(self.id) {
            // Where it is does not matter any more.
            self.send(&[Input::PointerMoved { to: (0., 0.) }], None, cx);
        }
    }

    fn listen(&self, window: &mut Window) {
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseMoveEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            match shared.under(event.position, window) {
                Some((_, to)) => shared.send(&[Input::PointerMoved { to }], Some(shared.id), cx),
                None => shared.leave(cx),
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |_: &MouseExitEvent, phase, window, cx| {
            if phase == DispatchPhase::Bubble && window.captured_hitbox().is_none() {
                shared.leave(cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseDownEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((hitbox, to)) = shared.under(event.position, window) {
                // The client gets the whole drag, also where it leaves the window.
                window.capture_pointer(hitbox.id);
                window.focus(&shared.focus, cx);
                let button = button_code(event.button);
                let press = Input::PointerButton {
                    button,
                    pressed: true,
                };
                shared.send(&[Input::PointerMoved { to }, press], Some(shared.id), cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &MouseUpEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((_, to)) = shared.under(event.position, window) {
                let button = button_code(event.button);
                let release = Input::PointerButton {
                    button,
                    pressed: false,
                };
                shared.send(&[Input::PointerMoved { to }, release], Some(shared.id), cx);
            }
        });
        let shared = self.clone();
        window.on_mouse_event(move |event: &ScrollWheelEvent, phase, window, cx| {
            if phase != DispatchPhase::Bubble {
                return;
            }
            if let Some((_, to)) = shared.under(event.position, window) {
                let moved = Input::PointerMoved { to };
                shared.send(&[moved, scroll(event)], Some(shared.id), cx);
                cx.stop_propagation();
            }
        });
    }
}

/// Of `input-event-codes.h`.
fn button_code(button: MouseButton) -> u32 {
    match button {
        MouseButton::Left => 0x110,
        MouseButton::Right => 0x111,
        MouseButton::Middle => 0x112,
        MouseButton::Navigate(NavigationDirection::Back) => 0x113,
        MouseButton::Navigate(NavigationDirection::Forward) => 0x114,
    }
}

/// KGX says where the content goes, Wayland where the view goes.
fn scroll(event: &ScrollWheelEvent) -> Input {
    /// What KGX makes of a notch of the wheel.
    const LINES: f32 = 3.;
    /// What other compositors make of it.
    const PIXELS: f32 = 15.;
    match event.delta {
        ScrollDelta::Pixels(_) if event.touch_phase == TouchPhase::Ended => Input::ScrollEnded,
        ScrollDelta::Pixels(by) => Input::Scrolled {
            by: ((-by.x).into(), (-by.y).into()),
            wheel: None,
        },
        ScrollDelta::Lines(by) => {
            let notches = by.map(|lines| -lines / LINES);
            let pixels = notches.map(|notches| f64::from(notches * PIXELS));
            let parts = notches.map(|notches| (notches * 120.).round() as i32);
            Input::Scrolled {
                by: (pixels.x, pixels.y),
                wheel: Some((parts.x, parts.y)),
            }
        }
    }
}

/// The window itself, or one of its popups.
struct LayerElement {
    index: usize,
    layer: Layer,
    /// Those of the window.
    corners: Option<Corners>,
    shared: Shared,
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
        // has cut.
        let cut = self.corners.filter(|corners| !corners.is_square());
        let corners = cut.map_or_else(SurfaceCorners::default, |corners| SurfaceCorners {
            bounds,
            radii: corners.radii,
            smoothing: corners.smoothing,
        });
        let mask = cut.map(|_| ContentMask { bounds });
        window.with_content_mask(mask, |window| {
            for (place, texture) in self.layer.pictures.drain(..) {
                window.paint_texture(place + corner, texture, corners);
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

/// KGX has no cursor for the ones that are left out, nor for one the client draws or hides.
fn cursor_style(cursor: Cursor) -> CursorStyle {
    let Cursor::Named(name) = cursor else {
        return CursorStyle::Arrow;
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
