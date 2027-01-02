// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A Wayland compositor that draws with KGX (ADR 0010).
//!
//! Smithay speaks the protocols. The windows of real clients become elements of KGX
//! ([`client_window`]), which a shell frames, moves and covers like any other. Without a shell
//! the compositor draws them into a plain picture in memory. It reads no input devices: elements
//! hand on what their window hears, or the program that owns the compositor says it.

#![cfg(target_os = "linux")]

mod appmenu;
mod bridge;
mod buffers;
mod clipboard;
mod compositor;
mod density;
mod dmabuf;
#[cfg(feature = "drm-backend")]
pub mod drm;
mod effects;
mod element;
mod focus;
mod formats;
mod from_x11;
mod gpu;
mod files;
mod grabs;
mod handlers;
mod input;
mod keys;
mod layer;
mod layouts;
mod paint;
mod picture;
mod pointer;
mod pointer_focus;
mod popups;
mod priority;
mod run;
mod screens;
mod seat;
mod session_lock;
mod shm;
mod state;
mod to_x11;
mod toplevel;
mod touches;
mod transfer;
mod windows;
mod x11;
mod xdnd;

pub use appmenu::{AppMenuKind, AppMenuTarget};
pub use clipboard::{ClipboardKind, ClipboardSnapshot, RemoteClipboardRequest};
pub use compositor::{Compositor, CompositorOptions, Frame};
#[cfg(feature = "drm-backend")]
pub use drm::{
    CaptureSessionInfo, DrmBridge, DrmCommand, KeyboardConfig, OutputConfigRequest, OutputInfo,
    OutputModeInfo, OutputTransform, TouchpadConfig, current_drm_bridge, drm_application,
};
pub use element::{ClientWindow, client_window};
pub use gpu::Gpu;
pub use files::DraggedFiles;
pub use grabs::{Hold, HoldPhase, Wish};
pub use input::Input;
pub use keys::set_command_key_style;
pub use screens::{ScreenOutputSpec, ScreenPlace};
pub use seat::Cursor;
pub use toplevel::WindowKind;
pub use windows::{DecorationPolicy, WindowId, WindowInfo};
