//! macOS: AppKit runs one application per process on the main thread, so the first renderer to
//! open a window starts the KGX application and every later renderer opens its window in it.
//! Each renderer holds its own window in a [`WindowSlot`]; a window the user closes empties its
//! slot, so the owner can tell.

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::{Arc, Mutex, Weak};

use kgx::AppContext as _;

use crate::renderer::{
    terminal_requested, to_kgx_window_options, with_app_raw, EmbeddedPlatform, EventCallback,
    KazumiGXView, WindowOptions, EMBEDDED_PLATFORM, KGX_APP, TERMINAL_MODE,
};
use crate::retained_tree::RetainedTree;
use crate::text::SharedSelection;

/// The window a renderer draws into: empty before it opens and after it closes.
pub(crate) type WindowSlot = Arc<Mutex<Option<kgx::WindowHandle<KazumiGXView>>>>;

thread_local! {
    static KEEP_RUNNING: Cell<bool> = const { Cell::new(false) };
    static SHUT_DOWN: Cell<bool> = const { Cell::new(false) };
    /// Every renderer's slot, so a closed window empties the slot that held it.
    static SLOTS: RefCell<Vec<Weak<Mutex<Option<kgx::WindowHandle<KazumiGXView>>>>>> =
        const { RefCell::new(Vec::new()) };
    /// Renderers whose window opened and that have not been dropped; the frame wake hook is
    /// shared by all of them, so only the last one clears it.
    static OPEN_RENDERERS: RefCell<usize> = const { RefCell::new(0) };
}

/// What a renderer needs to open its window.
pub(crate) struct WindowRequest {
    pub options: WindowOptions,
    pub tree: Arc<Mutex<RetainedTree>>,
    pub callback: Option<EventCallback>,
    pub selection: SharedSelection,
    pub painted_frame: crate::automation::SharedPaintedFrame,
    /// The title when the options name none.
    pub default_title: &'static str,
    /// The napi host routes open-URL and open-file events (K9.2d1c) before AppKit starts.
    #[cfg_attr(not(feature = "napi-binding"), allow(dead_code))]
    pub install_launch: bool,
}

/// Opens the renderer's window, starting the KGX application when none runs yet.
pub(crate) fn open_window(slot: &WindowSlot, request: WindowRequest) -> Result<(), String> {
    if slot.lock().unwrap().is_some() {
        return Err("This renderer's window is already open".to_string());
    }
    let running = EMBEDDED_PLATFORM.with(|platform| platform.borrow().is_some());
    let handle = if running {
        open_in_running_app(request)?
    } else {
        start_app(request)?
    };
    *slot.lock().unwrap() = Some(handle);
    SHUT_DOWN.with(|state| state.set(false));
    SLOTS.with(|slots| slots.borrow_mut().push(Arc::downgrade(slot)));
    OPEN_RENDERERS.with(|count| *count.borrow_mut() += 1);
    Ok(())
}

fn window_builder(
    request: &WindowRequest,
) -> impl FnOnce(&mut kgx::App) -> Result<kgx::WindowHandle<KazumiGXView>, String> + 'static {
    let options = request.options.clone();
    let tree = request.tree.clone();
    let callback = request.callback.clone();
    let selection = request.selection.clone();
    let painted_frame = request.painted_frame.clone();
    let title = options
        .title
        .clone()
        .unwrap_or_else(|| request.default_title.to_string());
    move |cx: &mut kgx::App| {
        let width = options.width.unwrap_or(800.0);
        let height = options.height.unwrap_or(600.0);
        let bounds = kgx::Bounds::centered(
            None,
            kgx::size(kgx::px(width as f32), kgx::px(height as f32)),
            cx,
        );
        let handle = cx
            .open_window(to_kgx_window_options(&options, bounds), |_window, cx| {
                cx.new(|_| {
                    let mut view = KazumiGXView::new(tree, callback, title, selection);
                    view.painted_frame = Some(painted_frame);
                    view
                })
            })
            .map_err(|error| format!("Failed to open the KGX window: {error}"))?;
        // `focus: false` must also skip `cx.activate`: the window flag only decides key
        // status inside the app, activation is what steals focus.
        if options.focus.unwrap_or(true) {
            cx.activate(true);
        }
        Ok(handle)
    }
}

fn open_in_running_app(request: WindowRequest) -> Result<kgx::WindowHandle<KazumiGXView>, String> {
    if TERMINAL_MODE.load(std::sync::atomic::Ordering::Acquire)
        || terminal_requested(&request.options)
    {
        return Err(
            "A terminal holds one KGX window; open further windows in a desktop session"
                .to_string(),
        );
    }
    let build = window_builder(&request);
    with_app_raw(build)?
}

fn start_app(request: WindowRequest) -> Result<kgx::WindowHandle<KazumiGXView>, String> {
    let terminal = terminal_requested(&request.options);
    let platform = if terminal {
        EmbeddedPlatform::Terminal(Rc::new(
            kgx_terminal::TerminalPlatform::new_embedded().map_err(|error| format!("{error:#}"))?,
        ))
    } else {
        EmbeddedPlatform::Mac(Rc::new(kgx_macos::MacPlatform::new_embedded()))
    };
    let app_name = request
        .options
        .app_name
        .clone()
        .or_else(|| request.options.title.clone())
        .unwrap_or_else(|| request.default_title.to_string());
    let build = window_builder(&request);
    let opened = Rc::new(RefCell::new(None));
    let opened_in_app = opened.clone();
    // The foreign host must observe the final window closing before it exits. AppKit
    // terminate: would kill that host inside pump_events, before JavaScript can clean up.
    let app = kgx::Application::with_platform(platform.platform()).with_quit_mode(if terminal {
        kgx::QuitMode::LastWindowClosed
    } else {
        kgx::QuitMode::Explicit
    });
    #[cfg(feature = "napi-binding")]
    if request.install_launch {
        crate::launch::install(&app);
    }
    let app_handle = app.run_embedded(move |cx: &mut kgx::App| {
        crate::custom_elements::input::init(cx);
        crate::custom_elements::img::init(cx);
        // After the other bindings: `set_menus` reads key equivalents out of the keymap, so
        // every binding must exist before it runs. A terminal has no menu bar.
        if terminal {
            crate::custom_elements::input::init_terminal(cx);
        } else {
            crate::app_menu::init(&app_name, cx);
        }
        cx.on_window_closed(|_cx, window_id| forget_window(window_id))
            .detach();
        *opened_in_app.borrow_mut() = Some(build(cx));
    });
    let result = opened
        .borrow_mut()
        .take()
        .unwrap_or_else(|| Err("KGX did not open the application window".to_string()));
    match result {
        Ok(handle) => {
            EMBEDDED_PLATFORM.with(|stored| *stored.borrow_mut() = Some(platform));
            KGX_APP.with(|stored| *stored.borrow_mut() = Some(app_handle));
            TERMINAL_MODE.store(terminal, std::sync::atomic::Ordering::Release);
            Ok(handle)
        }
        Err(error) => {
            app_handle.update(|cx| cx.quit());
            if platform.pump_events() {
                EMBEDDED_PLATFORM.with(|stored| *stored.borrow_mut() = Some(platform));
            }
            Err(error)
        }
    }
}

/// Empties the slot of a window that closed, by the user or on request.
fn forget_window(window_id: kgx::WindowId) {
    SLOTS.with(|slots| {
        slots.borrow_mut().retain(|weak| {
            let Some(slot) = weak.upgrade() else {
                return false;
            };
            let mut slot = slot.lock().unwrap();
            if (*slot).is_some_and(|handle| handle.window_id() == window_id) {
                *slot = None;
            }
            slot.is_some()
        })
    });
}

fn window_of(slot: &WindowSlot) -> Result<kgx::WindowHandle<KazumiGXView>, String> {
    slot.lock()
        .unwrap()
        .ok_or_else(|| "The KGX window is not open".to_string())
}

/// Whether the renderer's window is open: false before `init` and after it closed.
pub(crate) fn is_window_open(slot: &WindowSlot) -> bool {
    slot.lock().unwrap().is_some()
}

/// Closes the renderer's window. False when it was not open.
pub(crate) fn close_window_raw(slot: &WindowSlot) -> Result<bool, String> {
    let Some(handle) = *slot.lock().unwrap() else {
        return Ok(false);
    };
    with_app_raw(|cx| {
        kgx::AnyWindowHandle::from(handle)
            .update(cx, |_view, window, _cx| window.remove_window())
            .map_err(|error| error.to_string())
    })??;
    *slot.lock().unwrap() = None;
    Ok(true)
}

/// Whether the app quits with its last window (the default) or keeps running for the host.
pub(crate) fn set_keep_running(keep: bool) -> Result<(), String> {
    with_app_raw(|cx| {
        if TERMINAL_MODE.load(std::sync::atomic::Ordering::Acquire) {
            cx.set_quit_mode(if keep {
                kgx::QuitMode::Explicit
            } else {
                kgx::QuitMode::LastWindowClosed
            });
        } else {
            KEEP_RUNNING.with(|state| state.set(keep));
        }
    })
}

/// Pump AppKit, then hand final-window shutdown back to the foreign host. This returns
/// normally so each owner can unmount its root and settle its close notification.
pub(crate) fn tick_app() -> Result<bool, String> {
    if SHUT_DOWN.with(Cell::get) {
        return Ok(false);
    }
    super::dispose::flush();
    let running = EMBEDDED_PLATFORM.with(|platform| {
        platform
            .borrow()
            .as_ref()
            .is_some_and(|platform| platform.pump_events())
    });
    super::dispose::flush();
    if !running || TERMINAL_MODE.load(std::sync::atomic::Ordering::Acquire) {
        return Ok(running);
    }
    with_app_raw(|cx| {
        if cx.windows().is_empty() && !KEEP_RUNNING.with(Cell::get) {
            cx.shutdown();
            SHUT_DOWN.with(|state| state.set(true));
            false
        } else {
            true
        }
    })
}

/// A renderer whose window opened is gone. True when it was the last one, which owns the
/// shared frame wake hook.
pub(crate) fn release_renderer(slot: &WindowSlot) -> bool {
    super::dispose::window(slot);
    OPEN_RENDERERS
        .try_with(|count| {
            let mut count = count.borrow_mut();
            *count = count.saturating_sub(1);
            *count == 0
        })
        .unwrap_or(true)
}

pub(crate) fn update_window_raw<R>(
    slot: &WindowSlot,
    update: impl FnOnce(&mut KazumiGXView, &mut kgx::Window, &mut kgx::Context<KazumiGXView>) -> R,
) -> Result<R, String> {
    let window = window_of(slot)?;
    with_app_raw(|cx| window.update(cx, update).map_err(|error| error.to_string()))?
}

/// Input handlers can update KazumiGXView, so this dispatches without leasing the root view.
pub(crate) fn update_window_without_view_raw<R>(
    slot: &WindowSlot,
    update: impl FnOnce(&mut kgx::Window, &mut kgx::App) -> R,
) -> Result<R, String> {
    let window = window_of(slot)?;
    with_app_raw(|cx| {
        kgx::AnyWindowHandle::from(window)
            .update(cx, move |_view, window, cx| update(window, cx))
            .map_err(|error| error.to_string())
    })?
}

pub(crate) fn invalidate_window_raw(slot: &WindowSlot) -> Result<(), String> {
    update_window_raw(slot, |_view, window, cx| {
        cx.notify();
        if window.drawn_frames() == 0 {
            window.refresh();
        }
    })
}

/// Draws one frame of the renderer's window now (see `render_window_now`).
pub(crate) fn render_now_raw(slot: &WindowSlot) -> Result<(), String> {
    let window = window_of(slot)?;
    with_app_raw(|cx| crate::renderer::render_window_now(window.into(), cx))?
        .map_err(|error| format!("{error:#}"))
}
