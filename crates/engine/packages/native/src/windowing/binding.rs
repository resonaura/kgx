//! Window control for `KazumiGXRenderer` on every OS: close a window on request, tell whether
//! it is still open, and keep the app running after the last window closes.

use napi::bindgen_prelude::{Error, Result};
use napi_derive::napi;

use crate::renderer::KazumiGXRenderer;
#[cfg(target_os = "macos")]
use crate::renderer::KazumiGXView;
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
use crate::renderer::UiCommand;

#[cfg(target_os = "macos")]
impl KazumiGXRenderer {
    fn ensure_window_initialized(&self) -> Result<()> {
        if !self.is_initialized() {
            return Err(Error::from_reason("KGX window is not initialized"));
        }
        Ok(())
    }

    pub(crate) fn update_window<R>(
        &self,
        update: impl FnOnce(&mut KazumiGXView, &mut kgx::Window, &mut kgx::Context<KazumiGXView>) -> R,
    ) -> Result<R> {
        self.ensure_window_initialized()?;
        super::update_window_raw(&self.window, update).map_err(Error::from_reason)
    }

    // Input handlers can update KazumiGXView, so dispatch without leasing the root view.
    pub(crate) fn update_window_without_view<R>(
        &self,
        update: impl FnOnce(&mut kgx::Window, &mut kgx::App) -> R,
    ) -> Result<R> {
        self.ensure_window_initialized()?;
        super::update_window_without_view_raw(&self.window, update).map_err(Error::from_reason)
    }

    pub(crate) fn invalidate_window(&self) -> Result<()> {
        self.ensure_window_initialized()?;
        super::invalidate_window_raw(&self.window).map_err(Error::from_reason)
    }
}

#[napi]
impl KazumiGXRenderer {
    /// Close this renderer's window; other windows stay open. Returns false when it was not
    /// open. The app quits with its last window unless `setKeepRunning(true)` was called.
    #[napi]
    pub fn close_window(&self) -> Result<bool> {
        #[cfg(target_os = "macos")]
        return super::close_window_raw(&self.window).map_err(Error::from_reason);
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            // Each renderer runs its own application with this one window on its UI thread.
            if !self.is_window_open() {
                return Ok(false);
            }
            self.send_ui_command(UiCommand::UpdateApp(Box::new(|cx| {
                for window in cx.windows() {
                    window
                        .update(cx, |_, window, _| window.remove_window())
                        .ok();
                }
            })))?;
            return Ok(true);
        }
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "This operating system has no KGX windows",
        ))
    }

    /// Whether this renderer's window is open: false before `init` and after it closed, by the
    /// user or by `closeWindow`.
    #[napi]
    pub fn is_window_open(&self) -> bool {
        #[cfg(target_os = "macos")]
        return super::is_window_open(&self.window);
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.ui_running.load(std::sync::atomic::Ordering::Acquire);
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        false
    }

    /// Keep the app running after its last window closes (true), or quit with it (false, the
    /// default). On Windows and Linux every window has its own UI thread and the process runs
    /// on regardless, so this changes nothing there.
    #[napi]
    pub fn set_keep_running(&self, keep: bool) -> Result<()> {
        #[cfg(target_os = "macos")]
        return super::set_keep_running(keep).map_err(Error::from_reason);
        #[cfg(not(target_os = "macos"))]
        {
            let _ = keep;
            Ok(())
        }
    }
}
