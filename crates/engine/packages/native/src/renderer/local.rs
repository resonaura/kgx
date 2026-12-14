// SPDX-License-Identifier: Apache-2.0.
//! A field accessor carries no mutable global state: every read names its owning window.
use kgx::Window;
use std::cell::RefCell;

pub(crate) struct WindowField<S, T> {
    get: fn(&S) -> &RefCell<T>,
}

impl<S: Default + 'static, T: 'static> WindowField<S, T> {
    pub(crate) const fn new(get: fn(&S) -> &RefCell<T>) -> Self {
        Self { get }
    }

    pub(crate) fn with<R>(&self, window: &Window, read: impl FnOnce(&RefCell<T>) -> R) -> R {
        let state = window.local_state::<S>();
        read((self.get)(&state))
    }
}
