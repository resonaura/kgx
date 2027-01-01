// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Native `ext-session-lock-v1`, `ext-idle-notify-v1`, and Rust-level lock gate (ADR 0010 §7).
//!
//! When the session is locked — either by an `ext-session-lock-v1` client (such as YuzuOS's
//! `lock/guard`) or directly by the shell — Rust immediately blocks all ordinary client input,
//! suppresses all client windows and direct scanout, and keeps every output locked even if the
//! lock client or JavaScript shell crashes.

use std::collections::HashMap;

use smithay::input::Seat;
use smithay::output::Output;
use smithay::reexports::wayland_server::protocol::wl_output::WlOutput;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::{Logical, Point, SERIAL_COUNTER};
use smithay::wayland::idle_notify::{IdleNotifierHandler, IdleNotifierState};
use smithay::wayland::session_lock::{
    LockSurface, SessionLockHandler, SessionLockManagerState, SessionLocker,
};
use smithay::{delegate_idle_notify, delegate_session_lock};

use crate::focus::KeyboardFocus;
use crate::paint::Tree;
use crate::pointer_focus::PointerFocus;
use crate::state::State;

/// Authoritative Rust-level session lock state.
#[derive(Default)]
pub(crate) struct LockGate {
    /// True whenever the session is locked (either via `ext-session-lock-v1` or internal gate).
    locked: bool,
    /// True when an `ext-session-lock-v1` client currently owns the lock. If that client exits
    /// without calling `unlock`, `locked` remains `true` per the `ext-session-lock-v1` spec.
    client_owned: bool,
    /// Active `ext-session-lock-v1` surfaces keyed by output name (`eDP-1`, `HDMI-A-1`, ...).
    surfaces: HashMap<String, LockSurface>,
}

impl LockGate {
    pub(crate) fn is_locked(&self) -> bool {
        self.locked
    }

    pub(crate) fn lock_internal(&mut self) {
        self.locked = true;
    }

    pub(crate) fn unlock_internal(&mut self) {
        if !self.client_owned {
            self.locked = false;
            self.surfaces.clear();
        }
    }

    pub(crate) fn prune_dead(&mut self) {
        self.surfaces.retain(|_, surface| surface.alive());
    }

    pub(crate) fn surface_for_output(&self, name: &str) -> Option<&LockSurface> {
        self.surfaces.get(name).filter(|surface| surface.alive())
    }

    pub(crate) fn primary_surface(&self) -> Option<&LockSurface> {
        self.surfaces.values().find(|surface| surface.alive())
    }
}

impl State {
    /// Whether the Rust lock gate is currently active.
    pub(crate) fn is_locked(&self) -> bool {
        self.lock_gate.is_locked()
    }

    /// Engages the Rust-level lock gate directly from the shell or power/suspend handler.
    pub(crate) fn lock_session(&mut self) {
        if !self.lock_gate.is_locked() {
            self.lock_gate.lock_internal();
            self.clear_client_focus_for_lock();
            self.changed = true;
        }
    }

    /// Releases an internally-engaged lock (ignored if an `ext-session-lock-v1` client holds the
    /// lock — that client must explicitly unlock via the Wayland protocol).
    pub(crate) fn unlock_session(&mut self) {
        if self.lock_gate.is_locked() && !self.lock_gate.client_owned {
            self.lock_gate.unlock_internal();
            self.changed = true;
        }
    }

    /// Forces unlock even after a crashed `ext-session-lock-v1` client when authorized by PAM /
    /// shell recovery.
    pub(crate) fn force_unlock_session(&mut self) {
        if self.lock_gate.is_locked() {
            self.lock_gate.locked = false;
            self.lock_gate.client_owned = false;
            self.lock_gate.surfaces.clear();
            self.changed = true;
        }
    }

    /// Records user input activity for `ext-idle-notify-v1` clients (such as `lock/guard`).
    pub(crate) fn notify_idle_activity(&mut self) {
        self.idle_notifier.notify_activity(&self.seat);
    }

    /// Re-configures all active lock surfaces after an output layout or mode change.
    pub(crate) fn reconfigure_lock_surfaces(&mut self) {
        self.lock_gate.prune_dead();
        let updates: Vec<(LockSurface, (u32, u32))> = self
            .lock_gate
            .surfaces
            .iter()
            .filter_map(|(name, surface)| {
                let area = self.screens.named_area(name)?;
                Some((
                    surface.clone(),
                    (area.size.w.max(1) as u32, area.size.h.max(1) as u32),
                ))
            })
            .collect();
        for (surface, (width, height)) in updates {
            surface.with_pending_state(|state| {
                state.size = Some((width, height).into());
            });
            surface.send_configure();
        }
    }

    /// Returns lock surfaces to render instead of normal client windows while locked.
    pub(crate) fn lock_trees(&self) -> Vec<Tree> {
        let mut trees = Vec::new();
        for (name, area) in self.screens.all_areas() {
            if let Some(lock_surface) = self.lock_gate.surface_for_output(&name) {
                trees.push((lock_surface.wl_surface().clone(), area.loc));
            }
        }
        trees
    }

    /// Finds the active lock surface under `place` when the session is locked.
    pub(crate) fn lock_hit(
        &self,
        place: Point<f64, Logical>,
    ) -> Option<(WlSurface, Point<f64, Logical>)> {
        for (name, area) in self.screens.all_areas() {
            let rect = area.to_f64();
            if rect.contains(place)
                && let Some(lock_surface) = self.lock_gate.surface_for_output(&name)
            {
                return Some((lock_surface.wl_surface().clone(), rect.loc));
            }
        }
        None
    }

    /// Focuses the lock surface under `place` (or the primary lock surface) so PAM password typing
    /// goes exclusively to the lock client while locked.
    pub(crate) fn focus_lock_surface(&mut self, preferred: Option<WlSurface>) {
        let surface = preferred.or_else(|| {
            self.lock_gate
                .primary_surface()
                .map(|s| s.wl_surface().clone())
        });
        let serial = SERIAL_COUNTER.next_serial();
        let keyboard = self.keyboard.clone();
        keyboard.set_focus(self, surface.map(KeyboardFocus::from), serial);
    }

    fn clear_client_focus_for_lock(&mut self) {
        let serial = SERIAL_COUNTER.next_serial();
        let keyboard = self.keyboard.clone();
        keyboard.set_focus(self, None, serial);
        let pointer = self.pointer.clone();
        self.pointer_target = None;
        pointer.motion(
            self,
            None,
            &smithay::input::pointer::MotionEvent {
                location: pointer.current_location(),
                serial,
                time: self.now(),
            },
        );
        pointer.frame(self);
        self.dismiss_popups();
    }

    /// Checks whether a committed surface belongs to an active lock surface so frame callbacks and
    /// focus update cleanly.
    pub(crate) fn lock_surface_committed(&mut self, surface: &WlSurface) -> bool {
        if !self.lock_gate.is_locked() {
            return false;
        }
        let is_lock = self
            .lock_gate
            .surfaces
            .values()
            .any(|lock| lock.wl_surface() == surface);
        if is_lock {
            self.changed = true;
            if self.keyboard.current_focus().is_none() {
                self.focus_lock_surface(Some(surface.clone()));
            }
        }
        is_lock
    }

    /// Routes pointer motion exclusively to lock surfaces while locked.
    pub(crate) fn move_pointer_locked(&mut self, location: Point<f64, Logical>) {
        let target = self.lock_hit(location);
        self.pointer_target = target.clone();
        let event = smithay::input::pointer::MotionEvent {
            location,
            serial: SERIAL_COUNTER.next_serial(),
            time: self.now(),
        };
        let pointer = self.pointer.clone();
        let target = target.map(|(surface, origin)| (PointerFocus(surface), origin));
        pointer.motion(self, target, &event);
    }
}

impl SessionLockHandler for State {
    fn lock_state(&mut self) -> &mut SessionLockManagerState {
        &mut self.session_lock
    }

    fn lock(&mut self, confirmation: SessionLocker) {
        if self.lock_gate.client_owned {
            // A lock client already holds the session lock; dropping `confirmation` sends
            // `finished` to the competing client per the `ext-session-lock-v1` protocol.
            log::warn!("rejecting competing ext-session-lock-v1 request while already locked");
            return;
        }
        self.lock_gate.locked = true;
        self.lock_gate.client_owned = true;
        self.lock_gate.surfaces.clear();
        self.clear_client_focus_for_lock();
        confirmation.lock();
        self.changed = true;
    }

    fn unlock(&mut self) {
        self.lock_gate.locked = false;
        self.lock_gate.client_owned = false;
        self.lock_gate.surfaces.clear();
        self.focus_front_if_lost();
        self.changed = true;
    }

    fn new_surface(&mut self, surface: LockSurface, output: WlOutput) {
        let Some(output_obj) = Output::from_resource(&output) else {
            return;
        };
        let name = output_obj.name();
        let area = self
            .screens
            .named_area(&name)
            .unwrap_or_else(|| self.screen());
        let wl_surface = surface.wl_surface().clone();
        // Announce wl_output + HiDPI scale before the initial configure so GTK/WebKit lays out the
        // lock screen at the exact native scale on its very first frame.
        output_obj.enter(&wl_surface);
        let touched = self.screens.touched(area.to_f64());
        self.screens.show_on(&wl_surface, &touched);
        surface.with_pending_state(|state| {
            state.size = Some((area.size.w.max(1) as u32, area.size.h.max(1) as u32).into());
        });
        surface.send_configure();
        self.lock_gate.surfaces.insert(name, surface);
        if self.keyboard.current_focus().is_none() {
            self.focus_lock_surface(Some(wl_surface));
        }
        self.changed = true;
    }
}

impl IdleNotifierHandler for State {
    fn idle_notifier_state(&mut self) -> &mut IdleNotifierState<Self> {
        &mut self.idle_notifier
    }
}

/// Exposes `ext-session-lock-v1` only to non-sandboxed session clients (in particular the shell's
/// lock guard); future security-context filtering hooks in here.
pub(crate) fn new_session_lock_manager(
    display: &smithay::reexports::wayland_server::DisplayHandle,
) -> SessionLockManagerState {
    SessionLockManagerState::new::<State, _>(display, |_client| true)
}

/// Ensures `Seat` type inference stays happy for idle notification.
#[allow(dead_code)]
fn _seat_check(_seat: &Seat<State>) {}

delegate_session_lock!(State);
delegate_idle_notify!(State);
