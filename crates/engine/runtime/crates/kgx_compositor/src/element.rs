// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The window of a client as an element of KGX.

use std::rc::Rc;

use kgx::{
    App, Capslock, Entity, FocusHandle, IntoElement, KeyDownEvent, KeyUpEvent, Modifiers,
    ModifiersChangedEvent, RenderOnce, StyleRefinement, Styled, Window, deferred, div, point,
    prelude::*, px,
};

use crate::compositor::Compositor;
use crate::layer::{Corners, LayerElement, PointerElement};
use crate::paint::Layer;
use crate::pointer::Shared;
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
        match (before, (client, element)) {
            ((false, _), (true, false)) => {
                let handle = handle.clone();
                window.defer(cx, move |window, cx| window.focus(&handle, cx));
            }
            ((_, false), (false, true)) => window.defer(cx, move |window, cx| {
                let modifiers = window.modifiers();
                let capslock = window.capslock();
                compositor.update(cx, |compositor, cx| {
                    compositor.focus(id);
                    compositor.hold_modifiers(modifiers, capslock);
                    notify_if_changed(compositor, cx);
                });
            }),
            ((_, true), (true, false)) => {
                window.defer(cx, move |_, cx| {
                    compositor.update(cx, |compositor, cx| {
                        compositor.blur(id);
                        notify_if_changed(compositor, cx);
                    });
                });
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
        let pictures = state.pointer_pictures(id);
        let with_pointer = (!pictures.is_empty()).then(|| {
            let shared = shared.clone();
            deferred(PointerElement { pictures, shared }).with_priority(usize::MAX)
        });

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
        .children(with_pointer)
    }
}

fn press(
    compositor: &Entity<Compositor>,
    key: &str,
    pressed: bool,
    window: &Window,
    cx: &mut App,
) -> bool {
    let modifiers = window.modifiers();
    let capslock = window.capslock();
    compositor.update(cx, |compositor, cx| {
        let known = compositor.key_with_modifiers(key, pressed, modifiers, capslock);
        notify_if_changed(compositor, cx);
        known
    })
}

fn hold(compositor: &Entity<Compositor>, modifiers: Modifiers, capslock: Capslock, cx: &mut App) {
    compositor.update(cx, |compositor, _| {
        compositor.hold_modifiers(modifiers, capslock);
    });
}

pub(crate) fn notify_if_changed(compositor: &mut Compositor, cx: &mut kgx::Context<Compositor>) {
    if compositor.take_changed() {
        cx.notify();
    }
}
