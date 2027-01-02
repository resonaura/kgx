// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! UI-thread bridge connecting [`super::DrmPlatform`] with [`crate::Compositor`] and `@kgx/native`.
//!
//! Each KGX renderer owns one UI thread. Installing the `DrmBridge` on that thread allows the
//! Wayland compositor (`session.rs`) to observe live DRM outputs, dispatch output/input/lock/
//! capture commands into the DRM backend, forward client hardware cursors, and expose direct
//! scanout candidates without cross-thread locking overhead.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use kgx::{ClipboardItem, Scene};
use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::utils::{Logical, Rectangle};

use super::capture::CaptureSessionInfo;
use super::{KeyboardConfig, OutputConfigRequest, OutputInfo, TouchpadConfig};

/// A client buffer eligible for zero-copy DRM primary-plane direct scanout.
#[derive(Clone)]
pub struct DirectScanoutCandidate {
    pub wl_buffer: WlBuffer,
    pub dmabuf: Dmabuf,
}

/// Commands pushed from `@kgx/compositor` / `Compositor` into the live `DrmPlatform` loop.
#[derive(Debug)]
pub enum DrmCommand {
    ConfigureOutput(OutputConfigRequest),
    CreateVirtualOutput {
        id: String,
        width: u32,
        height: u32,
        refresh_mhz: u32,
    },
    RemoveVirtualOutput {
        name: String,
    },
    ConfigureTouchpad(TouchpadConfig),
    ConfigureKeyboard(KeyboardConfig),
    SetLocked(bool),
    StartCapture {
        id: String,
        output: String,
        fps: u32,
        pointer: bool,
    },
    StopCapture {
        id: String,
    },
}

/// Custom client cursor bitmap uploaded directly to the DRM hardware cursor plane.
#[derive(Clone, Debug)]
pub struct ClientCursorImage {
    pub width: u32,
    pub height: u32,
    pub hotspot: (i32, i32),
    pub rgba: Vec<u8>,
}

type OutputsListener = Box<dyn Fn(&[OutputInfo], &[CaptureSessionInfo], bool)>;
type LockedInputListener = Box<dyn Fn(crate::input::Input)>;
type ActivityListener = Box<dyn Fn()>;
type ClipboardWriteListener = Box<dyn Fn(ClipboardItem)>;
type VblankListener = Box<dyn Fn(u8)>;

struct DrmBridgeInner {
    outputs: Vec<OutputInfo>,
    captures: Vec<CaptureSessionInfo>,
    locked: bool,
    touchpad: TouchpadConfig,
    keyboard: KeyboardConfig,
    commands: Vec<DrmCommand>,
    wake: Option<Box<dyn Fn()>>,
    on_state_change: Option<OutputsListener>,
    on_locked_input: Option<LockedInputListener>,
    on_user_activity: Option<ActivityListener>,
    on_clipboard_write: Option<ClipboardWriteListener>,
    on_vblank: Option<VblankListener>,
    clipboard_cache: Option<ClipboardItem>,
    scanout_candidates: Vec<(Rectangle<i32, Logical>, DirectScanoutCandidate)>,
    lock_surfaces: Vec<kgx::PaintSurface>,
    client_cursor: Option<ClientCursorImage>,
    client_cursor_hidden: bool,
}

/// Shared UI-thread handle to the active DRM session backend.
#[derive(Clone)]
pub struct DrmBridge {
    inner: Rc<RefCell<DrmBridgeInner>>,
}

thread_local! {
    static CURRENT_BRIDGE: RefCell<Option<DrmBridge>> = const { RefCell::new(None) };
}

static DRM_POINTER_VALID: AtomicBool = AtomicBool::new(false);
static DRM_POINTER_BITS: AtomicU64 = AtomicU64::new(0);

/// Publishes the live DRM pointer position in logical desktop coordinates for lock-free reads.
pub fn publish_pointer_pos(pos: (f64, f64)) {
    let x = (pos.0 as f32).to_bits() as u64;
    let y = (pos.1 as f32).to_bits() as u64;
    DRM_POINTER_BITS.store((x << 32) | y, Ordering::Relaxed);
    DRM_POINTER_VALID.store(true, Ordering::Release);
}

/// Returns the latest live DRM pointer position in logical desktop coordinates.
pub fn current_pointer_pos() -> Option<(f64, f64)> {
    if !DRM_POINTER_VALID.load(Ordering::Acquire) {
        return None;
    }
    let packed = DRM_POINTER_BITS.load(Ordering::Relaxed);
    let x = f32::from_bits((packed >> 32) as u32) as f64;
    let y = f32::from_bits(packed as u32) as f64;
    Some((x, y))
}

/// Returns the active [`DrmBridge`] when the current UI thread is running on [`super::DrmPlatform`].
pub fn current_drm_bridge() -> Option<DrmBridge> {
    CURRENT_BRIDGE.with(|slot| slot.borrow().clone())
}

impl DrmBridge {
    pub(crate) fn new(touchpad: TouchpadConfig, keyboard: KeyboardConfig) -> Self {
        let bridge = Self {
            inner: Rc::new(RefCell::new(DrmBridgeInner {
                outputs: Vec::new(),
                captures: Vec::new(),
                locked: false,
                touchpad,
                keyboard,
                commands: Vec::new(),
                wake: None,
                on_state_change: None,
                on_locked_input: None,
                on_user_activity: None,
                on_clipboard_write: None,
                on_vblank: None,
                clipboard_cache: None,
                scanout_candidates: Vec::new(),
                lock_surfaces: Vec::new(),
                client_cursor: None,
                client_cursor_hidden: false,
            })),
        };
        CURRENT_BRIDGE.with(|slot| *slot.borrow_mut() = Some(bridge.clone()));
        bridge
    }

    pub(crate) fn uninstall() {
        CURRENT_BRIDGE.with(|slot| *slot.borrow_mut() = None);
    }

    pub(crate) fn set_wake(&self, wake: Box<dyn Fn()>) {
        self.inner.borrow_mut().wake = Some(wake);
    }

    /// Registers a listener invoked whenever DRM outputs, captures, or lock state change.
    pub fn on_state_change(&self, listener: OutputsListener) {
        self.inner.borrow_mut().on_state_change = Some(listener);
    }

    /// Registers a listener that routes raw `libinput` events to `ext-session-lock-v1` while the
    /// session is locked, bypassing the unlocked desktop shell completely.
    pub fn on_locked_input(&self, listener: LockedInputListener) {
        self.inner.borrow_mut().on_locked_input = Some(listener);
    }

    /// Registers a listener notifying `ext-idle-notify-v1` of user activity on the desktop shell.
    pub fn on_user_activity(&self, listener: ActivityListener) {
        self.inner.borrow_mut().on_user_activity = Some(listener);
    }

    /// Registers a listener invoked when the KGX shell writes an item to the system clipboard.
    pub fn on_clipboard_write(&self, listener: ClipboardWriteListener) {
        self.inner.borrow_mut().on_clipboard_write = Some(listener);
    }

    /// Registers a listener invoked on DRM VBlank with the rolling frame-budget pressure level
    /// (`0` normal, `1` busy, `2` heavy) so the compositor can poll released buffers and pace
    /// unfocused background clients cleanly.
    pub fn on_vblank(&self, listener: VblankListener) {
        self.inner.borrow_mut().on_vblank = Some(listener);
    }

    pub(crate) fn notify_vblank(&self, pressure: u8) {
        let listener = self.inner.borrow_mut().on_vblank.take();
        if let Some(listener) = listener {
            listener(pressure);
            self.inner.borrow_mut().on_vblank.get_or_insert(listener);
        }
    }

    /// Updates the cached system clipboard item mirrored from Wayland/X11 clients.
    pub(crate) fn set_clipboard_cache(&self, item: ClipboardItem) {
        self.inner.borrow_mut().clipboard_cache = Some(item);
    }

    /// Reads the latest cached system clipboard item.
    pub(crate) fn clipboard_cache(&self) -> Option<ClipboardItem> {
        self.inner.borrow().clipboard_cache.clone()
    }

    /// Notifies the compositor that the KGX shell wrote a new clipboard item.
    pub(crate) fn notify_clipboard_write(&self, item: ClipboardItem) {
        self.inner.borrow_mut().clipboard_cache = Some(item.clone());
        let listener = self.inner.borrow_mut().on_clipboard_write.take();
        if let Some(listener) = listener {
            listener(item);
            self.inner.borrow_mut().on_clipboard_write.get_or_insert(listener);
        }
    }

    pub(crate) fn dispatch_locked_input(&self, input: crate::input::Input) {
        let listener = self.inner.borrow_mut().on_locked_input.take();
        if let Some(listener) = listener {
            listener(input);
            self.inner.borrow_mut().on_locked_input.get_or_insert(listener);
        }
    }

    pub(crate) fn notify_user_activity(&self) {
        let listener = self.inner.borrow_mut().on_user_activity.take();
        if let Some(listener) = listener {
            listener();
            self.inner.borrow_mut().on_user_activity.get_or_insert(listener);
        }
    }

    /// Updates cached direct-scanout candidates and lock-surface primitives outside `Window::draw`
    /// so DRM presentation never re-entrantly borrows KGX's `App` cell.
    pub fn update_frame_cache(
        &self,
        locked: bool,
        scanout_candidates: Vec<(Rectangle<i32, Logical>, DirectScanoutCandidate)>,
        lock_surfaces: Vec<kgx::PaintSurface>,
    ) {
        let mut inner = self.inner.borrow_mut();
        inner.locked = locked;
        inner.scanout_candidates = scanout_candidates;
        inner.lock_surfaces = lock_surfaces;
    }

    /// Current DRM + virtual output snapshots.
    pub fn outputs(&self) -> Vec<OutputInfo> {
        self.inner.borrow().outputs.clone()
    }

    /// Active frame capture sessions.
    pub fn captures(&self) -> Vec<CaptureSessionInfo> {
        self.inner.borrow().captures.clone()
    }

    /// Whether the Rust lock gate is engaged.
    pub fn is_locked(&self) -> bool {
        self.inner.borrow().locked
    }

    /// Current touchpad configuration.
    pub fn touchpad_config(&self) -> TouchpadConfig {
        self.inner.borrow().touchpad
    }

    /// Current keyboard configuration.
    pub fn keyboard_config(&self) -> KeyboardConfig {
        self.inner.borrow().keyboard.clone()
    }

    /// Enqueues a command for the DRM event loop and wakes it immediately.
    pub fn send(&self, command: DrmCommand) {
        let wake = {
            let mut inner = self.inner.borrow_mut();
            match &command {
                DrmCommand::ConfigureTouchpad(cfg) => inner.touchpad = *cfg,
                DrmCommand::ConfigureKeyboard(cfg) => inner.keyboard = cfg.clone(),
                DrmCommand::SetLocked(locked) => inner.locked = *locked,
                _ => {}
            }
            inner.commands.push(command);
            inner.wake.as_ref().map(|f| f as *const dyn Fn())
        };
        if wake.is_some() {
            // Re-borrow immutably to invoke wake without holding a mutable borrow.
            let inner = self.inner.borrow();
            if let Some(wake) = &inner.wake {
                wake();
            }
        }
    }

    /// Updates client cursor surface override (used when a Wayland client supplies a cursor).
    pub fn set_client_cursor(&self, cursor: Option<ClientCursorImage>, hidden: bool) {
        let mut inner = self.inner.borrow_mut();
        inner.client_cursor = cursor;
        inner.client_cursor_hidden = hidden;
    }

    pub(crate) fn client_cursor(&self) -> (Option<ClientCursorImage>, bool) {
        let inner = self.inner.borrow();
        (inner.client_cursor.clone(), inner.client_cursor_hidden)
    }

    pub(crate) fn drain_commands(&self) -> Vec<DrmCommand> {
        std::mem::take(&mut self.inner.borrow_mut().commands)
    }

    pub(crate) fn publish_state(
        &self,
        outputs: Vec<OutputInfo>,
        captures: Vec<CaptureSessionInfo>,
        locked: bool,
    ) {
        let changed = {
            let mut inner = self.inner.borrow_mut();
            let diff =
                inner.outputs != outputs || inner.captures != captures || inner.locked != locked;
            inner.outputs = outputs;
            inner.captures = captures;
            inner.locked = locked;
            diff
        };
        if changed {
            let listener = self.inner.borrow_mut().on_state_change.take();
            if let Some(listener) = listener {
                let (outputs, captures, locked) = {
                    let inner = self.inner.borrow();
                    (inner.outputs.clone(), inner.captures.clone(), inner.locked)
                };
                listener(&outputs, &captures, locked);
                self.inner.borrow_mut().on_state_change.get_or_insert(listener);
            }
        }
    }

    pub(crate) fn query_scanout(
        &self,
        area: Rectangle<i32, Logical>,
    ) -> Option<DirectScanoutCandidate> {
        self.inner
            .borrow()
            .scanout_candidates
            .iter()
            .find(|(rect, _)| *rect == area)
            .map(|(_, candidate)| candidate.clone())
    }

    pub(crate) fn paint_lock_scene(&self, scene: &mut Scene) -> bool {
        let surfaces = self.inner.borrow().lock_surfaces.clone();
        if surfaces.is_empty() {
            return false;
        }
        for surface in surfaces {
            scene.insert_primitive(surface);
        }
        true
    }
}
