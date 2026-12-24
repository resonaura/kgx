// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A whole desktop on a picture, and the compositor in the loop of an app.

use std::os::unix::net::UnixStream;
use std::time::Duration;

use kgx::{
    App, BoxShadow, Entity, InteractiveElement as _, IntoElement as _, ParentElement as _, Shader,
    ShaderInstance, ShaderSource, Styled as _, black, deferred, div, linear_color_stop,
    linear_gradient, point, px, rgb, white,
};
use kgx_compositor::{Compositor, client_window};
use wayland_client::Connection;
use wayland_client::protocol::wl_shm::Format;

use crate::RED;
use crate::shell::{Shell, colour, keep, named};
use crate::support::{self, Client, Turn};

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
