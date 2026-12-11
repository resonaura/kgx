/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::cell::RefCell;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::ptr;

use kgx_charts::ChartError;

pub type KgxStatus = i32;

pub const KGX_OK: KgxStatus = 0;
pub const KGX_ERR_INVALID_ARG: KgxStatus = 1;
pub const KGX_ERR_UNKNOWN_THEME: KgxStatus = 2;
pub const KGX_ERR_RENDER: KgxStatus = 3;
pub const KGX_ERR_WINDOW: KgxStatus = 4;
pub const KGX_ERR_INTERNAL: KgxStatus = 5;

#[repr(C)]
pub struct KgxBytes {
    pub data: *mut u8,
    pub len: usize,
}

impl KgxBytes {
    pub const fn empty() -> Self {
        Self {
            data: ptr::null_mut(),
            len: 0,
        }
    }

    pub fn from_vec(bytes: Vec<u8>) -> Self {
        let mut boxed = bytes.into_boxed_slice();
        let len = boxed.len();
        let data = boxed.as_mut_ptr();
        std::mem::forget(boxed);
        Self { data, len }
    }
}

#[repr(C)]
pub struct KgxRgba {
    pub data: *mut u8,
    pub len: usize,
    pub width: u32,
    pub height: u32,
}

impl KgxRgba {
    pub const fn empty() -> Self {
        Self {
            data: ptr::null_mut(),
            len: 0,
            width: 0,
            height: 0,
        }
    }

    pub fn from_parts(width: u32, height: u32, bytes: Vec<u8>) -> Self {
        let mut boxed = bytes.into_boxed_slice();
        let len = boxed.len();
        let data = boxed.as_mut_ptr();
        std::mem::forget(boxed);
        Self {
            data,
            len,
            width,
            height,
        }
    }
}

thread_local! {
    static LAST_ERROR: RefCell<Option<CString>> = const { RefCell::new(None) };
}

pub fn set_last_error(message: impl Into<String>) {
    let msg = message.into().replace('\0', " ");
    LAST_ERROR.with(|slot| {
        *slot.borrow_mut() = CString::new(msg).ok();
    });
}

pub fn clear_last_error() {
    LAST_ERROR.with(|slot| {
        *slot.borrow_mut() = None;
    });
}

pub fn last_error_ptr() -> *const c_char {
    LAST_ERROR.with(|slot| match slot.borrow().as_ref() {
        Some(s) => s.as_ptr(),
        None => ptr::null(),
    })
}

pub fn status_from_chart_error(err: ChartError) -> KgxStatus {
    let code = match &err {
        ChartError::UnknownTheme(_) => KGX_ERR_UNKNOWN_THEME,
        ChartError::InvalidInput(_) => KGX_ERR_INVALID_ARG,
        ChartError::Render(_) => KGX_ERR_RENDER,
    };
    set_last_error(err.to_string());
    code
}

pub fn into_c_string(s: String) -> *mut c_char {
    let clean = s.replace('\0', " ");
    match CString::new(clean) {
        Ok(cs) => cs.into_raw(),
        Err(_) => {
            set_last_error("failed to allocate C string");
            ptr::null_mut()
        }
    }
}

/// # Safety
/// `ptr` must be null or a valid NUL-terminated UTF-8 string.
pub unsafe fn c_str_opt<'a>(ptr: *const c_char) -> Result<Option<&'a str>, String> {
    if ptr.is_null() {
        return Ok(None);
    }
    let s = unsafe { CStr::from_ptr(ptr) }
        .to_str()
        .map_err(|e| format!("invalid UTF-8 string: {e}"))?;
    Ok(Some(s))
}

/// # Safety
/// `ptr` must be a valid non-null NUL-terminated UTF-8 string.
pub unsafe fn c_str_req<'a>(ptr: *const c_char, name: &str) -> Result<&'a str, String> {
    match unsafe { c_str_opt(ptr)? } {
        Some(s) => Ok(s),
        None => Err(format!("argument '{name}' must not be null")),
    }
}

pub fn catch_status<F: FnOnce() -> KgxStatus>(f: F) -> KgxStatus {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(status) => status,
        Err(_) => {
            set_last_error("internal panic inside kgx_c");
            KGX_ERR_INTERNAL
        }
    }
}

pub fn catch_ptr<T, F: FnOnce() -> *mut T>(f: F) -> *mut T {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(p) => p,
        Err(_) => {
            set_last_error("internal panic inside kgx_c");
            ptr::null_mut()
        }
    }
}

pub fn catch_bytes<F: FnOnce() -> KgxBytes>(f: F) -> KgxBytes {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(b) => b,
        Err(_) => {
            set_last_error("internal panic inside kgx_c");
            KgxBytes::empty()
        }
    }
}

pub fn catch_rgba<F: FnOnce() -> KgxRgba>(f: F) -> KgxRgba {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(r) => r,
        Err(_) => {
            set_last_error("internal panic inside kgx_c");
            KgxRgba::empty()
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn kgx_last_error() -> *const c_char {
    last_error_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn kgx_clear_error() {
    clear_last_error();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_string_free(ptr: *mut c_char) {
    if !ptr.is_null() {
        let _ = unsafe { CString::from_raw(ptr) };
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_bytes_free(bytes: KgxBytes) {
    if !bytes.data.is_null() {
        let slice = ptr::slice_from_raw_parts_mut(bytes.data, bytes.len);
        let _ = unsafe { Box::from_raw(slice) };
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_rgba_free(rgba: KgxRgba) {
    if !rgba.data.is_null() {
        let slice = ptr::slice_from_raw_parts_mut(rgba.data, rgba.len);
        let _ = unsafe { Box::from_raw(slice) };
    }
}
