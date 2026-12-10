#![cfg(target_os = "macos")]
//! Shared Apple platform support for KGX.
//!
//! This crate contains the Metal renderer and GPU resource management shared
//! by KGX's Apple platform backends.

mod metal_atlas;
pub mod metal_compositor;
pub mod metal_renderer;
