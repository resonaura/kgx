// SPDX-License-Identifier: Apache-2.0.
//! Renderer destruction may happen inside an event callback while the app is borrowed.
use super::WindowSlot;
use crate::renderer::KGX_APP;
use kgx::AnyWindowHandle;
use std::cell::RefCell;

thread_local! {
    static PENDING: RefCell<Vec<AnyWindowHandle>> = const { RefCell::new(Vec::new()) };
}

/// Returns false only while an enclosing application update prevents closing the window.
fn close(handle: AnyWindowHandle) -> Result<bool, String> {
    KGX_APP
        .try_with(|stored| {
            let stored = stored.borrow();
            let app = stored
                .as_ref()
                .ok_or("KGX application is not initialized")?;
            match app.try_update(|cx| handle.update(cx, |_, window, _| window.remove_window())) {
                Ok(result) => result.map(|_| true).map_err(|error| error.to_string()),
                Err(_) => Ok(false),
            }
        })
        .unwrap_or(Ok(true)) // The app's TLS is already gone during thread teardown.
}

fn dispose(handle: AnyWindowHandle) {
    match close(handle) {
        Ok(true) => {}
        Ok(false) => {
            if PENDING
                .try_with(|pending| pending.borrow_mut().push(handle))
                .is_err()
            {
                log::error!("Cannot defer window disposal during thread teardown");
            }
        }
        Err(error) => log::error!("Failed to dispose renderer window: {error}"),
    }
}

pub(super) fn window(slot: &WindowSlot) {
    let handle = slot.lock().unwrap().take();
    if let Some(handle) = handle {
        dispose(handle.into());
    }
}

/// Pumping occurs outside the borrowed app, before and after AppKit callbacks run.
pub(super) fn flush() {
    let pending = PENDING.with(|pending| std::mem::take(&mut *pending.borrow_mut()));
    for handle in pending {
        dispose(handle);
    }
}
