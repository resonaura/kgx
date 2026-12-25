// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Windows of KGX itself on a machine without a GPU: the CPU draws them, and only what changed
//! goes to the compositor or to the X server.
//!
//! The window lives in another process, which is this test program again, asked for one test.

use std::fs::File;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use kgx::{
    AppContext as _, Bounds, Context, InteractiveElement as _, IntoElement, MouseButton,
    ParentElement as _, Render, Styled as _, Window, WindowBounds, WindowDecorations,
    WindowOptions, div, px, rgb, size,
};
use kgx_compositor::{Compositor, Frame};
use x11rb::connection::Connection as _;
use x11rb::protocol::xproto::{
    AtomEnum, ConnectionExt as _, CreateGCAux, Rectangle, Window as XWindow,
};

use crate::seat::{click, point};
use crate::support::Turn as _;
use crate::x11::{Program, shown, start, wait};
use crate::{colour, desktop_of, place};

const TITLE: &str = "drawn by the CPU";
/// Set for the process that has the window.
const CLIENT: &str = "KGX_TEST_CPU_WINDOW";

const SIZE: (u32, u32) = (320, 200);
const PLACE: (u32, u32) = (20, 10);
const GROUND: u32 = 0x204060;
const BAR: u32 = 0x30a050;
const SQUARE: u32 = 0xf08020;
const WHITE: u32 = 0xffffff;
/// The pointer rests right of and below this, and its picture is over the window there.
const POINTER: (u32, u32) = (270, 150);
/// A place that no step changes.
const STAIN: Rectangle = Rectangle {
    x: 10,
    y: 180,
    width: 12,
    height: 10,
};

/// A square that a click moves on.
struct Steps(u32);

fn square(step: u32) -> u32 {
    20 + 100 * (step % 3)
}

impl Render for Steps {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let part = || div().absolute();
        div()
            .size_full()
            .relative()
            .bg(rgb(GROUND))
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|steps, _, _, cx| {
                    steps.0 += 1;
                    cx.notify();
                }),
            )
            .child(
                part()
                    .left(px(0.))
                    .top(px(100.))
                    .w_full()
                    .h(px(20.))
                    .bg(rgb(BAR)),
            )
            .child(
                part()
                    .left(px(square(self.0) as f32))
                    .top(px(20.))
                    .size(px(40.))
                    .bg(rgb(SQUARE)),
            )
    }
}

/// What the window shows after `step` clicks.
fn wanted(step: u32, stained: bool, (x, y): (u32, u32)) -> u32 {
    let left = square(step);
    let stain = (STAIN.x as u32, STAIN.y as u32);
    let in_stain = (stain.0..stain.0 + u32::from(STAIN.width)).contains(&x)
        && (stain.1..stain.1 + u32::from(STAIN.height)).contains(&y);
    if stained && in_stain {
        WHITE
    } else if (left..left + 40).contains(&x) && (20..60).contains(&y) {
        SQUARE
    } else if (100..120).contains(&y) {
        BAR
    } else {
        GROUND
    }
}

/// The first pixel of the window that is not as it should be.
fn difference(frame: &Frame, step: u32, stained: bool) -> Option<String> {
    let places = (0..SIZE.1).flat_map(|y| (0..SIZE.0).map(move |x| (x, y)));
    places
        .filter(|(x, y)| *x < POINTER.0 || *y < POINTER.1)
        .find_map(|(x, y)| {
            let [red, green, blue] = colour(frame, PLACE.0 + x, PLACE.1 + y);
            let shown = u32::from_be_bytes([0, red, green, blue]);
            let wanted = wanted(step, stained, (x, y));
            (shown != wanted).then(|| format!("{shown:06x} at {x}, {y}, not {wanted:06x}"))
        })
}

fn wait_for_step(desktop: &mut Compositor, step: u32, stained: bool) {
    let mut last = None;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(20) {
        let frame = desktop.render().expect("a picture");
        last = difference(&frame, step, stained);
        if last.is_none() {
            return;
        }
        desktop.turn();
    }
    panic!("step {step} does not come: {last:?}");
}

/// Ends with the test, also when the test fails.
struct Client(Child);

impl Client {
    #[expect(
        clippy::disallowed_methods,
        reason = "the test waits for the program anyway"
    )]
    fn new(renderer: &str, display: (&str, &str), log: &Path) -> Self {
        let log = File::create(log).expect("a file for its messages");
        let program = std::env::current_exe().expect("the path of this program");
        let child = Command::new(program)
            .args(["--exact", "cpu::client", "--ignored", "--nocapture"])
            .env_remove("WAYLAND_DISPLAY")
            .env_remove("DISPLAY")
            .env(display.0, display.1)
            .env(CLIENT, "1")
            .env("KGX_RENDERER", renderer)
            // libwayland writes down every request.
            .env("WAYLAND_DEBUG", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(log)
            .spawn()
            .expect("this program starts again");
        Self(child)
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        self.0.kill().ok();
        self.0.wait().ok();
    }
}

/// `auto` finds a GPU where there is one, so it is only tried where there is none, as in CI.
fn renderers() -> &'static [&'static str] {
    match std::env::var_os("KGX_NO_GPU") {
        Some(_) => &["cpu", "auto"],
        None => &["cpu"],
    }
}

/// Waits for the first picture, then until the window has nothing more to say.
fn settle(desktop: &mut Compositor, log: &Path) {
    let start = Instant::now();
    while !desktop
        .windows()
        .iter()
        .any(|window| window.size.is_some() && window.title.as_deref() == Some(TITLE))
    {
        if start.elapsed() > Duration::from_secs(20) {
            let said = std::fs::read_to_string(log).unwrap_or_default();
            let end: Vec<_> = said.lines().rev().take(40).collect();
            panic!("no window. The last it said, newest first: {end:#?}");
        }
        desktop.turn();
        desktop.render().expect("a picture");
    }
    let window = shown(desktop, TITLE);
    assert_eq!(window.size, Some((SIZE.0 as i32, SIZE.1 as i32)));
    place(desktop, TITLE, (PLACE.0 as i32, PLACE.1 as i32));
    point(desktop, 305., 175.);
    wait_for_step(desktop, 0, false);
    let start = Instant::now();
    while start.elapsed() < Duration::from_millis(500) {
        desktop.turn();
        desktop.render().expect("a picture");
    }
}

/// Clicks once and waits for all of the picture after it.
fn next_step(desktop: &mut Compositor, step: u32, stained: bool) {
    click(desktop, 305., 175.);
    wait_for_step(desktop, step, stained);
}

/// The width and height of everything the client said it had changed.
fn damage(log: &str) -> Vec<(u32, u32)> {
    log.lines()
        .filter_map(|line| line.split_once(".damage_buffer("))
        .map(|(_, rest)| {
            let numbers = rest.split(')').next().unwrap_or_default().split(", ");
            let numbers: Vec<u32> = numbers.map(|n| n.parse().expect("a number")).collect();
            (numbers[2], numbers[3])
        })
        .collect()
}

#[test]
fn a_wayland_window_without_a_gpu_sends_what_changed() {
    for renderer in renderers() {
        let (folder, mut desktop) = desktop_of((400, 260), 1.);
        let log = folder.path().join("client.log");
        let socket = desktop.socket().to_str().expect("a plain path").to_owned();
        let _client = Client::new(renderer, ("WAYLAND_DISPLAY", &socket), &log);
        settle(&mut desktop, &log);
        let read = || std::fs::read_to_string(&log).expect("its messages");
        let before = read();
        assert!(damage(&before).contains(&SIZE), "all of the first frame");

        // More steps than the client has buffers, so each of them has to catch up.
        for step in 1..=7 {
            next_step(&mut desktop, step, false);
        }
        let sent = damage(&read()[before.len()..]);
        assert!(!sent.is_empty(), "the steps were sent");
        for (width, height) in sent {
            let part = width * height * 4;
            assert!(part < SIZE.0 * SIZE.1, "{width}x{height} for a small step");
        }
    }
}

fn find(program: &Program, window: XWindow) -> Option<XWindow> {
    let name = program
        .server
        .get_property(false, window, AtomEnum::WM_NAME, AtomEnum::ANY, 0, 64);
    let name = name.expect("sent").reply().ok()?.value;
    if name == TITLE.as_bytes() {
        return Some(window);
    }
    let tree = program.server.query_tree(window).expect("sent");
    let children = tree.reply().ok()?.children;
    children.into_iter().find_map(|child| find(program, child))
}

#[test]
fn an_x11_window_without_a_gpu_sends_what_changed() {
    for renderer in renderers() {
        let (folder, mut desktop) = desktop_of((400, 260), 1.);
        if !start(&mut desktop) {
            return;
        }
        let log = folder.path().join("client.log");
        let display = desktop.x11_display().expect("XWayland runs");
        let _client = Client::new(renderer, ("DISPLAY", &format!(":{display}")), &log);
        settle(&mut desktop, &log);

        // Somebody else paints over a corner. It stays, since the window sends only its square.
        let program = Program::new(&desktop);
        let window = wait(&mut desktop, "its number", |_| find(&program, program.root));
        let server = &program.server;
        let pen = server.generate_id().expect("a number");
        let white = CreateGCAux::new().foreground(0xffff_ffff);
        server.create_gc(pen, window, &white).expect("sent");
        let painted = server.poly_fill_rectangle(window, pen, &[STAIN]);
        painted.expect("sent").check().expect("the corner is white");
        wait_for_step(&mut desktop, 0, true);
        for step in 1..=4 {
            next_step(&mut desktop, step, true);
        }

        // The server says that it lost a part, and gets the whole window again.
        let lost = server.clear_area(true, window, 0, 0, 30, 30);
        lost.expect("sent").check().expect("a part is lost");
        wait_for_step(&mut desktop, 4, false);
    }
}

#[test]
#[ignore = "the window of the other tests, in a process of its own"]
fn client() {
    if std::env::var_os(CLIENT).is_none() {
        return;
    }
    kgx_platform::application().run(|cx| {
        let extent = size(px(SIZE.0 as f32), px(SIZE.1 as f32));
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::centered(None, extent, cx))),
            titlebar: None,
            window_decorations: Some(WindowDecorations::Server),
            ..Default::default()
        };
        cx.open_window(options, |window, cx| {
            let specs = window.gpu_specs().expect("what draws the window");
            assert_eq!(specs.driver_name, "kgx_soft");
            window.set_window_title(TITLE);
            cx.new(|_| Steps(0))
        })
        .expect("a window");
    });
}
