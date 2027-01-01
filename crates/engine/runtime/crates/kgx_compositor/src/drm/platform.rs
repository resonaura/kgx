// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! [`kgx::Platform`] backed by bare-metal Linux DRM/KMS + `libseat` + `udev` + `libinput`.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::{Rc, Weak};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Context as _;
use futures::channel::oneshot;
use kgx::{
    Action, AnyWindowHandle, BackgroundExecutor, Bounds, ClipboardItem, CursorStyle,
    DummyKeyboardMapper, ForegroundExecutor, Keymap, Menu, MenuItem, PathPromptOptions, Platform,
    PlatformDisplay, PlatformKeyboardLayout, PlatformKeyboardMapper, PlatformTextSystem,
    PlatformWindow, Point, RunnableVariant, Task, ThermalState, WindowAppearance, WindowKind,
    WindowParams, px, size,
};
use smithay::backend::libinput::{LibinputInputBackend, LibinputSessionInterface};
use smithay::backend::udev::UdevBackend;
use smithay::reexports::calloop::ping::{Ping, make_ping};
use smithay::reexports::calloop::{EventLoop, LoopSignal};
use smithay::reexports::input::Libinput;

use super::backend::DrmBackend;
use super::bridge::DrmBridge;
use super::dispatcher::DrmDispatcher;
use super::event_loop::{LoopState, register_sources};
use super::input::LibinputProcessor;
use super::repeat::KeyRepeater;
use super::seat::open_libseat;
use super::window::{DrmDisplay, DrmWindow, DrmWindowInner};
use super::{KeyboardConfig, TouchpadConfig};

/// Bare-metal Linux DRM/KMS `kgx::Platform` implementation.
pub struct DrmPlatform {
    event_loop: RefCell<Option<EventLoop<'static, LoopState>>>,
    loop_state: RefCell<Option<LoopState>>,
    signal: LoopSignal,
    wake_ping: Ping,
    background_executor: BackgroundExecutor,
    foreground_executor: ForegroundExecutor,
    text_system: Arc<dyn PlatformTextSystem>,
    backend: Rc<RefCell<DrmBackend>>,
    bridge: DrmBridge,
    window: Rc<RefCell<Option<(AnyWindowHandle, Weak<DrmWindowInner>)>>>,
    quit_requested: Rc<Cell<bool>>,
    cursor_image_dirty: Rc<Cell<bool>>,
    cursor_hidden_by_typing: Rc<Cell<bool>>,
    desired_cursor_style: Rc<Cell<CursorStyle>>,
    clipboard: RefCell<Option<ClipboardItem>>,
    primary: RefCell<Option<ClipboardItem>>,
    quit_callback: RefCell<Option<Box<dyn FnMut() -> bool>>>,
    keyboard_layout_cb: Rc<RefCell<Option<Box<dyn FnMut()>>>>,
    layout_name: Rc<RefCell<String>>,
}

impl DrmPlatform {
    /// Opens `libseat`, `udev`, the primary DRM/GBM device, matching Vulkan context, and
    /// `libinput` on the current seat.
    pub fn new() -> anyhow::Result<Self> {
        let (mut session, session_notifier, seat_name) = open_libseat()?;
        let (backend, drm_notifier) = DrmBackend::open(&mut session, &seat_name)?;
        let backend = Rc::new(RefCell::new(backend));

        let mut libinput_ctx =
            Libinput::new_with_udev(LibinputSessionInterface::from(session.clone()));
        libinput_ctx
            .udev_assign_seat(&seat_name)
            .map_err(|()| anyhow::anyhow!("libinput failed to assign seat {seat_name:?}"))?;
        let libinput_backend = LibinputInputBackend::new(libinput_ctx.clone());

        let udev_backend = UdevBackend::new(&seat_name)
            .with_context(|| format!("initializing udev monitor on seat {seat_name:?}"))?;

        let touchpad = TouchpadConfig::default();
        let keyboard = KeyboardConfig::from_env();
        let input = LibinputProcessor::new(touchpad, keyboard.clone())?;
        let layout_name = Rc::new(RefCell::new(input.layout_name()));
        let bridge = DrmBridge::new(touchpad, keyboard);

        let event_loop =
            EventLoop::<LoopState>::try_new().context("creating DRM calloop event loop")?;
        let handle = event_loop.handle();
        let signal = event_loop.get_signal();

        let (wake_ping, wake_source) = make_ping().context("creating DRM wake ping")?;
        bridge.set_wake({
            let ping = wake_ping.clone();
            Box::new(move || ping.ping())
        });
        let (main_tx, main_rx) = smithay::reexports::calloop::channel::channel::<RunnableVariant>();
        register_sources(
            &handle,
            wake_source,
            main_rx,
            session_notifier,
            drm_notifier,
            udev_backend,
            libinput_backend,
        )?;

        let dispatcher = Arc::new(DrmDispatcher::new(main_tx));
        let window = Rc::new(RefCell::new(None));
        let quit_requested = Rc::new(Cell::new(false));
        let cursor_dirty = Rc::new(Cell::new(false));
        let cursor_image_dirty = Rc::new(Cell::new(false));
        let cursor_hidden_by_typing = Rc::new(Cell::new(false));
        let desired_cursor_style = Rc::new(Cell::new(CursorStyle::Arrow));
        let keyboard_layout_cb = Rc::new(RefCell::new(None));

        let loop_state = LoopState {
            session,
            libinput: libinput_ctx,
            backend: Rc::clone(&backend),
            input,
            repeat: KeyRepeater::default(),
            loop_handle: handle,
            bridge: bridge.clone(),
            window: Rc::clone(&window),
            signal: signal.clone(),
            quit_requested: Rc::clone(&quit_requested),
            cursor_dirty: Rc::clone(&cursor_dirty),
            cursor_image_dirty: Rc::clone(&cursor_image_dirty),
            cursor_hidden_by_typing: Rc::clone(&cursor_hidden_by_typing),
            desired_cursor_style: Rc::clone(&desired_cursor_style),
            pending_pointer_move: None,
            last_pointer_dispatch: Instant::now(),
            last_activity: Instant::now(),
            keyboard_layout_cb: Rc::clone(&keyboard_layout_cb),
            layout_name: Rc::clone(&layout_name),
        };
        loop_state.publish_outputs();

        Ok(Self {
            event_loop: RefCell::new(Some(event_loop)),
            loop_state: RefCell::new(Some(loop_state)),
            signal,
            wake_ping,
            background_executor: BackgroundExecutor::new(dispatcher.clone()),
            foreground_executor: ForegroundExecutor::new(dispatcher),
            text_system: Arc::new(kgx_wgpu::CosmicTextSystem::new("IBM Plex Sans")),
            backend,
            bridge,
            window,
            quit_requested,
            cursor_image_dirty,
            cursor_hidden_by_typing,
            desired_cursor_style,
            clipboard: RefCell::new(None),
            primary: RefCell::new(None),
            quit_callback: RefCell::new(None),
            keyboard_layout_cb,
            layout_name,
        })
    }
}

impl Platform for DrmPlatform {
    fn background_executor(&self) -> BackgroundExecutor {
        self.background_executor.clone()
    }

    fn foreground_executor(&self) -> ForegroundExecutor {
        self.foreground_executor.clone()
    }

    fn text_system(&self) -> Arc<dyn PlatformTextSystem> {
        Arc::clone(&self.text_system)
    }

    fn run(&self, on_finish_launching: Box<dyn 'static + FnOnce()>) {
        on_finish_launching();
        let mut band = crate::priority::Held::new();
        let Some(mut event_loop) = self.event_loop.borrow_mut().take() else {
            return;
        };
        let Some(mut state) = self.loop_state.borrow_mut().take() else {
            return;
        };
        let _ = event_loop.run(Some(Duration::from_millis(50)), &mut state, |state| {
            band.keep();
            state.drain_bridge_commands();
            state.flush_presentation();
            if state.quit_requested.get() {
                state.signal.stop();
            }
        });
        let quit_cb = self.quit_callback.borrow_mut().take();
        if let Some(mut cb) = quit_cb {
            let _ = cb();
        }
        if let Some(win) = state.window() {
            win.close();
        }
        DrmBridge::uninstall();
    }

    fn quit(&self) {
        self.quit_requested.set(true);
        self.signal.stop();
        self.wake_ping.ping();
    }

    fn restart(&self, _binary_path: Option<PathBuf>, _arguments: Vec<std::ffi::OsString>) {
        self.quit();
    }

    fn activate(&self, _ignoring_other_apps: bool) {}
    fn hide(&self) {}
    fn hide_other_apps(&self) {}
    fn unhide_other_apps(&self) {}

    fn displays(&self) -> Vec<Rc<dyn PlatformDisplay>> {
        self.backend
            .borrow()
            .output_infos()
            .into_iter()
            .enumerate()
            .map(|(idx, info)| {
                Rc::new(DrmDisplay {
                    id: idx as u32,
                    bounds: Bounds::new(
                        Point::new(px(info.x as f32), px(info.y as f32)),
                        size(px(info.width as f32), px(info.height as f32)),
                    ),
                }) as Rc<dyn PlatformDisplay>
            })
            .collect()
    }

    fn primary_display(&self) -> Option<Rc<dyn PlatformDisplay>> {
        self.displays().into_iter().next()
    }

    fn active_window(&self) -> Option<AnyWindowHandle> {
        let guard = self.window.borrow();
        let (handle, weak) = guard.as_ref()?;
        (weak.strong_count() > 0).then_some(*handle)
    }

    fn open_window(
        &self,
        handle: AnyWindowHandle,
        params: WindowParams,
    ) -> anyhow::Result<Box<dyn PlatformWindow>> {
        anyhow::ensure!(
            matches!(params.kind, WindowKind::Normal),
            "DRM session supports a single root desktop window"
        );
        let ping = self.wake_ping.clone();
        let window = DrmWindow::new(
            Rc::clone(&self.backend),
            self.bridge.clone(),
            Rc::new(move || ping.ping()),
        );
        *self.window.borrow_mut() = Some((handle, Rc::downgrade(&window.0)));
        self.wake_ping.ping();
        Ok(Box::new(window))
    }

    fn window_appearance(&self) -> WindowAppearance {
        WindowAppearance::Dark
    }

    fn open_url(&self, url: &str) {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }

    fn on_open_urls(&self, _callback: Box<dyn FnMut(Vec<String>)>) {}

    fn register_url_scheme(&self, _url: &str) -> Task<anyhow::Result<()>> {
        Task::ready(Ok(()))
    }

    fn prompt_for_paths(
        &self,
        _options: PathPromptOptions,
    ) -> oneshot::Receiver<anyhow::Result<Option<Vec<PathBuf>>>> {
        let (tx, rx) = oneshot::channel();
        let _ = tx.send(Ok(None));
        rx
    }

    fn prompt_for_new_path(
        &self,
        _directory: &Path,
        _suggested_name: Option<&str>,
    ) -> oneshot::Receiver<anyhow::Result<Option<PathBuf>>> {
        let (tx, rx) = oneshot::channel();
        let _ = tx.send(Ok(None));
        rx
    }

    fn can_select_mixed_files_and_dirs(&self) -> bool {
        true
    }

    fn reveal_path(&self, path: &Path) {
        let _ = std::process::Command::new("xdg-open")
            .arg(path.parent().unwrap_or(path))
            .spawn();
    }

    fn open_with_system(&self, path: &Path) {
        let _ = std::process::Command::new("xdg-open").arg(path).spawn();
    }

    fn on_quit(&self, callback: Box<dyn FnMut() -> bool>) {
        *self.quit_callback.borrow_mut() = Some(callback);
    }

    fn on_reopen(&self, _callback: Box<dyn FnMut()>) {}
    fn on_system_wake(&self, _callback: Box<dyn FnMut()>) {}
    fn set_menus(&self, _menus: Vec<Menu>, _keymap: &Keymap) {}
    fn set_dock_menu(&self, _menu: Vec<MenuItem>, _keymap: &Keymap) {}
    fn on_app_menu_action(&self, _callback: Box<dyn FnMut(&dyn Action)>) {}
    fn on_will_open_app_menu(&self, _callback: Box<dyn FnMut()>) {}
    fn on_validate_app_menu_command(&self, _callback: Box<dyn FnMut(&dyn Action) -> bool>) {}

    fn thermal_state(&self) -> ThermalState {
        ThermalState::Nominal
    }

    fn on_thermal_state_change(&self, _callback: Box<dyn FnMut()>) {}

    fn compositor_name(&self) -> &'static str {
        "drm"
    }

    fn app_path(&self) -> anyhow::Result<PathBuf> {
        std::env::current_exe().context("resolving executable path")
    }

    fn path_for_auxiliary_executable(&self, name: &str) -> anyhow::Result<PathBuf> {
        let exe = self.app_path()?;
        Ok(exe.parent().context("missing parent dir")?.join(name))
    }

    fn set_cursor_style(&self, style: CursorStyle) {
        if style != CursorStyle::Hidden {
            self.desired_cursor_style.set(style);
            if self.cursor_hidden_by_typing.get() {
                return;
            }
        }
        self.bridge
            .set_client_cursor(None, style == CursorStyle::Hidden);
        if self.backend.borrow_mut().set_cursor_style(style) {
            self.cursor_image_dirty.set(true);
            self.wake_ping.ping();
        }
    }

    fn hide_cursor_until_mouse_moves(&self) {
        self.cursor_hidden_by_typing.set(true);
        self.set_cursor_style(CursorStyle::Hidden);
    }

    fn is_cursor_visible(&self) -> bool {
        self.backend
            .borrow()
            .cursor
            .as_ref()
            .is_some_and(|c| c.fb_handle().is_some())
    }

    fn should_auto_hide_scrollbars(&self) -> bool {
        true
    }

    fn read_from_clipboard(&self) -> Option<ClipboardItem> {
        self.bridge
            .clipboard_cache()
            .or_else(|| self.clipboard.borrow().clone())
    }

    fn write_to_clipboard(&self, item: ClipboardItem) {
        *self.clipboard.borrow_mut() = Some(item.clone());
        self.bridge.notify_clipboard_write(item);
    }

    fn read_from_primary(&self) -> Option<ClipboardItem> {
        self.primary.borrow().clone()
    }

    fn write_to_primary(&self, item: ClipboardItem) {
        *self.primary.borrow_mut() = Some(item);
    }

    fn write_credentials(
        &self,
        _url: &str,
        _username: &str,
        _password: &[u8],
    ) -> Task<anyhow::Result<()>> {
        Task::ready(Ok(()))
    }

    fn read_credentials(
        &self,
        _url: &str,
    ) -> Task<anyhow::Result<Option<(String, Vec<u8>)>>> {
        Task::ready(Ok(None))
    }

    fn delete_credentials(&self, _url: &str) -> Task<anyhow::Result<()>> {
        Task::ready(Ok(()))
    }

    fn keyboard_layout(&self) -> Box<dyn PlatformKeyboardLayout> {
        Box::new(DrmKeyboardLayout(self.layout_name.borrow().clone()))
    }

    fn keyboard_mapper(&self) -> Rc<dyn PlatformKeyboardMapper> {
        Rc::new(DummyKeyboardMapper)
    }

    fn on_keyboard_layout_change(&self, callback: Box<dyn FnMut()>) {
        *self.keyboard_layout_cb.borrow_mut() = Some(callback);
    }
}

struct DrmKeyboardLayout(String);

impl PlatformKeyboardLayout for DrmKeyboardLayout {
    fn id(&self) -> &str {
        &self.0
    }

    fn name(&self) -> &str {
        &self.0
    }
}
