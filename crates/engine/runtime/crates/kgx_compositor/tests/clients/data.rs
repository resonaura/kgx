// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The clipboard, and data that is dragged from one client to another.

use std::fs::File;
use std::io::Read as _;
use std::os::fd::AsFd as _;

use kgx_compositor::Compositor;
use wayland_client::protocol::wl_data_device::WlDataDevice;
use wayland_client::protocol::wl_data_device_manager::{DndAction, WlDataDeviceManager};
use wayland_client::protocol::wl_data_offer::WlDataOffer;
use wayland_client::protocol::wl_data_source::WlDataSource;

use crate::seat::{Seat, click, name, point, press, release};
use crate::support::{Client, Window};
use crate::{BLUE, GREEN, NOTHING, RED, colour, desktop, place};

const TEXT: &str = "text/plain;charset=utf-8";

struct Side {
    client: Client,
    seat: Seat,
    window: Window,
    manager: WlDataDeviceManager,
    device: WlDataDevice,
}

impl Side {
    fn new(title: &str, colour: [u8; 4], desktop: &mut Compositor) -> Self {
        let mut client = Client::connect(desktop);
        let seat = client.seat(desktop);
        let manager: WlDataDeviceManager = client.bind(3);
        let device = manager.get_data_device(&seat.seat, &client.handle(), ());
        let window = client.window(title, desktop);
        client.draw(&window.surface, (32, 32), colour);
        client.settle(desktop);
        Self {
            client,
            seat,
            window,
            manager,
            device,
        }
    }

    fn source(&self, text: &str) -> WlDataSource {
        let handle = self.client.handle();
        let source = self.manager.create_data_source(&handle, text.to_owned());
        source.offer(TEXT.into());
        source
    }
}

/// Reads what `from` offers. The other side has to run meanwhile, to write it.
fn read(offer: &WlDataOffer, to: &mut Side, from: &mut Side, desktop: &mut Compositor) -> String {
    let (reader, writer) = rustix::pipe::pipe().expect("a pipe");
    offer.receive(TEXT.into(), writer.as_fd());
    to.client.settle(desktop);
    drop(writer);
    from.client.settle(desktop);
    let mut text = String::new();
    File::from(reader)
        .read_to_string(&mut text)
        .expect("the text");
    text
}

#[test]
fn the_clipboard_goes_to_the_client_with_the_keyboard() {
    let (_folder, mut desktop) = desktop();
    let mut first = Side::new("first", RED, &mut desktop);
    click(&mut desktop, 5., 5.);
    first.client.settle(&mut desktop);
    let source = first.source("from the first");
    first
        .device
        .set_selection(Some(&source), first.client.events.user.serial);
    first.client.settle(&mut desktop);

    let mut second = Side::new("second", GREEN, &mut desktop);
    assert_eq!(second.client.events.user.mime_types, [TEXT]);
    let offer = second.client.events.user.selection.take();
    let offer = offer.expect("the clipboard");
    let text = read(&offer, &mut second, &mut first, &mut desktop);
    assert_eq!(text, "from the first");

    // Without the keyboard, a client is not told of a new selection.
    let source = second.source("from the second");
    place(&mut desktop, "second", (64, 0));
    click(&mut desktop, 70., 5.);
    second.client.settle(&mut desktop);
    first.client.settle(&mut desktop);
    first.client.events.user.selection = None;
    second
        .device
        .set_selection(Some(&source), second.client.events.user.serial);
    second.client.settle(&mut desktop);
    first.client.settle(&mut desktop);
    assert!(first.client.events.user.selection.is_none(), "not yet");
    click(&mut desktop, 5., 5.);
    first.client.settle(&mut desktop);
    let offer = first.client.events.user.selection.take();
    let offer = offer.expect("the clipboard, with the keyboard");
    let text = read(&offer, &mut first, &mut second, &mut desktop);
    assert_eq!(text, "from the second");
}

#[test]
fn data_is_dragged_from_one_client_to_another() {
    let (_folder, mut desktop) = desktop();
    let mut from = Side::new("from", RED, &mut desktop);
    let mut to = Side::new("to", GREEN, &mut desktop);
    place(&mut desktop, "to", (64, 0));
    point(&mut desktop, 5., 5.);
    press(&mut desktop);
    from.client.settle(&mut desktop);
    to.client.heard(&mut desktop);

    let source = from.source("dragged");
    source.set_actions(DndAction::Copy);
    let icon = from
        .client
        .compositor
        .create_surface(&from.client.handle(), ());
    from.device.start_drag(
        Some(&source),
        &from.window.surface,
        Some(&icon),
        from.client.events.user.serial,
    );
    from.client.draw(&icon, (8, 8), BLUE);
    from.client.settle(&mut desktop);

    point(&mut desktop, 70., 6.);
    let heard = to.client.heard(&mut desktop);
    assert_eq!(
        heard,
        [format!("drag enters {} 6,6", name(&to.window.surface))]
    );
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 72, 8), [0, 0, 255], "what is dragged");
    point(&mut desktop, 74., 6.);
    let offer = to.client.events.user.dragged.take().expect("an offer");
    offer.accept(to.client.events.user.enter_serial, Some(TEXT.into()));
    offer.set_actions(DndAction::Copy, DndAction::Copy);
    assert_eq!(to.client.heard(&mut desktop), ["drag moves 10,6"]);

    release(&mut desktop);
    let heard = to.client.heard(&mut desktop);
    assert!(heard.contains(&"drop".into()), "{heard:?}");
    let text = read(&offer, &mut to, &mut from, &mut desktop);
    assert_eq!(text, "dragged");
    offer.finish();
    to.client.settle(&mut desktop);
    let heard = from.client.heard(&mut desktop);
    assert!(heard.contains(&"drag finished".into()), "{heard:?}");
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 76, 8), [0, 255, 0], "the icon is gone");
    assert_eq!(colour(&frame, 100, 60), NOTHING);
    drop(from.seat);
}
