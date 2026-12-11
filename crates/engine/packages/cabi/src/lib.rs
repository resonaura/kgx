/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Unified C99 ABI for KazumiGX themes, charts, fonts, and native GPU windows.

pub mod chart;
pub mod error;
pub mod theme;
pub mod window;

use std::os::raw::c_char;

pub const KGX_ABI_VERSION: u32 = 1;
static VERSION_STR: &[u8] = concat!(env!("CARGO_PKG_VERSION"), "\0").as_bytes();

#[unsafe(no_mangle)]
pub extern "C" fn kgx_abi_version() -> u32 {
    KGX_ABI_VERSION
}

#[unsafe(no_mangle)]
pub extern "C" fn kgx_version_string() -> *const c_char {
    VERSION_STR.as_ptr() as *const c_char
}
