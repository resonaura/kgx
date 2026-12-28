/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::ffi::{c_void, CString};
use std::os::raw::c_char;
use std::ptr;
use std::sync::{Arc, Mutex};

use serde::Deserialize;

use crate::error::{
    c_str_opt, c_str_req, catch_ptr, catch_status, into_c_string, set_last_error, KgxStatus,
    KGX_ERR_INVALID_ARG, KGX_ERR_WINDOW, KGX_OK,
};

pub type KgxEventCb = Option<unsafe extern "C" fn(*const c_char, *mut c_void)>;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowInitOptions {
    title: Option<String>,
    app_name: Option<String>,
    width: Option<f64>,
    height: Option<f64>,
    min_width: Option<f64>,
    min_height: Option<f64>,
    resizable: Option<bool>,
    maximized: Option<bool>,
    fullscreen: Option<bool>,
    transparent: Option<bool>,
    titlebar_transparent: Option<bool>,
    /// `"client"` or `"server"`: who draws the frame of the window on Linux.
    decorations: Option<String>,
    window_background: Option<String>,
    focus: Option<bool>,
    show: Option<bool>,
    app_id: Option<String>,
    terminal: Option<bool>,
}

#[cfg(feature = "native-window")]
impl WindowInitOptions {
    fn into_native(self) -> kgx_native::WindowOptions {
        kgx_native::WindowOptions {
            title: self.title,
            app_name: self.app_name,
            width: self.width,
            height: self.height,
            min_width: self.min_width,
            min_height: self.min_height,
            resizable: self.resizable,
            maximized: self.maximized,
            fullscreen: self.fullscreen,
            transparent: self.transparent,
            titlebar_transparent: self.titlebar_transparent,
            decorations: self.decorations,
            window_background: self.window_background,
            traffic_light_x: None,
            traffic_light_y: None,
            focus: self.focus,
            show: self.show,
            app_id: self.app_id,
            layer_shell: None,
            terminal: self.terminal,
        }
    }
}

struct CallbackSlot {
    cb: KgxEventCb,
    user_data: usize,
}

pub struct KgxWindow {
    #[cfg(feature = "native-window")]
    renderer: kgx_native::EmbeddedKazumiGXRenderer,
    callback: Arc<Mutex<CallbackSlot>>,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_new(
    options_json: *const c_char,
    headless: bool,
) -> *mut KgxWindow {
    catch_ptr(|| {
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (options_json, headless);
            set_last_error("kgx_c was built without the 'native-window' feature");
            return ptr::null_mut();
        }
        #[cfg(feature = "native-window")]
        {
            let opts = match unsafe { c_str_opt(options_json) } {
                Ok(Some(raw)) if !raw.trim().is_empty() => {
                    match serde_json::from_str::<WindowInitOptions>(raw) {
                        Ok(o) => Some(o.into_native()),
                        Err(e) => {
                            set_last_error(format!("invalid window options JSON: {e}"));
                            return ptr::null_mut();
                        }
                    }
                }
                Ok(_) => None,
                Err(e) => {
                    set_last_error(e);
                    return ptr::null_mut();
                }
            };

            let callback = Arc::new(Mutex::new(CallbackSlot {
                cb: None,
                user_data: 0,
            }));
            let cb_ref = callback.clone();
            let event_cb: kgx_native::EventCallback = Arc::new(move |payload| {
                let (cb, ud) = {
                    let guard = cb_ref.lock().unwrap();
                    (guard.cb, guard.user_data)
                };
                if let Some(f) = cb {
                    if let Ok(json) = serde_json::to_string(&payload) {
                        if let Ok(cs) = CString::new(json.replace('\0', " ")) {
                            unsafe { f(cs.as_ptr(), ud as *mut c_void) };
                        }
                    }
                }
            });

            let renderer = if headless {
                kgx_native::EmbeddedKazumiGXRenderer::new_headless(Some(event_cb))
            } else {
                kgx_native::EmbeddedKazumiGXRenderer::new(Some(event_cb))
            };
            if let Err(err) = renderer.init(opts) {
                set_last_error(err);
                return ptr::null_mut();
            }
            Box::into_raw(Box::new(KgxWindow { renderer, callback }))
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_set_event_callback(
    win: *mut KgxWindow,
    callback: KgxEventCb,
    user_data: *mut c_void,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_mut() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        let mut slot = win.callback.lock().unwrap();
        slot.cb = callback;
        slot.user_data = user_data as usize;
        KGX_OK
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_apply_batch(
    win: *mut KgxWindow,
    batch_json: *const c_char,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        let raw = match unsafe { c_str_req(batch_json, "batch_json") } {
            Ok(s) => s,
            Err(e) => {
                set_last_error(e);
                return KGX_ERR_INVALID_ARG;
            }
        };
        #[cfg(feature = "native-window")]
        match win.renderer.apply_batch(raw) {
            Ok(_) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, raw);
            set_last_error("native-window feature disabled");
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_set_image_rgba(
    win: *mut KgxWindow,
    element_id: u64,
    width: u32,
    height: u32,
    rgba: *const u8,
    len: usize,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        if rgba.is_null() || len == 0 {
            set_last_error("rgba buffer must be non-null and non-empty");
            return KGX_ERR_INVALID_ARG;
        }
        let bytes = unsafe { std::slice::from_raw_parts(rgba, len) };
        #[cfg(feature = "native-window")]
        match win.renderer.set_image_pixels(
            element_id as f64,
            f64::from(width),
            f64::from(height),
            bytes,
            Some("rgba"),
        ) {
            Ok(()) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, element_id, width, height, bytes);
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_set_image_encoded(
    win: *mut KgxWindow,
    element_id: u64,
    bytes: *const u8,
    len: usize,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        if bytes.is_null() || len == 0 {
            set_last_error("encoded image buffer must be non-null and non-empty");
            return KGX_ERR_INVALID_ARG;
        }
        let data = unsafe { std::slice::from_raw_parts(bytes, len) }.to_vec();
        #[cfg(feature = "native-window")]
        match win.renderer.set_image(element_id as f64, data) {
            Ok(()) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, element_id, data);
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_register_font(
    win: *mut KgxWindow,
    bytes: *const u8,
    len: usize,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        if bytes.is_null() || len == 0 {
            set_last_error("font buffer must be non-null and non-empty");
            return KGX_ERR_INVALID_ARG;
        }
        let data = unsafe { std::slice::from_raw_parts(bytes, len) }.to_vec();
        #[cfg(feature = "native-window")]
        match win.renderer.register_font(data) {
            Ok(()) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, data);
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_list_fonts_json(win: *const KgxWindow) -> *mut c_char {
    catch_ptr(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return ptr::null_mut();
        };
        #[cfg(feature = "native-window")]
        match win.renderer.list_fonts() {
            Ok(fonts) => match serde_json::to_string(&fonts) {
                Ok(json) => into_c_string(json),
                Err(e) => {
                    set_last_error(format!("failed to serialize fonts: {e}"));
                    ptr::null_mut()
                }
            },
            Err(e) => {
                set_last_error(e);
                ptr::null_mut()
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = win;
            ptr::null_mut()
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_get_text_json(win: *const KgxWindow) -> *mut c_char {
    catch_ptr(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return ptr::null_mut();
        };
        #[cfg(feature = "native-window")]
        {
            let texts = win.renderer.get_all_text();
            match serde_json::to_string(&texts) {
                Ok(json) => into_c_string(json),
                Err(e) => {
                    set_last_error(format!("failed to serialize text: {e}"));
                    ptr::null_mut()
                }
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = win;
            ptr::null_mut()
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_tick(win: *mut KgxWindow) -> i32 {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return -KGX_ERR_INVALID_ARG;
        };
        #[cfg(feature = "native-window")]
        match win.renderer.tick() {
            Ok(true) => 1,
            Ok(false) => 0,
            Err(e) => {
                set_last_error(e);
                -KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = win;
            -KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_get_size(
    win: *const KgxWindow,
    out_width: *mut f64,
    out_height: *mut f64,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        #[cfg(feature = "native-window")]
        match win.renderer.get_window_size(None) {
            Ok(size) => {
                if !out_width.is_null() {
                    unsafe { *out_width = size.width };
                }
                if !out_height.is_null() {
                    unsafe { *out_height = size.height };
                }
                KGX_OK
            }
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, out_width, out_height);
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_set_title(
    win: *mut KgxWindow,
    title: *const c_char,
) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        let title = match unsafe { c_str_req(title, "title") } {
            Ok(s) => s.to_string(),
            Err(e) => {
                set_last_error(e);
                return KGX_ERR_INVALID_ARG;
            }
        };
        #[cfg(feature = "native-window")]
        match win.renderer.set_window_title(title) {
            Ok(()) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = (win, title);
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_activate(win: *mut KgxWindow) -> KgxStatus {
    catch_status(|| {
        let Some(win) = (unsafe { win.as_ref() }) else {
            set_last_error("window handle is null");
            return KGX_ERR_INVALID_ARG;
        };
        #[cfg(feature = "native-window")]
        match win.renderer.activate_window() {
            Ok(()) => KGX_OK,
            Err(e) => {
                set_last_error(e);
                KGX_ERR_WINDOW
            }
        }
        #[cfg(not(feature = "native-window"))]
        {
            let _ = win;
            KGX_ERR_WINDOW
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_stop_headless(win: *mut KgxWindow) {
    if let Some(win) = unsafe { win.as_ref() } {
        #[cfg(feature = "native-window")]
        win.renderer.stop_headless();
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn kgx_window_free(win: *mut KgxWindow) {
    if !win.is_null() {
        let _ = unsafe { Box::from_raw(win) };
    }
}
