// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Programs of X11 through XWayland. Like the other programs, it has to be installed; where it is
//! not, these tests say so and do nothing.

use std::fs::File;
use std::io::{Read as _, Write as _};
use std::os::fd::AsFd as _;
use std::process::{Child, Command, Stdio};
use std::time::Instant;

use kgx_compositor::{Compositor, WindowInfo, WindowKind};
use wayland_client::protocol::wl_data_device_manager::WlDataDeviceManager;
use x11rb::connection::Connection as _;
use x11rb::protocol::Event;
use x11rb::protocol::xproto::{
    AtomEnum, ConnectionExt as _, CreateGCAux, CreateWindowAux, EventMask, PropMode, Rectangle,
    Window as XWindow, WindowClass,
};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

use crate::seat::{LEFT, click, key, point, press, release};
use crate::shell::Shell;
use crate::support::{Client, PATIENCE, Turn};
use crate::{NOTHING, RED, colour, desktop, desktop_of, place};

const TEXT: &str = "text/plain;charset=utf-8";
/// Tells the clipboard of the client from the one of xclip.
const OWN: &str = "text/x-from-this-test";

/// The compositor, whoever draws it.
pub trait Stage: Turn {
    fn draw(&mut self);
    fn with<R>(&mut self, change: impl FnOnce(&mut Compositor) -> R) -> R;
}

impl Stage for Compositor {
    fn draw(&mut self) {
        self.render().expect("a picture");
    }

    fn with<R>(&mut self, change: impl FnOnce(&mut Compositor) -> R) -> R {
        change(self)
    }
}

impl Stage for Shell {
    fn draw(&mut self) {
        Shell::draw(self);
    }

    fn with<R>(&mut self, change: impl FnOnce(&mut Compositor) -> R) -> R {
        Shell::with(self, change)
    }
}

/// Turns and draws until something is there.
pub fn wait<S: Stage, T>(
    desktop: &mut S,
    what: &str,
    mut ready: impl FnMut(&mut S) -> Option<T>,
) -> T {
    let start = Instant::now();
    loop {
        if let Some(value) = ready(desktop) {
            return value;
        }
        assert!(start.elapsed() < PATIENCE, "{what} does not come");
        desktop.turn();
        // XWayland sends the next picture of a window once the last one was drawn.
        desktop.draw();
    }
}

/// Says whether XWayland is there.
pub fn start<S: Stage>(desktop: &mut S) -> bool {
    if let Err(error) = desktop.with(Compositor::start_xwayland) {
        let required = std::env::var_os("KGX_REQUIRE_PROGRAMS").is_some();
        assert!(!required, "XWayland does not start: {error:#}");
        eprintln!("skipped: XWayland does not start: {error:#}");
        return false;
    }
    wait(desktop, "XWayland", |desktop| {
        desktop.with(|compositor| compositor.x11_display())
    });
    true
}

/// A program of X11 small enough to say exactly what it does.
pub struct Program {
    pub server: RustConnection,
    pub root: XWindow,
}

impl Program {
    pub fn new(desktop: &Compositor) -> Self {
        let display = desktop.x11_display().expect("XWayland runs");
        let (server, screen) =
            RustConnection::connect(Some(&format!(":{display}"))).expect("a connection");
        let root = server.setup().roots[screen].root;
        Self { server, root }
    }

    pub fn atom(&self, name: &str) -> u32 {
        let atom = self.server.intern_atom(false, name.as_bytes());
        atom.expect("sent").reply().expect("an atom").atom
    }

    /// A window of one colour. A menu is out of the hands of window managers.
    fn window(&self, place: (i16, i16), size: (u16, u16), colour: u32, menu: bool) -> XWindow {
        let window = self.server.generate_id().expect("a number");
        let events = EventMask::POINTER_MOTION
            | EventMask::BUTTON_PRESS
            | EventMask::BUTTON_RELEASE
            | EventMask::KEY_PRESS
            | EventMask::STRUCTURE_NOTIFY;
        let look = CreateWindowAux::new()
            .background_pixel(colour)
            .override_redirect(u32::from(menu))
            .event_mask(events);
        self.server
            .create_window(
                x11rb::COPY_DEPTH_FROM_PARENT,
                window,
                self.root,
                place.0,
                place.1,
                size.0,
                size.1,
                0,
                WindowClass::INPUT_OUTPUT,
                x11rb::COPY_FROM_PARENT,
                &look,
            )
            .expect("sent");
        window
    }

    pub fn named_window(&self, title: &str, size: (u16, u16), colour: u32) -> XWindow {
        let window = self.window((0, 0), size, colour, false);
        let text = |property: AtomEnum, value: &[u8]| {
            self.server
                .change_property8(PropMode::REPLACE, window, property, AtomEnum::STRING, value)
                .expect("sent");
        };
        text(AtomEnum::WM_NAME, title.as_bytes());
        text(AtomEnum::WM_CLASS, b"test\0Test\0");
        let close = self.atom("WM_DELETE_WINDOW");
        let protocols = self.atom("WM_PROTOCOLS");
        self.server
            .change_property32(
                PropMode::REPLACE,
                window,
                protocols,
                AtomEnum::ATOM,
                &[close],
            )
            .expect("sent");
        self.map(window);
        window
    }

    fn map(&self, window: XWindow) {
        self.server.map_window(window).expect("sent");
        self.server.flush().expect("sent");
    }

    /// Waits for an event that says something about it.
    pub fn hear<S: Stage, T>(
        &self,
        desktop: &mut S,
        what: &str,
        mut find: impl FnMut(Event) -> Option<T>,
    ) -> T {
        wait(desktop, what, |_| {
            while let Some(event) = self.server.poll_for_event().expect("the server is there") {
                if let Some(found) = find(event) {
                    return Some(found);
                }
            }
            None
        })
    }

    /// Waits for a number among the settings all programs share.
    fn wait_for_setting(&self, desktop: &mut Compositor, name: &str, wanted: u32) {
        let (owner, property) = (self.atom("_XSETTINGS_S0"), self.atom("_XSETTINGS_SETTINGS"));
        // Behind the name, up to a multiple of four, is when it was changed, then the number.
        let behind = name.len().next_multiple_of(4) + 4;
        wait(desktop, name, |_| {
            let owner = self.server.get_selection_owner(owner).expect("sent");
            let owner = owner.reply().expect("an answer").owner;
            let all = self
                .server
                .get_property(false, owner, property, AtomEnum::ANY, 0, 4096)
                .expect("sent");
            let bytes = all.reply().ok()?.value;
            let start = bytes
                .windows(name.len())
                .position(|part| part == name.as_bytes())?;
            let number = bytes.get(start + behind..start + behind + 4)?;
            let number = u32::from_ne_bytes(number.try_into().ok()?);
            (number == wanted).then_some(())
        });
    }

    /// Waits until the pointer is at this place in the window.
    fn hear_motion(&self, desktop: &mut Compositor, window: XWindow, place: (i16, i16)) {
        self.hear(desktop, "the pointer", |event| match event {
            Event::MotionNotify(motion) => {
                let at = (motion.event, (motion.event_x, motion.event_y));
                (at == (window, place)).then_some(())
            }
            _ => None,
        });
    }
}

fn window(desktop: &Compositor, title: &str) -> Option<WindowInfo> {
    let windows = desktop.windows().into_iter();
    windows
        .filter(|window| window.size.is_some())
        .find(|window| window.title.as_deref() == Some(title))
}

pub fn shown(desktop: &mut Compositor, title: &str) -> WindowInfo {
    wait(desktop, title, |desktop| window(desktop, title))
}

/// Draws until a place has a colour. X servers send pixels when they find the time.
fn wait_for_colour(desktop: &mut Compositor, (x, y): (u32, u32), wanted: [u8; 3]) {
    wait(desktop, &format!("{wanted:?} at {x}, {y}"), |desktop| {
        let frame = desktop.render().expect("a picture");
        (colour(&frame, x, y) == wanted).then_some(())
    });
}

#[test]
fn a_program_of_x11_has_a_window_like_the_others() {
    let (_folder, mut desktop) = desktop();
    if !start(&mut desktop) {
        return;
    }
    let program = Program::new(&desktop);
    let red = program.named_window("old", (40, 30), 0xff0000);
    let info = shown(&mut desktop, "old");
    assert_eq!(info.kind, WindowKind::X11);
    assert_eq!(info.app_id.as_deref(), Some("Test"));
    assert_eq!(info.size, Some((40, 30)));
    assert!(info.focused && info.wants_frame);

    place(&mut desktop, "old", (20, 10));
    wait_for_colour(&mut desktop, (21, 11), [255, 0, 0]);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 59, 39), [255, 0, 0], "its last pixel");
    assert_eq!(colour(&frame, 60, 40), NOTHING, "the end of it");
    assert_eq!(colour(&frame, 5, 5), NOTHING, "where it was");

    point(&mut desktop, 24., 13.);
    point(&mut desktop, 25., 14.);
    program.hear_motion(&mut desktop, red, (5, 4));
    press(&mut desktop);
    release(&mut desktop);
    let button = program.hear(&mut desktop, "a press", |event| match event {
        Event::ButtonPress(press) => Some((press.event, press.detail)),
        _ => None,
    });
    assert_eq!(button, (red, 1), "button {LEFT}");
    key(&mut desktop, 30, true);
    key(&mut desktop, 30, false);
    let pressed = program.hear(&mut desktop, "a key", |event| match event {
        Event::KeyPress(press) => Some((press.event, press.detail)),
        _ => None,
    });
    assert_eq!(pressed, (red, 38), "X11 counts from 8");

    // The program puts its menu where it thinks that its window is, and is right.
    let menu = program.window((30, 20), (20, 10), 0x0000ff, true);
    program.map(menu);
    // Not beside the pointer: X11 draws an arrow there.
    wait_for_colour(&mut desktop, (48, 21), [0, 0, 255]);
    let frame = desktop.render().expect("a picture");
    assert_eq!(colour(&frame, 49, 29), [0, 0, 255], "its last pixel");
    assert_eq!(colour(&frame, 50, 29), [255, 0, 0], "the window beside it");
    assert_eq!(desktop.windows().len(), 1, "a menu is not a window");
    point(&mut desktop, 33., 24.);
    program.hear_motion(&mut desktop, menu, (3, 4));
    program.server.unmap_window(menu).expect("sent");
    program.server.flush().expect("sent");
    wait_for_colour(&mut desktop, (48, 21), [255, 0, 0]);

    assert!(desktop.resize(info.id, (50, 34)));
    program.hear(&mut desktop, "the size", |event| match event {
        Event::ConfigureNotify(new) => ((new.width, new.height) == (50, 34)).then_some(()),
        _ => None,
    });
    wait(&mut desktop, "its picture", |desktop| {
        (window(desktop, "old")?.size == Some((50, 34))).then_some(())
    });

    assert!(desktop.maximize(info.id, true));
    wait(&mut desktop, "all of the screen", |desktop| {
        let now = window(desktop, "old")?;
        (now.maximized && now.size == Some((128, 96)) && now.position == (0, 0)).then_some(())
    });
    assert!(desktop.maximize(info.id, false));
    wait(&mut desktop, "its old place", |desktop| {
        let now = window(desktop, "old")?;
        (!now.maximized && now.size == Some((50, 34)) && now.position == (20, 10)).then_some(())
    });

    assert!(desktop.close(info.id));
    let delete = program.atom("WM_DELETE_WINDOW");
    program.hear(&mut desktop, "the wish to close", |event| match event {
        Event::ClientMessage(message) => (message.data.as_data32()[0] == delete).then_some(()),
        _ => None,
    });
    program.server.destroy_window(red).expect("sent");
    program.server.flush().expect("sent");
    wait(&mut desktop, "the end", |desktop| {
        desktop.windows().is_empty().then_some(())
    });
}

#[test]
fn a_program_of_x11_has_all_pixels_of_a_fine_screen() {
    let (_folder, mut desktop) = desktop_of((256, 192), 2.);
    if !start(&mut desktop) {
        return;
    }
    let program = Program::new(&desktop);
    let screen = &program.server.setup().roots[0];
    let size = (screen.width_in_pixels, screen.height_in_pixels);
    assert_eq!(size, (256, 192));
    program.wait_for_setting(&mut desktop, "Xft/DPI", 2 * 96 * 1024);
    let red = program.named_window("old", (40, 30), 0xff0000);
    assert_eq!(shown(&mut desktop, "old").size, Some((20, 15)));
    place(&mut desktop, "old", (20, 10));
    wait_for_colour(&mut desktop, (41, 21), [255, 0, 0]);

    // Green lines that are one pixel wide.
    let pen = program.server.generate_id().expect("a number");
    let green = CreateGCAux::new().foreground(0x00ff00);
    program.server.create_gc(pen, red, &green).expect("sent");
    let lines: Vec<_> = (0..20)
        .map(|line| Rectangle {
            x: line * 2 + 1,
            y: 0,
            width: 1,
            height: 30,
        })
        .collect();
    let drawn = program.server.poly_fill_rectangle(red, pen, &lines);
    drawn.expect("sent");
    program.server.flush().expect("sent");
    wait_for_colour(&mut desktop, (79, 49), [0, 255, 0]);
    let frame = desktop.render().expect("a picture");
    for x in 0..40 {
        let wanted = if x % 2 == 0 { [255, 0, 0] } else { [0, 255, 0] };
        assert_eq!(colour(&frame, 40 + x, 48), wanted, "line {x}");
    }
    assert_eq!(colour(&frame, 80, 48), NOTHING);

    point(&mut desktop, 24., 13.);
    point(&mut desktop, 25., 14.);
    program.hear_motion(&mut desktop, red, (10, 8));

    // It keeps its place among the others on another screen.
    desktop.resize_screen((128, 96), 1.);
    program.hear(&mut desktop, "the size", |event| match event {
        Event::ConfigureNotify(new) => ((new.width, new.height) == (20, 15)).then_some(()),
        _ => None,
    });
    wait(&mut desktop, "its picture", |desktop| {
        (window(desktop, "old")?.size == Some((20, 15))).then_some(())
    });
    program.wait_for_setting(&mut desktop, "Xft/DPI", 96 * 1024);
}

#[test]
fn xwayland_comes_back_for_the_next_program() {
    let (_folder, mut desktop) = desktop();
    if !start(&mut desktop) {
        return;
    }
    let display = desktop.x11_display();
    for title in ["first", "second"] {
        let program = Program::new(&desktop);
        program.named_window(title, (16, 16), 0xff0000);
        shown(&mut desktop, title);
        drop(program);
        wait(&mut desktop, "the end", |desktop| {
            let ready = desktop.windows().is_empty() && desktop.x11_display().is_some();
            ready.then_some(())
        });
        assert_eq!(desktop.x11_display(), display);
    }
}

#[expect(
    clippy::disallowed_methods,
    reason = "the test waits for the program anyway"
)]
fn xclip(desktop: &Compositor, arguments: &[&str]) -> Child {
    let display = desktop.x11_display().expect("XWayland runs");
    Command::new("xclip")
        .args(["-selection", "clipboard"])
        .args(arguments)
        .env("DISPLAY", format!(":{display}"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("xclip is installed where Xwayland is")
}

#[test]
fn the_clipboard_goes_between_x11_and_wayland() {
    let (_folder, mut desktop) = desktop();
    if !start(&mut desktop) {
        return;
    }
    let program = Program::new(&desktop);
    program.named_window("old", (32, 32), 0x00ff00);
    let old = shown(&mut desktop, "old").id;
    place(&mut desktop, "old", (64, 0));
    let mut client = Client::connect(&mut desktop);
    let seat = client.seat(&mut desktop);
    let manager: WlDataDeviceManager = client.bind(3);
    let device = manager.get_data_device(&seat.seat, &client.handle(), ());
    let new = client.window("new", &mut desktop);
    client.draw(&new.surface, (32, 32), RED);
    client.settle(&mut desktop);

    // From the new world to the old one.
    click(&mut desktop, 5., 5.);
    client.settle(&mut desktop);
    let source = manager.create_data_source(&client.handle(), "from Wayland".to_owned());
    source.offer(TEXT.into());
    source.offer(OWN.into());
    device.set_selection(Some(&source), client.events.user.serial);
    client.settle(&mut desktop);
    assert!(desktop.focus(old));
    let mut reader = xclip(&desktop, &["-out", "-target", "UTF8_STRING"]);
    wait(&mut desktop, "the text in X11", |desktop| {
        client.settle(desktop);
        reader.try_wait().expect("xclip can be asked")
    });
    let mut text = String::new();
    let mut output = reader.stdout.take().expect("its output");
    output.read_to_string(&mut text).expect("the text");
    assert_eq!(text, "from Wayland");

    // And back. xclip stays to answer until something else is copied.
    client.events.user.selection = None;
    let mut writer = xclip(&desktop, &["-in", "-quiet"]);
    let mut input = writer.stdin.take().expect("its input");
    input.write_all(b"from X11").expect("the text");
    drop(input);
    let offer = wait(&mut desktop, "the clipboard of X11", |desktop| {
        assert!(desktop.focus(old));
        desktop.turn();
        click(desktop, 5., 5.);
        client.settle(desktop);
        let kinds = &client.events.user.mime_types;
        let is_text = kinds.iter().any(|kind| kind == TEXT);
        let offer = client.events.user.selection.take();
        // The own text is offered to the client as well, until xclip has the clipboard.
        let is_own = kinds.iter().any(|kind| kind == OWN);
        offer.filter(|_| is_text && !is_own)
    });
    let (from, to) = rustix::pipe::pipe().expect("a pipe");
    offer.receive(TEXT.into(), to.as_fd());
    client.settle(&mut desktop);
    drop(to);
    let reading = std::thread::spawn(move || {
        let mut text = String::new();
        File::from(from).read_to_string(&mut text).map(|_| text)
    });
    wait(&mut desktop, "the text in Wayland", |_| {
        reading.is_finished().then_some(())
    });
    let text = reading.join().expect("it ends").expect("the text");
    writer.kill().ok();
    writer.wait().ok();
    assert_eq!(text, "from X11");
}
