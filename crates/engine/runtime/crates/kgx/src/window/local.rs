// SPDX-License-Identifier: Apache-2.0.
//! Persistent, typed extension state belongs to a window rather than the UI thread.
use std::{any::TypeId, rc::Rc};

use super::Window;

impl Window {
    /// State shared by this window's renderer, paint callbacks and input listeners.
    /// Unlike element state, it survives frames in which an element is cached or absent.
    /// The window owns the state; callers may retain cheap handles in their callbacks.
    pub fn local_state<T: Default + 'static>(&self) -> Rc<T> {
        self.local_states
            .borrow_mut()
            .entry(TypeId::of::<T>())
            .or_insert_with(|| Box::new(Rc::new(T::default())))
            .downcast_ref::<Rc<T>>()
            .expect("window-local state is indexed by its concrete type")
            .clone()
    }
}
