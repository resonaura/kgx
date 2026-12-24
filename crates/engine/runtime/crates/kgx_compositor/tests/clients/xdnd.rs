// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Data that is dragged between programs of X11 and clients of Wayland, on the plain desktop and
//! between elements of KGX.

use std::fs::File;
use std::io::Read as _;
use std::os::fd::AsFd as _;

use kgx::{IntoElement as _, ParentElement as _, Styled as _, div, px};
use kgx_compositor::{Compositor, client_window};
use wayland_client::protocol::wl_data_device_manager::DndAction;
use x11rb::connection::Connection as _;
use x11rb::protocol::Event;
use x11rb::protocol::xproto::{
    AtomEnum, ChangeWindowAttributesAux, ClientMessageEvent, ConnectionExt as _, EventMask,
    GrabMode, PropMode, Property, SELECTION_NOTIFY_EVENT, SelectionNotifyEvent, Window as XWindow,
};
use x11rb::wrapper::ConnectionExt as _;

use crate::data::{Side, TEXT};
use crate::shell::{Shell, named as element};
use crate::support::Client;
use crate::x11::{Program, Stage, start, wait};
use crate::{GREEN, RED, desktop, named, seat};

/// A desktop with two windows, 32 by 32: "left" at the corner and "right" 64 beside it.
trait Desk: Stage + Sized {
    /// How many pixels of X11 make one of the clients of Wayland.
    const SCALE: u16;

    fn connect(&mut self) -> Client;
    fn point(&mut self, x: f32, y: f32);
    fn press(&mut self, x: f32, y: f32);
    fn release(&mut self, x: f32, y: f32);

    fn arrange(&mut self) {
        for (title, place) in [("left", (0, 0)), ("right", (64, 0))] {
            wait(self, title, |desk| {
                desk.with(|compositor| {
                    let id = named(compositor, title)?;
                    let is_shown = compositor
                        .windows()
                        .iter()
                        .any(|window| window.id == id && window.size == Some((32, 32)));
                    (is_shown && compositor.place(id, place)).then_some(())
                })
            });
        }
        self.draw();
        self.draw();
    }
}

impl Desk for Compositor {
    const SCALE: u16 = 1;

    fn connect(&mut self) -> Client {
        Client::connect(self)
    }

    fn point(&mut self, x: f32, y: f32) {
        seat::point(self, x.into(), y.into());
    }

    fn press(&mut self, _: f32, _: f32) {
        seat::press(self);
    }

    fn release(&mut self, _: f32, _: f32) {
        seat::release(self);
    }
}

impl Desk for Shell {
    const SCALE: u16 = 2;

    fn connect(&mut self) -> Client {
        Shell::connect(self)
    }

    fn point(&mut self, x: f32, y: f32) {
        Shell::point(self, x, y);
    }

    fn press(&mut self, x: f32, y: f32) {
        Shell::press(self, x, y);
    }

    fn release(&mut self, x: f32, y: f32) {
        Shell::release(self, x, y);
    }
}

fn shell() -> Shell {
    Shell::new((128, 96), |compositor, cx| {
        let windows = [("left", 0.), ("right", 64.)].map(|(title, left)| {
            element(compositor, title, cx).map(|id| {
                let place = div().absolute().left(px(left)).top(px(0.));
                place.child(client_window(compositor, id))
            })
        });
        let [left, right] = windows;
        div()
            .size_full()
            .children(left)
            .children(right)
            .into_any_element()
    })
}

impl Program {
    /// The window knows version 5 of Xdnd.
    fn takes_part(&self, window: XWindow) {
        let aware = self.atom("XdndAware");
        self.server
            .change_property32(PropMode::REPLACE, window, aware, AtomEnum::ATOM, &[5])
            .expect("sent");
        self.server.flush().expect("sent");
    }

    fn tell(&self, to: XWindow, kind: &str, data: [u32; 5]) {
        let message = ClientMessageEvent::new(32, to, self.atom(kind), data);
        self.server
            .send_event(false, to, EventMask::NO_EVENT, message)
            .expect("sent");
        self.server.flush().expect("sent");
    }

    fn hear_message<D: Desk>(&self, desk: &mut D, kind: &str) -> [u32; 5] {
        let atom = self.atom(kind);
        self.hear(desk, kind, |event| match event {
            Event::ClientMessage(message) if message.type_ == atom => {
                Some(message.data.as_data32())
            }
            _ => None,
        })
    }

    /// Puts bytes where somebody wants them.
    fn put(&self, window: XWindow, property: u32, kind: u32, bytes: &[u8]) {
        self.server
            .change_property8(PropMode::REPLACE, window, property, kind, bytes)
            .expect("sent");
        self.server.flush().expect("sent");
    }
}

/// A place for X11.
fn pixels<D: Desk>(x: u16, y: u16) -> (i16, i16) {
    ((x * D::SCALE) as i16, (y * D::SCALE) as i16)
}

/// The same in one number, as messages have it.
fn packed<D: Desk>(x: u16, y: u16) -> u32 {
    u32::from(x * D::SCALE) << 16 | u32::from(y * D::SCALE)
}

fn from_wayland_to_x11<D: Desk>(mut desk: D) {
    if !start(&mut desk) {
        return;
    }
    let program = desk.with(|compositor| Program::new(compositor));
    let window = program.named_window("right", (32 * D::SCALE, 32 * D::SCALE), 0x00ff00);
    program.takes_part(window);
    let client = desk.connect();
    let mut from = Side::new(client, "left", RED, &mut desk);
    desk.arrange();
    desk.point(5., 5.);
    desk.press(5., 5.);
    from.client.settle(&mut desk);
    from.drag("dragged", &mut desk);
    desk.point(70., 6.);

    let [source, flags, kinds @ ..] = program.hear_message(&mut desk, "XdndEnter");
    assert_eq!(flags >> 24, 5);
    let text = program.atom("UTF8_STRING");
    assert!(kinds.contains(&text), "{kinds:?} without {text}");
    let copy = program.atom("XdndActionCopy");
    let position = program.hear_message(&mut desk, "XdndPosition");
    assert_eq!(position, [source, 0, packed::<D>(70, 6), 0, copy]);
    desk.point(74., 8.);
    program.tell(source, "XdndStatus", [window, 1, 0, 0, copy]);
    // The next place comes once the last one was answered.
    let position = program.hear_message(&mut desk, "XdndPosition");
    assert_eq!(position[2], packed::<D>(74, 8));
    program.tell(source, "XdndStatus", [window, 1, 0, 0, copy]);
    wait(&mut desk, "the answer", |desk| {
        from.client.settle(desk);
        (from.client.events.user.action == Some(DndAction::Copy)).then_some(())
    });

    desk.release(74., 8.);
    program.hear_message(&mut desk, "XdndDrop");
    let (selection, here) = (program.atom("XdndSelection"), program.atom("HERE"));
    program
        .server
        .convert_selection(window, selection, text, here, x11rb::CURRENT_TIME)
        .expect("sent");
    program.server.flush().expect("sent");
    wait(&mut desk, "the text", |desk| {
        from.client.settle(desk);
        let event = program
            .server
            .poll_for_event()
            .expect("the server is there");
        matches!(event, Some(Event::SelectionNotify(notify)) if notify.property == here)
            .then_some(())
    });
    let property = program
        .server
        .get_property(false, window, here, AtomEnum::ANY, 0, 100)
        .expect("sent");
    let property = property.reply().expect("the text");
    assert_eq!(
        (property.type_, property.value),
        (text, b"dragged".to_vec())
    );
    program.tell(source, "XdndFinished", [window, 1, copy, 0, 0]);
    wait(&mut desk, "the end", |desk| {
        let heard = from.client.heard(desk);
        heard.contains(&"drag finished".into()).then_some(())
    });
}

fn from_x11_to_wayland<D: Desk>(mut desk: D) {
    if !start(&mut desk) {
        return;
    }
    let program = desk.with(|compositor| Program::new(compositor));
    let window = program.named_window("left", (32 * D::SCALE, 32 * D::SCALE), 0xff0000);
    let client = desk.connect();
    let mut to = Side::new(client, "right", GREEN, &mut desk);
    desk.arrange();
    desk.point(4., 4.);
    desk.point(5., 5.);
    desk.press(5., 5.);
    program.hear(&mut desk, "the press", |event| {
        matches!(event, Event::ButtonPress(_)).then_some(())
    });

    // From here on the program has the pointer, as programs of X11 do it.
    let selection = program.atom("XdndSelection");
    let grab = program.server.grab_pointer(
        false,
        window,
        EventMask::BUTTON_RELEASE | EventMask::POINTER_MOTION,
        GrabMode::ASYNC,
        GrabMode::ASYNC,
        x11rb::NONE,
        x11rb::NONE,
        x11rb::CURRENT_TIME,
    );
    grab.expect("sent").reply().expect("the pointer");
    program
        .server
        .set_selection_owner(window, selection, x11rb::CURRENT_TIME)
        .expect("sent");
    program.server.flush().expect("sent");
    // The compositor hears of it when it gets to it.
    let mut x = 10.;
    let under = wait(&mut desk, "somebody who speaks for Wayland", |desk| {
        x = if x == 70. { 71. } else { 70. };
        desk.point(x, 6.);
        let root = program.root;
        let (x, y) = pixels::<D>(70, 6);
        let found = program.server.translate_coordinates(root, root, x, y);
        let child = found.expect("sent").reply().expect("an answer").child;
        (child != x11rb::NONE).then_some(child)
    });
    let text = program.atom("UTF8_STRING");
    program.tell(under, "XdndEnter", [window, 5 << 24, text, 0, 0]);
    let copy = program.atom("XdndActionCopy");
    let position = [window, 0, packed::<D>(70, 6), 0, copy];
    program.tell(under, "XdndPosition", position);
    to.client.events.user.dragged = None;
    let offer = wait(&mut desk, "the offer", |desk| {
        to.client.settle(desk);
        to.client.events.user.dragged.take()
    });
    assert_eq!(to.client.events.user.mime_types, [TEXT]);
    offer.accept(to.client.events.user.enter_serial, Some(TEXT.into()));
    offer.set_actions(DndAction::Copy, DndAction::Copy);
    to.client.settle(&mut desk);
    wait(&mut desk, "a yes", |desk| {
        let status = program.hear_message(desk, "XdndStatus");
        (status[1] & 1 == 1 && status[4] == copy).then_some(())
    });
    desk.point(74., 8.);
    program.hear(&mut desk, "the pointer", |event| match event {
        Event::MotionNotify(motion) => {
            ((motion.root_x, motion.root_y) == pixels::<D>(74, 8)).then_some(())
        }
        _ => None,
    });

    desk.release(74., 8.);
    program.hear(&mut desk, "the end of the press", |event| {
        matches!(event, Event::ButtonRelease(_)).then_some(())
    });
    program.tell(under, "XdndDrop", [window, 0, 0, 0, 0]);
    let heard = to.client.heard(&mut desk);
    assert!(heard.contains(&"drop".into()), "{heard:?}");

    let (from, writer) = rustix::pipe::pipe().expect("a pipe");
    offer.receive(TEXT.into(), writer.as_fd());
    to.client.settle(&mut desk);
    drop(writer);
    let request = program.hear(&mut desk, "somebody to read", |event| match event {
        Event::SelectionRequest(request) => Some(request),
        _ => None,
    });
    assert_eq!((request.selection, request.target), (selection, text));
    // In parts, as programs do it with much of it.
    let reader = request.requestor;
    let watch = ChangeWindowAttributesAux::new().event_mask(EventMask::PROPERTY_CHANGE);
    program
        .server
        .change_window_attributes(reader, &watch)
        .expect("sent");
    let much = program.atom("INCR");
    program.put(reader, request.property, much, &[0; 4]);
    let done = SelectionNotifyEvent {
        response_type: SELECTION_NOTIFY_EVENT,
        sequence: 0,
        time: request.time,
        requestor: reader,
        selection,
        target: text,
        property: request.property,
    };
    program
        .server
        .send_event(false, reader, EventMask::NO_EVENT, done)
        .expect("sent");
    program.server.flush().expect("sent");
    for part in ["from ", "X11", ""] {
        program.hear(&mut desk, "room for a part", |event| match event {
            Event::PropertyNotify(notify) => {
                let is_gone = notify.window == reader && notify.state == Property::DELETE;
                is_gone.then_some(())
            }
            _ => None,
        });
        program.put(reader, request.property, text, part.as_bytes());
    }
    let reading = std::thread::spawn(move || {
        let mut text = String::new();
        File::from(from).read_to_string(&mut text).map(|_| text)
    });
    wait(&mut desk, "the text in Wayland", |_| {
        reading.is_finished().then_some(())
    });
    let read = reading.join().expect("it ends").expect("the text");
    assert_eq!(read, "from X11");
    offer.finish();
    to.client.settle(&mut desk);
    let finished = program.hear_message(&mut desk, "XdndFinished");
    assert_eq!(finished, [under, 1, copy, 0, 0]);

    // Afterwards the pointer is everybody's again.
    to.client.heard(&mut desk);
    desk.point(76., 9.);
    let heard = to.client.heard(&mut desk);
    assert!(heard.contains(&"move 12,9".into()), "{heard:?}");
    desk.turn();
}

#[test]
fn a_client_drops_data_on_a_program_of_x11() {
    let (_folder, desktop) = desktop();
    from_wayland_to_x11(desktop);
}

#[test]
fn an_element_drops_data_on_a_program_of_x11() {
    from_wayland_to_x11(shell());
}

#[test]
fn a_program_of_x11_drops_data_on_a_client() {
    let (_folder, desktop) = desktop();
    from_x11_to_wayland(desktop);
}

#[test]
fn a_program_of_x11_drops_data_on_an_element() {
    from_x11_to_wayland(shell());
}
