// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Several screens in one picture.

use std::sync::Mutex;

use kgx_compositor::{Compositor, ScreenPlace};
use wayland_client::protocol::wl_output::{self, WlOutput};
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_client::{Connection, Dispatch, Proxy as _, QueueHandle};

use crate::support::{Client, Events};
use crate::{GREEN, RED, desktop, desktop_of, place};

/// What a client was told of a screen.
#[derive(Clone, Debug, Default, PartialEq)]
struct Told {
    name: String,
    corner: (i32, i32),
    pixels: (i32, i32),
    scale: i32,
}

#[derive(Default)]
struct Notes(Mutex<Told>);

impl Dispatch<WlOutput, Notes> for Events {
    fn event(
        _: &mut Self,
        _: &WlOutput,
        event: wl_output::Event,
        notes: &Notes,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        let mut told = notes.0.lock().expect("one thread");
        match event {
            wl_output::Event::Name { name } => told.name = name,
            wl_output::Event::Geometry { x, y, .. } => told.corner = (x, y),
            wl_output::Event::Mode { width, height, .. } => told.pixels = (width, height),
            wl_output::Event::Scale { factor } => told.scale = factor,
            _ => {}
        }
    }
}

fn told(output: &WlOutput) -> Told {
    let notes = output.data::<Notes>().expect("it was bound here");
    notes.0.lock().expect("one thread").clone()
}

fn screens(client: &mut Client, desktop: &mut Compositor) -> Vec<WlOutput> {
    client.settle(desktop);
    let screens = client.bind_each(4, Notes::default);
    client.settle(desktop);
    screens
}

fn names(screens: &[WlOutput]) -> Vec<String> {
    let mut names: Vec<_> = screens.iter().map(|screen| told(screen).name).collect();
    names.sort();
    names
}

fn screen(name: &str, position: (i32, i32), size: (i32, i32)) -> ScreenPlace {
    ScreenPlace {
        name: name.into(),
        position,
        size,
    }
}

/// The left one is the main one, and the right one is lower.
fn two() -> [ScreenPlace; 2] {
    [
        screen("left", (0, 0), (64, 96)),
        screen("right", (64, 16), (64, 80)),
    ]
}

fn on(client: &Client, surface: &WlSurface) -> Vec<String> {
    let screens = client.events.user.screens.iter();
    let mut names: Vec<_> = screens
        .filter(|(on, _)| on == surface)
        .map(|(_, screen)| told(screen).name)
        .collect();
    names.sort();
    names
}

#[test]
fn clients_hear_of_each_screen_and_of_those_that_come_and_go() {
    let (_folder, mut desktop) = desktop_of((256, 192), 2.);
    let mut client = Client::connect(&mut desktop);
    let first = screens(&mut client, &mut desktop);
    assert_eq!(names(&first), ["KGX-1"]);
    assert_eq!(told(&first[0]).pixels, (256, 192));

    desktop.place_screens(&two());
    let both = screens(&mut client, &mut desktop);
    assert_eq!(names(&both), ["left", "right"]);
    let right = both.iter().map(told).find(|told| told.name == "right");
    let wanted = Told {
        name: "right".into(),
        corner: (64, 16),
        pixels: (128, 160),
        scale: 2,
    };
    assert_eq!(right, Some(wanted));

    // The same screen at another place is no new one.
    desktop.place_screens(&[
        screen("left", (0, 0), (64, 96)),
        screen("right", (64, 0), (32, 32)),
    ]);
    client.settle(&mut desktop);
    let right = both.iter().map(told).find(|told| told.name == "right");
    let right = right.expect("it is still there");
    assert_eq!((right.corner, right.pixels), ((64, 0), (64, 64)));

    desktop.place_screens(&two()[..1]);
    assert_eq!(names(&screens(&mut client, &mut desktop)), ["left"]);
    desktop.place_screens(&two());
    let again = screens(&mut client, &mut desktop);
    assert_eq!(names(&again), ["left", "right"]);
    desktop.place_screens(&[]);
    let whole = screens(&mut client, &mut desktop);
    assert_eq!(names(&whole), ["KGX-1"]);
    assert_eq!(told(&whole[0]).pixels, (256, 192));
}

#[test]
fn a_surface_is_on_the_screens_that_show_it() {
    let (_folder, mut desktop) = desktop();
    desktop.place_screens(&two());
    let mut client = Client::connect(&mut desktop);
    let _screens = screens(&mut client, &mut desktop);
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (32, 24), RED);
    client.settle(&mut desktop);
    for (position, wanted) in [
        ((8, 8), vec!["left"]),
        ((50, 40), vec!["left", "right"]),
        ((80, 40), vec!["right"]),
        // Above the lower screen there is nothing.
        ((80, -10), vec![]),
        ((0, 0), vec!["left"]),
    ] {
        place(&mut desktop, "window", position);
        desktop.render().expect("a picture");
        client.settle(&mut desktop);
        assert_eq!(on(&client, &window.surface), wanted, "at {position:?}");
    }
}

#[test]
fn a_window_fills_the_screen_it_is_on_or_the_one_it_wants() {
    let (_folder, mut desktop) = desktop();
    desktop.place_screens(&two());
    let mut client = Client::connect(&mut desktop);
    let screens = screens(&mut client, &mut desktop);
    let left = screens.iter().find(|screen| told(screen).name == "left");
    let left = left.expect("the left screen");
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (32, 24), RED);
    client.settle(&mut desktop);
    let corner = |desktop: &Compositor| desktop.windows()[0].position;

    // More of it is on the right.
    place(&mut desktop, "window", (52, 40));
    window.toplevel.set_maximized();
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (64, 80));
    assert_eq!(corner(&desktop), (64, 16));
    client.draw(&window.surface, (64, 80), GREEN);
    client.settle(&mut desktop);

    // It goes along with its screen.
    let mut moved = two();
    moved[1] = screen("right", (0, 0), (60, 90));
    moved[0].position = (60, 0);
    desktop.place_screens(&moved);
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (60, 90));
    assert_eq!(corner(&desktop), (0, 0));
    client.draw(&window.surface, (60, 90), GREEN);
    client.settle(&mut desktop);

    // And to the main one when its own goes.
    desktop.place_screens(&two()[..1]);
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (64, 96));
    assert_eq!(corner(&desktop), (0, 0));
    window.toplevel.unset_maximized();
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (32, 24));
    client.draw(&window.surface, (32, 24), RED);
    client.settle(&mut desktop);

    desktop.place_screens(&two());
    place(&mut desktop, "window", (80, 40));
    window.toplevel.set_fullscreen(Some(left));
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (64, 96));
    assert_eq!(corner(&desktop), (0, 0));
}
