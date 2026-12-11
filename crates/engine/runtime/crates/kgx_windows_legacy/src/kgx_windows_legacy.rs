/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Self-contained NT 5.1+ (`Windows XP SP3` – `Windows 7+`) KGX platform and tiered renderer.
//!
//! Keeps `kgx_windows` untouched for modern Windows 10/11 while providing:
//! - Pure-Rust text shaping & rasterization via `kgx_cosmic_text`.
//! - Classic NT 5.1 Win32 windowing, IMM32 IME, clipboard, dialogs, notifications, and VSync.
//! - Tier-3 tile-parallel CPU rasterizer (`kgx_soft`) + GDI `CreateDIBSection`/`BitBlt` presenter.
//! - Runtime capability probing via `LoadLibraryW` (never static IAT) for D3D9/OpenGL.

pub mod dispatcher;
pub mod fonts;
pub mod renderer;

#[cfg(target_os = "windows")]
pub mod win32;

#[cfg(target_os = "windows")]
pub use win32::LegacyWindowsPlatform;
