// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `calloop` event source wiring and bridge command dispatch for [`super::DrmPlatform`].

use std::cell::{Cell, RefCell};
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};

use kgx::{AnyWindowHandle, CursorStyle, KeyDownEvent, PlatformInput, RunnableVariant};
use smithay::backend::drm::{DrmDeviceNotifier, DrmEvent};
use smithay::backend::libinput::LibinputInputBackend;
use smithay::backend::session::libseat::{LibSeatSession, LibSeatSessionNotifier};
use smithay::backend::session::{Event as SessionEvent, Session as _};
use smithay::backend::udev::{UdevBackend, UdevEvent};
use smithay::reexports::calloop::ping::PingSource;
use smithay::reexports::calloop::timer::{TimeoutAction, Timer};
use smithay::reexports::calloop::{LoopHandle, LoopSignal};
use smithay::reexports::input::Libinput;

use super::backend::DrmBackend;
use super::bridge::{DrmBridge, DrmCommand};
use super::dispatcher::run_task;
use super::input::{InputOutcome, LibinputProcessor};
use super::repeat::{KeyRepeater, REPEAT_DELAY, REPEAT_INTERVAL, RepeatAction};
use super::seat::HardwareKeyAction;
use super::window::DrmWindowInner;

pub(crate) struct LoopState {
    pub(crate) session: LibSeatSession,
    pub(crate) libinput: Libinput,
    pub(crate) backend: Rc<RefCell<DrmBackend>>,
    pub(crate) input: LibinputProcessor,
    pub(crate) repeat: KeyRepeater,
    pub(crate) loop_handle: LoopHandle<'static, LoopState>,
    pub(crate) bridge: DrmBridge,
    pub(crate) window: Rc<RefCell<Option<(AnyWindowHandle, Weak<DrmWindowInner>)>>>,
    pub(crate) signal: LoopSignal,
    pub(crate) quit_requested: Rc<Cell<bool>>,
    pub(crate) cursor_dirty: Rc<Cell<bool>>,
    pub(crate) cursor_image_dirty: Rc<Cell<bool>>,
    pub(crate) cursor_hidden_by_typing: Rc<Cell<bool>>,
    pub(crate) desired_cursor_style: Rc<Cell<CursorStyle>>,
    pub(crate) pending_pointer_move: Option<((f64, f64), PlatformInput)>,
    pub(crate) last_pointer_dispatch: Instant,
    pub(crate) last_activity: Instant,
    pub(crate) keyboard_layout_cb: Rc<RefCell<Option<Box<dyn FnMut()>>>>,
    pub(crate) layout_name: Rc<RefCell<String>>,
}

impl LoopState {
    pub(crate) fn window(&self) -> Option<Rc<DrmWindowInner>> {
        self.window.borrow().as_ref()?.1.upgrade()
    }

    /// Dispatches the latest coalesced pointer motion event into KGX/JS so rapid 125 Hz touchpad
    /// packets do not flood drag/hover handlers faster than the display presents frames.
    pub(crate) fn flush_pending_pointer_move(&mut self, force: bool) {
        if self.pending_pointer_move.is_none() {
            return;
        }
        if !force
            && !self.backend.borrow().can_present()
            && self.last_pointer_dispatch.elapsed() < Duration::from_millis(8)
        {
            return;
        }
        if let Some((pos, input)) = self.pending_pointer_move.take() {
            self.last_pointer_dispatch = Instant::now();
            if let Some(win) = self.window() {
                win.dispatch_input(input, pos, self.input.modifiers, self.input.capslock);
            }
        }
    }

    pub(crate) fn apply_repeat_action(&mut self, action: RepeatAction) {
        match action {
            RepeatAction::Keep => {}
            RepeatAction::Stop => self.repeat.stop(),
            RepeatAction::Release(code) => self.repeat.release(code),
            RepeatAction::Start(code, keystroke) => {
                let generation = self.repeat.start(code);
                let timer = Timer::from_duration(REPEAT_DELAY);
                let _ = self.loop_handle.insert_source(timer, move |deadline, _, state| {
                    if !state.repeat.is_active(generation) || state.bridge.is_locked() {
                        return TimeoutAction::Drop;
                    }
                    let pos = state.input.pointer_pos;
                    let mods = state.input.modifiers;
                    let caps = state.input.capslock;
                    if let Some(win) = state.window() {
                        let ev = PlatformInput::KeyDown(KeyDownEvent {
                            keystroke: keystroke.clone(),
                            is_held: true,
                            prefer_character_input: false,
                        });
                        win.dispatch_input(ev, pos, mods, caps);
                    }
                    TimeoutAction::ToInstant(deadline + REPEAT_INTERVAL)
                });
            }
        }
    }

    /// Presents at most one VBlank-paced frame or fallback hardware cursor flip once ready.
    pub(crate) fn flush_presentation(&mut self) {
        self.backend.borrow_mut().recover_stale_flips();
        if self.cursor_image_dirty.replace(false) {
            let pos = self.input.pointer_pos;
            if !self.backend.borrow_mut().update_cursor_async(pos, true) {
                self.cursor_dirty.set(true);
            }
        }
        let ready = self.backend.borrow().can_present();
        self.flush_pending_pointer_move(ready);
        if !ready {
            return;
        }
        if self
            .backend
            .borrow_mut()
            .captures
            .has_due_capture(Instant::now())
            && let Some(win) = self.window()
        {
            win.request_frame();
        }
        if let Some(win) = self.window()
            && win.run_frame_if_needed()
        {
            self.cursor_dirty.set(false);
            return;
        }
        if self.cursor_dirty.get() {
            let pos = self.input.pointer_pos;
            if self.backend.borrow_mut().present_cursor_only(pos) {
                self.cursor_dirty.set(false);
            }
        }
    }

    pub(crate) fn publish_outputs(&self) {
        let (outputs, captures) = {
            let backend = self.backend.borrow();
            (backend.output_infos(), backend.captures.list())
        };
        let locked = self.bridge.is_locked();
        self.bridge.publish_state(outputs, captures, locked);
        if let Some(win) = self.window() {
            win.sync_desktop_geometry();
        }
    }

    pub(crate) fn drain_bridge_commands(&mut self) {
        let commands = self.bridge.drain_commands();
        if commands.is_empty() {
            return;
        }
        let mut outputs_changed = false;
        let mut redraw = false;
        for cmd in commands {
            match cmd {
                DrmCommand::ConfigureOutput(req) => {
                    match self.backend.borrow_mut().configure_output(req) {
                        Ok(changed) => {
                            outputs_changed |= changed;
                            redraw = true;
                        }
                        Err(err) => log::error!("configuring DRM output: {err:#}"),
                    }
                }
                DrmCommand::CreateVirtualOutput {
                    id,
                    width,
                    height,
                    refresh_mhz,
                } => {
                    match self
                        .backend
                        .borrow_mut()
                        .create_virtual_output(&id, width, height, refresh_mhz)
                    {
                        Ok(_) => {
                            outputs_changed = true;
                            redraw = true;
                        }
                        Err(err) => log::error!("creating virtual output: {err:#}"),
                    }
                }
                DrmCommand::RemoveVirtualOutput { name } => {
                    if self.backend.borrow_mut().remove_virtual_output(&name) {
                        outputs_changed = true;
                        redraw = true;
                    }
                }
                DrmCommand::ConfigureTouchpad(cfg) => self.input.apply_touchpad_config(cfg),
                DrmCommand::ConfigureKeyboard(cfg) => {
                    let mod_event = self.input.apply_keyboard_config(cfg);
                    *self.layout_name.borrow_mut() = self.input.layout_name();
                    if let Some(ev) = mod_event
                        && let Some(win) = self.window()
                    {
                        win.dispatch_input(
                            ev,
                            self.input.pointer_pos,
                            self.input.modifiers,
                            self.input.capslock,
                        );
                    }
                    let cb = self.keyboard_layout_cb.borrow_mut().take();
                    if let Some(mut cb) = cb {
                        cb();
                        self.keyboard_layout_cb.borrow_mut().get_or_insert(cb);
                    }
                }
                DrmCommand::SetLocked(_) => {
                    outputs_changed = true;
                    redraw = true;
                }
                DrmCommand::StartCapture { id, output, fps, pointer } => {
                    if let Err(err) = self.backend.borrow_mut().start_capture(id, output, fps, pointer) {
                        log::error!("starting output capture: {err:#}");
                    } else {
                        outputs_changed = true;
                        redraw = true;
                    }
                }
                DrmCommand::StopCapture { id } => {
                    if self.backend.borrow_mut().captures.stop(&id) {
                        outputs_changed = true;
                    }
                }
            }
        }
        if outputs_changed {
            self.publish_outputs();
        }
        if redraw && let Some(win) = self.window() {
            win.request_frame();
        }
    }
}

pub(crate) fn register_sources(
    handle: &LoopHandle<'static, LoopState>,
    wake_source: PingSource,
    main_rx: smithay::reexports::calloop::channel::Channel<RunnableVariant>,
    session_notifier: LibSeatSessionNotifier,
    drm_notifier: DrmDeviceNotifier,
    udev_backend: UdevBackend,
    libinput_backend: LibinputInputBackend,
) -> anyhow::Result<()> {
    handle
        .insert_source(wake_source, |_, _, state| {
            state.drain_bridge_commands();
        })
        .map_err(|e| anyhow::anyhow!("registering wake source: {e}"))?;

    handle
        .insert_source(main_rx, |event, _, _| {
            if let smithay::reexports::calloop::channel::Event::Msg(runnable) = event {
                run_task(runnable);
            }
        })
        .map_err(|e| anyhow::anyhow!("registering KGX task channel: {e}"))?;

    handle
        .insert_source(session_notifier, |event, _, state| match event {
            SessionEvent::PauseSession => {
                log::info!("libseat session paused (VT switch or suspend)");
                state.repeat.stop();
                state.libinput.suspend();
                state.backend.borrow_mut().pause();
                let mod_event = state.input.reset_modifiers();
                if let Some(win) = state.window() {
                    if let Some(ev) = mod_event {
                        win.dispatch_input(
                            ev,
                            state.input.pointer_pos,
                            state.input.modifiers,
                            state.input.capslock,
                        );
                    }
                    win.set_active(false);
                }
            }
            SessionEvent::ActivateSession => {
                log::info!("libseat session resumed");
                if let Err(err) = state.libinput.resume() {
                    log::error!("resuming libinput: {err:?}");
                }
                if let Err(err) = state.backend.borrow_mut().resume() {
                    log::error!("resuming DRM backend: {err:#}");
                }
                let mod_event = state.input.reset_modifiers();
                state.publish_outputs();
                if let Some(win) = state.window() {
                    if let Some(ev) = mod_event {
                        win.dispatch_input(
                            ev,
                            state.input.pointer_pos,
                            state.input.modifiers,
                            state.input.capslock,
                        );
                    }
                    win.set_active(true);
                    win.request_frame();
                }
            }
        })
        .map_err(|e| anyhow::anyhow!("registering libseat notifier: {e}"))?;

    handle
        .insert_source(drm_notifier, |event, _meta, state| match event {
            DrmEvent::VBlank(crtc) => {
                let pos = state.input.pointer_pos;
                let pressure = state.backend.borrow_mut().on_vblank(crtc, pos);
                state.bridge.notify_vblank(pressure);
                state.flush_presentation();
            }
            DrmEvent::Error(err) => {
                log::error!("DRM device error event: {err}");
                state.backend.borrow_mut().recover_stale_flips();
            }
        })
        .map_err(|e| anyhow::anyhow!("registering DRM notifier: {e}"))?;

    handle
        .insert_source(udev_backend, |event, _, state| {
            if matches!(
                event,
                UdevEvent::Added { .. } | UdevEvent::Changed { .. } | UdevEvent::Removed { .. }
            ) {
                match state.backend.borrow_mut().sync_connectors() {
                    Ok(true) => {
                        state.publish_outputs();
                        if let Some(win) = state.window() {
                            win.request_frame();
                        }
                    }
                    Ok(false) => {}
                    Err(err) => log::error!("handling udev DRM hotplug: {err:#}"),
                }
            }
        })
        .map_err(|e| anyhow::anyhow!("registering udev hotplug source: {e}"))?;

    handle
        .insert_source(libinput_backend, |event, _, state| {
            let (desktop_size, _) = state.backend.borrow().desktop_bounds();
            let outcome = state.input.process(event, desktop_size);
            let repeat_action = state.input.take_repeat_action();
            match outcome {
                InputOutcome::None | InputOutcome::DesktopGesture => {}
                InputOutcome::Hardware(HardwareKeyAction::SwitchVt(vt)) => {
                    state.repeat.stop();
                    log::info!("switching to VT {vt}");
                    if let Err(err) = state.session.change_vt(vt) {
                        log::error!("libseat VT switch to {vt} failed: {err}");
                    }
                }
                InputOutcome::Hardware(HardwareKeyAction::TerminateSession) => {
                    state.repeat.stop();
                    log::warn!("emergency kill chord pressed; terminating DRM session cleanly");
                    state.quit_requested.set(true);
                    state.signal.stop();
                }
                InputOutcome::LidToggled(closed) => {
                    log::info!("lid switch toggled: closed={closed}");
                    state.backend.borrow_mut().set_lid_closed(closed);
                    state.publish_outputs();
                    if let Some(win) = state.window() {
                        win.request_frame();
                    }
                }
                InputOutcome::PointerMoved { pos, input } => {
                    crate::drm::publish_pointer_pos(pos);
                    let restored = if state.cursor_hidden_by_typing.replace(false) {
                        let style = state.desired_cursor_style.get();
                        state
                            .bridge
                            .set_client_cursor(None, style == CursorStyle::Hidden);
                        state.backend.borrow_mut().set_cursor_style(style)
                    } else {
                        false
                    };
                    if !state.backend.borrow_mut().update_cursor_async(pos, restored) {
                        state.cursor_dirty.set(true);
                    }
                    let now = Instant::now();
                    if now.duration_since(state.last_activity) >= Duration::from_secs(1) {
                        state.last_activity = now;
                        state.bridge.notify_user_activity();
                    }
                    if state.bridge.is_locked() {
                        state
                            .bridge
                            .dispatch_locked_input(crate::input::Input::PointerMoved { to: pos });
                    } else {
                        state.pending_pointer_move = Some((pos, input));
                    }
                }
                InputOutcome::Platform { events, raw } => {
                    state.apply_repeat_action(repeat_action);
                    state.flush_pending_pointer_move(true);
                    let now = Instant::now();
                    if now.duration_since(state.last_activity) >= Duration::from_secs(1) {
                        state.last_activity = now;
                        state.bridge.notify_user_activity();
                    }
                    if state.bridge.is_locked() {
                        if let Some(raw) = raw {
                            state.bridge.dispatch_locked_input(raw);
                        }
                    } else {
                        let pos = state.input.pointer_pos;
                        let mods = state.input.modifiers;
                        let caps = state.input.capslock;
                        if let Some(win) = state.window() {
                            for ev in events {
                                win.dispatch_input(ev, pos, mods, caps);
                            }
                        }
                    }
                }
            }
        })
        .map_err(|e| anyhow::anyhow!("registering libinput source: {e}"))?;

    Ok(())
}
