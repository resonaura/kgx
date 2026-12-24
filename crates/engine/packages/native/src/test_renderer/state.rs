// SPDX-License-Identifier: Apache-2.0.
//! Each renderer owns one native test application; lookup never leases a sibling's context.
use crate::renderer::KazumiGXView;
use napi::bindgen_prelude::*;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};

pub(super) type StateId = u64;
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

/// Bundles VisualTestAppContext + window handle + view entity.
/// Stored in thread_local because VisualTestAppContext is !Send (Rc<AppCell>).
/// Field order is load-bearing: Rust drops fields in declaration order, and
/// kgx panics at app teardown if an `Entity` handle outlives its `App`.
/// `view` must therefore be declared before `cx`.
pub(super) struct VisualTestState {
    pub(super) view: kgx::Entity<KazumiGXView>,
    pub(super) window: kgx::AnyWindowHandle,
    pub(super) cx: kgx::VisualTestAppContext,
    /// A motion value changed, and no frame shows it yet.
    pub(super) motion_changed: bool,
}

impl VisualTestState {
    fn show_motion(&mut self) -> Result<()> {
        if !std::mem::take(&mut self.motion_changed) {
            return Ok(());
        }
        let view = self.view.clone();
        self.cx
            .update_window(self.window, |_, window, app| {
                view.update(app, |_, cx| cx.notify());
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            })
            .map_err(|error| Error::from_reason(error.to_string()))?;
        self.cx.run_until_parked();
        Ok(())
    }
}

/// Release every `Entity` handle the view is holding, while the `App` is alive.
///
/// The test build enables kgx's leak detector, which panics if a handle
/// outlives its `App`. `<input>` keeps an `Entity<TextEditorState>` in the
/// view's custom element registry, so that panic fires from a thread-local
/// destructor at process exit. macOS never runs this destructor, so the panic
/// only appeared once Windows started running the suite: every test file
/// passed and then the vitest worker died with "Worker exited unexpectedly".
///
/// `drop` runs before the fields are dropped, so `view` and `cx` are both
/// still usable here.
impl Drop for VisualTestState {
    fn drop(&mut self) {
        let view = self.view.clone();
        // Unmount, exactly as React would: empty the tree, then paint one more
        // frame. The registry is not the only owner of the entity. `<input>`
        // installs an `ElementInputHandler` during paint, and a clone of that
        // lives in the window's rendered frame and in the platform window. A
        // frame with nothing in it is what drops those, and it has to happen
        // while the `App` is still alive.
        self.cx.update(|cx| {
            view.update(cx, |view, cx| {
                if let Ok(mut tree) = view.tree.lock() {
                    tree.root_id = None;
                }
                view.custom_registry.destroy_all();
                view.focus_subscriptions.clear();
                view.focus_handles.clear();
                cx.notify();
            });
        });
        // Err only means the window is already gone, which is the state this
        // is trying to reach.
        self.cx
            .update_window(self.window, |_, window, _| window.refresh())
            .ok();
        self.cx.run_until_parked();
    }
}

thread_local! {
    static STATES: RefCell<HashMap<StateId, Rc<RefCell<VisualTestState>>>> = RefCell::new(HashMap::new());
}

pub(super) fn insert(state: VisualTestState) -> Result<StateId> {
    let id = NEXT_ID
        .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |id| id.checked_add(1))
        .map_err(|_| Error::from_reason("Native test renderer identifiers exhausted"))?;
    STATES.with(|pool| pool.borrow_mut().insert(id, Rc::new(RefCell::new(state))));
    Ok(id)
}

pub(super) fn active(id: StateId) -> bool {
    STATES.with(|pool| pool.borrow().contains_key(&id))
}

fn lease<R>(id: StateId, f: impl FnOnce(&mut VisualTestState) -> Result<R>) -> Result<R> {
    // Release the pool borrow before entering KGX. Owner disposal during an update may
    // remove the slot; this local Rc keeps the application alive until its lease ends.
    let owned = STATES
        .with(|pool| pool.borrow().get(&id).cloned())
        .ok_or_else(|| {
            Error::from_reason("Native test renderer is disposed or belongs to another thread")
        })?;
    let mut state = owned
        .try_borrow_mut()
        .map_err(|_| Error::from_reason("Native test renderer is already updating"))?;
    f(&mut state)
}

/// Changes a motion value. A page sets hundreds of them while it mounts, and a window in a test
/// draws at once, so the frame waits for the next call that is about anything else.
pub(super) fn change_motion(
    id: StateId,
    change: impl FnOnce(std::time::Instant) -> Result<bool>,
) -> Result<()> {
    lease(id, |state| {
        let view = state.view.clone();
        let now = state.cx.update(|cx| view.read(cx).clock.now());
        state.motion_changed |= change(now)?;
        Ok(())
    })
}

pub(super) fn with_state<R>(
    id: StateId,
    f: impl FnOnce(
        &mut kgx::VisualTestAppContext,
        kgx::AnyWindowHandle,
        &kgx::Entity<KazumiGXView>,
    ) -> Result<R>,
) -> Result<R> {
    lease(id, |state| {
        state.show_motion()?;
        let VisualTestState {
            cx, window, view, ..
        } = state;
        f(cx, *window, view)
    })
}

pub(super) fn release(id: StateId) {
    // At TLS teardown the pool is already being destroyed; no live slot remains to remove.
    let owned = STATES
        .try_with(|pool| pool.borrow_mut().remove(&id))
        .ok()
        .flatten();
    // Drop outside the pool borrow: KGX teardown can run callbacks and release other owners.
    drop(owned);
}
