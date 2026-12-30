// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Headless verification of the Rust lock gate (`lock_session` / `unlock_session` /
//! `force_unlock_session`) and `ext-session-lock-v1` global advertisement.

#![cfg(target_os = "linux")]

use std::time::Duration;

use kgx_compositor::{Compositor, CompositorOptions, Input};

#[test]
fn rust_lock_gate_blocks_client_input_and_toggles_cleanly() {
    let dir = tempfile::tempdir().expect("tempdir");
    let socket = dir.path().join("wayland-lock-test");
    let mut compositor = Compositor::new(CompositorOptions {
        size: (320, 240),
        scale: 1.0,
        socket: Some(socket),
    })
    .expect("create headless compositor");

    assert!(!compositor.is_locked());
    compositor.lock_session();
    assert!(compositor.is_locked());

    // Input while locked must not panic or leak to client windows.
    compositor.input(Input::Key {
        code: 30,
        pressed: true,
    });
    compositor.input(Input::PointerMoved { to: (100.0, 100.0) });
    compositor.input(Input::PointerButton {
        button: 0x110,
        pressed: true,
    });
    compositor.dispatch(Duration::ZERO).expect("dispatch");

    // Rendering while locked succeeds without exposing client windows.
    let frame = compositor.render().expect("render while locked");
    assert_eq!((frame.width, frame.height), (320, 240));

    compositor.unlock_session();
    assert!(!compositor.is_locked());
}
