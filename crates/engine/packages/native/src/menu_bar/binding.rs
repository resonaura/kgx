//! The renderer's application menu methods.

use crate::renderer::KazumiGXRenderer;
use napi::bindgen_prelude::{Error, Function, Result};
use napi_derive::napi;

#[napi]
impl KazumiGXRenderer {
    /// Replace the macOS menu bar with menus that `@kgx/app` validated and
    /// sent as JSON, and their accelerators. Other systems have no menu bar
    /// for the engine to fill, so this throws there; `@kgx/ui` draws it.
    #[napi]
    pub fn set_application_menu(&self, json: String) -> Result<()> {
        let entries = super::parse(&json).map_err(Error::from_reason)?;
        #[cfg(target_os = "macos")]
        return crate::renderer::with_app_raw(|cx| super::set(&entries, cx))
            .and_then(|result| result)
            .map_err(Error::from_reason);
        #[cfg(not(target_os = "macos"))]
        {
            let _ = entries;
            Err(Error::from_reason(
                "Only macOS has a menu bar for the engine; @kgx/ui draws the application menu",
            ))
        }
    }

    /// Call `callback` with the id of each application menu item chosen.
    /// A later call replaces the handler.
    #[napi(ts_args_type = "callback: (id: string) => void")]
    pub fn on_application_menu(&self, callback: Function<String, ()>) -> Result<()> {
        let callback = callback
            .build_threadsafe_function()
            .callee_handled::<false>()
            .weak::<true>()
            .build()?;
        #[cfg(target_os = "macos")]
        return crate::renderer::with_app_raw(move |cx| {
            cx.on_action(move |choice: &super::mac::MenuChoice, _cx| {
                callback.call(
                    choice.id.to_string(),
                    napi::threadsafe_function::ThreadsafeFunctionCallMode::NonBlocking,
                );
            });
        })
        .map_err(Error::from_reason);
        #[cfg(not(target_os = "macos"))]
        {
            let _ = callback;
            Err(Error::from_reason(
                "Only macOS has a menu bar for the engine",
            ))
        }
    }
}
