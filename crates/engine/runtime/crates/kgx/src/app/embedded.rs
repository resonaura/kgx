// SPDX-License-Identifier: Apache-2.0.
use super::{App, ApplicationHandle, AsyncApp};

impl ApplicationHandle {
    /// Invoke `f` with the app context. Must not be called re-entrantly from code that
    /// is already inside an update; the app state is a `RefCell` and will panic on a
    /// double borrow.
    pub fn update<R>(&self, f: impl FnOnce(&mut App) -> R) -> R {
        let cx = &mut *self.app.borrow_mut();
        f(cx)
    }

    /// Try an update without panicking if an event callback already borrowed the app.
    /// A busy result lets an embedder defer disposal until the enclosing update returns.
    pub fn try_update<R>(
        &self,
        f: impl FnOnce(&mut App) -> R,
    ) -> std::result::Result<R, std::cell::BorrowMutError> {
        let mut cx = self.app.try_borrow_mut()?;
        Ok(f(&mut cx))
    }

    /// An [`AsyncApp`] for use across await points. It holds the app weakly; keeping the
    /// app alive remains this handle's job.
    pub fn to_async(&self) -> AsyncApp {
        self.update(|cx| cx.to_async())
    }
}

#[cfg(test)]
mod tests {
    use super::ApplicationHandle;
    use crate::{self as kgx, TestAppContext};
    use std::cell::Cell;

    #[kgx::test]
    fn busy_embedded_update_skips_callback_and_recovers(cx: &mut TestAppContext) {
        let handle = ApplicationHandle {
            app: cx.app.clone(),
        };
        let calls = Cell::new(0);
        handle.try_update(|_| calls.set(calls.get() + 1)).unwrap();
        handle.update(|_| {
            assert!(handle.try_update(|_| calls.set(calls.get() + 1)).is_err());
        });
        assert_eq!(calls.get(), 1, "A busy update must not invoke its callback");
        handle.try_update(|_| calls.set(calls.get() + 1)).unwrap();
        assert_eq!(
            calls.get(),
            2,
            "The handle must work after the enclosing update returns"
        );
    }
}
