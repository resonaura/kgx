//! Any number of windows in one process (K9.10a). Windows and Linux give each renderer its own
//! UI thread and window already; macOS shares one application (see `mac`).

#[cfg(feature = "napi-binding")]
mod binding;
#[cfg(target_os = "macos")]
mod mac;
#[cfg(target_os = "macos")]
mod dispose;

#[cfg(target_os = "macos")]
pub(crate) use mac::*;
