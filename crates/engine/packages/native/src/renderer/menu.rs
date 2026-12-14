// SPDX-License-Identifier: Apache-2.0.
//! Window commands remain available when no host element has keyboard focus.
#[cfg(target_os = "macos")]
pub(super) fn window_actions() -> impl kgx::IntoElement {
    use crate::app_menu::{CloseWindow, MinimizeWindow, ToggleFullScreen, ZoomWindow};
    use kgx::Styled;
    kgx::canvas(
        |_, _, _| (),
        |_, _, window, _| {
            on_action::<MinimizeWindow>(window, |window| window.minimize_window());
            on_action::<ZoomWindow>(window, |window| window.zoom_window());
            on_action::<ToggleFullScreen>(window, |window| window.toggle_fullscreen());
            on_action::<CloseWindow>(window, |window| window.remove_window());
        },
    )
    .absolute()
    .w(kgx::px(0.0))
    .h(kgx::px(0.0))
}

#[cfg(target_os = "macos")]
fn on_action<A: kgx::Action>(window: &mut kgx::Window, apply: fn(&mut kgx::Window)) {
    window.on_window_action(std::any::TypeId::of::<A>(), move |_, phase, window, cx| {
        if phase == kgx::DispatchPhase::Bubble {
            cx.stop_propagation();
            apply(window);
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub(super) fn window_actions() -> impl kgx::IntoElement {
    kgx::Empty
}
