// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Windows of clients as elements of KGX: framed, covered, transformed, and still in the hands of
//! the user.

use std::os::unix::net::UnixStream;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use image::RgbaImage;
use kgx::{
    AnyElement, AnyWindowHandle, App, AppContext as _, BoxShadow, Context, Entity,
    HeadlessAppContext, InteractiveElement as _, IntoElement, KeyDownEvent, KeyUpEvent, Keystroke,
    Modifiers, ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    ParentElement as _, PlatformInput, Render, ScrollDelta, ScrollWheelEvent, Shader,
    ShaderInstance, ShaderSource, Styled as _, Window, black, deferred, div, linear_color_stop,
    linear_gradient, point, px, rgb, size, white,
};
use kgx_compositor::{Compositor, CompositorOptions, WindowId, client_window, open_gpu};
use kgx_wgpu::{CosmicTextSystem, WgpuHeadlessRenderer};
use tempfile::TempDir;
use wayland_client::Connection;
use wayland_client::protocol::wl_shm::Format;

use crate::seat::name;
use crate::support::{self, Client, Turn};
use crate::{BLUE, GREEN, RED};

type Draw = Rc<dyn Fn(&Entity<Compositor>, &mut App) -> AnyElement>;

/// The view of a shell that is made up for one test.
struct Desk {
    compositor: Entity<Compositor>,
    draw: Draw,
}

impl Render for Desk {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let draw = self.draw.clone();
        draw(&self.compositor, cx)
    }
}

/// An app of KGX with one window, and the compositor in it. Two pixels make one of the clients.
pub struct Shell {
    compositor: Entity<Compositor>,
    window: AnyWindowHandle,
    cx: HeadlessAppContext,
    _folder: TempDir,
}

impl Turn for Shell {
    fn turn(&mut self) {
        let compositor = self.compositor.clone();
        self.cx.update(|cx| {
            compositor.update(cx, |compositor, cx| {
                compositor.turn();
                if compositor.take_changed() {
                    cx.notify();
                }
            });
        });
    }
}

impl Shell {
    pub fn new(
        (width, height): (u32, u32),
        draw: impl Fn(&Entity<Compositor>, &mut App) -> AnyElement + 'static,
    ) -> Self {
        let folder = tempfile::tempdir().expect("a folder for the socket");
        let (context, gpu) = open_gpu().expect("a GPU");
        let text = Arc::new(CosmicTextSystem::new_without_system_fonts("IBM Plex Sans"));
        let mut cx = HeadlessAppContext::with_platform(text, Arc::new(()), move || {
            let renderer = WgpuHeadlessRenderer::new(&context).expect("a renderer");
            Some(Box::new(renderer))
        });
        let options = CompositorOptions {
            size: (width * 2, height * 2),
            scale: 2,
            socket: Some(folder.path().join("wayland")),
        };
        let compositor = Compositor::for_elements(options, &gpu).expect("the compositor starts");
        let compositor =
            cx.update(|cx| {
                let fonts = [
                    &include_bytes!(
                        "../../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Regular.ttf"
                    )[..],
                    &include_bytes!(
                        "../../../../assets/fonts/ibm-plex-sans/IBMPlexSans-SemiBold.ttf"
                    )[..],
                ];
                let fonts = fonts.map(Into::into).to_vec();
                cx.text_system().add_fonts(fonts).expect("the fonts");
                cx.new(|_| compositor)
            });
        let desk = Desk {
            compositor: compositor.clone(),
            draw: Rc::new(draw),
        };
        let window = cx
            .open_window(size(px(width as f32), px(height as f32)), |_, cx| {
                cx.new(|_| desk)
            })
            .expect("a window");
        Self {
            compositor,
            window: window.into(),
            cx,
            _folder: folder,
        }
    }

    fn connect(&mut self) -> Client {
        let path = self
            .cx
            .update(|cx| self.compositor.read(cx).socket().to_owned());
        let stream = UnixStream::connect(path).expect("the socket is there");
        let connection = Connection::from_socket(stream).expect("a connection");
        Client::new(connection, self)
    }

    pub fn with<R>(&mut self, change: impl FnOnce(&mut Compositor) -> R) -> R {
        let compositor = self.compositor.clone();
        self.cx
            .update(|cx| compositor.update(cx, |compositor, _| change(compositor)))
    }

    pub fn draw(&mut self) {
        self.cx
            .update_window(self.window, |_, window, cx| window.draw(cx).clear(cx))
            .expect("the window is open");
        self.cx.run_until_parked();
    }

    /// The window, in its own pixels.
    pub fn picture(&mut self) -> RgbaImage {
        // A frame may ask for another one, as the first does when the focus moves.
        self.draw();
        self.draw();
        self.cx
            .capture_screenshot(self.window)
            .expect("the window can be drawn")
    }

    fn user(&mut self, input: PlatformInput) {
        self.cx
            .update_window(self.window, |_, window, cx| {
                window.dispatch_event(input, cx);
            })
            .expect("the window is open");
        self.draw();
    }

    pub fn point(&mut self, x: f32, y: f32) {
        self.user(PlatformInput::MouseMove(MouseMoveEvent {
            position: point(px(x), px(y)),
            ..Default::default()
        }));
    }

    fn press(&mut self, x: f32, y: f32) {
        self.user(PlatformInput::MouseDown(MouseDownEvent {
            position: point(px(x), px(y)),
            click_count: 1,
            ..Default::default()
        }));
    }

    fn release(&mut self, x: f32, y: f32) {
        self.user(PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position: point(px(x), px(y)),
            click_count: 1,
            ..Default::default()
        }));
    }

    fn hold(&mut self, modifiers: Modifiers) {
        self.user(PlatformInput::ModifiersChanged(ModifiersChangedEvent {
            modifiers,
            ..Default::default()
        }));
    }

    pub fn key(&mut self, key: &str) {
        let keystroke = Keystroke {
            key: key.into(),
            ..Default::default()
        };
        self.user(PlatformInput::KeyDown(KeyDownEvent {
            keystroke: keystroke.clone(),
            is_held: false,
            prefer_character_input: false,
        }));
        self.user(PlatformInput::KeyUp(KeyUpEvent { keystroke }));
    }
}

/// By its title.
fn named(compositor: &Entity<Compositor>, title: &str, cx: &App) -> Option<WindowId> {
    let windows = compositor.read(cx).windows();
    let window = windows
        .into_iter()
        .find(|window| window.title.as_deref() == Some(title));
    window.map(|window| window.id)
}

/// Shows a window of a client at twice the pixels, as a client on such a screen does.
fn show(
    client: &mut Client,
    title: &str,
    size: (i32, i32),
    colour: [u8; 4],
    shell: &mut Shell,
) -> support::Window {
    let window = client.window(title, shell);
    window.surface.set_buffer_scale(2);
    client.draw(&window.surface, (size.0 * 2, size.1 * 2), colour);
    client.settle(shell);
    window
}

fn colour(picture: &RgbaImage, x: u32, y: u32) -> [u8; 3] {
    let [red, green, blue, _] = picture.get_pixel(x, y).0;
    [red, green, blue]
}

/// Keeps a picture for people when they ask for it.
pub fn keep(picture: &RgbaImage, name: &str) {
    if let Some(folder) = std::env::var_os("KGX_PICTURES") {
        let path = std::path::Path::new(&folder).join(name);
        picture.save(path).expect("the picture is written");
    }
}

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

/// Something a program could show: lines of a text in colours.
fn editor(client: &Client, (width, height): (i32, i32)) -> support::Picture {
    const INKS: [[u8; 4]; 5] = [
        [0xf7, 0xa6, 0xcb, 255],
        [0x95, 0xe3, 0xa6, 255],
        [0xb4, 0xbe, 0xfe, 255],
        [0x87, 0xb3, 0xfa, 255],
        [0xf4, 0xd6, 0xcd, 255],
    ];
    let picture = client.picture(width, height, Format::Argb8888);
    let mut pixels = [0x2e, 0x1e, 0x1e, 255].repeat((width * height) as usize);
    let mut bar = |x: i32, y: i32, length: i32, ink: [u8; 4]| {
        for row in y..(y + 10).min(height) {
            for column in x..(x + length).min(width) {
                let start = ((row * width + column) * 4) as usize;
                pixels[start..start + 4].copy_from_slice(&ink);
            }
        }
    };
    for line in 0..height / 28 {
        let y = 18 + line * 28;
        bar(16, y, 18, [0x5a, 0x47, 0x45, 255]);
        let mut x = 56 + (line * 7 % 3) * 32;
        for word in 0..2 + line * 5 % 4 {
            let length = 36 + (line * 31 + word * 47) % 96;
            bar(x, y, length, INKS[((line * 3 + word) % 5) as usize]);
            x += length + 14;
        }
    }
    use std::os::unix::fs::FileExt as _;
    picture
        .memory
        .write_all_at(&pixels, 0)
        .expect("the memory can be written");
    picture
}

/// Glass with waves in it, over whatever is there.
fn waves() -> Shader {
    let source = "fn shade(input: ShaderInput) -> vec4<f32> {
        let wave = sin(input.uv.y * 22.0 + input.time) * 0.05;
        let near = 1.0 - smoothstep(0.0, 0.5, abs(input.uv.x - 0.5));
        let red = sample_backdrop(input.uv + vec2<f32>(wave * near + 0.012, 0.0)).r;
        let green = sample_backdrop(input.uv + vec2<f32>(wave * near, 0.0)).g;
        let blue = sample_backdrop(input.uv + vec2<f32>(wave * near - 0.012, 0.0)).b;
        let tint = mix(input.colors[0].rgb, input.colors[1].rgb, input.uv.y);
        return vec4<f32>(mix(vec3<f32>(red, green, blue), tint, 0.22), 1.0);
    }";
    Shader::new(ShaderSource::new("waves", source).samples_backdrop(true)).expect("a shader")
}

/// Everything at once, as a shell would use it. The picture is for people, so only what makes it
/// worth a look is checked.
#[test]
fn a_desktop_of_client_windows() {
    let frame = |compositor: &Entity<Compositor>, title: &'static str, cx: &App| {
        let id = named(compositor, title, cx)?;
        let light = |colour: u32| div().size(px(11.)).rounded_full().bg(rgb(colour));
        let bar = div()
            .h(px(34.))
            .px(px(12.))
            .flex()
            .items_center()
            .gap(px(7.))
            .bg(rgb(0x313244))
            .text_color(rgb(0xcdd6f4))
            .text_size(px(13.))
            .children([light(0xf38ba8), light(0xf9e2af), light(0xa6e3a1)])
            .child(div().ml(px(8.)).child(title));
        let shadow = BoxShadow {
            color: black().opacity(0.55),
            offset: point(px(0.), px(16.)),
            blur_radius: px(28.),
            spread_radius: px(0.),
            inset: false,
        };
        let window = div()
            .rounded(px(16.))
            .corner_smoothing(0.6)
            .overflow_hidden()
            .border_1()
            .border_color(white().opacity(0.18))
            .shadow(vec![shadow])
            .child(bar)
            .child(client_window(compositor, id));
        Some(window)
    };
    let mut shell = Shell::new((760, 480), move |compositor, cx| {
        let back = frame(compositor, "notes", cx).map(|window| {
            let window = window.layer_rotate(-0.09).opacity(0.85);
            div().absolute().left(px(50.)).top(px(70.)).child(window)
        });
        let front = frame(compositor, "editor", cx)
            .map(|window| div().absolute().left(px(280.)).top(px(54.)).child(window));
        let lens = div()
            .absolute()
            .left(px(330.))
            .top(px(150.))
            .w(px(190.))
            .h(px(190.))
            .rounded(px(40.))
            .border_1()
            .border_color(white().opacity(0.5))
            .paint_background_shader(
                waves(),
                ShaderInstance::at(0.)
                    .color(0, rgb(0x89b4fa))
                    .color(1, rgb(0xf5c2e7)),
            );
        let panel = div()
            .absolute()
            .left(px(190.))
            .bottom(px(18.))
            .w(px(380.))
            .h(px(54.))
            .rounded(px(18.))
            .backdrop_blur(px(18.))
            .bg(white().opacity(0.16))
            .border_1()
            .border_color(white().opacity(0.3))
            .flex()
            .items_center()
            .justify_center()
            .text_color(white())
            .text_size(px(14.))
            .child("KGX around, over and through Wayland windows");
        let sky = linear_gradient(
            160.,
            linear_color_stop(rgb(0x3b2f63), 0.),
            linear_color_stop(rgb(0x1f6f8b), 1.),
        );
        div()
            .size_full()
            .font_family("IBM Plex Sans")
            .bg(sky)
            .children(back)
            .children(front)
            .child(lens)
            .child(deferred(panel))
            .into_any_element()
    });
    let mut client = shell.connect();
    for (title, size) in [("notes", (300, 240)), ("editor", (420, 320))] {
        let window = client.window(title, &mut shell);
        window.surface.set_buffer_scale(2);
        let picture = editor(&client, (size.0 * 2, size.1 * 2));
        client.show(&window.surface, &picture.buffer);
        client.settle(&mut shell);
    }
    let picture = shell.picture();
    keep(&picture, "desktop.png");
    assert_eq!(picture.dimensions(), (1520, 960));
    // A gap between the lines of the editor, in the lens and outside of it.
    let (plain, seen) = (colour(&picture, 1200, 495), colour(&picture, 850, 495));
    assert_eq!(plain, [0x1e, 0x1e, 0x2e]);
    assert_ne!(seen, plain, "the shader tints the window");
}

/// The compositor in the loop of the app, as a program has it, with nobody who turns it by hand.
#[test]
fn an_app_answers_the_clients_by_itself() {
    let mut shell = Shell::new((60, 60), |_, _| div().into_any_element());
    shell.cx.allow_parking();
    let compositor = shell.compositor.clone();
    let task = shell
        .cx
        .update(|cx| Compositor::run(&compositor, cx))
        .expect("the thread starts");

    /// Only lets the app go on.
    struct Loop<'a>(&'a mut Shell);
    impl Turn for Loop<'_> {
        fn turn(&mut self) {
            std::thread::sleep(Duration::from_millis(2));
            self.0.cx.run_until_parked();
        }
    }
    let path = shell
        .cx
        .update(|cx| compositor.read(cx).socket().to_owned());
    let stream = UnixStream::connect(path).expect("the socket is there");
    let connection = Connection::from_socket(stream).expect("a connection");
    let mut client = Client::new(connection, &mut Loop(&mut shell));
    let window = client.window("window", &mut Loop(&mut shell));
    client.draw(&window.surface, (16, 16), RED);
    client.settle(&mut Loop(&mut shell));
    let windows = shell.with(|compositor| compositor.windows());
    assert_eq!(windows[0].size, Some((16, 16)));
    drop(task);
}
