// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Menus: where they open, who has the input meanwhile, and how they close.

use kgx_compositor::{Compositor, Input};
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_protocols::xdg::shell::client::xdg_popup::XdgPopup;
use wayland_protocols::xdg::shell::client::xdg_positioner::{
    Anchor, ConstraintAdjustment, Gravity,
};
use wayland_protocols::xdg::shell::client::xdg_surface::XdgSurface;

use crate::seat::{Seat, click, key, name, point, press, release};
use crate::support::{Client, Window};
use crate::{BLUE, GREEN, NOTHING, RED, colour, desktop, place};

struct Popup {
    surface: WlSurface,
    shell: XdgSurface,
    popup: XdgPopup,
}

impl Popup {
    fn close(self) {
        self.popup.destroy();
        self.shell.destroy();
        self.surface.destroy();
    }
}

/// A menu of 20 by 16 pixels under a button that is at (4, 4) and has 8 by 8 pixels.
fn open(
    client: &mut Client,
    parent: &XdgSurface,
    grab: Option<&Seat>,
    desktop: &mut Compositor,
) -> Popup {
    let handle = client.handle();
    let positioner = client.shell.create_positioner(&handle, ());
    positioner.set_size(20, 16);
    positioner.set_anchor_rect(4, 4, 8, 8);
    positioner.set_anchor(Anchor::BottomLeft);
    positioner.set_gravity(Gravity::BottomRight);
    positioner
        .set_constraint_adjustment(ConstraintAdjustment::FlipY | ConstraintAdjustment::SlideX);
    let surface = client.compositor.create_surface(&handle, ());
    let shell = client.shell.get_xdg_surface(&surface, &handle, ());
    let popup = shell.get_popup(Some(parent), &positioner, &handle, ());
    if let Some(seat) = grab {
        popup.grab(&seat.seat, client.events.user.serial);
    }
    surface.commit();
    client.events.user.popup = None;
    client.events.user.popup_done = false;
    client.settle(desktop);
    if client.events.user.popup.is_some() {
        client.draw(&surface, (20, 16), BLUE);
        client.settle(desktop);
    }
    Popup {
        surface,
        shell,
        popup,
    }
}

fn window(client: &mut Client, desktop: &mut Compositor) -> Window {
    let window = client.window("window", desktop);
    client.draw(&window.surface, (32, 32), RED);
    client.settle(desktop);
    window
}

#[test]
fn a_popup_opens_at_its_anchor_and_stays_on_the_screen() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let window = window(&mut client, &mut desktop);
    place(&mut desktop, "window", (20, 10));
    let popup = open(&mut client, &window.shell, None, &mut desktop);
    assert_eq!(client.events.user.popup, Some((4, 12, 20, 16)));
    let frame = desktop.render().expect("a picture");
    for (x, y) in [(24, 22), (43, 37)] {
        assert_eq!(colour(&frame, x, y), [0, 0, 255], "the popup at {x}, {y}");
    }
    assert_eq!(colour(&frame, 23, 22), [255, 0, 0], "the window beside it");

    // A menu of the menu counts from it.
    let nested = open(&mut client, &popup.shell, None, &mut desktop);
    client.draw(&nested.surface, (20, 16), GREEN);
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 28, 34), [0, 255, 0], "on top of its parent");
    nested.close();
    popup.close();
    client.settle(&mut desktop);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 30, 30), [255, 0, 0], "closed");
    assert_eq!(colour(&frame, 28, 45), NOTHING);

    // In the lower right corner it opens upwards and moves to the left.
    place(&mut desktop, "window", (110, 70));
    let _popup = open(&mut client, &window.shell, None, &mut desktop);
    assert_eq!(client.events.user.popup, Some((-2, -12, 20, 16)));
}

#[test]
fn a_menu_has_the_input_until_a_press_elsewhere() {
    let (_folder, mut desktop) = desktop();
    let mut other = Client::connect(&mut desktop);
    let other_window = other.window("other", &mut desktop);
    other.draw(&other_window.surface, (32, 32), GREEN);
    other.settle(&mut desktop);
    place(&mut desktop, "other", (90, 0));
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let window = window(&mut client, &mut desktop);

    point(&mut desktop, 6., 6.);
    press(&mut desktop);
    client.settle(&mut desktop);
    let popup = open(&mut client, &window.shell, Some(&seat), &mut desktop);
    release(&mut desktop);
    let heard = client.heard(&mut desktop);
    let keyboard = format!("keyboard on {}", name(&popup.surface));
    assert!(heard.contains(&keyboard), "{heard:?}");

    // Inside, and on the window of the same client, it stays. The client may close it.
    click(&mut desktop, 10., 20.);
    let heard = client.heard(&mut desktop);
    assert!(
        heard.contains(&format!("enter {} 6,8", name(&popup.surface))),
        "{heard:?}"
    );
    assert!(!client.events.user.popup_done, "a press inside");
    key(&mut desktop, 30, true);
    key(&mut desktop, 30, false);
    assert_eq!(
        client.heard(&mut desktop),
        ["key 30 pressed", "key 30 released"]
    );

    click(&mut desktop, 100., 10.);
    let heard = client.heard(&mut desktop);
    assert!(client.events.user.popup_done, "a press elsewhere");
    assert_eq!(
        heard.last(),
        Some(&format!("keyboard off {}", name(&window.surface))),
        "the window that was pressed has it now: {heard:?}"
    );
    let windows = desktop.windows();
    assert!(
        windows
            .iter()
            .any(|window| { window.focused && window.title.as_deref() == Some("other") })
    );
    popup.close();
    client.settle(&mut desktop);

    // The same with a finger.
    click(&mut desktop, 6., 6.);
    client.settle(&mut desktop);
    let popup = open(&mut client, &window.shell, Some(&seat), &mut desktop);
    assert!(!client.events.user.popup_done);
    desktop.input(Input::TouchDown {
        finger: 0,
        at: (60., 80.),
    });
    client.settle(&mut desktop);
    assert!(client.events.user.popup_done, "a touch on nothing");
    popup.close();
    client.settle(&mut desktop);
}

#[test]
fn a_menu_its_client_closes_gives_the_keyboard_back() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let window = window(&mut client, &mut desktop);
    click(&mut desktop, 6., 6.);
    client.settle(&mut desktop);
    let popup = open(&mut client, &window.shell, Some(&seat), &mut desktop);
    client.heard(&mut desktop);
    popup.close();
    let heard = client.heard(&mut desktop);
    assert!(
        heard.contains(&format!("keyboard on {}", name(&window.surface))),
        "{heard:?}"
    );
    key(&mut desktop, 30, true);
    assert_eq!(client.heard(&mut desktop), ["key 30 pressed"]);
}

#[test]
fn a_client_in_the_background_cannot_take_the_input() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let window = window(&mut client, &mut desktop);
    click(&mut desktop, 6., 6.);
    client.settle(&mut desktop);

    let mut other = Client::connect(&mut desktop);
    let other_window = other.window("other", &mut desktop);
    other.draw(&other_window.surface, (32, 32), GREEN);
    other.settle(&mut desktop);
    let _popup = open(&mut client, &window.shell, Some(&seat), &mut desktop);
    assert!(client.events.user.popup_done, "it is closed at once");
    let windows = desktop.windows();
    let focused = windows.iter().find(|window| window.focused);
    assert_eq!(
        focused.and_then(|window| window.title.as_deref()),
        Some("other")
    );
}
