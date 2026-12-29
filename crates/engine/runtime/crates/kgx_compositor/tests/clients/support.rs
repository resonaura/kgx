// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A Wayland client small enough to say exactly what it sends. It speaks to the compositor through
//! its socket, with the `wayland-client` that real programs use.

use std::fs::File;
use std::os::fd::{AsFd as _, OwnedFd};
use std::os::unix::fs::FileExt as _;
use std::os::unix::net::UnixStream;
use std::time::{Duration, Instant};

use kgx_compositor::Compositor;
use rustix::fs::{MemfdFlags, memfd_create};
use rustix::pipe::{PipeFlags, pipe_with};
use wayland_client::backend::{ObjectId, WaylandError};
use wayland_client::protocol::{
    wl_buffer, wl_callback, wl_compositor, wl_region, wl_registry, wl_shm, wl_shm_pool,
    wl_subcompositor, wl_subsurface, wl_surface,
};
use wayland_client::{Connection, Dispatch, EventQueue, Proxy as _, QueueHandle, delegate_noop};
use wayland_protocols::wp::linux_dmabuf::zv1::client::{
    zwp_linux_buffer_params_v1, zwp_linux_dmabuf_v1,
};
use wayland_protocols::xdg::shell::client::{xdg_surface, xdg_toplevel, xdg_wm_base};

use crate::seat::Heard;

pub const PATIENCE: Duration = Duration::from_secs(20);

/// Lets the compositor work for a moment, wherever it runs.
pub trait Turn {
    fn turn(&mut self);
}

impl Turn for Compositor {
    fn turn(&mut self) {
        self.dispatch(Duration::from_millis(2))
            .expect("the compositor runs");
    }
}

/// The compositor is in another process.
pub struct Elsewhere;

impl Turn for Elsewhere {
    fn turn(&mut self) {
        std::thread::sleep(Duration::from_millis(2));
    }
}

#[derive(Default)]
pub struct Events {
    globals: Vec<(u32, String, u32)>,
    pub user: Heard,
    /// The size and the states of the last configure of a window.
    pub size: (i32, i32),
    pub states: Vec<u32>,
    pub closed: bool,
    synced: bool,
    pub configured: bool,
    /// Frame callbacks that came.
    pub frames: usize,
    /// Buffers the compositor gave back.
    pub released: Vec<ObjectId>,
    /// Formats and modifiers of dma-bufs the compositor takes.
    pub modifiers: Vec<(u32, u64)>,
}

impl Events {
    fn global(&self, interface: &str) -> u32 {
        self.globals
            .iter()
            .find(|global| global.1 == interface)
            .unwrap_or_else(|| panic!("the compositor offers {interface}"))
            .0
    }
}

pub struct Client {
    connection: Connection,
    queue: EventQueue<Events>,
    pub events: Events,
    registry: wl_registry::WlRegistry,
    pub compositor: wl_compositor::WlCompositor,
    pub subcompositor: wl_subcompositor::WlSubcompositor,
    shm: wl_shm::WlShm,
    pub shell: xdg_wm_base::XdgWmBase,
}

pub struct Window {
    pub surface: wl_surface::WlSurface,
    pub shell: xdg_surface::XdgSurface,
    pub toplevel: xdg_toplevel::XdgToplevel,
}

/// A buffer in shared memory.
pub struct Picture {
    pub buffer: wl_buffer::WlBuffer,
    pub memory: File,
    width: i32,
    height: i32,
    stride: i32,
}

impl Picture {
    /// Fills it with one colour, given as the bytes in memory.
    pub fn fill(&self, colour: [u8; 4]) {
        let mut row = colour.repeat(self.width as usize);
        row.resize(self.stride as usize, 0);
        for y in 0..self.height {
            self.memory
                .write_all_at(&row, (y * self.stride) as u64)
                .expect("the memory can be written");
        }
    }
}

impl Client {
    pub fn connect(compositor: &mut Compositor) -> Self {
        let stream = UnixStream::connect(compositor.socket()).expect("the socket is there");
        let connection = Connection::from_socket(stream).expect("a connection");
        Self::new(connection, compositor)
    }

    pub fn new(connection: Connection, turn: &mut dyn Turn) -> Self {
        let mut queue = connection.new_event_queue::<Events>();
        let handle = queue.handle();
        let registry = connection.display().get_registry(&handle, ());
        let mut events = Events::default();
        settle(&connection, &mut queue, &mut events, turn).expect("the compositor answers");
        let find = |interface: &str| events.global(interface);
        let compositor = registry.bind(find("wl_compositor"), 4, &handle, ());
        let subcompositor = registry.bind(find("wl_subcompositor"), 1, &handle, ());
        let shm = registry.bind(find("wl_shm"), 1, &handle, ());
        let shell = registry.bind(find("xdg_wm_base"), 1, &handle, ());
        Self {
            connection,
            queue,
            events,
            registry,
            compositor,
            subcompositor,
            shm,
            shell,
        }
    }

    pub fn handle(&self) -> QueueHandle<Events> {
        self.queue.handle()
    }

    /// Returns when the compositor has done everything asked of it so far.
    pub fn settle(&mut self, turn: &mut dyn Turn) {
        self.try_settle(turn).expect("the compositor answers");
    }

    /// The same, for a client that expects to be thrown out.
    pub fn try_settle(&mut self, turn: &mut dyn Turn) -> Result<(), WaylandError> {
        settle(&self.connection, &mut self.queue, &mut self.events, turn)
    }

    /// A window, up to the point where it may draw.
    pub fn window(&mut self, title: &str, turn: &mut dyn Turn) -> Window {
        let handle = self.handle();
        let surface = self.compositor.create_surface(&handle, ());
        let shell = self.shell.get_xdg_surface(&surface, &handle, ());
        let toplevel = shell.get_toplevel(&handle, ());
        toplevel.set_title(title.into());
        surface.commit();
        self.events.configured = false;
        self.settle(turn);
        assert!(
            self.events.configured,
            "the window gets its first configure"
        );
        Window {
            surface,
            shell,
            toplevel,
        }
    }

    pub fn picture(&self, width: i32, height: i32, format: wl_shm::Format) -> Picture {
        self.picture_with_stride(width, height, width * 4, format)
    }

    pub fn picture_with_stride(
        &self,
        width: i32,
        height: i32,
        stride: i32,
        format: wl_shm::Format,
    ) -> Picture {
        let memory = File::from(memory("picture", MemfdFlags::CLOEXEC));
        let length = stride * height;
        memory.set_len(length as u64).expect("memory");
        let handle = self.handle();
        let pool = self.shm.create_pool(memory.as_fd(), length, &handle, ());
        let buffer = pool.create_buffer(0, width, height, stride, format, &handle, ());
        pool.destroy();
        Picture {
            buffer,
            memory,
            width,
            height,
            stride,
        }
    }

    /// Shows a new picture of one colour on a surface.
    pub fn draw(&self, surface: &wl_surface::WlSurface, size: (i32, i32), colour: [u8; 4]) {
        let picture = self.picture(size.0, size.1, wl_shm::Format::Argb8888);
        picture.fill(colour);
        self.show(surface, &picture.buffer);
    }

    pub fn show(&self, surface: &wl_surface::WlSurface, buffer: &wl_buffer::WlBuffer) {
        surface.attach(Some(buffer), 0, 0);
        surface.damage_buffer(0, 0, i32::MAX, i32::MAX);
        surface.commit();
    }

    /// Something else the compositor offers.
    pub fn bind<I>(&self, version: u32) -> I
    where
        I: wayland_client::Proxy + 'static,
        Events: Dispatch<I, ()>,
    {
        let name = self.events.global(I::interface().name);
        self.registry.bind(name, version, &self.handle(), ())
    }

    /// All that the compositor offers of a kind.
    pub fn bind_each<I, Data>(&self, version: u32, data: impl Fn() -> Data) -> Vec<I>
    where
        I: wayland_client::Proxy + 'static,
        Data: Send + std::marker::Sync + 'static,
        Events: Dispatch<I, Data>,
    {
        let globals = self.events.globals.iter();
        globals
            .filter(|global| global.1 == I::interface().name)
            .map(|global| {
                self.registry
                    .bind(global.0, version, &self.handle(), data())
            })
            .collect()
    }

    /// Offers of dma-buf layouts, when the compositor has any.
    pub fn dmabuf(&mut self, turn: &mut dyn Turn) -> Option<zwp_linux_dmabuf_v1::ZwpLinuxDmabufV1> {
        let name = self
            .events
            .globals
            .iter()
            .find(|global| global.1 == "zwp_linux_dmabuf_v1")?
            .0;
        let dmabuf = self.registry.bind(name, 3, &self.handle(), ());
        self.settle(turn);
        Some(dmabuf)
    }
}

pub fn memory(name: &str, flags: MemfdFlags) -> OwnedFd {
    memfd_create(name, flags).expect("a memfd")
}

/// A pipe that ends when this test closes it. A program another test starts at the same time would
/// otherwise get a copy, and keep the pipe open for as long as it runs.
pub fn pipe() -> (OwnedFd, OwnedFd) {
    pipe_with(PipeFlags::CLOEXEC).expect("a pipe")
}

/// Sends what is waiting, then reads until the compositor has answered all of it.
fn settle(
    connection: &Connection,
    queue: &mut EventQueue<Events>,
    events: &mut Events,
    turn: &mut dyn Turn,
) -> Result<(), WaylandError> {
    events.synced = false;
    connection.display().sync(&queue.handle(), Sync);
    let start = Instant::now();
    while !events.synced {
        assert!(start.elapsed() < PATIENCE, "the compositor does not answer");
        connection.flush()?;
        turn.turn();
        if let Some(guard) = queue.prepare_read() {
            match guard.read() {
                Ok(_) => {}
                Err(WaylandError::Io(error)) if error.kind() == std::io::ErrorKind::WouldBlock => {}
                Err(error) => return Err(error),
            }
        }
        queue
            .dispatch_pending(events)
            .expect("the client takes its events");
    }
    Ok(())
}

/// Marks the callback of `wl_display.sync`, apart from those of frames.
struct Sync;

impl Dispatch<wl_callback::WlCallback, Sync> for Events {
    fn event(
        events: &mut Self,
        _: &wl_callback::WlCallback,
        _: wl_callback::Event,
        _: &Sync,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        events.synced = true;
    }
}

impl Dispatch<wl_callback::WlCallback, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_callback::WlCallback,
        _: wl_callback::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        events.frames += 1;
    }
}

impl Dispatch<wl_registry::WlRegistry, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_registry::WlRegistry,
        event: wl_registry::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            wl_registry::Event::Global {
                name,
                interface,
                version,
            } => events.globals.push((name, interface, version)),
            wl_registry::Event::GlobalRemove { name } => {
                events.globals.retain(|global| global.0 != name);
            }
            _ => {}
        }
    }
}

impl Dispatch<wl_buffer::WlBuffer, ()> for Events {
    fn event(
        events: &mut Self,
        buffer: &wl_buffer::WlBuffer,
        _: wl_buffer::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        events.released.push(buffer.id());
    }
}

impl Dispatch<xdg_surface::XdgSurface, ()> for Events {
    fn event(
        events: &mut Self,
        surface: &xdg_surface::XdgSurface,
        event: xdg_surface::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let xdg_surface::Event::Configure { serial } = event {
            surface.ack_configure(serial);
            events.configured = true;
        }
    }
}

impl Dispatch<xdg_toplevel::XdgToplevel, ()> for Events {
    fn event(
        events: &mut Self,
        _: &xdg_toplevel::XdgToplevel,
        event: xdg_toplevel::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            xdg_toplevel::Event::Configure {
                width,
                height,
                states,
            } => {
                events.size = (width, height);
                events.states = states
                    .chunks_exact(4)
                    .map(|state| u32::from_ne_bytes([state[0], state[1], state[2], state[3]]))
                    .collect();
            }
            xdg_toplevel::Event::Close => events.closed = true,
            _ => {}
        }
    }
}

impl Dispatch<xdg_wm_base::XdgWmBase, ()> for Events {
    fn event(
        _: &mut Self,
        shell: &xdg_wm_base::XdgWmBase,
        event: xdg_wm_base::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let xdg_wm_base::Event::Ping { serial } = event {
            shell.pong(serial);
        }
    }
}

impl Dispatch<zwp_linux_dmabuf_v1::ZwpLinuxDmabufV1, ()> for Events {
    fn event(
        events: &mut Self,
        _: &zwp_linux_dmabuf_v1::ZwpLinuxDmabufV1,
        event: zwp_linux_dmabuf_v1::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let zwp_linux_dmabuf_v1::Event::Modifier {
            format,
            modifier_hi,
            modifier_lo,
        } = event
        {
            let modifier = u64::from(modifier_hi) << 32 | u64::from(modifier_lo);
            events.modifiers.push((format, modifier));
        }
    }
}

delegate_noop!(Events: wl_compositor::WlCompositor);
delegate_noop!(Events: wl_subcompositor::WlSubcompositor);
delegate_noop!(Events: wl_subsurface::WlSubsurface);
delegate_noop!(Events: wl_shm_pool::WlShmPool);
delegate_noop!(Events: ignore wl_shm::WlShm);
delegate_noop!(Events: wl_region::WlRegion);
delegate_noop!(Events: ignore zwp_linux_buffer_params_v1::ZwpLinuxBufferParamsV1);
