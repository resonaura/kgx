// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The renderer's compositor methods.

use napi::bindgen_prelude::{Error, Function, Result};
use napi_derive::napi;

use crate::renderer::KazumiGXRenderer;

#[cfg(not(all(target_os = "linux", feature = "compositor")))]
const UNAVAILABLE: &str =
    "This build of @kgx/native has no compositor: it needs Linux and the feature `compositor`";

#[napi]
impl KazumiGXRenderer {
    /// Whether this build can show the windows of other programs.
    #[napi]
    pub fn has_compositor(&self) -> bool {
        cfg!(all(target_os = "linux", feature = "compositor"))
    }

    /// Start the Wayland compositor inside this renderer's window, and XWayland with it when
    /// `x11` is true. `callback` gets the state as JSON now and after each change; when it does
    /// not start, the state has an `error`. A renderer has one compositor.
    #[napi(ts_args_type = "callback: (state: string) => void, x11: boolean")]
    pub fn start_compositor(&self, callback: Function<String, ()>, x11: bool) -> Result<()> {
        #[cfg(all(target_os = "linux", feature = "compositor"))]
        {
            let callback = callback
                .build_threadsafe_function()
                .callee_handled::<false>()
                .weak::<true>()
                .build()?;
            let report = move |state: String| {
                callback.call(
                    state,
                    napi::threadsafe_function::ThreadsafeFunctionCallMode::NonBlocking,
                );
            };
            self.send_ui_command(crate::renderer::UiCommand::UpdateApp(Box::new(
                move |cx| super::session::start(Box::new(report), x11, cx),
            )))
        }
        #[cfg(not(all(target_os = "linux", feature = "compositor")))]
        {
            let _ = (callback, x11);
            Err(Error::from_reason(UNAVAILABLE))
        }
    }

    /// Ask the compositor for something, as JSON from `@kgx/compositor`.
    #[napi]
    pub fn send_compositor_command(&self, json: String) -> Result<()> {
        let command = super::command::parse(&json).map_err(Error::from_reason)?;
        #[cfg(all(target_os = "linux", feature = "compositor"))]
        return self.send_ui_command(crate::renderer::UiCommand::UpdateApp(Box::new(
            move |cx| super::session::act(command, cx),
        )));
        #[cfg(not(all(target_os = "linux", feature = "compositor")))]
        {
            let _ = command;
            Err(Error::from_reason(UNAVAILABLE))
        }
    }

    /// End the compositor. Its clients lose their display.
    #[napi]
    pub fn stop_compositor(&self) -> Result<()> {
        #[cfg(all(target_os = "linux", feature = "compositor"))]
        return self.send_ui_command(crate::renderer::UiCommand::UpdateApp(Box::new(
            super::session::stop,
        )));
        #[cfg(not(all(target_os = "linux", feature = "compositor")))]
        Err(Error::from_reason(UNAVAILABLE))
    }

    /// Current global DRM pointer position in logical desktop coordinates, if available.
    #[napi]
    pub fn pointer_position(&self) -> Option<Vec<f64>> {
        #[cfg(all(target_os = "linux", feature = "drm-backend"))]
        {
            kgx_compositor::drm::current_pointer_pos().map(|(x, y)| vec![x, y])
        }
        #[cfg(not(all(target_os = "linux", feature = "drm-backend")))]
        {
            None
        }
    }
}
