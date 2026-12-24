// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Screens with one and a half pixels for each one of the clients, and buffers that are cut or
//! stretched.

use std::os::unix::fs::FileExt as _;

use kgx::{IntoElement as _, ParentElement as _, Styled as _, div, px};
use kgx_compositor::client_window;
use wayland_client::protocol::wl_shm::Format;
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_client::{Connection, Dispatch, Proxy as _, QueueHandle, delegate_noop};
use wayland_protocols::wp::fractional_scale::v1::client::wp_fractional_scale_manager_v1::WpFractionalScaleManagerV1;
use wayland_protocols::wp::fractional_scale::v1::client::wp_fractional_scale_v1::{
    self, WpFractionalScaleV1,
};
use wayland_protocols::wp::viewporter::client::wp_viewport::WpViewport;
use wayland_protocols::wp::viewporter::client::wp_viewporter::WpViewporter;

use crate::shell::{Shell, colour as at, named};
use crate::support::{Client, Events, Picture};
use crate::{BLUE, GREEN, NOTHING, RED, colour, desktop, desktop_of, place};

delegate_noop!(Events: WpFractionalScaleManagerV1);
delegate_noop!(Events: WpViewporter);
delegate_noop!(Events: WpViewport);

impl Dispatch<WpFractionalScaleV1, ()> for Events {
    fn event(
        events: &mut Self,
        _: &WpFractionalScaleV1,
        event: wp_fractional_scale_v1::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let wp_fractional_scale_v1::Event::PreferredScale { scale } = event {
            events.user.log.push(format!("draw at {scale}/120"));
        }
    }
}

/// Red and green lines that are one pixel wide, or squares of four colours in the corners.
fn paint(client: &Client, size: (i32, i32), at: impl Fn(i32, i32) -> [u8; 4]) -> Picture {
    let (width, height) = size;
    let picture = client.picture(width, height, Format::Argb8888);
    let pixels = (0..height).flat_map(|y| (0..width).map(move |x| (x, y)));
    let bytes: Vec<u8> = pixels.flat_map(|(x, y)| at(x, y)).collect();
    picture
        .memory
        .write_all_at(&bytes, 0)
        .expect("the memory can be written");
    picture
}

fn lines(x: i32, _: i32) -> [u8; 4] {
    if x % 2 == 0 { RED } else { GREEN }
}

fn viewport(client: &Client, surface: &WlSurface) -> WpViewport {
    let viewporter: WpViewporter = client.bind(1);
    viewporter.get_viewport(surface, &client.handle(), ())
}

#[test]
fn a_client_that_knows_the_scale_is_sharp_at_one_and_a_half() {
    let (_folder, mut desktop) = desktop_of((192, 144), 1.5);
    let mut client = Client::connect(&mut desktop);
    let _seat = client.seat(&mut desktop);
    let window = client.window("window", &mut desktop);
    let scales: WpFractionalScaleManagerV1 = client.bind(1);
    scales.get_fractional_scale(&window.surface, &client.handle(), ());
    assert_eq!(client.heard(&mut desktop), ["draw at 180/120"]);

    // One and a half times 41 is 61.5, and 62 is what the protocol makes of it.
    let picture = paint(&client, (62, 30), lines);
    viewport(&client, &window.surface).set_destination(41, 20);
    client.show(&window.surface, &picture.buffer);
    client.settle(&mut desktop);
    assert_eq!(desktop.windows()[0].size, Some((41, 20)));
    // It begins at 7.5 pixels.
    place(&mut desktop, "window", (5, 10));
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 7, 20), NOTHING);
    for x in 0..62 {
        let wanted = if x % 2 == 0 { [255, 0, 0] } else { [0, 255, 0] };
        assert_eq!(colour(&frame, 8 + x, 20), wanted, "line {x}");
    }
    assert_eq!(colour(&frame, 70, 20), NOTHING);

    client.heard(&mut desktop);
    desktop.resize_screen((192, 144), 2.);
    let heard = client.heard(&mut desktop);
    assert!(heard.contains(&"draw at 240/120".into()), "{heard:?}");
}

#[test]
fn a_part_of_a_buffer_is_stretched_to_the_size_the_client_wants() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = client.window("window", &mut desktop);
    // Green in the middle, with red around it.
    let is_middle = |place: i32| (8..16).contains(&place);
    let picture = paint(&client, (24, 24), |x, y| {
        if is_middle(x) && is_middle(y) {
            GREEN
        } else {
            RED
        }
    });
    let viewport = viewport(&client, &window.surface);
    viewport.set_source(8., 8., 8., 8.);
    viewport.set_destination(32, 16);
    client.show(&window.surface, &picture.buffer);
    client.settle(&mut desktop);
    place(&mut desktop, "window", (20, 20));
    let frame = desktop.render().expect("a picture");
    for (x, y) in [(24, 24), (36, 28), (48, 32)] {
        assert_eq!(colour(&frame, x, y), [0, 255, 0], "at {x}, {y}");
    }
    for (x, y) in [(19, 28), (52, 28), (36, 19), (36, 36)] {
        assert_eq!(colour(&frame, x, y), NOTHING, "outside at {x}, {y}");
    }

    // Damage counts in pixels of the surface, not of the buffer.
    picture.fill(BLUE);
    window.surface.attach(Some(&picture.buffer), 0, 0);
    window.surface.damage(0, 0, 4, 4);
    window.surface.commit();
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 24, 24), [0, 0, 255]);

    // Without a buffer that is large enough, it is an error.
    viewport.set_source(8., 8., 40., 8.);
    window.surface.commit();
    assert!(client.try_settle(&mut desktop).is_err(), "it is thrown out");
}

#[test]
fn an_element_shows_the_part_of_a_buffer_its_client_wants() {
    let mut shell = Shell::new((80, 60), |compositor, cx| {
        let window = named(compositor, "window", cx).map(|id| client_window(compositor, id));
        let window = div().absolute().left(px(10.)).top(px(10.)).children(window);
        div().size_full().child(window).into_any_element()
    });
    let mut client = shell.connect();
    let window = client.window("window", &mut shell);
    let picture = paint(&client, (60, 40), |x, _| if x < 20 { RED } else { GREEN });
    let viewport = viewport(&client, &window.surface);
    viewport.set_source(20., 0., 40., 40.);
    viewport.set_destination(20, 20);
    client.show(&window.surface, &picture.buffer);
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(at(&picture, 21, 40), [0, 255, 0], "its first pixels");
    assert_eq!(at(&picture, 58, 40), [0, 255, 0], "its last ones");
    for (x, y) in [(18, 40), (61, 40), (40, 61)] {
        assert_eq!(at(&picture, x, y), NOTHING, "outside at {x}, {y}");
    }
    assert!(window.surface.is_alive());
}
