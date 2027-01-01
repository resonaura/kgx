// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The compositor of a renderer's window. Each renderer has a UI thread of its own on Linux, so
//! the thread owns it.

use std::cell::RefCell;
use std::time::Duration;

use anyhow::Context as _;
use kgx::{App, AppContext, Context, Entity, Keystroke, KeystrokeEvent, Subscription, Task, Window};
use kgx_compositor::{
    AppMenuKind, AppMenuTarget, Compositor, CompositorOptions, DecorationPolicy, Gpu, HoldPhase,
    ScreenPlace, WindowId, WindowInfo, WindowKind, Wish,
};
use serde::Serialize;

use super::clipboard::{ClipboardState, decode_base64};
use super::command::Command;
use super::drm_state::{
    CaptureState, OutputState, attach_bridge, backend_name, captures_snapshot, finish_lock_frame,
    handle_drm_command, notify_lock_state, outputs_snapshot, sync_frame_cache,
};
use crate::renderer::KazumiGXView;

/// Tells JavaScript the state.
pub(super) type Report = Box<dyn Fn(String)>;

struct Session {
    compositor: Entity<Compositor>,
    report: Report,
    /// What JavaScript heard last.
    told: String,
    /// The keys the shell keeps for itself, and how it calls them.
    shortcuts: Vec<(Keystroke, String)>,
    /// Waits for the person to let go of the modifiers of a shortcut.
    holding: Option<Task<()>>,
    _clients: Task<()>,
    _changes: [Subscription; 3],
}

thread_local! {
    static SESSION: RefCell<Option<Session>> = const { RefCell::new(None) };
}

/// The state as `@kgx/compositor` reads it.
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct State {
    #[serde(skip_serializing_if = "Option::is_none")]
    backend: Option<&'static str>,
    socket: Option<String>,
    /// The number of the X11 display.
    display: Option<u32>,
    error: Option<String>,
    locked: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    outputs: Vec<OutputState>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    captures: Vec<CaptureState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    clipboard: Option<ClipboardState>,
    windows: Vec<WindowState>,
}

/// A key of the shell, which JavaScript tells from a [`State`] by its name.
#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum KeyEvent<'a> {
    Shortcut(&'a str),
    /// The modifiers of the last shortcut are up, which ends a switcher.
    Released(bool),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppMenuState {
    kind: &'static str,
    service: String,
    path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    app_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    window_path: Option<String>,
}

impl From<AppMenuTarget> for AppMenuState {
    fn from(target: AppMenuTarget) -> Self {
        Self {
            kind: match target.kind {
                AppMenuKind::DbusMenu => "dbusmenu",
                AppMenuKind::GtkMenu => "gtk",
            },
            service: target.service,
            path: target.path,
            app_path: target.app_path,
            window_path: target.window_path,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowState {
    id: u64,
    kind: &'static str,
    title: Option<String>,
    app_id: Option<String>,
    x: i32,
    y: i32,
    /// Zero until the client has drawn.
    width: i32,
    height: i32,
    focused: bool,
    minimized: bool,
    maximized: bool,
    fullscreen: bool,
    wants_frame: bool,
    /// `[x, y, width, height]` of each part that lets through what is behind.
    backdrop: Vec<(i32, i32, i32, i32)>,
    #[serde(skip_serializing_if = "Option::is_none")]
    x11_window_id: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    app_menu: Option<AppMenuState>,
}

impl From<WindowInfo> for WindowState {
    fn from(window: WindowInfo) -> Self {
        let (width, height) = window.size.unwrap_or_default();
        Self {
            id: window.id.to_raw(),
            kind: match window.kind {
                WindowKind::Wayland => "wayland",
                WindowKind::X11 => "x11",
            },
            title: window.title,
            app_id: window.app_id,
            x: window.position.0,
            y: window.position.1,
            width,
            height,
            focused: window.focused,
            minimized: window.minimized,
            maximized: window.maximized,
            fullscreen: window.fullscreen,
            wants_frame: window.wants_frame,
            backdrop: window.backdrop,
            x11_window_id: window.x11_window_id,
            app_menu: window.app_menu.map(Into::into),
        }
    }
}

fn json(message: &impl Serialize) -> String {
    serde_json::to_string(message).unwrap_or_else(|error| {
        log::error!("the state of the compositor: {error}");
        r#"{"error":"The state cannot be written.","windows":[]}"#.into()
    })
}

fn state(compositor: &Compositor) -> State {
    State {
        backend: Some(backend_name()),
        socket: Some(compositor.socket().display().to_string()),
        display: compositor.x11_display(),
        error: None,
        locked: compositor.is_locked(),
        outputs: outputs_snapshot(),
        captures: captures_snapshot(),
        clipboard: compositor.clipboard_snapshot().map(Into::into),
        windows: compositor.windows().into_iter().map(Into::into).collect(),
    }
}

pub(super) fn start(report: Report, x11: bool, cx: &mut App) {
    let window = cx.windows().into_iter().next();
    let window = window.and_then(|window| window.downcast::<KazumiGXView>());
    let started = match window {
        _ if SESSION.with_borrow(Option::is_some) => Err(anyhow::anyhow!("it runs already")),
        None => Err(anyhow::anyhow!("there is no window for it")),
        Some(window) => window
            .update(cx, |_, window, cx| open(x11, window, cx))
            .and_then(|opened| opened),
    };
    match started {
        Ok((compositor, clients, changes)) => {
            let told = json(&state(compositor.read(cx)));
            report(told.clone());
            kgx::set_desktop_gestures(Some(gesture));
            SESSION.set(Some(Session {
                compositor: compositor.clone(),
                report,
                told,
                shortcuts: Vec::new(),
                holding: None,
                _clients: clients,
                _changes: changes,
            }));
            attach_bridge(&compositor, cx, tell);
        }
        Err(error) => report(json(&State {
            error: Some(format!("The compositor does not start: {error:#}")),
            ..State::default()
        })),
    }
}

type Opened = (Entity<Compositor>, Task<()>, [Subscription; 3]);

fn open(x11: bool, window: &mut Window, cx: &mut Context<KazumiGXView>) -> anyhow::Result<Opened> {
    let gpu = Gpu::of(window).context("the window does not draw with Vulkan")?;
    let (size, scale) = screen(window);
    let options = CompositorOptions {
        size,
        scale,
        socket: None,
    };
    let mut compositor = Compositor::for_elements(options, &gpu)?;
    if x11 {
        if let Err(error) = compositor.start_xwayland() {
            // Programs of Wayland do without it.
            log::error!("no programs of X11: {error:#}");
        }
    }
    let compositor = cx.new(|_| compositor);
    let clients = Compositor::run(&compositor, cx)?;
    let changes = cx.observe(&compositor, |_, compositor, cx| {
        let (meta_changed, wishes) = compositor.update(cx, |c, _| {
            sync_frame_cache(c);
            finish_lock_frame(c);
            (c.take_meta_changed(), c.take_wishes())
        });
        hand_on(wishes);
        if meta_changed {
            tell(compositor.read(cx));
        }
        cx.notify();
    });
    let resized = compositor.clone();
    let bounds = cx.observe_window_bounds(window, move |_, window, cx| {
        let (size, scale) = screen(window);
        resized.update(cx, |compositor, cx| {
            compositor.resize_screen(size, scale);
            cx.notify();
        });
    });
    let keys = cx.intercept_keystrokes(intercept);
    Ok((compositor, clients, [changes, bounds, keys]))
}

/// The size of the window in its own pixels, and how many of them make one of the clients.
fn screen(window: &Window) -> ((u32, u32), f64) {
    let scale = window.scale_factor();
    let size = window.viewport_size();
    let pixels = |length: kgx::Pixels| (f32::from(length) * scale).round().max(1.0) as u32;
    ((pixels(size.width), pixels(size.height)), scale.into())
}

fn phase(phase: HoldPhase) -> &'static str {
    match phase {
        HoldPhase::Start => "start",
        HoldPhase::Move => "move",
        HoldPhase::End => "end",
        HoldPhase::Cancel => "cancel",
    }
}

/// What clients ask of the shell: to drag their windows and to fill the screen.
fn hand_on(wishes: Vec<Wish>) {
    use serde_json::json;
    for wish in wishes {
        let message = match wish {
            Wish::Maximize(window, on) => json!({"maximize": on, "window": window.to_raw()}),
            Wish::ClipboardPull(req) => json!({
                "clipboardPull": req.request_id,
                "offerId": req.offer_id,
                "peerId": req.peer_id,
                "mime": req.mime,
            }),
            Wish::Files(files) => json!({
                "files": phase(files.phase),
                "paths": files.paths,
                "to": files.at,
            }),
            Wish::Hold(hold) => json!({
                "hold": phase(hold.phase),
                "window": hold.window.to_raw(),
                "edges": hold.edges,
                "from": hold.from,
                "to": hold.to,
                "alt": hold.alt,
                "meta": hold.platform,
            }),
        };
        SESSION.with_borrow(|session| {
            if let Some(session) = session {
                (session.report)(message.to_string());
            }
        });
    }
}

/// A client that only draws changes nothing here, so JavaScript sleeps through its frames.
fn tell(compositor: &Compositor) {
    let now = json(&state(compositor));
    SESSION.with_borrow_mut(|session| {
        if let Some(session) = session.as_mut().filter(|session| session.told != now) {
            (session.report)(now.clone());
            session.told = now;
        }
    });
}

fn shortcut_repeats(key: &str) -> bool {
    matches!(
        key,
        "audiovolumeup"
            | "audiovolumedown"
            | "xf86audioraisevolume"
            | "xf86audiolowervolume"
            | "brightnessup"
            | "brightnessdown"
            | "xf86monbrightnessup"
            | "xf86monbrightnessdown"
            | "xf86kbdbrightnessup"
            | "xf86kbdbrightnessdown"
            | "tab"
            | "iso_left_tab"
            | "`"
            | "["
            | "]"
            | "left"
            | "right"
            | "up"
            | "down"
    )
}

/// Comes before the element that has the keyboard, which may be a client.
fn intercept(event: &KeystrokeEvent, window: &mut Window, cx: &mut App) {
    let pressed = &event.keystroke;
    let mine = SESSION.with_borrow(|session| {
        let session = session.as_ref()?;
        let (_, name) = session.shortcuts.iter().find(|(shortcut, _)| {
            let key = if pressed.key.eq_ignore_ascii_case("iso_left_tab") {
                "tab"
            } else {
                pressed.key.as_str()
            };
            shortcut.key.eq_ignore_ascii_case(key) && shortcut.modifiers == pressed.modifiers
        })?;
        if !event.is_held || shortcut_repeats(&pressed.key.to_ascii_lowercase()) {
            (session.report)(json(&KeyEvent::Shortcut(name)));
        }
        Some(())
    });
    if mine.is_none() {
        return;
    }
    cx.stop_propagation();
    if event.is_held || !pressed.modifiers.modified() {
        return;
    }
    let chord = pressed.modifiers;
    let holding = window.spawn(cx, async move |cx| {
        loop {
            cx.background_executor()
                .timer(Duration::from_millis(30))
                .await;
            // Shift only turns the way of a switcher around.
            let held = cx.update(|window, _| {
                let held = window.modifiers();
                (chord.platform && held.platform)
                    || (chord.alt && held.alt)
                    || (chord.control && held.control)
            });
            if !matches!(held, Ok(true)) {
                break;
            }
        }
        SESSION.with_borrow(|session| {
            if let Some(session) = session {
                (session.report)(json(&KeyEvent::Released(true)));
            }
        });
    });
    SESSION.with_borrow_mut(|session| {
        if let Some(session) = session {
            session.holding = Some(holding);
        }
    });
}

fn keep(keys: Vec<String>) {
    let shortcuts = keys.into_iter().filter_map(|name| {
        Keystroke::parse(&name)
            .inspect_err(|error| log::error!("the shortcut {name}: {error}"))
            .ok()
            .map(|key| (key, name))
    });
    let shortcuts = shortcuts.collect();
    SESSION.with_borrow_mut(|session| {
        if let Some(session) = session {
            session.shortcuts = shortcuts;
        }
    });
}

fn gesture(event: kgx::DesktopGesture) {
    use kgx::DesktopGesture::*;
    use serde_json::json;
    let message = match event {
        Begin => json!({"gesture": "begin"}),
        Swipe(x, y) => json!({"gesture": "swipe", "x": x, "y": y}),
        Pinch(scale) => json!({"gesture": "pinch", "scale": scale}),
        End(cancelled) => json!({"gesture": if cancelled { "cancel" } else { "end" }}),
    };
    SESSION.with_borrow(|session| {
        if let Some(session) = session {
            (session.report)(message.to_string());
        }
    });
}

pub(super) fn stop(_: &mut App) {
    kgx::set_desktop_gestures(None);
    // Dropped outside of the borrow: the compositor may still have something to tell.
    drop(SESSION.take());
}

pub(super) fn compositor() -> Option<Entity<Compositor>> {
    SESSION.with_borrow(|session| Some(session.as_ref()?.compositor.clone()))
}

pub(super) fn act(command: Command, cx: &mut App) {
    let Some(compositor) = compositor() else {
        return;
    };
    if handle_drm_command(&command, &compositor, cx) {
        return;
    }
    let command = match command {
        Command::Shortcuts { keys } => return keep(keys),
        command => command,
    };
    let id = WindowId::from_raw;
    compositor.update(cx, |compositor, cx| {
        match command {
            Command::Place { window, x, y } => compositor.place(id(window), (x, y)),
            Command::Resize {
                window,
                width,
                height,
            } => compositor.resize(id(window), (width, height)),
            Command::Focus { window } => compositor.focus(id(window)),
            Command::Blur { window } => {
                compositor.blur(id(window));
                true
            }
            Command::Maximize { window, on } => compositor.maximize(id(window), on),
            Command::Minimize { window } => compositor.minimize(id(window)),
            Command::Close { window } => compositor.close(id(window)),
            Command::Screens { screens } => {
                let places = screens.into_iter().map(|screen| ScreenPlace {
                    name: screen.name,
                    position: (screen.x, screen.y),
                    size: (screen.width, screen.height),
                });
                compositor.place_screens(&places.collect::<Vec<_>>());
                true
            }
            Command::Decorations { policy } => {
                let parsed = match policy.as_str() {
                    "force-server" => DecorationPolicy::ForceServer,
                    "follow-client" => DecorationPolicy::FollowClient,
                    _ => DecorationPolicy::PreferServer,
                };
                compositor.set_decoration_policy(parsed);
                true
            }
            Command::Lock { locked, force } => {
                if locked {
                    compositor.lock_session();
                } else if force.unwrap_or(false) {
                    compositor.force_unlock_session();
                } else {
                    compositor.unlock_session();
                }
                notify_lock_state(compositor.is_locked());
                true
            }
            Command::SetClipboard {
                text,
                files,
                image_png_base64,
            } => {
                let image_png = image_png_base64.as_deref().and_then(decode_base64);
                compositor.set_clipboard_payloads(text, files.unwrap_or_default(), image_png);
                true
            }
            Command::OfferRemoteClipboard {
                offer_id,
                peer_id,
                mime_types,
            } => {
                compositor.offer_remote_clipboard(offer_id, peer_id, mime_types);
                true
            }
            Command::ResolveRemoteClipboard {
                request_id,
                bytes_base64,
            } => {
                let bytes = bytes_base64.as_deref().and_then(decode_base64);
                compositor.resolve_remote_clipboard(request_id, bytes);
                true
            }
            Command::Holds { on } => {
                compositor.leave_holds_to_shell(on);
                true
            }
            Command::Shortcuts { .. }
            | Command::ConfigureOutput { .. }
            | Command::CreateVirtualOutput { .. }
            | Command::RemoveVirtualOutput { .. }
            | Command::ConfigureInput { .. }
            | Command::StartCapture { .. }
            | Command::StopCapture { .. } => false,
        };
        tell(compositor);
        cx.notify();
    });
}
