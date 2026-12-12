// SPDX-License-Identifier: Apache-2.0
//! macOS launch URLs, registered before AppKit starts and buffered for JavaScript.

#[cfg(any(target_os = "macos", test))]
mod queue;

#[cfg(target_os = "macos")]
thread_local! {
    static EVENTS: std::cell::RefCell<queue::OpenUrls> = Default::default();
}

#[cfg(target_os = "macos")]
pub(crate) fn install(app: &kgx::Application) {
    EVENTS.with(|events| *events.borrow_mut() = queue::OpenUrls::default());
    app.on_open_urls(|urls| {
        if let Err(error) = EVENTS.with(|events| events.borrow_mut().record(urls)) {
            // Never log the URLs: they can contain credentials or private paths.
            log::warn!("Could not deliver application launch URLs: {error}");
        }
    });
}

use crate::renderer::KazumiGXRenderer;
use napi::bindgen_prelude::{Error, Function, Result};
use napi_derive::napi;

#[napi]
impl KazumiGXRenderer {
    /// macOS URL/file events, buffered since initialization (256 URLs, 32 KiB each).
    /// Replaces the one application handler; null detaches it. Initialize the renderer first.
    #[napi(ts_args_type = "callback: ((urls: string[]) => void) | null")]
    pub fn on_open_urls(&self, callback: Option<Function<Vec<String>, ()>>) -> Result<()> {
        #[cfg(target_os = "macos")]
        {
            if callback.is_some() {
                crate::renderer::with_app_raw(|_| ()).map_err(Error::from_reason)?;
            }
            let sink: Option<queue::Sink> = if let Some(callback) = callback {
                let callback = callback
                    .build_threadsafe_function()
                    .callee_handled::<false>()
                    .weak::<true>()
                    .build()?;
                Some(Box::new(move |urls| {
                    let status = callback.call(
                        urls,
                        napi::threadsafe_function::ThreadsafeFunctionCallMode::NonBlocking,
                    );
                    if status == napi::Status::Ok {
                        Ok(())
                    } else {
                        Err(format!("JavaScript callback queue returned {status:?}"))
                    }
                }))
            } else {
                None
            };
            EVENTS
                .with(|events| events.borrow_mut().subscribe(sink))
                .map_err(Error::from_reason)
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = callback;
            Err(Error::from_reason(
                "macOS open-URL events are unavailable on this operating system",
            ))
        }
    }
}
