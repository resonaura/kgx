// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Windows that are moved, resized, spread over the screen and put away.

use kgx::{IntoElement as _, ParentElement as _, Styled as _, div, px};
use kgx_compositor::{Compositor, Hold, HoldPhase, WindowInfo, Wish, client_window};
use wayland_protocols::xdg::decoration::zv1::client::zxdg_decoration_manager_v1::ZxdgDecorationManagerV1;
use wayland_protocols::xdg::decoration::zv1::client::zxdg_toplevel_decoration_v1::Mode;
use wayland_protocols::xdg::shell::client::xdg_toplevel::{ResizeEdge, State};

use crate::seat::{point, press, release};
use crate::shell::{Shell, named as named_in};
use crate::support::Client;
use crate::{GREEN, NOTHING, RED, colour, desktop, named, place};

fn info(desktop: &Compositor) -> WindowInfo {
    desktop.windows().into_iter().next().expect("a window")
}

#[test]
fn a_client_lets_the_user_drag_its_window() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(&mut desktop);

    // Without a press there is nothing to drag with.
    window.toplevel._move(&seat.seat, 1);
    client.settle(&mut desktop);
    point(&mut desktop, 10., 10.);
    assert_eq!(info(&desktop).position, (0, 0));

    press(&mut desktop);
    client.settle(&mut desktop);
    window.toplevel._move(&seat.seat, client.events.user.serial);
    client.heard(&mut desktop);
    point(&mut desktop, 40., 25.);
    assert_eq!(info(&desktop).position, (30, 15));
    release(&mut desktop);
    point(&mut desktop, 41., 25.);
    assert_eq!(info(&desktop).position, (30, 15), "let go");
    let heard = client.heard(&mut desktop);
    assert_eq!(heard.last().map(String::as_str), Some("move 11,10"));
}

#[test]
fn the_edge_across_from_the_dragged_one_stays() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let window = client.window("window", &mut desktop);
    window.toplevel.set_min_size(20, 20);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(&mut desktop);
    place(&mut desktop, "window", (50, 40));
    point(&mut desktop, 51., 41.);
    press(&mut desktop);
    client.settle(&mut desktop);
    window
        .toplevel
        .resize(&seat.seat, client.events.user.serial, ResizeEdge::TopLeft);
    client.settle(&mut desktop);

    point(&mut desktop, 41., 36.);
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (42, 37));
    assert!(client.events.states.contains(&(State::Resizing as u32)));
    assert_eq!(info(&desktop).position, (50, 40), "nothing is drawn yet");
    // The client does not take the size it is offered to the pixel.
    client.draw(&window.surface, (40, 36), GREEN);
    client.settle(&mut desktop);
    assert_eq!(info(&desktop).position, (42, 36));

    point(&mut desktop, 81., 71.);
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (20, 20), "not less than its minimum");
    release(&mut desktop);
    client.settle(&mut desktop);
    assert!(!client.events.states.contains(&(State::Resizing as u32)));
    client.draw(&window.surface, (20, 20), RED);
    client.settle(&mut desktop);
    assert_eq!(info(&desktop).position, (62, 52));

    // The drag is over: a size of the client's own choice moves the other edges again.
    client.draw(&window.surface, (30, 30), RED);
    client.settle(&mut desktop);
    assert_eq!(info(&desktop).position, (62, 52));
}

#[test]
fn a_window_fills_the_screen_and_comes_back() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (32, 24), RED);
    client.settle(&mut desktop);
    place(&mut desktop, "window", (12, 8));

    window.toplevel.set_maximized();
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (128, 96));
    assert!(client.events.states.contains(&(State::Maximized as u32)));
    client.draw(&window.surface, (128, 96), RED);
    client.settle(&mut desktop);
    assert!(info(&desktop).maximized);
    assert_eq!(info(&desktop).position, (0, 0));

    // Fullscreen on top of it, and back, does not lose the first place.
    window.toplevel.set_fullscreen(None);
    client.settle(&mut desktop);
    assert!(client.events.states.contains(&(State::Fullscreen as u32)));
    window.toplevel.unset_fullscreen();
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (128, 96), "still maximized");
    let id = info(&desktop).id;
    assert!(desktop.maximize(id, false));
    client.settle(&mut desktop);
    assert_eq!(client.events.size, (32, 24));
    assert_eq!(info(&desktop).position, (12, 8));
}

#[test]
fn a_shell_puts_windows_away_and_closes_them() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let _seat = client.seat(&mut desktop);
    let back = client.window("back", &mut desktop);
    client.draw(&back.surface, (16, 16), GREEN);
    client.settle(&mut desktop);
    let front = client.window("front", &mut desktop);
    client.draw(&front.surface, (16, 16), RED);
    client.settle(&mut desktop);

    front.toplevel.set_minimized();
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [0, 255, 0], "the one behind it");
    let has_focus = |desktop: &Compositor, title: &str| {
        let windows = desktop.windows();
        windows
            .iter()
            .any(|window| window.focused && window.title.as_deref() == Some(title))
    };
    assert!(has_focus(&desktop, "back"));
    let id = named(&desktop, "front").expect("it is still there");
    assert!(desktop.focus(id));
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 5, 5), [255, 0, 0], "brought back");
    assert!(has_focus(&desktop, "front"));

    assert!(desktop.close(id));
    client.settle(&mut desktop);
    assert!(client.events.closed, "the client is asked");
    front.toplevel.destroy();
    front.shell.destroy();
    client.settle(&mut desktop);
    assert!(has_focus(&desktop, "back"));
    assert!(!desktop.close(id), "gone");
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 60, 60), NOTHING);
}

#[test]
fn the_shell_frames_the_windows_that_ask_for_it() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let handle = client.handle();
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);
    assert!(!info(&desktop).wants_frame, "it did not ask");

    let manager: ZxdgDecorationManagerV1 = client.bind(1);
    let decoration = manager.get_toplevel_decoration(&window.toplevel, &handle, ());
    client.settle(&mut desktop);
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);
    assert!(info(&desktop).wants_frame);
    decoration.set_mode(Mode::ClientSide);
    client.settle(&mut desktop);
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut desktop);
    assert!(!info(&desktop).wants_frame);
}

/// The drags that the shell has heard of since the last call.
fn holds(shell: &mut Shell) -> Vec<Hold> {
    let compositor = shell.compositor.clone();
    let wishes = shell
        .cx
        .update(|cx| compositor.update(cx, |compositor, _| compositor.take_wishes()));
    let holds = wishes.into_iter().filter_map(|wish| match wish {
        Wish::Hold(hold) => Some(hold),
        _ => None,
    });
    holds.collect()
}

#[test]
fn the_shell_carries_out_the_drags_of_a_client() {
    let mut shell = Shell::new((160, 80), |compositor, cx| {
        let window = named_in(compositor, "window", cx).map(|id| {
            let place = div().absolute().left(px(10.)).top(px(10.));
            place.child(client_window(compositor, id))
        });
        div().size_full().children(window).into_any_element()
    });
    let compositor = shell.compositor.clone();
    shell.cx.update(|cx| {
        compositor.update(cx, |compositor, _| compositor.leave_holds_to_shell(true));
    });
    let mut client = shell.connect();
    let seat = client.seat(&mut shell);
    let window = client.window("window", &mut shell);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(&mut shell);
    shell.picture();
    let before = shell.cx.update(|cx| info(compositor.read(cx)).position);

    shell.press(20., 20.);
    client.settle(&mut shell);
    window.toplevel._move(&seat.seat, client.events.user.serial);
    client.settle(&mut shell);
    shell.point(30., 25.);
    shell.point(60., 45.);
    let heard = holds(&mut shell);
    let steps: Vec<_> = heard.iter().map(|hold| (hold.phase, hold.to)).collect();
    let expected = [
        (HoldPhase::Start, (20., 20.)),
        (HoldPhase::Move, (60., 45.)),
    ];
    assert_eq!(steps, expected, "steps that nobody has read are one");
    assert!(heard.iter().all(|hold| hold.from == (20., 20.)));
    assert!(heard.iter().all(|hold| hold.edges == [false; 4]));
    let now = shell.cx.update(|cx| info(compositor.read(cx)).position);
    assert_eq!(now, before, "only the shell moves it");
    shell.release(60., 45.);
    let heard = holds(&mut shell);
    assert_eq!(heard.last().map(|hold| hold.phase), Some(HoldPhase::End));
    shell.point(70., 45.);
    assert_eq!(holds(&mut shell), [], "let go");

    // A window that goes while it is held is let go of, too.
    shell.press(20., 20.);
    client.settle(&mut shell);
    let serial = client.events.user.serial;
    window
        .toplevel
        .resize(&seat.seat, serial, ResizeEdge::BottomRight);
    client.settle(&mut shell);
    let heard = holds(&mut shell);
    assert_eq!(
        heard.first().map(|hold| hold.edges),
        Some([false, true, false, true])
    );
    window.toplevel.destroy();
    window.shell.destroy();
    window.surface.destroy();
    client.settle(&mut shell);
    shell.release(20., 20.);
    let last = holds(&mut shell).last().map(|hold| hold.phase);
    assert!(
        matches!(last, Some(HoldPhase::Cancel | HoldPhase::End)),
        "{last:?}"
    );
}
