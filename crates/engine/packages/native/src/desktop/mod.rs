// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The Wayland compositor of KGX for shells written in JavaScript (ADR 0010, K10.4).
//!
//! `@kgx/compositor` starts it inside the window of a renderer. From then on JavaScript hears
//! about every change of the windows as JSON, answers with [`Command`]s, and shows a window as
//! the element `client-window`. The clients, their input and their pixels stay in Rust.
//!
//! Only builds for Linux with the feature `compositor` have it. In others the methods throw.

mod binding;
#[cfg(all(target_os = "linux", feature = "compositor"))]
mod clipboard;
mod command;
#[cfg(all(target_os = "linux", feature = "compositor"))]
mod drm_state;
#[cfg(all(target_os = "linux", feature = "compositor"))]
mod element;
#[cfg(all(target_os = "linux", feature = "compositor"))]
mod session;

#[cfg(all(target_os = "linux", feature = "compositor"))]
pub(crate) use element::ClientWindowFactory;
