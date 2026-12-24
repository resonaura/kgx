// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! A small desktop in a window: it runs on any desktop with Wayland or X11, and shows the windows
//! of the programs that connect to it in frames of KGX.
//!
//! ```sh
//! cargo run -p kgx_compositor --example nested -- foot
//! ```
//!
//! Every argument is a program to start. Others can join later through the `WAYLAND_DISPLAY`, or for
//! X11 the `DISPLAY`, that the example prints. The lens can be dragged over the windows.

#[cfg(target_os = "linux")]
mod desktop {
    use std::collections::HashSet;
    use std::path::Path;
    use std::process::{Child, Command};
    use std::time::Duration;

    use anyhow::Context as _;
    use kgx::{
        App, Bounds, BoxShadow, Context, Div, Entity, MouseButton, MouseDownEvent, MouseMoveEvent,
        MouseUpEvent, Pixels, Point, Render, Shader, ShaderInstance, ShaderSource, Stateful, Task,
        Window, WindowBounds, WindowOptions, black, div, linear_color_stop, linear_gradient, point,
        prelude::*, px, rgb, size, white,
    };
    use kgx_compositor::{Compositor, CompositorOptions, Gpu, WindowId, WindowInfo, client_window};

    const BAR: f32 = 34.;
    const LENS: f32 = 170.;

    /// What the user drags, and where the pointer took hold of it.
    #[derive(Clone, Copy)]
    enum Dragged {
        Window(WindowId, Point<Pixels>),
        Lens(Point<Pixels>),
    }

    struct Desktop {
        compositor: Entity<Compositor>,
        /// The windows that have got a place.
        placed: HashSet<WindowId>,
        dragged: Option<Dragged>,
        lens: Point<Pixels>,
        waves: Shader,
        _clients: Task<()>,
    }

    pub fn run() {
        kgx_platform::application().run(|cx: &mut App| {
            let bounds = Bounds::centered(None, size(px(1100.), px(720.)), cx);
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                ..Default::default()
            };
            let opened = cx.open_window(options, |window, cx| {
                let desktop = Desktop::new(window, cx).unwrap_or_else(|error| {
                    eprintln!("the desktop does not start: {error:#}");
                    std::process::exit(1);
                });
                cx.new(|cx| {
                    cx.observe_window_bounds(window, |desktop: &mut Desktop, window, cx| {
                        let (size, scale) = screen(window);
                        desktop.compositor.update(cx, |compositor, cx| {
                            compositor.resize_screen(size, scale);
                            cx.notify();
                        });
                    })
                    .detach();
                    desktop
                })
            });
            if let Err(error) = opened {
                eprintln!("no window: {error:#}");
                std::process::exit(1);
            }
            cx.on_window_closed(|cx, _| cx.quit()).detach();
            cx.activate(true);
        });
    }

    /// The size of the window in its own pixels, and how many of them make one of the clients.
    fn screen(window: &Window) -> ((u32, u32), f64) {
        let scale = window.scale_factor();
        let size = window.viewport_size();
        let pixels = |length: Pixels| (f32::from(length) * scale).round().max(1.) as u32;
        ((pixels(size.width), pixels(size.height)), scale.into())
    }

    #[expect(clippy::disallowed_methods, reason = "once, when the desktop begins")]
    fn start(program: &str, socket: &Path, x11: Option<u32>) -> std::io::Result<Child> {
        let mut command = Command::new(program);
        command
            .env("WAYLAND_DISPLAY", socket)
            .env("GDK_BACKEND", "wayland,x11")
            .env("QT_QPA_PLATFORM", "wayland;xcb");
        // Without XWayland, nothing is to open beside the desktop.
        match x11 {
            Some(display) => command.env("DISPLAY", format!(":{display}")),
            None => command.env_remove("DISPLAY"),
        };
        command.spawn()
    }

    /// Starts the programs once XWayland is ready for them, or is not coming.
    fn start_programs(compositor: &Entity<Compositor>, cx: &mut App) {
        let compositor = compositor.clone();
        cx.spawn(async move |cx| {
            let mut x11 = None;
            for _ in 0..100 {
                x11 = cx.update(|cx| compositor.read(cx).x11_display());
                if x11.is_some() {
                    break;
                }
                let moment = Duration::from_millis(30);
                cx.background_executor().timer(moment).await;
            }
            if let Some(display) = x11 {
                println!("DISPLAY=:{display}");
            }
            let socket = cx.update(|cx| compositor.read(cx).socket().to_owned());
            for program in std::env::args().skip(1) {
                if let Err(error) = start(&program, &socket, x11) {
                    eprintln!("{program} does not start: {error}");
                }
            }
        })
        .detach();
    }

    impl Desktop {
        fn new(window: &Window, cx: &mut App) -> anyhow::Result<Self> {
            let gpu = Gpu::of(window).context("the window has no GPU")?;
            let (size, scale) = screen(window);
            let options = CompositorOptions {
                size,
                scale,
                socket: None,
            };
            let mut compositor = Compositor::for_elements(options, &gpu)?;
            println!("WAYLAND_DISPLAY={}", compositor.socket().display());
            if compositor.imports_dmabufs() {
                println!("programs may draw with the GPU");
            }
            if let Err(error) = compositor.start_xwayland() {
                eprintln!("no programs of X11: {error:#}");
            }
            let compositor = cx.new(|_| compositor);
            let clients = Compositor::run(&compositor, cx)?;
            start_programs(&compositor, cx);
            Ok(Self {
                compositor,
                placed: HashSet::new(),
                dragged: None,
                lens: point(px(760.), px(420.)),
                waves: waves()?,
                _clients: clients,
            })
        }

        /// A new window goes a bit below and beside the one before it.
        fn place_new_windows(&mut self, windows: &[WindowInfo], cx: &mut Context<Self>) {
            for window in windows.iter().filter(|window| window.size.is_some()) {
                if self.placed.insert(window.id) && window.position == (0, 0) {
                    let step = 36 * (self.placed.len() as i32 - 1) % 288;
                    let (id, compositor) = (window.id, self.compositor.clone());
                    cx.defer(move |cx| {
                        compositor.update(cx, |compositor, cx| {
                            compositor.place(id, (60 + step, 70 + step));
                            cx.notify();
                        });
                    });
                }
            }
            self.placed
                .retain(|id| windows.iter().any(|window| window.id == *id));
        }

        fn drag(&mut self, event: &MouseMoveEvent, _: &mut Window, cx: &mut Context<Self>) {
            match self.dragged {
                Some(Dragged::Window(id, held)) => {
                    let corner = event.position - held;
                    let corner = corner.map(|length| f32::from(length).round() as i32);
                    self.compositor.update(cx, |compositor, cx| {
                        compositor.place(id, (corner.x, corner.y.max(BAR as i32)));
                        cx.notify();
                    });
                }
                Some(Dragged::Lens(held)) => {
                    self.lens = event.position - held;
                    cx.notify();
                }
                None => {}
            }
        }

        fn drop(&mut self, _: &MouseUpEvent, _: &mut Window, _: &mut Context<Self>) {
            self.dragged = None;
        }

        fn window(&self, info: &WindowInfo, cx: &mut Context<Self>) -> Div {
            let id = info.id;
            let corner = point(px(info.position.0 as f32), px(info.position.1 as f32));
            let content = client_window(&self.compositor, id);
            let place = div().absolute().left(corner.x);
            if !info.wants_frame || info.fullscreen || info.maximized {
                return place.top(corner.y).child(content);
            }
            let shadow = BoxShadow {
                color: black().opacity(if info.focused { 0.55 } else { 0.3 }),
                offset: point(px(0.), px(14.)),
                blur_radius: px(26.),
                spread_radius: px(0.),
                inset: false,
            };
            let frame = div()
                .rounded(px(14.))
                .corner_smoothing(0.6)
                .overflow_hidden()
                .shadow(vec![shadow])
                .child(self.bar(info, corner, cx))
                .child(content);
            place.top(corner.y - px(BAR)).child(frame)
        }

        fn bar(
            &self,
            info: &WindowInfo,
            corner: Point<Pixels>,
            cx: &mut Context<Self>,
        ) -> Stateful<Div> {
            let id = info.id;
            let button = |name: &'static str, colour: u32, act: fn(&mut Compositor, WindowId)| {
                let compositor = self.compositor.clone();
                div()
                    .id(name)
                    .size(px(12.))
                    .rounded_full()
                    .bg(rgb(colour))
                    .hover(|style| style.opacity(0.7))
                    .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                    .on_click(move |_, _, cx| {
                        compositor.update(cx, |compositor, cx| {
                            act(compositor, id);
                            cx.notify();
                        });
                    })
            };
            let title = info.title.clone().or_else(|| info.app_id.clone());
            div()
                .id("bar")
                .occlude()
                .h(px(BAR))
                .px(px(12.))
                .flex()
                .items_center()
                .gap(px(8.))
                .bg(rgb(if info.focused { 0x313244 } else { 0x26263a }))
                .text_color(rgb(0xcdd6f4))
                .text_size(px(13.))
                .child(button("close", 0xf38ba8, |compositor, id| {
                    compositor.close(id);
                }))
                .child(button("minimize", 0xf9e2af, |compositor, id| {
                    compositor.minimize(id);
                }))
                .child(div().ml(px(6.)).child(title.unwrap_or_default()))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |desktop, event: &MouseDownEvent, _, cx| {
                        desktop.dragged = Some(Dragged::Window(id, event.position - corner));
                        desktop.compositor.update(cx, |compositor, cx| {
                            compositor.focus(id);
                            cx.notify();
                        });
                    }),
                )
        }

        /// The windows by name. A click brings one back.
        fn dock(&self, windows: &[WindowInfo]) -> Div {
            let entries = windows.iter().enumerate().map(|(index, info)| {
                let (id, compositor) = (info.id, self.compositor.clone());
                let name = info.title.clone().or_else(|| info.app_id.clone());
                div()
                    .id(("dock", index))
                    .px(px(12.))
                    .py(px(6.))
                    .rounded(px(10.))
                    .bg(white().opacity(if info.focused { 0.3 } else { 0.12 }))
                    .hover(|style| style.bg(white().opacity(0.4)))
                    .child(name.unwrap_or_else(|| "Window".into()))
                    .on_click(move |_, _, cx| {
                        compositor.update(cx, |compositor, cx| {
                            compositor.focus(id);
                            cx.notify();
                        });
                    })
            });
            let row = div()
                .occlude()
                .flex()
                .gap(px(8.))
                .p(px(8.))
                .rounded(px(18.))
                .backdrop_blur(px(18.))
                .bg(rgb(0x1e1e2e).opacity(0.6))
                .border_1()
                .border_color(white().opacity(0.28))
                .text_color(white())
                .text_size(px(13.));
            let row = if windows.is_empty() {
                row.child("No program is connected")
            } else {
                row.children(entries)
            };
            div()
                .absolute()
                .bottom(px(16.))
                .w_full()
                .flex()
                .justify_center()
                .child(row)
        }

        fn lens(&self, cx: &mut Context<Self>) -> Div {
            let corner = self.lens;
            let instance = ShaderInstance::at(0.)
                .color(0, rgb(0x89b4fa))
                .color(1, rgb(0xf5c2e7));
            div()
                .absolute()
                .left(corner.x)
                .top(corner.y)
                .size(px(LENS))
                .rounded(px(LENS / 2.))
                .border_1()
                .border_color(white().opacity(0.5))
                .occlude()
                .paint_background_shader(self.waves, instance)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |desktop, event: &MouseDownEvent, _, _| {
                        desktop.dragged = Some(Dragged::Lens(event.position - corner));
                    }),
                )
        }
    }

    impl Render for Desktop {
        fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
            let windows = self.compositor.read(cx).windows();
            self.place_new_windows(&windows, cx);
            let shown = windows
                .iter()
                .filter(|window| window.size.is_some() && !window.minimized);
            let shown: Vec<_> = shown.map(|window| self.window(window, cx)).collect();
            let sky = linear_gradient(
                160.,
                linear_color_stop(rgb(0x3b2f63), 0.),
                linear_color_stop(rgb(0x1f6f8b), 1.),
            );
            div()
                .size_full()
                .bg(sky)
                .on_mouse_move(cx.listener(Self::drag))
                .on_mouse_up(MouseButton::Left, cx.listener(Self::drop))
                .children(shown)
                .child(self.lens(cx))
                .child(self.dock(&windows))
        }
    }

    /// Glass with waves in it, over whatever is there.
    fn waves() -> anyhow::Result<Shader> {
        let source = "fn shade(input: ShaderInput) -> vec4<f32> {
            let wave = vec2<f32>(sin(input.uv.y * 30.0) * 0.012, 0.0);
            let red = sample_backdrop(input.uv + wave + vec2<f32>(0.004, 0.0)).r;
            let green = sample_backdrop(input.uv + wave).g;
            let blue = sample_backdrop(input.uv + wave - vec2<f32>(0.004, 0.0)).b;
            let tint = mix(input.colors[0].rgb, input.colors[1].rgb, input.uv.y);
            return vec4<f32>(mix(vec3<f32>(red, green, blue), tint, 0.2), 1.0);
        }";
        let shader = Shader::new(ShaderSource::new("waves", source).samples_backdrop(true));
        shader.map_err(|error| anyhow::anyhow!("the shader of the lens: {error:?}"))
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    desktop::run();
    #[cfg(not(target_os = "linux"))]
    eprintln!("Wayland clients need Linux.");
}
