// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Everything the compositor knows, and what is on every surface.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

use anyhow::Context as _;
use kgx::Pixels;
use smithay::desktop::{PopupGrab, PopupKind, PopupManager};
use smithay::input::keyboard::{KeyboardHandle, XkbConfig};
use smithay::input::pointer::{CursorImageStatus, PointerHandle};
use smithay::input::touch::{MotionEvent, TouchHandle};
use smithay::input::{Seat, SeatState};
use smithay::reexports::calloop::LoopHandle;
use smithay::reexports::wayland_server::backend::{ClientData, ClientId, DisconnectReason, ObjectId};
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::reexports::wayland_server::protocol::wl_shm;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{DisplayHandle, Resource as _};
use smithay::utils::{Logical, Point};
use smithay::wayland::compositor::{
    BufferAssignment, CompositorClientState, CompositorState, SurfaceAttributes, with_states,
};
use smithay::wayland::cursor_shape::CursorShapeManagerState;
use smithay::wayland::pointer_gestures::PointerGesturesState;
use smithay::wayland::dmabuf::{DmabufFeedbackBuilder, DmabufState};
use smithay::wayland::idle_notify::IdleNotifierState;
use smithay::wayland::output::OutputManagerState;
use smithay::wayland::selection::data_device::DataDeviceState;
use smithay::wayland::selection::ext_data_control::DataControlState as ExtDataControlState;
use smithay::wayland::selection::primary_selection::PrimarySelectionState;
use smithay::wayland::selection::wlr_data_control::DataControlState as WlrDataControlState;
use smithay::wayland::session_lock::SessionLockManagerState;
use smithay::wayland::shell::xdg::XdgShellState;
use smithay::wayland::shell::xdg::decoration::XdgDecorationState;
use smithay::wayland::shm::ShmState;
use smithay::wayland::viewporter::ViewportCachedState;

use crate::appmenu::AppMenuTarget;
use crate::buffers::{Buffers, PixelRect};
use crate::clipboard::{ClipboardStore, init_clipboard_channel};
use crate::dmabuf::DmabufImporter;
use crate::gpu::Gpu;
use crate::files::HeldFiles;
use crate::grabs::Wish;
use crate::picture::{Shown, take_viewport};
use crate::pointer::ElementTouch;
use crate::screens::Screens;
use crate::seat::Drag;
use crate::session_lock::{LockGate, new_session_lock_manager};
use crate::touches::NoTouches;
use crate::windows::{Aim, DecorationPolicy, Window, WindowId};
use crate::x11::X11;
use crate::xdnd::Xdnd;

#[derive(Default)]
pub(crate) struct ClientState {
    pub(crate) compositor: CompositorClientState,
    pub(crate) on_disconnect: Option<Arc<AtomicBool>>,
}

impl ClientData for ClientState {
    fn disconnected(&self, _client_id: ClientId, _reason: DisconnectReason) {
        if let Some(flag) = &self.on_disconnect {
            flag.store(true, Ordering::Release);
        }
    }
}

pub(crate) struct State {
    pub(crate) display: DisplayHandle,
    pub(crate) events: LoopHandle<'static, State>,
    pub(crate) compositor: CompositorState,
    pub(crate) shell: XdgShellState,
    pub(crate) shm: ShmState,
    pub(crate) seats: SeatState<State>,
    pub(crate) seat: Seat<State>,
    pub(crate) keyboard: KeyboardHandle<State>,
    /// The layouts it was told of last.
    pub(crate) layouts: String,
    pub(crate) pointer: PointerHandle<State>,
    pub(crate) touch: TouchHandle<State>,
    pub(crate) data_device: DataDeviceState,
    pub(crate) primary_selection: PrimarySelectionState,
    pub(crate) wlr_data_control: WlrDataControlState,
    pub(crate) ext_data_control: ExtDataControlState,
    pub(crate) clipboard: ClipboardStore,
    pub(crate) client_disconnected: Arc<AtomicBool>,
    pub(crate) session_lock: SessionLockManagerState,
    pub(crate) idle_notifier: IdleNotifierState<State>,
    pub(crate) lock_gate: LockGate,
    pub(crate) screens: Screens,
    pub(crate) dmabuf: DmabufState,
    pub(crate) buffers: Buffers,
    /// From the back to the front.
    pub(crate) windows: Vec<Window>,
    /// The window with the keyboard, also while one of its popups has it.
    pub(crate) focused: Option<WindowId>,
    pub(crate) next_window: u64,
    pub(crate) x11: Option<X11>,
    /// Drags between X11 and Wayland, while XWayland runs.
    pub(crate) xdnd: Option<Xdnd>,
    pub(crate) popups: PopupManager,
    pub(crate) popup_grab: Option<PopupGrab<State>>,
    pub(crate) shown: HashMap<ObjectId, Shown>,
    /// Last rendered layers of recently closed windows, retained briefly for close animations.
    pub(crate) closing: HashMap<WindowId, (Vec<crate::paint::Layer>, Instant)>,
    /// The surface the pointer was last found on, and where that begins.
    pub(crate) pointer_target: Option<(WlSurface, Point<f64, Logical>)>,
    pub(crate) cursor: CursorImageStatus,
    /// The user drags something out of a client.
    pub(crate) drag: Option<Drag>,
    /// Where the pointer or the finger was last.
    pub(crate) drag_place: Point<f64, Logical>,
    /// The same in the window of KGX, when elements show the clients.
    pub(crate) pointer_in_shell: kgx::Point<Pixels>,
    /// Where each finger that is down was last.
    pub(crate) fingers: Vec<MotionEvent>,
    /// The fingers that came down on elements of KGX.
    pub(crate) element_touches: Vec<ElementTouch>,
    /// The shell carries out the drags that clients ask for, and lets windows fill the screen.
    pub(crate) shell_holds: bool,
    /// What the shell has not read yet.
    pub(crate) wishes: Vec<Wish>,
    pub(crate) held_files: HeldFiles,
    /// Which windows a place can be on.
    pub(crate) aim: Aim,
    /// How client-side vs server-side decoration requests are resolved.
    pub(crate) decoration_policy: DecorationPolicy,
    /// Cached X11 appmenu / GTK menu properties keyed by XID.
    pub(crate) x11_appmenus: HashMap<u32, Option<AppMenuTarget>>,
    /// Physical keycodes currently translated from Command (Super) to Ctrl for a third-party app.
    pub(crate) remapped_cmd_keys: HashSet<u32>,
    /// Structural/metadata state changed (windows, focus, titles, sizes, backdrops, lock, clipboard).
    pub(crate) changed: bool,
    /// Pixel/cursor-only change requiring repaint without re-serializing JS window metadata.
    pub(crate) pixels_changed: bool,
    /// Pending JS metadata notification set when `changed` is drained by `take_changed`.
    pub(crate) meta_pending: bool,
    /// Rolling compositor load level (`0` = normal, `1` = busy, `2` = heavy overload) used to
    /// pace unfocused background client frame callbacks without degrading active windows.
    pub(crate) frame_pressure: u8,
    /// Timestamp of the last active shell chrome interaction (Dock, menus, window moves/resizes)
    /// so unfocused background windows yield VBlank headroom during shell animations.
    pub(crate) last_shell_interaction: Option<Instant>,
    started: Instant,
}

impl State {
    pub(crate) fn new(
        display: DisplayHandle,
        events: LoopHandle<'static, State>,
        gpu: &Gpu,
        importer: Option<DmabufImporter>,
        size: (u32, u32),
        scale: f64,
    ) -> anyhow::Result<Self> {
        let mut dmabuf = DmabufState::new();
        if let Some(importer) = &importer {
            let formats = importer.formats();
            if formats.is_empty() {
                log::warn!("no dma-buf import: the driver has no layout it can sample");
            } else if let Some(node) = importer.render_node() {
                let feedback = DmabufFeedbackBuilder::new(node, formats).build()?;
                dmabuf.create_global_with_default_feedback::<Self>(&display, &feedback);
            } else {
                dmabuf.create_global::<Self>(&display, formats);
            }
        }
        let mut seats = SeatState::new();
        let mut seat = seats.new_wl_seat(&display, "seat0");
        // Milliseconds until a key repeats, then times per second. The client repeats it.
        let keyboard = seat
            .add_keyboard(XkbConfig::default(), 320, 28)
            .context("reading the keyboard layout")?;
        let (pointer, touch) = (
            seat.add_pointer(),
            seat.add_touch_with_default_grab(|| Box::new(NoTouches)),
        );

        let session_lock = new_session_lock_manager(&display);
        let idle_notifier = IdleNotifierState::new(&display, events.clone());
        let screens = Screens::new(&display, size, scale);
        // Nothing has to be asked of these again; they live as long as the display.
        OutputManagerState::new_with_xdg_output::<Self>(&display);
        XdgDecorationState::new::<Self>(&display);
        CursorShapeManagerState::new::<Self>(&display);
        PointerGesturesState::new::<Self>(&display);
        Self::offer_scales(&display);
        Self::offer_effects(&display);
        Self::offer_appmenu(&display);
        let primary_selection = PrimarySelectionState::new::<Self>(&display);
        let wlr_data_control =
            WlrDataControlState::new::<Self, _>(&display, Some(&primary_selection), |_| true);
        let ext_data_control =
            ExtDataControlState::new::<Self, _>(&display, Some(&primary_selection), |_| true);
        let clipboard_tx = init_clipboard_channel(&events)?;
        Ok(Self {
            compositor: CompositorState::new::<Self>(&display),
            shell: XdgShellState::new::<Self>(&display),
            shm: ShmState::new::<Self>(
                &display,
                [wl_shm::Format::Abgr8888, wl_shm::Format::Xbgr8888],
            ),
            seats,
            seat,
            keyboard,
            layouts: String::new(),
            pointer,
            touch,
            data_device: DataDeviceState::new::<Self>(&display),
            primary_selection,
            wlr_data_control,
            ext_data_control,
            clipboard: ClipboardStore::new(clipboard_tx),
            client_disconnected: Arc::new(AtomicBool::new(false)),
            session_lock,
            idle_notifier,
            lock_gate: LockGate::default(),
            screens,
            dmabuf,
            buffers: Buffers::new(gpu, importer),
            windows: Vec::new(),
            focused: None,
            next_window: 0,
            x11: None,
            xdnd: None,
            popups: PopupManager::default(),
            popup_grab: None,
            shown: HashMap::new(),
            closing: HashMap::new(),
            pointer_target: None,
            cursor: CursorImageStatus::default_named(),
            drag: None,
            drag_place: Point::default(),
            pointer_in_shell: kgx::Point::default(),
            fingers: Vec::new(),
            element_touches: Vec::new(),
            shell_holds: false,
            wishes: Vec::new(),
            held_files: HeldFiles::default(),
            aim: Aim::Nowhere,
            decoration_policy: DecorationPolicy::PreferServer,
            x11_appmenus: HashMap::new(),
            remapped_cmd_keys: HashSet::new(),
            changed: true,
            pixels_changed: false,
            meta_pending: true,
            frame_pressure: 0,
            last_shell_interaction: None,
            started: Instant::now(),
            display,
            events,
        })
    }

    /// Milliseconds since the start. The protocol lets them wrap around.
    pub(crate) fn now(&self) -> u32 {
        self.started.elapsed().as_millis() as u32
    }

    /// Forgets what is gone, and finds what is under the pointer now.
    pub(crate) fn tidy(&mut self) {
        self.ensure_clipboard_persisted();
        self.lock_gate.prune_dead();
        self.prune_closing();
        self.clean_popups();
        self.end_lost_touches();
        self.screens.tidy();
        self.refresh_pointer();
    }

    /// Takes what a surface has committed. Says whether that took it off the picture.
    pub(crate) fn take_commit(&mut self, surface: &WlSurface) -> bool {
        self.move_pointer_picture(surface);
        // The screen may have changed while the surface showed nothing.
        self.prefer_scale(surface);
        let density = self.density(surface);
        let prev_meta = self
            .window_of(surface)
            .map(|window| (window.id, self.window_size(window), self.window_backdrop(window)));
        let (assignment, damage, scale) = with_states(surface, |states| {
            let mut cached = states.cached_state.get::<SurfaceAttributes>();
            let attributes = cached.current();
            let scale = attributes.buffer_scale.max(1);
            let damage = std::mem::take(&mut attributes.damage);
            let buffer = attributes.buffer.take();
            let viewport = *states.cached_state.get::<ViewportCachedState>().current();
            // Where a part of the surface is in the buffer is not that easy to say with one.
            let is_plain = viewport.src.is_none() && viewport.dst.is_none() && density == 1.;
            let damage = PixelRect::around(&damage, is_plain.then_some(scale));
            (buffer, damage, scale)
        });
        self.pixels_changed = true;
        let id = surface.id();
        if let Some(shown) = self.shown.get_mut(&id) {
            shown.scale = scale;
        }
        let is_removed = match assignment {
            None => false,
            Some(BufferAssignment::Removed) => self.forget_surface(&id),
            Some(BufferAssignment::NewBuffer(buffer)) => {
                // A window or a popup that draws before it was told its state breaks the protocol,
                // and its client gets the error here.
                let window = self.window_of(surface);
                let allowed = match self.popups.find_popup(surface) {
                    Some(PopupKind::Xdg(popup)) => popup.ensure_configured(),
                    _ => window.is_none_or(|window| window.toplevel.may_draw()),
                };
                if allowed {
                    self.show(surface, id.clone(), buffer, damage, scale);
                }
                false
            }
        };
        if let Some(shown) = self.shown.get_mut(&id) {
            shown.density = density;
            with_states(surface, |states| take_viewport(shown, states));
        }
        if is_removed {
            self.changed = true;
        } else if let Some((win_id, prev_size, prev_backdrop)) = prev_meta
            && let Some(window) = self.window(win_id)
            && (self.window_size(window) != prev_size
                || self.window_backdrop(window) != prev_backdrop)
        {
            self.changed = true;
        }
        is_removed
    }

    fn show(
        &mut self,
        surface: &WlSurface,
        id: ObjectId,
        buffer: WlBuffer,
        damage: Option<PixelRect>,
        scale: i32,
    ) {
        let previous = self.shown.remove(&id).map(|shown| shown.content);
        match self.buffers.load(buffer, previous, damage) {
            Ok(content) => {
                let shown = Shown {
                    content,
                    scale,
                    density: 1.,
                    viewport: ViewportCachedState::default(),
                    opaque_region_full: false,
                    opaque_rects: None,
                };
                self.shown.insert(id, shown);
            }
            Err(error) => {
                log::warn!("the buffer of {:?} is not shown: {error:#}", surface.id());
            }
        }
    }

    /// Says whether the surface showed something.
    pub(crate) fn forget_surface(&mut self, id: &ObjectId) -> bool {
        if let Some(win_id) = self
            .windows
            .iter()
            .find(|window| window.toplevel.surface().id() == *id)
            .map(|window| window.id)
        {
            self.capture_closing(win_id);
        }
        let shown = self.shown.remove(id);
        self.changed |= shown.is_some();
        let was_shown = shown.is_some();
        if let Some(shown) = shown {
            self.buffers.retire(shown.content);
        }
        was_shown
    }
}
