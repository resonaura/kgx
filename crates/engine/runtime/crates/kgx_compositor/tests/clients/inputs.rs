// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Input that is made up on one side and written down by a client on the other.

use std::fs::File;
use std::os::unix::fs::FileExt as _;

use kgx_compositor::{Cursor, Input};
use wayland_client::protocol::wl_output::WlOutput;
use wayland_protocols::wp::cursor_shape::v1::client::wp_cursor_shape_device_v1::Shape;
use wayland_protocols::wp::cursor_shape::v1::client::wp_cursor_shape_manager_v1::WpCursorShapeManagerV1;

use crate::seat::{LEFT, click, key, name, point, press, release};
use crate::support::Client;
use crate::{BLUE, GREEN, NOTHING, RED, colour, desktop, named, place};

// Of `input-event-codes.h`.
const KEY_A: u32 = 30;
const KEY_LEFTSHIFT: u32 = 42;

#[test]
fn keys_go_to_the_window_with_the_focus() {
    let (_folder, mut desktop) = desktop();
    let mut first = Client::connect(&mut desktop);
    let _seat = first.seat(&mut desktop);
    let (keymap, size) = first.events.user.keymap.take().expect("a keymap");
    let mut text = vec![0; size as usize];
    File::from(keymap)
        .read_exact_at(&mut text, 0)
        .expect("the keymap can be read");
    assert!(text.starts_with(b"xkb_keymap"), "in the format of XKB");

    let red = first.window("red", &mut desktop);
    first.draw(&red.surface, (32, 32), RED);
    let red = name(&red.surface);
    let heard = first.heard(&mut desktop);
    assert!(
        heard.contains(&format!("keyboard on {red}")),
        "a new window gets the keyboard: {heard:?}"
    );

    let mut second = Client::connect(&mut desktop);
    let _other_seat = second.seat(&mut desktop);
    let green = second.window("green", &mut desktop);
    second.draw(&green.surface, (32, 32), GREEN);
    second.settle(&mut desktop);
    place(&mut desktop, "green", (64, 0));
    second.heard(&mut desktop);
    let heard = first.heard(&mut desktop);
    let keyboard = heard.iter().rfind(|line| line.starts_with("keyboard"));
    assert_eq!(
        keyboard,
        Some(&format!("keyboard off {red}")),
        "a newer window takes it: {heard:?}"
    );

    key(&mut desktop, KEY_LEFTSHIFT, true);
    key(&mut desktop, KEY_A, true);
    key(&mut desktop, KEY_A, false);
    key(&mut desktop, KEY_LEFTSHIFT, false);
    assert_eq!(
        second.heard(&mut desktop),
        [
            "key 42 pressed",
            "modifiers 1",
            "key 30 pressed",
            "key 30 released",
            "key 42 released",
            "modifiers 0",
        ]
    );
    assert!(first.heard(&mut desktop).is_empty(), "not its keys");

    // A click brings the window to the front, with the keyboard.
    click(&mut desktop, 5., 5.);
    let focused = |desktop: &kgx_compositor::Compositor| {
        let windows = desktop.windows();
        let window = windows.iter().find(|window| window.focused);
        window.and_then(|window| window.title.clone())
    };
    assert_eq!(focused(&desktop).as_deref(), Some("red"));
    key(&mut desktop, KEY_A, true);
    key(&mut desktop, KEY_A, false);
    let heard = first.heard(&mut desktop);
    assert!(heard.contains(&format!("keyboard on {red}")), "{heard:?}");
    assert!(heard.contains(&"key 30 pressed".into()), "{heard:?}");
    let heard = second.heard(&mut desktop);
    assert!(
        !heard.iter().any(|line| line.starts_with("key ")),
        "the key is for the other client: {heard:?}"
    );

    // When the window with the keyboard closes, the next one gets it.
    drop(first);
    while named(&desktop, "red").is_some() {
        crate::support::Turn::turn(&mut desktop);
    }
    assert_eq!(focused(&desktop).as_deref(), Some("green"));
}

#[test]
fn the_pointer_is_told_in_the_coordinates_of_the_surface() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let _seat = client.seat(&mut desktop);
    let handle = client.handle();
    let window = client.window("window", &mut desktop);
    let child = client.compositor.create_surface(&handle, ());
    let subsurface = client
        .subcompositor
        .get_subsurface(&child, &window.surface, &handle, ());
    subsurface.set_position(16, 0);
    client.draw(&child, (16, 16), GREEN);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(&mut desktop);
    place(&mut desktop, "window", (20, 10));
    client.heard(&mut desktop);

    let (parent, child_name) = (name(&window.surface), name(&child));
    point(&mut desktop, 25.5, 12.);
    point(&mut desktop, 26., 13.);
    press(&mut desktop);
    release(&mut desktop);
    point(&mut desktop, 40., 14.);
    point(&mut desktop, 100., 14.);
    assert_eq!(
        client.heard(&mut desktop),
        [
            format!("enter {parent} 5.5,2"),
            "move 6,3".into(),
            format!("button {LEFT} pressed"),
            format!("button {LEFT} released"),
            format!("leave {parent}"),
            format!("enter {child_name} 4,4"),
            format!("leave {child_name}"),
        ]
    );

    // A surface can let the pointer through to the one below.
    let nothing = client.compositor.create_region(&handle, ());
    child.set_input_region(Some(&nothing));
    child.commit();
    window.surface.commit();
    client.settle(&mut desktop);
    point(&mut desktop, 40., 14.);
    assert_eq!(
        client.heard(&mut desktop),
        [format!("enter {parent} 20,4")],
        "through the child"
    );

    // The window moves under a pointer that rests.
    place(&mut desktop, "window", (30, 10));
    client.settle(&mut desktop);
    assert_eq!(client.heard(&mut desktop), ["move 10,4"]);
    place(&mut desktop, "window", (80, 10));
    client.settle(&mut desktop);
    assert_eq!(client.heard(&mut desktop), [format!("leave {parent}")]);
}

#[test]
fn a_wheel_and_a_touchpad_scroll() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let _seat = client.seat(&mut desktop);
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(&mut desktop);
    point(&mut desktop, 5., 5.);
    client.heard(&mut desktop);

    desktop.input(Input::Scrolled {
        by: (0., 15.),
        wheel: Some((0, 120)),
    });
    let heard = client.heard(&mut desktop);
    for line in [
        "scroll by wheel",
        "notch verticalscroll 120",
        "scroll verticalscroll 15",
    ] {
        assert!(heard.contains(&line.to_owned()), "{line} in {heard:?}");
    }
    desktop.input(Input::Scrolled {
        by: (2.5, 0.),
        wheel: None,
    });
    desktop.input(Input::ScrollEnded);
    let heard = client.heard(&mut desktop);
    for line in [
        "scroll by finger",
        "scroll horizontalscroll 2.5",
        "scroll horizontalscroll ends",
        "scroll verticalscroll ends",
    ] {
        assert!(heard.contains(&line.to_owned()), "{line} in {heard:?}");
    }
}

#[test]
fn fingers_stay_with_the_client_they_came_down_on() {
    let (_folder, mut desktop) = desktop();
    let mut first = Client::connect(&mut desktop);
    let _seat = first.seat(&mut desktop);
    let red = first.window("red", &mut desktop);
    first.draw(&red.surface, (32, 32), RED);
    first.settle(&mut desktop);
    let mut second = Client::connect(&mut desktop);
    let _other_seat = second.seat(&mut desktop);
    let green = second.window("green", &mut desktop);
    second.draw(&green.surface, (32, 32), GREEN);
    second.settle(&mut desktop);
    place(&mut desktop, "green", (64, 0));
    first.heard(&mut desktop);
    second.heard(&mut desktop);

    let down = |finger, at| Input::TouchDown { finger, at };
    desktop.input(down(0, (4., 6.)));
    desktop.input(down(1, (70., 8.)));
    desktop.input(Input::TouchMoved {
        finger: 0,
        to: (80., 9.),
    });
    desktop.input(Input::TouchUp { finger: 0 });
    desktop.input(Input::TouchCancelled);
    let only_touches = |heard: Vec<String>| -> Vec<String> {
        let touches = heard.into_iter().filter(|line| line.starts_with("touch"));
        touches.collect()
    };
    assert_eq!(
        only_touches(first.heard(&mut desktop)),
        [
            format!("touch 0 on {} 4,6", name(&red.surface)),
            "touch 0 moves 80,9".into(),
            "touch 0 up".into(),
        ]
    );
    assert_eq!(
        only_touches(second.heard(&mut desktop)),
        [
            format!("touch 1 on {} 6,8", name(&green.surface)),
            "touch 1 moves 6,8".into(),
            "touches cancelled".into(),
        ]
    );
}

#[test]
fn clients_know_the_screen_and_when_they_are_on_it() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let _output: WlOutput = client.bind(4);
    let heard = client.heard(&mut desktop);
    for line in ["mode 128x96 60000", "scale 1", "name KGX-1", "done"] {
        assert!(heard.contains(&line.to_owned()), "{line} in {heard:?}");
    }
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);
    desktop.render().expect("a picture");
    let surface = name(&window.surface);
    assert_eq!(
        client.heard(&mut desktop),
        [format!("{surface} on the screen")]
    );
    place(&mut desktop, "window", (200, 0));
    desktop.render().expect("a picture");
    assert_eq!(
        client.heard(&mut desktop),
        [format!("{surface} off the screen")]
    );
}

#[test]
fn clients_choose_the_cursor() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let handle = client.handle();
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (64, 64), RED);
    client.settle(&mut desktop);
    assert_eq!(desktop.cursor(), Cursor::Named("default"));
    point(&mut desktop, 20., 20.);
    client.settle(&mut desktop);

    // A picture of its own, with the tip of the arrow at (2, 3).
    let serial = client.events.user.enter_serial;
    let arrow = client.compositor.create_surface(&handle, ());
    seat.pointer.set_cursor(serial, Some(&arrow), 2, 3);
    client.draw(&arrow, (8, 8), BLUE);
    client.settle(&mut desktop);
    assert_eq!(desktop.cursor(), Cursor::Drawn);
    let frame = desktop.render().expect("a picture");
    for (x, y) in [(18, 17), (25, 24)] {
        assert_eq!(colour(&frame, x, y), [0, 0, 255], "the cursor at {x}, {y}");
    }
    for (x, y) in [(17, 17), (26, 24)] {
        assert_eq!(colour(&frame, x, y), [255, 0, 0], "beside it at {x}, {y}");
    }

    seat.pointer.set_cursor(serial, None, 0, 0);
    client.settle(&mut desktop);
    assert_eq!(desktop.cursor(), Cursor::Hidden);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 20, 20), [255, 0, 0]);

    let shapes: WpCursorShapeManagerV1 = client.bind(1);
    let shape = shapes.get_pointer(&seat.pointer, &handle, ());
    shape.set_shape(serial, Shape::Text);
    client.settle(&mut desktop);
    assert_eq!(desktop.cursor(), Cursor::Named("text"));

    // Outside of the window its wishes do not count.
    point(&mut desktop, 100., 80.);
    assert_eq!(desktop.cursor(), Cursor::Named("default"));
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 100, 80), NOTHING);
}
