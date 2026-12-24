// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A shell that is made up for one test: an app of KGX with the compositor in it.

use std::os::unix::net::UnixStream;
use std::rc::Rc;
use std::sync::Arc;

use image::RgbaImage;
use kgx::{
    AnyElement, AnyWindowHandle, App, AppContext as _, Context, CursorStyle, Entity,
    HeadlessAppContext, IntoElement, KeyDownEvent, KeyUpEvent, Keystroke, Modifiers,
    ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    PlatformInput, Render, TouchEvent, TouchId, TouchPhase, Window, point, px, size,
};
use kgx_compositor::{Compositor, CompositorOptions, Gpu, WindowId};
use kgx_wgpu::{CosmicTextSystem, WgpuContext, WgpuHeadlessRenderer};
use tempfile::TempDir;
use wayland_client::Connection;

use crate::support::{self, Client, Turn};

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
    pub compositor: Entity<Compositor>,
    pub window: AnyWindowHandle,
    pub cx: HeadlessAppContext,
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
        let context = WgpuContext::new_offscreen().expect("a GPU");
        let text = Arc::new(CosmicTextSystem::new_without_system_fonts("IBM Plex Sans"));
        let mut cx = HeadlessAppContext::with_platform(text, Arc::new(()), move || {
            let renderer = WgpuHeadlessRenderer::new(&context).expect("a renderer");
            Some(Box::new(renderer))
        });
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
        });
        let options = CompositorOptions {
            size: (width * 2, height * 2),
            scale: 2.,
            socket: Some(folder.path().join("wayland")),
        };
        let mut compositor = None;
        let window = cx
            .open_window(size(px(width as f32), px(height as f32)), |window, cx| {
                // As a real shell does it: with the device of its window.
                let gpu = Gpu::of(window).expect("the window has a GPU");
                let made = Compositor::for_elements(options, &gpu);
                let made = cx.new(|_| made.expect("the compositor starts"));
                compositor = Some(made.clone());
                let draw = Rc::new(draw);
                cx.new(|_| Desk {
                    compositor: made,
                    draw,
                })
            })
            .expect("a window");
        let compositor = compositor.expect("made with the window");
        Self {
            compositor,
            window: window.into(),
            cx,
            _folder: folder,
        }
    }

    pub fn connect(&mut self) -> Client {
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

    /// How the pointer looks, by the wishes of the last frame.
    pub fn cursor(&mut self) -> CursorStyle {
        self.cx
            .update_window(self.window, |_, window, _| window.wanted_cursor_style())
            .expect("the window is open")
    }

    pub fn user(&mut self, input: PlatformInput) {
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

    pub fn press(&mut self, x: f32, y: f32) {
        self.user(PlatformInput::MouseDown(MouseDownEvent {
            position: point(px(x), px(y)),
            click_count: 1,
            ..Default::default()
        }));
    }

    pub fn release(&mut self, x: f32, y: f32) {
        self.user(PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position: point(px(x), px(y)),
            click_count: 1,
            ..Default::default()
        }));
    }

    pub fn touch(&mut self, id: u64, phase: TouchPhase, (x, y): (f32, f32)) {
        self.user(PlatformInput::Touch(TouchEvent {
            id: TouchId(id),
            phase,
            position: point(px(x), px(y)),
            force: None,
        }));
    }

    pub fn hold(&mut self, modifiers: Modifiers) {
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
pub fn named(compositor: &Entity<Compositor>, title: &str, cx: &App) -> Option<WindowId> {
    let windows = compositor.read(cx).windows();
    let window = windows
        .into_iter()
        .find(|window| window.title.as_deref() == Some(title));
    window.map(|window| window.id)
}

/// Shows a window of a client at twice the pixels, as a client on such a screen does.
pub fn show(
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

pub fn colour(picture: &RgbaImage, x: u32, y: u32) -> [u8; 3] {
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
