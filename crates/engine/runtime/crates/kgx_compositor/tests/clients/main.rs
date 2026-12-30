// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Real Wayland clients against the socket of the compositor, checked in the picture it draws.

#![cfg(target_os = "linux")]

mod cpu;
mod data;
mod desktop;
mod dmabufs;
mod elements;
mod glass;
mod inputs;
mod popups;
mod programs;
mod scales;
mod screens;
mod seat;
mod shell;
mod stress;
mod support;
mod windows;
mod x11;
mod xdnd;

use std::process::{Command, Stdio};
use std::time::Instant;

use kgx_compositor::{Compositor, CompositorOptions, Frame, WindowId};
use support::{Client, Elsewhere, PATIENCE, Turn as _};
use tempfile::TempDir;
use wayland_client::protocol::wl_shm::Format;
use wayland_client::{Connection, Proxy as _};

// The bytes of `Argb8888` in memory: blue, green, red, alpha.
const RED: [u8; 4] = [0, 0, 255, 255];
const GREEN: [u8; 4] = [0, 255, 0, 255];
const BLUE: [u8; 4] = [255, 0, 0, 255];

const NOTHING: [u8; 3] = [0, 0, 0];

fn desktop() -> (TempDir, Compositor) {
    desktop_of((128, 96), 1.)
}

fn desktop_of(size: (u32, u32), scale: f64) -> (TempDir, Compositor) {
    let folder = tempfile::tempdir().expect("a folder for the socket");
    let compositor = Compositor::new(CompositorOptions {
        size,
        scale,
        socket: Some(folder.path().join("wayland")),
    })
    .expect("the compositor starts");
    (folder, compositor)
}

fn named(compositor: &Compositor, title: &str) -> Option<WindowId> {
    compositor
        .windows()
        .into_iter()
        .find(|window| window.title.as_deref() == Some(title))
        .map(|window| window.id)
}

fn place(compositor: &mut Compositor, title: &str, position: (i32, i32)) {
    let id = named(compositor, title).expect("the window is there");
    assert!(compositor.place(id, position));
}

fn colour(frame: &Frame, x: u32, y: u32) -> [u8; 3] {
    let [red, green, blue, _] = frame.pixel(x, y);
    [red, green, blue]
}

#[test]
fn two_clients_are_drawn_at_two_places() {
    let (_folder, mut desktop) = desktop();
    let mut first = Client::connect(&mut desktop);
    let mut second = Client::connect(&mut desktop);

    let red = first.window("red", &mut desktop);
    first.draw(&red.surface, (32, 24), RED);
    first.settle(&mut desktop);
    let green = second.window("green", &mut desktop);
    second.draw(&green.surface, (20, 40), GREEN);
    second.settle(&mut desktop);
    place(&mut desktop, "red", (8, 4));
    place(&mut desktop, "green", (70, 50));

    let frame = desktop.render().expect("a picture");
    // Each window reaches exactly from its first pixel to its last.
    for (x, y) in [(8, 4), (39, 4), (8, 27), (39, 27)] {
        assert_eq!(colour(&frame, x, y), [255, 0, 0], "red at {x}, {y}");
    }
    for (x, y) in [(70, 50), (89, 50), (70, 89), (89, 89)] {
        assert_eq!(colour(&frame, x, y), [0, 255, 0], "green at {x}, {y}");
    }
    for (x, y) in [(7, 4), (40, 27), (8, 28), (69, 50), (90, 89), (70, 90)] {
        assert_eq!(colour(&frame, x, y), NOTHING, "nothing at {x}, {y}");
    }

    // The newer window is in front.
    place(&mut desktop, "green", (8, 4));
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 10, 10), [0, 255, 0], "the front window");
    assert_eq!(
        colour(&frame, 35, 10),
        [255, 0, 0],
        "beside it, the back one"
    );
    assert_eq!(colour(&frame, 75, 55), NOTHING, "its old place");
}

#[test]
fn visible_clients_get_their_frame_callbacks() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = client.window("window", &mut desktop);
    window.surface.frame(&client.handle(), ());
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);
    assert_eq!(client.events.frames, 0, "nothing was drawn yet");

    desktop.render().expect("a picture");
    client.settle(&mut desktop);
    assert_eq!(client.events.frames, 1);
    desktop.render().expect("a picture");
    client.settle(&mut desktop);
    assert_eq!(client.events.frames, 1, "one callback for one request");

    // A window nobody sees has no reason to draw.
    place(&mut desktop, "window", (-16, 0));
    window.surface.frame(&client.handle(), ());
    client.draw(&window.surface, (16, 16), GREEN);
    client.settle(&mut desktop);
    desktop.render().expect("a picture");
    client.settle(&mut desktop);
    assert_eq!(client.events.frames, 1, "outside the picture");
    place(&mut desktop, "window", (0, 0));
    desktop.render().expect("a picture");
    client.settle(&mut desktop);
    assert_eq!(client.events.frames, 2, "back in the picture");
}

/// Not a test of its own: the program that `a_killed_client_takes_its_window_along` starts.
#[test]
#[ignore = "started by another test, with the socket in WAYLAND_DISPLAY"]
fn client_process() {
    if std::env::var_os("KGX_CLIENT_PROCESS").is_none() {
        return;
    }
    let connection = Connection::connect_to_env().expect("the socket is there");
    let mut client = Client::new(connection, &mut Elsewhere);
    let window = client.window("process", &mut Elsewhere);
    client.draw(&window.surface, (32, 32), BLUE);
    let start = Instant::now();
    while start.elapsed() < PATIENCE * 2 {
        client.settle(&mut Elsewhere);
    }
}

#[test]
#[expect(
    clippy::disallowed_methods,
    reason = "the test owns its thread and has no executor for an async process"
)]
fn a_killed_client_takes_its_window_along() {
    let (_folder, mut desktop) = desktop();
    let mut neighbour = Client::connect(&mut desktop);
    let window = neighbour.window("neighbour", &mut desktop);
    neighbour.draw(&window.surface, (16, 16), RED);
    neighbour.settle(&mut desktop);
    place(&mut desktop, "neighbour", (100, 60));

    let mut process = Command::new(std::env::current_exe().expect("this program"))
        .args(["--exact", "client_process", "--ignored"])
        .env("KGX_CLIENT_PROCESS", "1")
        .env("WAYLAND_DISPLAY", desktop.socket())
        .env_remove("WAYLAND_SOCKET")
        .stdout(Stdio::null())
        .spawn()
        .expect("the client starts");
    let start = Instant::now();
    let drawn = |desktop: &Compositor| {
        let windows = desktop.windows();
        windows
            .iter()
            .any(|window| window.title.as_deref() == Some("process") && window.size.is_some())
    };
    while !drawn(&desktop) && start.elapsed() < PATIENCE {
        desktop.turn();
    }
    let shown = desktop.render().expect("a picture");
    process.kill().expect("the client is killed");
    process.wait().expect("the client is gone");
    assert_eq!(colour(&shown, 10, 10), [0, 0, 255], "while it lived");

    let start = Instant::now();
    while named(&desktop, "process").is_some() {
        assert!(start.elapsed() < PATIENCE, "the window stays");
        desktop.turn();
    }
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 10, 10), NOTHING, "after its death");
    assert_eq!(colour(&frame, 110, 70), [255, 0, 0], "the neighbour lives");
    neighbour.settle(&mut desktop);
}

#[test]
fn closed_and_unmapped_windows_leave_the_picture() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);

    window.surface.attach(None, 0, 0);
    window.surface.commit();
    client.settle(&mut desktop);
    assert_eq!(desktop.windows()[0].size, None, "unmapped");
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), NOTHING);

    client.events.configured = false;
    window.surface.commit();
    client.settle(&mut desktop);
    assert!(client.events.configured, "it starts with a configure again");
    client.draw(&window.surface, (16, 16), GREEN);
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 255, 0], "mapped again");

    window.toplevel.destroy();
    window.shell.destroy();
    client.settle(&mut desktop);
    assert!(desktop.windows().is_empty(), "closed");
}

#[test]
fn a_window_that_draws_before_its_configure_is_refused() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let handle = client.handle();
    let surface = client.compositor.create_surface(&handle, ());
    let shell = client.shell.get_xdg_surface(&surface, &handle, ());
    let _toplevel = shell.get_toplevel(&handle, ());
    client.draw(&surface, (16, 16), RED);
    assert!(client.try_settle(&mut desktop).is_err(), "it is thrown out");
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), NOTHING);
}

#[test]
fn only_damaged_pixels_are_read_and_the_buffer_comes_back() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = client.window("window", &mut desktop);
    // Rows with a few bytes to spare, which are not a whole number of pixels.
    let picture = client.picture_with_stride(16, 16, 16 * 4 + 6, Format::Argb8888);
    picture.fill(RED);
    client.show(&window.surface, &picture.buffer);
    client.settle(&mut desktop);
    assert_eq!(client.events.released, [picture.buffer.id()]);

    picture.fill(GREEN);
    window.surface.attach(Some(&picture.buffer), 0, 0);
    window.surface.damage_buffer(4, 4, 3, 2);
    window.surface.commit();
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    for (x, y, expected) in [
        (4, 4, [0, 255, 0]),
        (6, 5, [0, 255, 0]),
        (3, 4, [255, 0, 0]),
        (7, 5, [255, 0, 0]),
        (4, 6, [255, 0, 0]),
        (15, 15, [255, 0, 0]),
    ] {
        assert_eq!(colour(&frame, x, y), expected, "at {x}, {y}");
    }
}

#[test]
fn alpha_is_premultiplied_and_x_formats_are_opaque() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let back = client.window("back", &mut desktop);
    client.draw(&back.surface, (32, 32), BLUE);
    let front = client.window("front", &mut desktop);
    // Half of a full red.
    client.draw(&front.surface, (16, 16), [0, 0, 128, 128]);
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    let [red, green, blue] = colour(&frame, 5, 5);
    assert!(red.abs_diff(128) <= 1, "red is not multiplied twice: {red}");
    assert_eq!(green, 0);
    assert!(
        blue.abs_diff(127) <= 1,
        "the window below shines through: {blue}"
    );

    // In `X` formats the last byte means nothing. This one also has red first.
    let opaque = client.picture(16, 16, Format::Xbgr8888);
    opaque.fill([200, 100, 50, 0]);
    client.show(&front.surface, &opaque.buffer);
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [200, 100, 50]);
}

#[test]
fn subsurfaces_scale_and_window_geometry_have_their_places() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let handle = client.handle();
    let window = client.window("window", &mut desktop);
    let child = client.compositor.create_surface(&handle, ());
    let place_of_child = client
        .subcompositor
        .get_subsurface(&child, &window.surface, &handle, ());
    place_of_child.set_position(10, 6);
    // Two pixels of the buffer for each one of the picture: 8 by 8.
    child.set_buffer_scale(2);
    client.draw(&child, (16, 16), GREEN);
    // Four pixels of shadow around the window, which are not part of it.
    window.shell.set_window_geometry(4, 4, 32, 32);
    client.draw(&window.surface, (40, 40), RED);
    client.settle(&mut desktop);
    assert_eq!(desktop.windows()[0].size, Some((32, 32)));
    place(&mut desktop, "window", (20, 20));

    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 16, 16), [255, 0, 0], "the shadow");
    assert_eq!(colour(&frame, 15, 16), NOTHING, "outside the shadow");
    for (x, y) in [(26, 22), (33, 29)] {
        assert_eq!(colour(&frame, x, y), [0, 255, 0], "the child at {x}, {y}");
    }
    for (x, y) in [(25, 22), (34, 29), (33, 30)] {
        assert_eq!(colour(&frame, x, y), [255, 0, 0], "the parent at {x}, {y}");
    }
}

#[test]
fn a_client_with_bad_memory_does_not_harm_the_others() {
    let (_folder, mut desktop) = desktop();
    let mut good = Client::connect(&mut desktop);
    let window = good.window("good", &mut desktop);
    good.draw(&window.surface, (16, 16), GREEN);
    good.settle(&mut desktop);

    // Longer than any texture may be.
    let mut long = Client::connect(&mut desktop);
    let long_window = long.window("long", &mut desktop);
    let picture = long.picture(100_000, 1, Format::Argb8888);
    long.show(&long_window.surface, &picture.buffer);
    long.settle(&mut desktop);
    assert_eq!(long.events.released, [picture.buffer.id()]);

    // Memory that is taken away before it is read.
    let mut bad = Client::connect(&mut desktop);
    let bad_window = bad.window("bad", &mut desktop);
    let picture = bad.picture(64, 64, Format::Argb8888);
    bad.settle(&mut desktop);
    picture.memory.set_len(0).expect("the memory shrinks");
    bad.show(&bad_window.surface, &picture.buffer);
    assert!(bad.try_settle(&mut desktop).is_err(), "it is thrown out");

    let start = Instant::now();
    while named(&desktop, "bad").is_some() {
        assert!(start.elapsed() < PATIENCE, "the window stays");
        desktop.turn();
    }
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 255, 0]);
    good.settle(&mut desktop);
}
