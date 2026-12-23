// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A Wayland compositor that draws with KGX (ADR 0010).
//!
//! Smithay speaks the protocols; [`kgx_wgpu`] draws. So far there is the headless form: it listens
//! on a Wayland socket, takes the windows of real clients and draws them into a picture in memory.
//! It has no screen, no input devices, no popups and no `wl_output`.

#![cfg(target_os = "linux")]

mod buffers;
mod compositor;
mod dmabuf;
mod formats;
mod gpu;
mod handlers;
mod layouts;
mod shm;
mod state;

pub use compositor::{Compositor, CompositorOptions, Frame};
pub use state::{WindowId, WindowInfo};
