// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The headless compositor: a socket, an event loop and a picture.

use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Context as _;
use kgx::{DevicePixels, Scene, size};
use kgx_wgpu::WgpuRenderer;
use smithay::reexports::calloop::generic::Generic;
use smithay::reexports::calloop::{EventLoop, Interest, Mode, PostAction};
use smithay::reexports::wayland_server::{Display, ListeningSocket};

use crate::dmabuf::DmabufImporter;
use crate::gpu;
use crate::state::{ClientState, State, WindowId, WindowInfo};

pub struct CompositorOptions {
    /// Of the picture, in pixels.
    pub size: (u32, u32),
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

/// A compositor without a screen. The caller turns the event loop with
/// [`dispatch`](Self::dispatch) and asks for pictures with [`render`](Self::render).
pub struct Compositor {
    // The renderer and the state go before the loop, which holds the display with all clients.
    renderer: WgpuRenderer,
    state: State,
    events: EventLoop<'static, State>,
    socket: PathBuf,
    size: (u32, u32),
    started: Instant,
    imports_dmabufs: bool,
}

impl Compositor {
    pub fn new(options: CompositorOptions) -> anyhow::Result<Self> {
        let (width, height) = options.size;
        let (context, extensions) = gpu::open()?;
        let max_size = context.device.limits().max_texture_dimension_2d;
        anyhow::ensure!(
            (1..=max_size).contains(&width) && (1..=max_size).contains(&height),
            "a picture of {width}x{height} does not fit the GPU"
        );
        let importer = extensions
            .map(|extensions| DmabufImporter::new(&context, &extensions))
            .transpose()?;
        let imports_dmabufs = importer
            .as_ref()
            .is_some_and(|importer| !importer.formats().is_empty());
        let renderer = WgpuRenderer::new_offscreen(
            &context,
            size(DevicePixels(width as i32), DevicePixels(height as i32)),
        )?;

        let events = EventLoop::<State>::try_new().context("creating the event loop")?;
        let display = Display::<State>::new().context("creating the Wayland display")?;
        let state = State::new(display.handle(), events.handle(), &context, importer)?;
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
            renderer,
            state,
            events,
            socket,
            size: options.size,
            started: Instant::now(),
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
        self.flush()?;
        self.events
            .dispatch(Some(timeout), &mut self.state)
            .context("running the event loop")?;
        self.flush()
    }

    /// The windows, from the back to the front.
    pub fn windows(&self) -> Vec<WindowInfo> {
        self.state.window_infos()
    }

    /// Puts the top-left corner of a window at a place in the picture. Says whether there is such
    /// a window.
    pub fn place(&mut self, id: WindowId, (x, y): (i32, i32)) -> bool {
        let window = self.state.windows.iter_mut().find(|window| window.id == id);
        match window {
            Some(window) => {
                window.position = (x, y).into();
                true
            }
            None => false,
        }
    }

    /// Draws the desktop, then tells the visible clients to draw their next frame and gives them
    /// back the buffers that are not shown any more.
    pub fn render(&mut self) -> anyhow::Result<Frame> {
        let (width, height) = self.size;
        let mut scene = Scene::default();
        self.state.paint(&mut scene, self.size);
        scene.finish();
        let mut pixels = vec![0; width as usize * height as usize * 4];
        self.renderer.render_to_pixels(
            &scene,
            size(DevicePixels(width as i32), DevicePixels(height as i32)),
            &mut pixels,
        )?;

        // The protocol lets the milliseconds wrap around.
        let time = self.started.elapsed().as_millis() as u32;
        self.state.send_frames(self.size, time);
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
    if let Err(error) = state
        .display
        .insert_client(stream, Arc::new(ClientState::default()))
    {
        log::warn!("a client could not connect: {error}");
    }
}
