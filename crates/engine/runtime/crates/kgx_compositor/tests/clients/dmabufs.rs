// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! dma-bufs of a client in the picture. The kernel makes them from ordinary memory
//! (`/dev/udmabuf`), so this needs no GPU, but it does need a Vulkan driver that imports them. Mesa's
//! software driver does when it can open that device.
//!
//! Without the device or such a driver there is nothing to test. The tests say so and pass, except
//! with `KGX_REQUIRE_DMABUF` set, which CI does.

use std::fs::File;
use std::os::fd::{AsFd as _, AsRawFd as _, FromRawFd as _, OwnedFd};
use std::os::unix::fs::FileExt as _;

use kgx::{IntoElement as _, ParentElement as _, Styled as _, div};
use kgx_compositor::{Compositor, CompositorOptions, Frame, client_window};
use rustix::fs::{MemfdFlags, SealFlags, fcntl_add_seals};
use tempfile::TempDir;
use wayland_client::Proxy as _;
use wayland_client::protocol::wl_buffer::WlBuffer;
use wayland_protocols::wp::linux_dmabuf::zv1::client::zwp_linux_buffer_params_v1::Flags;
use wayland_protocols::wp::linux_dmabuf::zv1::client::zwp_linux_dmabuf_v1::ZwpLinuxDmabufV1;

use crate::shell::{self, Shell, named};
use crate::support::{Client, PATIENCE, Turn as _, memory};

const ARGB8888: u32 = u32::from_le_bytes(*b"AR24");
const XRGB8888: u32 = u32::from_le_bytes(*b"XR24");
const LINEAR: u64 = 0;

const RED: [u8; 4] = [0, 0, 255, 255];
const GREEN: [u8; 4] = [0, 255, 0, 255];

const WIDTH: i32 = 64;
const HEIGHT: i32 = 64;
const STRIDE: i32 = WIDTH * 4;

/// A dma-buf over memory that the test can write.
struct Shared {
    memory: File,
    dmabuf: OwnedFd,
}

impl Shared {
    fn new(device: &File, bytes: u64) -> Self {
        #[repr(C)]
        struct Create {
            memfd: u32,
            flags: u32,
            offset: u64,
            size: u64,
        }
        // _IOW('u', 0x42, struct udmabuf_create)
        const UDMABUF_CREATE: u32 = 0x4018_7542;
        const UDMABUF_FLAGS_CLOEXEC: u32 = 1;

        let memory = memory("dmabuf", MemfdFlags::CLOEXEC | MemfdFlags::ALLOW_SEALING);
        let memory = File::from(memory);
        memory.set_len(bytes).expect("memory");
        fcntl_add_seals(&memory, SealFlags::SHRINK).expect("a seal");
        let create = Create {
            memfd: memory.as_raw_fd() as u32,
            flags: UDMABUF_FLAGS_CLOEXEC,
            offset: 0,
            size: bytes,
        };
        // SAFETY: the structure is the one the kernel reads, and lives during the call.
        let fd = unsafe { libc::ioctl(device.as_raw_fd(), UDMABUF_CREATE as _, &create) };
        assert!(fd >= 0, "udmabuf: {}", std::io::Error::last_os_error());
        Self {
            memory,
            // SAFETY: the kernel has just opened it for this process.
            dmabuf: unsafe { OwnedFd::from_raw_fd(fd) },
        }
    }

    fn fill(&self, colour: [u8; 4]) {
        let pixels = colour.repeat((WIDTH * HEIGHT) as usize);
        self.memory.write_all_at(&pixels, 0).expect("written");
    }
}

struct Bench {
    _folder: TempDir,
    desktop: Compositor,
    udmabuf: File,
}

fn bench() -> Option<Bench> {
    let folder = tempfile::tempdir().expect("a folder for the socket");
    let desktop = Compositor::new(CompositorOptions {
        scale: 1.,
        size: (96, 96),
        socket: Some(folder.path().join("wayland")),
    })
    .expect("the compositor starts");
    let udmabuf = udmabuf(desktop.imports_dmabufs())?;
    Some(Bench {
        _folder: folder,
        desktop,
        udmabuf,
    })
}

/// What makes the buffers, or nothing when they cannot be tested here.
fn udmabuf(imports_dmabufs: bool) -> Option<File> {
    let udmabuf = File::options().read(true).write(true).open("/dev/udmabuf");
    let missing = match udmabuf {
        _ if !imports_dmabufs => "the Vulkan driver does not import dma-bufs".to_owned(),
        Err(error) => format!("/dev/udmabuf: {error}"),
        Ok(udmabuf) => return Some(udmabuf),
    };
    assert!(
        std::env::var_os("KGX_REQUIRE_DMABUF").is_none(),
        "not tested: {missing}"
    );
    eprintln!("not tested: {missing}");
    None
}

fn buffer(client: &Client, dmabuf: &ZwpLinuxDmabufV1, shared: &Shared, format: u32) -> WlBuffer {
    let handle = client.handle();
    let params = dmabuf.create_params(&handle, ());
    params.add(shared.dmabuf.as_fd(), 0, 0, STRIDE as u32, 0, 0);
    let buffer = params.create_immed(WIDTH, HEIGHT, format, Flags::empty(), &handle, ());
    params.destroy();
    buffer
}

fn colour(frame: &Frame, x: u32, y: u32) -> [u8; 3] {
    let [red, green, blue, _] = frame.pixel(x, y);
    [red, green, blue]
}

#[test]
fn dmabufs_are_drawn_and_held_until_they_are_replaced() {
    let Some(mut bench) = bench() else { return };
    let desktop = &mut bench.desktop;
    let mut client = Client::connect(desktop);
    let dmabuf = client.dmabuf(desktop).expect("linux-dmabuf is offered");
    for format in [ARGB8888, XRGB8888] {
        assert!(
            client.events.modifiers.contains(&(format, LINEAR)),
            "linear buffers of {format:#x} are taken"
        );
    }

    let length = (STRIDE * HEIGHT) as u64;
    let first = Shared::new(&bench.udmabuf, length);
    let second = Shared::new(&bench.udmabuf, length);
    first.fill(RED);
    let first_buffer = buffer(&client, &dmabuf, &first, ARGB8888);
    // Without alpha the last byte means nothing.
    second.fill([200, 100, 50, 0]);
    let second_buffer = buffer(&client, &dmabuf, &second, XRGB8888);

    let window = client.window("window", desktop);
    client.show(&window.surface, &first_buffer);
    client.settle(desktop);
    let frame = desktop.render().expect("a picture");
    for (x, y) in [(0, 0), (63, 0), (0, 63), (63, 63)] {
        assert_eq!(colour(&frame, x, y), [255, 0, 0], "at {x}, {y}");
    }
    assert_eq!(colour(&frame, 64, 10), [0, 0, 0], "beside the window");
    client.settle(desktop);
    assert!(client.events.released.is_empty(), "it is still shown");

    client.show(&window.surface, &second_buffer);
    client.settle(desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [50, 100, 200], "the second buffer");
    client.settle(desktop);
    assert_eq!(client.events.released, [first_buffer.id()]);

    // The client draws into the first one again; no new import takes place.
    first.fill(GREEN);
    client.show(&window.surface, &first_buffer);
    client.settle(desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 255, 0], "its new pixels");
    client.settle(desktop);
    assert_eq!(
        client.events.released,
        [first_buffer.id(), second_buffer.id()]
    );
}

#[test]
fn a_window_and_its_dmabuf_go_with_the_client() {
    let Some(mut bench) = bench() else { return };
    let desktop = &mut bench.desktop;
    let mut client = Client::connect(desktop);
    let dmabuf = client.dmabuf(desktop).expect("linux-dmabuf is offered");
    let shared = Shared::new(&bench.udmabuf, (STRIDE * HEIGHT) as u64);
    shared.fill(RED);
    let buffer = buffer(&client, &dmabuf, &shared, ARGB8888);
    let window = client.window("window", desktop);
    client.show(&window.surface, &buffer);
    // The pixels stay when the client only forgets the name of the buffer.
    buffer.destroy();
    client.settle(desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [255, 0, 0]);

    drop(client);
    let start = std::time::Instant::now();
    while !desktop.windows().is_empty() {
        assert!(start.elapsed() < PATIENCE, "the window stays");
        desktop.turn();
    }
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 0, 0]);
}

#[test]
fn a_dmabuf_that_is_too_small_is_refused() {
    let Some(mut bench) = bench() else { return };
    let desktop = &mut bench.desktop;
    let mut client = Client::connect(desktop);
    let dmabuf = client.dmabuf(desktop).expect("linux-dmabuf is offered");
    let shared = Shared::new(&bench.udmabuf, 4096);
    buffer(&client, &dmabuf, &shared, ARGB8888);
    assert!(client.try_settle(desktop).is_err(), "it is thrown out");

    let mut other = Client::connect(desktop);
    let window = other.window("other", desktop);
    other.draw(&window.surface, (16, 16), GREEN);
    other.settle(desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 255, 0], "the others go on");
}

#[test]
fn an_element_draws_dmabufs_with_the_device_of_its_window() {
    let mut shell = Shell::new((48, 48), |compositor, cx| {
        let window = named(compositor, "window", cx).map(|id| client_window(compositor, id));
        div().size_full().children(window).into_any_element()
    });
    let imports_dmabufs = shell.with(|compositor| compositor.imports_dmabufs());
    let Some(udmabuf) = udmabuf(imports_dmabufs) else {
        return;
    };
    let mut client = shell.connect();
    let dmabuf = client.dmabuf(&mut shell).expect("linux-dmabuf is offered");
    let length = (STRIDE * HEIGHT) as u64;
    let [first, second] = [RED, GREEN].map(|colour| {
        let shared = Shared::new(&udmabuf, length);
        shared.fill(colour);
        let buffer = buffer(&client, &dmabuf, &shared, ARGB8888);
        (shared, buffer)
    });

    // Two pixels of the screen make one of the clients.
    let window = client.window("window", &mut shell);
    window.surface.set_buffer_scale(2);
    client.show(&window.surface, &first.1);
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(shell::colour(&picture, 63, 63), [255, 0, 0]);
    assert_ne!(shell::colour(&picture, 64, 63), [255, 0, 0], "beside it");
    client.settle(&mut shell);
    assert!(client.events.released.is_empty(), "it is still shown");

    client.show(&window.surface, &second.1);
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(shell::colour(&picture, 63, 63), [0, 255, 0]);
    client.settle(&mut shell);
    assert_eq!(client.events.released, [first.1.id()]);

    // Its new pixels, without a new import.
    first.0.fill([255, 0, 0, 255]);
    client.show(&window.surface, &first.1);
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(shell::colour(&picture, 63, 63), [0, 0, 255]);
}
