/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::os::raw::c_char;
use std::ptr;

use kgx_charts::ThemeData;

use crate::error::{
    c_str_opt, c_str_req, catch_ptr, catch_status, into_c_string, set_last_error,
    status_from_chart_error, KgxStatus, KGX_ERR_INVALID_ARG, KGX_OK,
};

pub struct KgxTheme {
    pub(crate) data: ThemeData,
}

#[unsafe(no_mangle)]
pub extern "C" fn kgx_theme_list_json() -> *mut c_char {
    catch_ptr(|| match serde_json::to_string(&ThemeData::list_builtins()) {
        Ok(json) => into_c_string(json),
        Err(e) => {
            set_last_error(format!("failed to serialize theme list: {e}"));
            ptr::null_mut()
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_theme_load(
    name: *const c_char,
    appearance: *const c_char,
) -> *mut KgxTheme {
    catch_ptr(|| {
        let name = match unsafe { c_str_opt(name) } {
            Ok(v) => v.unwrap_or("mizu"),
            Err(e) => {
                set_last_error(e);
                return ptr::null_mut();
            }
        };
        let appearance = match unsafe { c_str_opt(appearance) } {
            Ok(v) => v.filter(|s| !s.is_empty()),
            Err(e) => {
                set_last_error(e);
                return ptr::null_mut();
            }
        };
        match ThemeData::builtin(name, appearance) {
            Ok(theme) => Box::into_raw(Box::new(KgxTheme {
                data: theme.clone(),
            })),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_theme_from_json(json: *const c_char) -> *mut KgxTheme {
    catch_ptr(|| {
        let raw = match unsafe { c_str_req(json, "json") } {
            Ok(s) => s,
            Err(e) => {
                set_last_error(e);
                return ptr::null_mut();
            }
        };
        match ThemeData::from_json(raw) {
            Ok(data) => Box::into_raw(Box::new(KgxTheme { data })),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_theme_to_json(theme: *const KgxTheme) -> *mut c_char {
    catch_ptr(|| {
        let Some(theme) = (unsafe { theme.as_ref() }) else {
            set_last_error("theme handle is null");
            return ptr::null_mut();
        };
        match theme.data.to_json() {
            Ok(json) => into_c_string(json),
            Err(err) => {
                status_from_chart_error(err);
                ptr::null_mut()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_theme_color_rgba(
    theme: *const KgxTheme,
    token: *const c_char,
    out_r: *mut u8,
    out_g: *mut u8,
    out_b: *mut u8,
    out_a: *mut f64,
) -> KgxStatus {
    catch_status(|| {
        let Some(theme) = (unsafe { theme.as_ref() }) else {
            set_last_error("theme handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        let token = match unsafe { c_str_req(token, "token") } {
            Ok(s) => s,
            Err(e) => {
                set_last_error(e);
                return KGX_ERR_INVALID_ARG;
            }
        };
        let Some(color) = theme.data.color(token) else {
            set_last_error(format!("theme '{}' has no color token '{token}'", theme.data.id));
            return KGX_ERR_INVALID_ARG;
        };
        if !out_r.is_null() {
            unsafe { *out_r = color.r_u8() };
        }
        if !out_g.is_null() {
            unsafe { *out_g = color.g_u8() };
        }
        if !out_b.is_null() {
            unsafe { *out_b = color.b_u8() };
        }
        if !out_a.is_null() {
            unsafe { *out_a = color.alpha() };
        }
        KGX_OK
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_theme_free(theme: *mut KgxTheme) {
    if !theme.is_null() {
        let _ = unsafe { Box::from_raw(theme) };
    }
}
