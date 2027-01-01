// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The headless compositor: a socket, an event loop and a picture.

use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use anyhow::Context as _;
use kgx::{DevicePixels, Scene, size};
use kgx_wgpu::WgpuRenderer;
use smithay::reexports::calloop::generic::Generic;
use smithay::reexports::calloop::{EventLoop, Interest, Mode, PostAction};
use smithay::reexports::wayland_server::{Display, ListeningSocket};

use crate::clipboard::ClipboardSnapshot;
use crate::dmabuf::DmabufImporter;
use crate::gpu::{Gpu, open_gpu};
use crate::grabs::Wish;
use crate::input::Input;
use crate::screens::{ScreenOutputSpec, ScreenPlace};
use crate::seat::Cursor;
use crate::state::{ClientState, State};
use crate::windows::{Aim, DecorationPolicy, Fill, WindowId, WindowInfo};

pub struct CompositorOptions {
    /// Of the picture, in its own pixels.
    pub size: (u32, u32),
    /// How many of them, along a line, make one pixel of the clients. Places and sizes of windows
    /// count in those of the clients.
    pub scale: f64,
    /// Where clients connect. Without it, the first free `wayland-N` in `XDG_RUNTIME_DIR`.
    pub socket: Option<PathBuf>,
}

/// A picture of the desktop, as rows of RGBA without gaps.
#[derive(Clone, Debug)]
pub struct Frame {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

impl Frame {
    /// The colour at a place in the picture.
    ///
    /// # Panics
    ///
    /// When the place is outside of it.
    pub fn pixel(&self, x: u32, y: u32) -> [u8; 4] {
        assert!(x < self.width && y < self.height, "({x}, {y}) is outside");
        let start = (y as usize * self.width as usize + x as usize) * 4;
        std::array::from_fn(|channel| self.pixels[start + channel])
    }
}

/// The clients and their windows.
///
/// There are two ways to see them. As elements of KGX: [`for_elements`](Self::for_elements) makes
/// it, [`run`](Self::run) answers the clients and [`client_window`](crate::client_window) shows a
/// window. Or as a plain picture without a frame or a shell: after [`new`](Self::new) the caller
/// turns the event loop with [`dispatch`](Self::dispatch) and asks for
/// [`render`](Self::render).
pub struct Compositor {
    // The renderer and the state go before the loop, which holds the display with all clients.
    renderer: Option<WgpuRenderer>,
    pub(crate) state: State,
    pub(crate) events: EventLoop<'static, State>,
    socket: PathBuf,
    size: (u32, u32),
    imports_dmabufs: bool,
}

impl Compositor {
    /// One that draws for itself, on a device of its own.
    pub fn new(options: CompositorOptions) -> anyhow::Result<Self> {
        let (width, height) = options.size;
        let (context, gpu) = open_gpu()?;
        let max_size = context.device.limits().max_texture_dimension_2d;
        anyhow::ensure!(
            (1..=max_size).contains(&width) && (1..=max_size).contains(&height),
            "a picture of {width}x{height} does not fit the GPU"
        );
        let renderer = WgpuRenderer::new_offscreen(
            &context,
            size(DevicePixels(width as i32), DevicePixels(height as i32)),
        )?;
        let mut compositor = Self::for_elements(options, &gpu)?;
        compositor.renderer = Some(renderer);
        compositor.state.aim = Aim::Everywhere;
        Ok(compositor)
    }

    /// One whose windows are elements in a window of KGX that draws with this device.
    pub fn for_elements(options: CompositorOptions, gpu: &Gpu) -> anyhow::Result<Self> {
        let importer = gpu
            .dmabuf_extensions
            .as_ref()
            .map(|extensions| DmabufImporter::new(gpu, extensions))
            .transpose()?;
        let imports_dmabufs = importer
            .as_ref()
            .is_some_and(|importer| !importer.formats().is_empty());

        let events = EventLoop::<State>::try_new().context("creating the event loop")?;
        let display = Display::<State>::new().context("creating the Wayland display")?;
        let state = State::new(
            display.handle(),
            events.handle(),
            gpu,
            importer,
            options.size,
            options.scale,
        )?;
        let socket = listen(&events, options.socket)?;
        events
            .handle()
            .insert_source(
                Generic::new(display, Interest::READ, Mode::Level),
                |_, display, state| {
                    // SAFETY: the display is not dropped or replaced while it is registered.
                    unsafe { display.get_mut() }.dispatch_clients(state)?;
                    Ok(PostAction::Continue)
                },
            )
            .map_err(|error| anyhow::anyhow!("watching the clients: {error}"))?;

        Ok(Self {
            renderer: None,
            state,
            events,
            socket,
            size: options.size,
            imports_dmabufs,
        })
    }

    /// The path of the socket, for the `WAYLAND_DISPLAY` of clients.
    pub fn socket(&self) -> &std::path::Path {
        &self.socket
    }

    /// Whether clients are offered `linux-dmabuf`. It depends on the Vulkan driver.
    pub fn imports_dmabufs(&self) -> bool {
        self.imports_dmabufs
    }

    /// Answers the clients. Waits up to `timeout` for the first of them to say something.
    pub fn dispatch(&mut self, timeout: Duration) -> anyhow::Result<()> {
        self.state.buffers.poll_released();
        self.flush()?;
        self.events
            .dispatch(Some(timeout), &mut self.state)
            .context("running the event loop")?;
        self.state.tidy();
        self.state.buffers.poll_released();
        self.flush()
    }

    /// The windows, from the back to the front.
    pub fn windows(&self) -> Vec<WindowInfo> {
        self.state.window_infos()
    }

    /// Puts the top-left corner of a window at a place in the picture. Says whether there is such
    /// a window.
    pub fn place(&mut self, id: WindowId, (x, y): (i32, i32)) -> bool {
        match self.state.window_mut(id) {
            Some(window) => {
                window.move_to((x, y).into());
                self.state.changed = true;
                true
            }
            None => false,
        }
    }

    /// Brings a window to the front, also when it was minimized, and gives it the keyboard.
    pub fn focus(&mut self, id: WindowId) -> bool {
        let found = self.state.focus(id);
        self.send();
        found
    }

    /// Takes the keyboard from a window. The shell has it now.
    pub fn blur(&mut self, id: WindowId) {
        self.clear_client_modifiers();
        self.state.blur(id);
        self.send();
    }

    /// Tells the clients which screens lie in the picture, the main one first. They all have the
    /// scale of the picture. Without any, there is one as large as the picture.
    pub fn place_screens(&mut self, screens: &[ScreenPlace]) {
        self.state.place_screens(screens);
        self.send();
    }

    /// Tells the clients full per-output DRM/KMS metadata (mode, refresh rate, scale, transform).
    pub fn place_screen_specs(&mut self, specs: &[ScreenOutputSpec]) {
        self.state.place_screen_specs(specs);
        self.send();
    }

    /// Engages the Rust-level session lock gate, suppressing client windows and input.
    pub fn lock_session(&mut self) {
        self.state.lock_session();
        self.send();
    }

    /// Releases an internally-engaged lock gate (leaves `ext-session-lock-v1` client locks intact).
    pub fn unlock_session(&mut self) {
        self.state.unlock_session();
        self.send();
    }

    /// Forces unlock even after an `ext-session-lock-v1` client exits unexpectedly.
    pub fn force_unlock_session(&mut self) {
        self.state.force_unlock_session();
        self.send();
    }

    /// Whether the session is currently locked (via `ext-session-lock-v1` or the Rust lock gate).
    pub fn is_locked(&self) -> bool {
        self.state.is_locked()
    }

    /// Reports user input activity to `ext-idle-notify-v1` clients (such as `lock/guard`).
    pub fn notify_idle_activity(&mut self) {
        self.state.notify_idle_activity();
        self.send();
    }

    /// Returns a direct-scanout dma-buf candidate for `output_area`, if an unobstructed opaque
    /// fullscreen client window fills it.
    #[cfg(feature = "drm-backend")]
    pub fn direct_scanout_candidate(
        &self,
        output_area: smithay::utils::Rectangle<i32, smithay::utils::Logical>,
    ) -> Option<crate::drm::DirectScanoutCandidate> {
        let (wl_buffer, dmabuf) = self.state.direct_scanout_dmabuf(output_area)?;
        Some(crate::drm::DirectScanoutCandidate { wl_buffer, dmabuf })
    }

    /// Snapshots all active `ext-session-lock-v1` surfaces into `PaintSurface` primitives so the
    /// DRM backend can render the lock screen directly without re-entering KGX's `App` cell.
    #[cfg(feature = "drm-backend")]
    pub fn lock_surfaces_snapshot(&self) -> Vec<kgx::PaintSurface> {
        if !self.state.is_locked() {
            return Vec::new();
        }
        let mut scene = Scene::default();
        self.state.paint(&mut scene);
        scene.surfaces
    }

    /// Sends frame callbacks to active lock surfaces and releases retired buffers.
    #[cfg(feature = "drm-backend")]
    pub fn finish_lock_frame(&mut self) {
        if !self.state.is_locked() {
            return;
        }
        self.state.send_frames();
        if let Err(error) = self.state.buffers.release_retired() {
            log::error!("releasing retired lock client buffers: {error:#}");
        }
        self.send();
    }

    /// Tells the clients another size and scale of the picture. Screens that were placed stay
    /// where they are.
    pub fn resize_screen(&mut self, size: (u32, u32), scale: f64) {
        self.size = size;
        self.state.resize_screen(size, scale);
        self.send();
    }

    /// Asks the client for a size. The window has it once the client has drawn it.
    pub fn resize(&mut self, id: WindowId, (width, height): (i32, i32)) -> bool {
        self.state.last_shell_interaction = Some(std::time::Instant::now());
        let found = self.state.ask_size(id, (width, height).into());
        self.send();
        found
    }

    /// Lets a window fill the picture, or gives it back its place.
    pub fn maximize(&mut self, id: WindowId, on: bool) -> bool {
        let found = self.state.fill_screen(id, Fill::Maximized, on);
        self.send();
        found
    }

    /// Takes a window off the picture until it gets the focus again.
    pub fn minimize(&mut self, id: WindowId) -> bool {
        let found = self.state.minimize(id);
        self.send();
        found
    }

    /// Asks the client to close a window. It may ask the user about it first.
    pub fn close(&mut self, id: WindowId) -> bool {
        let window = self.state.window(id);
        let found = window.map(|window| window.toplevel.close()).is_some();
        self.send();
        found
    }

    /// Sets how client-side vs server-side decoration requests are handled.
    pub fn set_decoration_policy(&mut self, policy: DecorationPolicy) {
        self.state.set_decoration_policy(policy);
        self.send();
    }

    /// Hands on what the user did. The window that is in front at a place gets it.
    pub fn input(&mut self, input: Input) {
        self.state.input(Aim::Everywhere, input);
        self.send();
    }

    /// Hands on what the user did to one window and its popups, whatever is in front of it; or to
    /// none, when the pointer has left the windows. Places are where they would be if the window
    /// was at its [position](WindowInfo::position).
    pub fn input_on(&mut self, window: Option<WindowId>, input: Input) {
        if window.is_none() {
            self.state.last_shell_interaction = Some(std::time::Instant::now());
        }
        let aim = window.map_or(Aim::Nowhere, Aim::Window);
        self.state.input(aim, input);
        self.send();
    }

    /// The window [`input_on`](Self::input_on) was last called for.
    pub(crate) fn has_pointer(&self, id: WindowId) -> bool {
        self.state.aim == Aim::Window(id)
    }

    /// Whether something that is seen has changed since the last call.
    pub fn take_changed(&mut self) -> bool {
        let meta = std::mem::take(&mut self.state.changed);
        if meta {
            self.state.meta_pending = true;
        }
        let pixels = std::mem::take(&mut self.state.pixels_changed);
        meta || pixels
    }

    /// Whether window/session metadata changed since the last JS state report.
    pub fn take_meta_changed(&mut self) -> bool {
        let meta = std::mem::take(&mut self.state.changed);
        std::mem::take(&mut self.state.meta_pending) || meta
    }

    /// Leaves it to the shell to drag windows and to let them fill the screen, when their clients
    /// ask for it. [`take_wishes`](Self::take_wishes) has what they ask.
    pub fn leave_holds_to_shell(&mut self, on: bool) {
        self.state.shell_holds = on;
    }

    /// What clients have asked of the shell since the last call.
    pub fn take_wishes(&mut self) -> Vec<Wish> {
        self.state.settle_dragged_files();
        std::mem::take(&mut self.state.wishes)
    }

    /// Marks metadata dirty so the next observer tick pushes a fresh state snapshot to JS.
    pub fn mark_meta_changed(&mut self) {
        self.state.meta_pending = true;
    }

    /// Sets rolling compositor frame-budget pressure (`0` normal, `1` busy, `2` heavy).
    pub fn set_frame_pressure(&mut self, level: u8) {
        self.state.frame_pressure = level.min(2);
    }

    /// Non-blocking poll of retired client dma-bufs whose GPU handover finished, flushing
    /// `wl_buffer.release` back to clients immediately.
    pub fn poll_released_buffers(&mut self) {
        if self.state.buffers.poll_released() {
            self.send();
        }
    }

    /// An element has painted a window.
    pub(crate) fn painted(&mut self, id: WindowId) {
        // Submit handover barriers and drain any already-finished buffers without blocking the
        // main compositor thread on the previous frame's GPU submission.
        if let Err(error) = self.state.buffers.release_retired_async() {
            log::error!("the buffers of clients are not given back: {error:#}");
        }
        self.state.window_painted(id);
        self.send();
    }

    /// Lets the clients know at once. The ones that are gone are found by the event loop.
    pub(crate) fn send(&mut self) {
        if let Err(error) = self.flush() {
            log::warn!("{error:#}");
        }
    }

    /// How the pointer looks now.
    pub fn cursor(&self) -> Cursor {
        self.state.cursor()
    }

    /// Snapshot of the latest non-concealed clipboard selection.
    pub fn clipboard_snapshot(&self) -> Option<ClipboardSnapshot> {
        self.state.clipboard.snapshot().cloned()
    }

    /// Publishes a KGX shell [`kgx::ClipboardItem`] to Wayland and X11 clients.
    pub fn set_shell_clipboard(&mut self, item: &kgx::ClipboardItem) {
        self.state.set_shell_clipboard_item(item);
        self.send();
    }

    /// Publishes explicit text, file URI paths, and/or PNG image bytes to the system clipboard.
    pub fn set_clipboard_payloads(
        &mut self,
        text: Option<String>,
        files: Vec<String>,
        image_png: Option<Vec<u8>>,
    ) {
        self.state.set_clipboard_payloads(text, files, image_png);
        self.send();
    }

    /// Registers a lazy remote clipboard offer (`wl_data_offer`) without downloading payload yet.
    pub fn offer_remote_clipboard(
        &mut self,
        offer_id: String,
        peer_id: String,
        mime_types: Vec<String>,
    ) {
        self.state
            .offer_remote_clipboard(offer_id, peer_id, mime_types);
        self.send();
    }

    /// Fulfills or cancels a pending remote clipboard pull request triggered by client paste.
    pub fn resolve_remote_clipboard(&mut self, request_id: u64, bytes: Option<Vec<u8>>) {
        self.state.resolve_remote_clipboard(request_id, bytes);
        self.send();
    }

    /// Draws the desktop, then tells the visible clients to draw their next frame and gives them
    /// back the buffers that are not shown any more.
    pub fn render(&mut self) -> anyhow::Result<Frame> {
        let renderer = self.renderer.as_mut();
        let renderer = renderer.context("elements of KGX draw these windows")?;
        let (width, height) = self.size;
        let mut scene = Scene::default();
        self.state.paint(&mut scene);
        scene.finish();
        let mut pixels = vec![0; width as usize * height as usize * 4];
        renderer.render_to_pixels(
            &scene,
            size(DevicePixels(width as i32), DevicePixels(height as i32)),
            &mut pixels,
        )?;

        self.state.send_frames();
        self.state.buffers.release_retired()?;
        self.flush()?;
        Ok(Frame {
            width,
            height,
            pixels,
        })
    }

    fn flush(&mut self) -> anyhow::Result<()> {
        self.state
            .display
            .flush_clients()
            .context("writing to the clients")
    }
}

/// Lets clients in through a socket. Gives its path.
fn listen(events: &EventLoop<'static, State>, path: Option<PathBuf>) -> anyhow::Result<PathBuf> {
    let (socket, path) = match path {
        Some(path) => (ListeningSocket::bind_absolute(path.clone())?, path),
        None => {
            let folder =
                std::env::var_os("XDG_RUNTIME_DIR").context("XDG_RUNTIME_DIR is not set")?;
            let socket = ListeningSocket::bind_auto("wayland", 1..33)?;
            let name = socket.socket_name().context("the socket has no name")?;
            let path = PathBuf::from(folder).join(name);
            (socket, path)
        }
    };
    events
        .handle()
        .insert_source(
            Generic::new(socket, Interest::READ, Mode::Level),
            |_, socket, state| {
                // The desktop goes on when a client cannot be let in, for want of descriptors say.
                loop {
                    match socket.accept() {
                        Ok(Some(stream)) => admit(state, stream),
                        Ok(None) => break,
                        Err(error) => {
                            log::warn!("a client could not connect: {error}");
                            break;
                        }
                    }
                }
                Ok(PostAction::Continue)
            },
        )
        .map_err(|error| anyhow::anyhow!("watching the socket: {error}"))?;
    Ok(path)
}

fn admit(state: &mut State, stream: UnixStream) {
    let client_state = ClientState {
        on_disconnect: Some(Arc::clone(&state.client_disconnected)),
        ..ClientState::default()
    };
    if let Err(error) = state.display.insert_client(stream, Arc::new(client_state)) {
        log::warn!("a client could not connect: {error}");
    }
}
