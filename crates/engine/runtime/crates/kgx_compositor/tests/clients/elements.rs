// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Windows of clients as elements of KGX: framed, covered, transformed, and still in the hands of
//! the user.

use kgx::{
    BoxShadow, CursorStyle, InteractiveElement as _, IntoElement as _, Modifiers,
    ParentElement as _, PlatformInput, ScrollDelta, ScrollWheelEvent, Shader, ShaderInstance,
    ShaderSource, Styled as _, TouchPhase, black, div, point, px, rgb, white,
};
use kgx_compositor::client_window;
use wayland_client::protocol::wl_shm;

use crate::seat::name;
use crate::shell::{Shell, colour, keep, named, show};
use crate::support::Client;
use crate::{BLUE, GREEN, RED};

/// A shader of KGX that sees what is under it, and turns its colours around.
fn negative() -> Shader {
    let source = "fn shade(input: ShaderInput) -> vec4<f32> {
        return vec4<f32>(1.0 - sample_backdrop(input.uv).rgb, 1.0);
    }";
    Shader::new(ShaderSource::new("negative", source).samples_backdrop(true)).expect("a shader")
}

#[test]
fn a_window_has_the_corners_the_shadow_and_the_shader_of_its_shell() {
    let mut shell = Shell::new((100, 80), |compositor, cx| {
        let window = named(compositor, "window", cx).map(|id| {
            let shadow = BoxShadow {
                color: black(),
                offset: point(px(0.), px(4.)),
                blur_radius: px(4.),
                spread_radius: px(0.),
                inset: false,
            };
            client_window(compositor, id)
                .rounded(px(12.))
                .shadow(vec![shadow])
        });
        let shader = div()
            .absolute()
            .left(px(20.))
            .top(px(10.))
            .w(px(20.))
            .h(px(40.))
            .paint_background_shader(negative(), ShaderInstance::at(0.));
        let window = div().absolute().left(px(20.)).top(px(10.)).children(window);
        div()
            .size_full()
            .bg(white())
            .child(window)
            .child(shader)
            .into_any_element()
    });
    let mut client = shell.connect();
    let window = show(&mut client, "window", (60, 40), RED, &mut shell);
    window.surface.frame(&client.handle(), ());
    window.surface.commit();
    client.settle(&mut shell);

    let picture = shell.picture();
    keep(&picture, "corners.png");
    // The window is from (40, 20) to (160, 100) in pixels, the shader over its left third.
    assert_eq!(colour(&picture, 120, 60), [255, 0, 0], "the client");
    assert_eq!(colour(&picture, 100, 21), [255, 0, 0], "up to its edge");
    let [red, green, _] = colour(&picture, 100, 18);
    assert_eq!(red, green, "only the shadow is above it");
    assert_eq!(colour(&picture, 60, 60), [0, 255, 255], "under the shader");
    let [red, green, blue] = colour(&picture, 157, 22);
    assert!(red > 200 && green > 200 && blue > 200, "a round corner");
    let shadow = colour(&picture, 120, 104);
    assert!(shadow.iter().all(|part| *part < 180), "{shadow:?}");
    assert_eq!(shadow[0], shadow[1], "a shadow has no colour");
    assert_eq!(colour(&picture, 190, 150), [255, 255, 255], "far away");

    client.settle(&mut shell);
    assert_eq!(client.events.frames, 1, "it was painted");

    // The shader follows the client.
    client.draw(&window.surface, (120, 80), GREEN);
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(colour(&picture, 120, 60), [0, 255, 0]);
    assert_eq!(colour(&picture, 60, 60), [255, 0, 255]);
}

#[test]
fn a_transformed_window_hears_the_user_in_its_own_coordinates() {
    let mut shell = Shell::new((200, 100), |compositor, cx| {
        // Twice as large, around its middle, which is at (60, 50).
        let window = named(compositor, "window", cx).map(|id| {
            div()
                .absolute()
                .left(px(40.))
                .top(px(30.))
                .layer_scale(2.)
                .child(client_window(compositor, id))
        });
        let panel = div()
            .absolute()
            .left(px(80.))
            .top(px(10.))
            .w(px(20.))
            .h(px(80.))
            .occlude()
            .bg(rgb(0xffff00));
        div()
            .size_full()
            .children(window)
            .child(panel)
            .into_any_element()
    });
    let mut client = shell.connect();
    let _seat = client.seat(&mut shell);
    let window = show(&mut client, "window", (40, 40), BLUE, &mut shell);
    let picture = shell.picture();
    assert_eq!(colour(&picture, 44, 24), [0, 0, 255], "twice as large");
    assert_eq!(colour(&picture, 180, 100), [255, 255, 0], "the panel");
    let surface = name(&window.surface);
    let heard = client.heard(&mut shell);
    assert!(
        heard.contains(&format!("keyboard on {surface}")),
        "{heard:?}"
    );

    shell.point(30., 30.);
    shell.point(40., 50.);
    assert_eq!(
        client.heard(&mut shell),
        [format!("enter {surface} 5,10"), "move 10,20".into()]
    );
    shell.point(90., 50.);
    assert_eq!(
        client.heard(&mut shell),
        [format!("leave {surface}")],
        "the panel is in front"
    );

    // A drag belongs to the client until it ends, wherever it goes.
    shell.press(40., 50.);
    shell.point(150., 50.);
    shell.release(150., 50.);
    let heard = client.heard(&mut shell);
    let expected = [
        format!("enter {surface} 10,20"),
        "button 272 pressed".into(),
        "move 65,20".into(),
        "button 272 released".into(),
    ];
    let missing = expected.iter().find(|line| !heard.contains(line));
    assert_eq!(missing, None, "{heard:?}");
    shell.point(150., 50.);
    let heard = client.heard(&mut shell);
    assert!(heard.contains(&format!("leave {surface}")), "{heard:?}");

    shell.point(40., 50.);
    client.heard(&mut shell);
    shell.user(PlatformInput::ScrollWheel(ScrollWheelEvent {
        position: point(px(40.), px(50.)),
        delta: ScrollDelta::Lines(point(0., -3.)),
        ..Default::default()
    }));
    let heard = client.heard(&mut shell);
    for line in ["scroll verticalscroll 15", "notch verticalscroll 120"] {
        assert!(heard.contains(&line.to_owned()), "{line} in {heard:?}");
    }

    shell.hold(Modifiers::shift());
    shell.key("a");
    shell.hold(Modifiers::none());
    shell.key("enter");
    assert_eq!(
        client.heard(&mut shell),
        [
            "key 42 pressed",
            "modifiers 1",
            "key 30 pressed",
            "key 30 released",
            "key 42 released",
            "modifiers 0",
            "key 28 pressed",
            "key 28 released",
        ]
    );
}

#[test]
fn fingers_on_a_window_belong_to_its_client() {
    let mut shell = Shell::new((200, 100), |compositor, cx| {
        // Twice as large, around its middle, which is at (60, 50).
        let window = named(compositor, "window", cx).map(|id| {
            let window = client_window(compositor, id);
            div()
                .absolute()
                .left(px(40.))
                .top(px(30.))
                .layer_scale(2.)
                .child(window)
        });
        let panel = div()
            .absolute()
            .left(px(80.))
            .top(px(10.))
            .w(px(20.))
            .h(px(80.));
        div()
            .size_full()
            .children(window)
            .child(panel.occlude())
            .into_any_element()
    });
    let mut client = shell.connect();
    let _seat = client.seat(&mut shell);
    let window = show(&mut client, "window", (40, 40), BLUE, &mut shell);
    shell.picture();
    client.heard(&mut shell);
    let surface = name(&window.surface);

    // The numbers of the platform can be anything.
    shell.touch(700, TouchPhase::Started, (40., 50.));
    shell.touch(900, TouchPhase::Started, (30., 30.));
    shell.touch(700, TouchPhase::Moved, (150., 50.));
    shell.touch(700, TouchPhase::Ended, (150., 50.));
    assert_eq!(
        client.heard(&mut shell),
        [
            format!("touch 0 on {surface} 10,20"),
            format!("touch 1 on {surface} 5,10"),
            "touch 0 moves 65,20".into(),
            "touch 0 up".into(),
        ],
        "nothing of a pointer, and no scrolling"
    );
    shell.touch(900, TouchPhase::Cancelled, (30., 30.));
    // Before that it stays in place, for the sake of Smithay.
    assert_eq!(
        client.heard(&mut shell),
        ["touch 1 moves 5,10", "touches cancelled"]
    );

    shell.touch(1, TouchPhase::Started, (90., 50.));
    shell.touch(1, TouchPhase::Ended, (90., 50.));
    assert!(client.heard(&mut shell).is_empty(), "the panel is in front");
}

#[test]
fn a_client_draws_its_cursor_in_front_of_the_shell() {
    let mut shell = Shell::new((100, 80), |compositor, cx| {
        let window = named(compositor, "window", cx).map(|id| client_window(compositor, id));
        let window = div().absolute().left(px(20.)).top(px(10.)).children(window);
        let panel = div().absolute().left(px(42.)).w(px(10.)).h(px(80.));
        div()
            .size_full()
            .child(window)
            .child(panel.occlude().bg(rgb(0xffff00)))
            .into_any_element()
    });
    let mut client = shell.connect();
    let seat = client.seat(&mut shell);
    let _window = show(&mut client, "window", (60, 40), RED, &mut shell);
    shell.picture();
    shell.point(40., 30.);
    client.settle(&mut shell);
    assert_eq!(shell.cursor(), CursorStyle::Arrow);

    // The tip of the arrow is at (2, 3).
    let handle = client.handle();
    let arrow = client.compositor.create_surface(&handle, ());
    let serial = client.events.user.enter_serial;
    seat.pointer.set_cursor(serial, Some(&arrow), 2, 3);
    arrow.frame(&handle, ());
    client.draw(&arrow, (8, 8), BLUE);
    client.settle(&mut shell);
    let picture = shell.picture();
    keep(&picture, "cursor.png");
    assert_eq!(shell.cursor(), CursorStyle::Hidden, "only one of them");
    assert_eq!(colour(&picture, 77, 55), [0, 0, 255], "its corner");
    assert_eq!(colour(&picture, 74, 55), [255, 0, 0], "beside it");
    assert_eq!(colour(&picture, 88, 60), [0, 0, 255], "over the panel");
    client.settle(&mut shell);
    assert_eq!(client.events.frames, 1, "it may move");

    shell.point(30., 30.);
    let picture = shell.picture();
    assert_eq!(colour(&picture, 57, 55), [0, 0, 255], "with the pointer");
    assert_eq!(colour(&picture, 77, 55), [255, 0, 0]);

    // A new picture may lie elsewhere under the same tip.
    let next = client.picture(8, 8, wl_shm::Format::Argb8888);
    next.fill(BLUE);
    arrow.attach(Some(&next.buffer), 4, 0);
    arrow.damage_buffer(0, 0, 8, 8);
    arrow.commit();
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(colour(&picture, 57, 55), [255, 0, 0]);
    assert_eq!(colour(&picture, 65, 55), [0, 0, 255], "four to the right");

    shell.point(47., 30.);
    let picture = shell.picture();
    assert_eq!(shell.cursor(), CursorStyle::Arrow, "that of the shell");
    assert_eq!(colour(&picture, 96, 56), [255, 255, 0]);
}

#[test]
fn the_keyboard_follows_the_focus_of_the_shell() {
    let mut shell = Shell::new((200, 60), |compositor, cx| {
        let place = |title: &str, left: f32| {
            named(compositor, title, cx).map(|id| {
                let window = client_window(compositor, id);
                div().absolute().left(px(left)).child(window)
            })
        };
        let windows = [place("first", 0.), place("second", 60.)];
        div()
            .size_full()
            .children(windows.into_iter().flatten())
            .into_any_element()
    });
    let mut client = shell.connect();
    let _seat = client.seat(&mut shell);
    let first = show(&mut client, "first", (40, 40), RED, &mut shell);
    shell.picture();
    let second = show(&mut client, "second", (40, 40), BLUE, &mut shell);
    shell.picture();
    let last = |client: &mut Client, shell: &mut Shell| {
        let heard = client.heard(shell);
        let mut keyboard = heard
            .into_iter()
            .filter(|line| line.starts_with("keyboard"));
        keyboard.next_back()
    };
    let (first, second) = (name(&first.surface), name(&second.surface));
    let on = |surface: &str| Some(format!("keyboard on {surface}"));
    assert_eq!(last(&mut client, &mut shell), on(&second));

    shell.press(10., 10.);
    shell.release(10., 10.);
    assert_eq!(last(&mut client, &mut shell), on(&first));

    // The shell takes the keyboard for itself, a search field for example.
    shell
        .cx
        .update_window(shell.window, |_, window, _| window.blur())
        .expect("the window is open");
    shell.picture();
    let off = Some(format!("keyboard off {first}"));
    assert_eq!(last(&mut client, &mut shell), off);
    assert!(shell.with(|desktop| desktop.windows().iter().all(|window| !window.focused)));
}

#[test]
fn a_window_that_was_put_away_keeps_its_picture_and_hears_nothing() {
    let mut shell = Shell::new((100, 80), |compositor, cx| {
        let window = named(compositor, "window", cx).map(|id| client_window(compositor, id));
        div()
            .size_full()
            .bg(white())
            .children(window)
            .into_any_element()
    });
    let mut client = shell.connect();
    let _seat = client.seat(&mut shell);
    let window = show(&mut client, "window", (60, 40), RED, &mut shell);
    window.toplevel.set_minimized();
    client.settle(&mut shell);
    let picture = shell.picture();
    assert_eq!(colour(&picture, 60, 40), [255, 0, 0], "what it showed last");
    client.heard(&mut shell);
    shell.point(30., 20.);
    let heard = client.heard(&mut shell);
    assert!(heard.is_empty(), "{heard:?}");
}
