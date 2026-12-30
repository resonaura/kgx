// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! [`kgx::PlatformWindow`] and [`kgx::PlatformDisplay`] backed by the bare-metal DRM/KMS desktop.

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Arc;

use futures::channel::oneshot;
use kgx::{
    Bounds, Capslock, DispatchEventResult, DisplayId, GpuSpecs, Modifiers, Pixels, PlatformAtlas,
    PlatformDisplay, PlatformInput, PlatformInputHandler, PlatformWindow, Point, PromptButton,
    PromptLevel, RequestFrameOptions, Scene, Size, WindowAppearance, WindowBackgroundAppearance,
    WindowBounds, WindowControlArea, px, size,
};

use super::backend::DrmBackend;
use super::bridge::DrmBridge;

#[derive(Debug)]
pub(crate) struct DrmDisplay {
    pub(crate) id: u32,
    pub(crate) bounds: Bounds<Pixels>,
}

impl PlatformDisplay for DrmDisplay {
    fn id(&self) -> DisplayId {
        DisplayId::new(u64::from(self.id))
    }

    fn uuid(&self) -> anyhow::Result<uuid::Uuid> {
        Ok(uuid::Uuid::from_u128(u128::from(self.id) + 1))
    }

    fn bounds(&self) -> Bounds<Pixels> {
        self.bounds
    }
}

#[derive(Default)]
struct WindowCallbacks {
    request_frame: Option<Box<dyn FnMut(RequestFrameOptions)>>,
    input: Option<Box<dyn FnMut(PlatformInput) -> DispatchEventResult>>,
    active_status_change: Option<Box<dyn FnMut(bool)>>,
    hover_status_change: Option<Box<dyn FnMut(bool)>>,
    resize: Option<Box<dyn FnMut(Size<Pixels>, f32)>>,
    close: Option<Box<dyn FnOnce()>>,
}

struct WindowData {
    logical_size: Size<Pixels>,
    scale_factor: f32,
    mouse_position: Point<Pixels>,
    modifiers: Modifiers,
    capslock: Capslock,
    input_handler: Option<PlatformInputHandler>,
    title: String,
    is_active: bool,
}

pub(crate) struct DrmWindowInner {
    backend: Rc<RefCell<DrmBackend>>,
    bridge: DrmBridge,
    wake: Rc<dyn Fn()>,
    data: RefCell<WindowData>,
    callbacks: RefCell<WindowCallbacks>,
    background: Cell<WindowBackgroundAppearance>,
    frame_requested: Cell<bool>,
}

pub(crate) struct DrmWindow(pub(crate) Rc<DrmWindowInner>);

impl DrmWindow {
    pub(crate) fn new(
        backend: Rc<RefCell<DrmBackend>>,
        bridge: DrmBridge,
        wake: Rc<dyn Fn()>,
    ) -> Self {
        let ((w, h), scale) = backend.borrow().desktop_bounds();
        Self(Rc::new(DrmWindowInner {
            backend,
            bridge,
            wake,
            data: RefCell::new(WindowData {
                logical_size: size(px(w as f32), px(h as f32)),
                scale_factor: scale as f32,
                mouse_position: Point::default(),
                modifiers: Modifiers::default(),
                capslock: Capslock::default(),
                input_handler: None,
                title: "YuzuOS".into(),
                is_active: true,
            }),
            callbacks: RefCell::new(WindowCallbacks::default()),
            background: Cell::new(WindowBackgroundAppearance::Opaque),
            frame_requested: Cell::new(true),
        }))
    }
}

impl DrmWindowInner {
    pub(crate) fn request_frame(&self) {
        if !self.frame_requested.replace(true) {
            (self.wake)();
        }
    }

    pub(crate) fn set_active(&self, active: bool) {
        self.data.borrow_mut().is_active = active;
        let cb = self.callbacks.borrow_mut().active_status_change.take();
        if let Some(mut cb) = cb {
            cb(active);
            self.callbacks
                .borrow_mut()
                .active_status_change
                .get_or_insert(cb);
        }
    }

    pub(crate) fn sync_desktop_geometry(&self) {
        let ((w, h), scale) = self.backend.borrow().desktop_bounds();
        let next_size = size(px(w as f32), px(h as f32));
        let next_scale = scale as f32;
        let changed = {
            let mut data = self.data.borrow_mut();
            let diff =
                data.logical_size != next_size || (data.scale_factor - next_scale).abs() > 1e-3;
            data.logical_size = next_size;
            data.scale_factor = next_scale;
            diff
        };
        if changed {
            let cb = self.callbacks.borrow_mut().resize.take();
            if let Some(mut cb) = cb {
                cb(next_size, next_scale);
                self.callbacks.borrow_mut().resize.get_or_insert(cb);
            }
            self.request_frame();
        }
    }

    pub(crate) fn dispatch_input(
        &self,
        input: PlatformInput,
        pointer_pos: (f64, f64),
        modifiers: Modifiers,
        capslock: Capslock,
    ) {
        {
            let mut data = self.data.borrow_mut();
            data.mouse_position = kgx::point(px(pointer_pos.0 as f32), px(pointer_pos.1 as f32));
            data.modifiers = modifiers;
            data.capslock = capslock;
        }
        // When keydown carries typed text, also feed the active text input handler if unhandled.
        let text_to_insert = match &input {
            PlatformInput::KeyDown(ev)
                if !ev.keystroke.modifiers.control
                    && !ev.keystroke.modifiers.alt
                    && !ev.keystroke.modifiers.platform =>
            {
                ev.keystroke.key_char.clone()
            }
            _ => None,
        };
        let result = {
            let mut cb = self.callbacks.borrow_mut().input.take();
            let res = cb.as_mut().map(|f| f(input));
            if let Some(f) = cb {
                self.callbacks.borrow_mut().input.get_or_insert(f);
            }
            res
        };
        if result.is_none_or(|r| r.propagate)
            && let Some(text) = text_to_insert
        {
            let mut handler = self.data.borrow_mut().input_handler.take();
            if let Some(ref mut h) = handler {
                h.replace_text_in_range(None, &text);
            }
            if let Some(h) = handler {
                self.data.borrow_mut().input_handler.get_or_insert(h);
            }
        }
    }

    pub(crate) fn run_frame_if_needed(&self) -> bool {
        if !self.frame_requested.get() || !self.backend.borrow().can_present() {
            return false;
        }
        self.frame_requested.set(false);
        let cb = self.callbacks.borrow_mut().request_frame.take();
        if let Some(mut cb) = cb {
            cb(RequestFrameOptions {
                require_presentation: false,
                force_render: false,
            });
            self.callbacks.borrow_mut().request_frame.get_or_insert(cb);
            return true;
        }
        false
    }

    pub(crate) fn close(&self) {
        let cb = self.callbacks.borrow_mut().close.take();
        if let Some(cb) = cb {
            cb();
        }
    }
}

impl raw_window_handle::HasWindowHandle for DrmWindow {
    fn window_handle(
        &self,
    ) -> Result<raw_window_handle::WindowHandle<'_>, raw_window_handle::HandleError> {
        Err(raw_window_handle::HandleError::NotSupported)
    }
}

impl raw_window_handle::HasDisplayHandle for DrmWindow {
    fn display_handle(
        &self,
    ) -> Result<raw_window_handle::DisplayHandle<'_>, raw_window_handle::HandleError> {
        Err(raw_window_handle::HandleError::NotSupported)
    }
}

impl PlatformWindow for DrmWindow {
    fn bounds(&self) -> Bounds<Pixels> {
        Bounds::new(Point::default(), self.0.data.borrow().logical_size)
    }

    fn is_maximized(&self) -> bool {
        true
    }

    fn window_bounds(&self) -> WindowBounds {
        WindowBounds::Fullscreen(self.bounds())
    }

    fn content_size(&self) -> Size<Pixels> {
        self.0.data.borrow().logical_size
    }

    fn resize(&mut self, _size: Size<Pixels>) {}

    fn scale_factor(&self) -> f32 {
        self.0.data.borrow().scale_factor
    }

    fn appearance(&self) -> WindowAppearance {
        WindowAppearance::Dark
    }

    fn display(&self) -> Option<Rc<dyn PlatformDisplay>> {
        Some(Rc::new(DrmDisplay {
            id: 0,
            bounds: self.bounds(),
        }))
    }

    fn mouse_position(&self) -> Point<Pixels> {
        self.0.data.borrow().mouse_position
    }

    fn modifiers(&self) -> Modifiers {
        self.0.data.borrow().modifiers
    }

    fn capslock(&self) -> Capslock {
        self.0.data.borrow().capslock
    }

    fn set_input_handler(&mut self, input_handler: PlatformInputHandler) {
        self.0.data.borrow_mut().input_handler = Some(input_handler);
    }

    fn take_input_handler(&mut self) -> Option<PlatformInputHandler> {
        self.0.data.borrow_mut().input_handler.take()
    }

    fn prompt(
        &self,
        _level: PromptLevel,
        _msg: &str,
        _detail: Option<&str>,
        _answers: &[PromptButton],
    ) -> Option<oneshot::Receiver<usize>> {
        None
    }

    fn activate(&self) {}

    fn is_active(&self) -> bool {
        self.0.data.borrow().is_active
    }

    fn is_hovered(&self) -> bool {
        self.0.data.borrow().is_active
    }

    fn background_appearance(&self) -> WindowBackgroundAppearance {
        self.0.background.get()
    }

    fn set_title(&mut self, title: &str) {
        self.0.data.borrow_mut().title = title.to_owned();
    }

    fn get_title(&self) -> String {
        self.0.data.borrow().title.clone()
    }

    fn set_background_appearance(&self, appearance: WindowBackgroundAppearance) {
        self.0.background.set(appearance);
    }

    fn minimize(&self) {}
    fn zoom(&self) {}
    fn toggle_fullscreen(&self) {}

    fn is_fullscreen(&self) -> bool {
        true
    }

    fn frame_waker(&self) -> Option<Rc<dyn Fn()>> {
        let inner = Rc::downgrade(&self.0);
        Some(Rc::new(move || {
            if let Some(inner) = inner.upgrade() {
                inner.request_frame();
            }
        }))
    }

    fn schedule_frame(&self) {
        self.0.request_frame();
    }

    fn on_request_frame(&self, callback: Box<dyn FnMut(RequestFrameOptions)>) {
        self.0.callbacks.borrow_mut().request_frame = Some(callback);
    }

    fn on_input(&self, callback: Box<dyn FnMut(PlatformInput) -> DispatchEventResult>) {
        self.0.callbacks.borrow_mut().input = Some(callback);
    }

    fn on_active_status_change(&self, callback: Box<dyn FnMut(bool)>) {
        self.0.callbacks.borrow_mut().active_status_change = Some(callback);
    }

    fn on_hover_status_change(&self, callback: Box<dyn FnMut(bool)>) {
        self.0.callbacks.borrow_mut().hover_status_change = Some(callback);
    }

    fn on_resize(&self, callback: Box<dyn FnMut(Size<Pixels>, f32)>) {
        self.0.callbacks.borrow_mut().resize = Some(callback);
    }

    fn on_moved(&self, _callback: Box<dyn FnMut()>) {}
    fn on_should_close(&self, _callback: Box<dyn FnMut() -> bool>) {}
    fn on_hit_test_window_control(&self, _callback: Box<dyn FnMut() -> Option<WindowControlArea>>) {
    }

    fn on_close(&self, callback: Box<dyn FnOnce()>) {
        self.0.callbacks.borrow_mut().close = Some(callback);
    }

    fn on_appearance_changed(&self, _callback: Box<dyn FnMut()>) {}

    fn draw(&self, scene: &Scene) {
        let (scale, pointer_pos) = {
            let data = self.0.data.borrow();
            (
                f64::from(data.scale_factor),
                (
                    f64::from(data.mouse_position.x),
                    f64::from(data.mouse_position.y),
                ),
            )
        };
        let (client_cursor, hidden) = self.0.bridge.client_cursor();
        let mut backend = self.0.backend.borrow_mut();
        if (client_cursor.is_some() || hidden) && backend.sync_client_cursor(client_cursor, hidden)
        {
            backend.update_cursor_async(pointer_pos, true);
        }
        backend.present_all(scene, scale, pointer_pos, &self.0.bridge);
    }

    fn sprite_atlas(&self) -> Arc<dyn PlatformAtlas> {
        self.0.backend.borrow().atlas.clone()
    }

    fn is_subpixel_rendering_supported(&self) -> bool {
        self.0.backend.borrow().wgpu.supports_dual_source_blending()
    }

    fn gpu_specs(&self) -> Option<GpuSpecs> {
        let info = self.0.backend.borrow().wgpu.adapter.get_info();
        Some(GpuSpecs {
            is_software_emulated: info.device_type == wgpu::DeviceType::Cpu,
            device_name: info.name,
            driver_name: info.driver,
            driver_info: info.driver_info,
        })
    }

    fn gpu_context(&self) -> Option<Box<dyn std::any::Any>> {
        let backend = self.0.backend.borrow();
        Some(Box::new((
            Arc::clone(&backend.wgpu.device),
            Arc::clone(&backend.wgpu.queue),
        )))
    }

    fn gpu_device_lost(&self) -> Option<bool> {
        Some(self.0.backend.borrow().wgpu.device_lost())
    }

    fn update_ime_position(&self, _bounds: Bounds<Pixels>) {}
}
