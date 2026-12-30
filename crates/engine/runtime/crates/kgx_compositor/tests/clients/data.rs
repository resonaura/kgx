// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The clipboard, and data that is dragged from one client to another.

use std::fs::File;
use std::io::{ErrorKind, Read as _};
use std::os::fd::{AsFd as _, OwnedFd};

use kgx::{IntoElement as _, ParentElement as _, Styled as _, div, px};
use kgx_compositor::{HoldPhase, Wish, client_window};
use rustix::fs::{OFlags, fcntl_getfl, fcntl_setfl};
use wayland_client::protocol::wl_data_device::WlDataDevice;
use wayland_client::protocol::wl_data_device_manager::{DndAction, WlDataDeviceManager};
use wayland_client::protocol::wl_data_offer::WlDataOffer;
use wayland_client::protocol::wl_data_source::WlDataSource;

use crate::seat::{Seat, click, name, point, press, release};
use crate::shell::{Shell, colour as at, named};
use crate::support::{Client, Turn, Window, pipe};
use crate::x11::{Stage, wait};
use crate::{BLUE, GREEN, NOTHING, RED, colour, desktop, place};

pub const TEXT: &str = "text/plain;charset=utf-8";
const FILES: &str = "text/uri-list";

pub struct Side {
    pub client: Client,
    seat: Seat,
    pub window: Window,
    manager: WlDataDeviceManager,
    device: WlDataDevice,
}

impl Side {
    pub fn new(mut client: Client, title: &str, colour: [u8; 4], desktop: &mut dyn Turn) -> Self {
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

    /// Begins to drag a text out of its window, with a blue square beside the pointer.
    pub fn drag(&mut self, text: &str, desktop: &mut dyn Turn) {
        self.drag_as(TEXT, text, desktop);
    }

    fn drag_as(&mut self, kind: &str, text: &str, desktop: &mut dyn Turn) {
        let source = self.source(text);
        source.offer(kind.into());
        source.set_actions(DndAction::Copy);
        let handle = self.client.handle();
        let icon = self.client.compositor.create_surface(&handle, ());
        self.device.start_drag(
            Some(&source),
            &self.window.surface,
            Some(&icon),
            self.client.events.user.serial,
        );
        self.client.draw(&icon, (8, 8), BLUE);
        self.client.settle(desktop);
    }
}

/// Reads what `from` offers. The other side has to run meanwhile, to write it.
fn read(offer: &WlDataOffer, to: &mut Side, from: &mut Side, desktop: &mut dyn Turn) -> String {
    let (reader, writer) = pipe();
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

/// Reads a short text until the other side has closed the pipe.
pub fn read_text<S: Stage>(desktop: &mut S, from: OwnedFd) -> String {
    let flags = fcntl_getfl(&from).expect("its flags");
    fcntl_setfl(&from, flags | OFlags::NONBLOCK).expect("reading without waiting");
    let mut pipe = File::from(from);
    let mut part = [0; 256];
    let mut read = move || match pipe.read(&mut part) {
        Ok(length) => Some(part[..length].to_vec()),
        Err(error) if error.kind() == ErrorKind::WouldBlock => None,
        Err(error) => panic!("the pipe is not read: {error}"),
    };
    let mut text = wait(desktop, "the text in Wayland", |_| read());
    // Nothing at all is the end already.
    let mut is_done = text.is_empty();
    while !is_done {
        let more = wait(desktop, "the end of the text in Wayland", |_| read());
        is_done = more.is_empty();
        text.extend(more);
    }
    String::from_utf8(text).expect("a text")
}

#[test]
fn the_clipboard_goes_to_the_client_with_the_keyboard() {
    let (_folder, mut desktop) = desktop();
    let mut first = Side::new(Client::connect(&mut desktop), "first", RED, &mut desktop);
    click(&mut desktop, 5., 5.);
    first.client.settle(&mut desktop);
    let source = first.source("from the first");
    first
        .device
        .set_selection(Some(&source), first.client.events.user.serial);
    first.client.settle(&mut desktop);

    let mut second = Side::new(Client::connect(&mut desktop), "second", GREEN, &mut desktop);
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
    let mut from = Side::new(Client::connect(&mut desktop), "from", RED, &mut desktop);
    let mut to = Side::new(Client::connect(&mut desktop), "to", GREEN, &mut desktop);
    place(&mut desktop, "to", (64, 0));
    point(&mut desktop, 5., 5.);
    press(&mut desktop);
    from.client.settle(&mut desktop);
    to.client.heard(&mut desktop);

    from.drag("dragged", &mut desktop);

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

/// The files that the shell has heard of since the last call: the step, where, and how many.
fn files_over(shell: &mut Shell) -> Vec<(HoldPhase, (f32, f32), Vec<String>)> {
    let compositor = shell.compositor.clone();
    let wishes = shell
        .cx
        .update(|cx| compositor.update(cx, |compositor, _| compositor.take_wishes()));
    let files = wishes.into_iter().filter_map(|wish| match wish {
        Wish::Files(files) => Some((files.phase, files.at, files.paths)),
        _ => None,
    });
    files.collect()
}

#[test]
fn files_are_dragged_from_a_client_to_the_shell() {
    let mut shell = Shell::new((160, 80), |compositor, cx| {
        let windows = [("from", 10.), ("to", 80.)].map(|(title, left)| {
            named(compositor, title, cx).map(|id| {
                let place = div().absolute().left(px(left)).top(px(10.));
                place.child(client_window(compositor, id))
            })
        });
        let [from, to] = windows;
        div()
            .size_full()
            .children(to)
            .children(from)
            .into_any_element()
    });
    let compositor = shell.compositor.clone();
    shell.cx.update(|cx| {
        compositor.update(cx, |compositor, _| compositor.leave_holds_to_shell(true));
    });
    let mut from = Side::new(shell.connect(), "from", RED, &mut shell);
    let mut to = Side::new(shell.connect(), "to", GREEN, &mut shell);
    shell.picture();
    shell.press(20., 20.);
    from.client.settle(&mut shell);
    from.drag_as(FILES, "file:///tmp/a%20b.txt\r\n", &mut shell);
    // The names come through a pipe.
    for _ in 0..4 {
        from.client.settle(&mut shell);
    }
    assert_eq!(files_over(&mut shell), [], "a client is under the pointer");

    let paths = vec!["/tmp/a b.txt".to_owned()];
    shell.point(60., 70.);
    shell.point(62., 70.);
    assert_eq!(
        files_over(&mut shell),
        [(HoldPhase::Move, (62., 70.), paths.clone())]
    );
    shell.point(90., 20.);
    to.client.heard(&mut shell);
    let over: Vec<_> = files_over(&mut shell).into_iter().map(|step| step.0).collect();
    assert_eq!(over.last(), Some(&HoldPhase::Cancel), "{over:?}");
    shell.point(60., 72.);
    files_over(&mut shell);
    shell.release(60., 72.);
    assert_eq!(files_over(&mut shell), [(HoldPhase::End, (60., 72.), paths)]);
}

#[test]
fn data_is_dragged_from_one_element_to_another() {
    let mut shell = Shell::new((160, 80), |compositor, cx| {
        let windows = [("from", 10.), ("to", 80.)].map(|(title, left)| {
            named(compositor, title, cx).map(|id| {
                let place = div().absolute().left(px(left)).top(px(10.));
                place.child(client_window(compositor, id))
            })
        });
        let [from, to] = windows;
        // What is dragged is in front of the other window, whichever comes last.
        div()
            .size_full()
            .children(to)
            .children(from)
            .into_any_element()
    });
    let mut from = Side::new(shell.connect(), "from", RED, &mut shell);
    let mut to = Side::new(shell.connect(), "to", GREEN, &mut shell);
    shell.picture();
    shell.press(20., 20.);
    from.client.settle(&mut shell);
    from.drag("dragged", &mut shell);
    to.client.heard(&mut shell);

    shell.point(60., 40.);
    let picture = shell.picture();
    assert_eq!(at(&picture, 128, 88), [0, 0, 255], "between the windows");
    shell.point(90., 20.);
    let on = name(&to.window.surface);
    let heard = to.client.heard(&mut shell);
    assert_eq!(heard, [format!("drag enters {on} 10,10")]);
    let picture = shell.picture();
    assert_eq!(at(&picture, 188, 48), [0, 0, 255], "over the other one");
    let offer = to.client.events.user.dragged.take().expect("an offer");
    offer.accept(to.client.events.user.enter_serial, Some(TEXT.into()));
    offer.set_actions(DndAction::Copy, DndAction::Copy);
    to.client.settle(&mut shell);

    shell.release(90., 20.);
    let heard = to.client.heard(&mut shell);
    assert!(heard.contains(&"drop".into()), "{heard:?}");
    let text = read(&offer, &mut to, &mut from, &mut shell);
    assert_eq!(text, "dragged");
    let picture = shell.picture();
    assert_eq!(at(&picture, 188, 48), [0, 255, 0], "the icon is gone");

    // Dropped on nothing, it is nobody's.
    shell.point(20., 20.);
    shell.press(20., 20.);
    from.client.settle(&mut shell);
    from.drag("lost", &mut shell);
    shell.point(60., 60.);
    from.client.heard(&mut shell);
    shell.release(60., 60.);
    let heard = from.client.heard(&mut shell);
    assert!(heard.contains(&"source cancelled".into()), "{heard:?}");
}
