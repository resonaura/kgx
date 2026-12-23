// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A Wayland compositor that draws with KGX (ADR 0010).
//!
//! Smithay speaks the protocols; [`kgx_wgpu`] draws. So far there is the headless form: it listens
//! on a Wayland socket, takes the windows of real clients and draws them into a picture in memory.
//! It reads no input devices: the program that owns it says what the user does.

#![cfg(target_os = "linux")]

mod buffers;
mod compositor;
mod dmabuf;
mod formats;
mod gpu;
mod grabs;
mod handlers;
mod input;
mod layouts;
mod paint;
mod popups;
mod seat;
mod shm;
mod state;
mod touches;
mod windows;

pub use compositor::{Compositor, CompositorOptions, Frame};
pub use input::Input;
pub use seat::Cursor;
pub use windows::{WindowId, WindowInfo};
