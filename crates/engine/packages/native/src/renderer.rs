//! KazumiGX retained renderer for napi desktop hosts and KGX's browser platform.
//!
//! Mutation-based API: React's reconciler sends individual mutations
//! (createElement, appendChild, setStyle, etc.) instead of a full JSON tree.
//! Rust maintains a RetainedTree and rebuilds KGX elements from it each frame.
//!
//! Desktop lifecycle:
//!   const renderer = new KazumiGXRenderer(eventCallback)
//!   renderer.init({ title: 'My App', width: 800, height: 600 })
//!   renderer.applyBatch(json)             // one atomic React commit
//!   startFrameLoop(renderer)             // macOS wakes on vsync; Win/Linux polls UI thread
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
use futures::channel::oneshot;
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
use futures::{channel::mpsc, StreamExt as _};
#[cfg(any(
    all(feature = "napi-binding", not(target_os = "macos")),
    all(target_arch = "wasm32", target_os = "unknown")
))]
use kgx::AppContext as _;
#[cfg(feature = "napi-binding")]
use napi::bindgen_prelude::*;
#[cfg(feature = "napi-binding")]
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
#[cfg(feature = "napi-binding")]
use napi::JsDeferred;
#[cfg(feature = "napi-binding")]
use napi_derive::napi;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
#[cfg(all(
    feature = "napi-binding",
    any(target_os = "windows", target_os = "linux", target_os = "freebsd")
))]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
use std::sync::mpsc::{RecvTimeoutError, SyncSender};
#[cfg(all(
    feature = "napi-binding",
    any(target_os = "windows", target_os = "linux", target_os = "freebsd")
))]
use std::sync::mpsc::sync_channel;
use std::sync::{Arc, Mutex};
use std::time::Duration;
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
use wasm_bindgen::JsCast as _;

use crate::accessibility::{apply_a11y_click, apply_accessibility};
use crate::custom_elements::{CustomElementRegistry, CustomRenderContext};
use crate::element_tree::EventPayload;
use crate::retained_tree::{RetainedTree, StyleTable};
use crate::style::StyleDesc;
use crate::text::{selectable_text, selection_frame_reset, SharedSelection};
use crate::theme::Theme;

#[cfg(all(
    feature = "napi-binding",
    feature = "screenshots",
    any(target_os = "macos", target_os = "windows")
))]
mod capture;
mod fonts;
pub(crate) mod local;
mod menu;
mod scroll;

/// Parse a CSS font-weight value (string or number) into a KGX FontWeight.
/// Accepts named keywords ("bold", "semibold"), numeric strings ("700"),
/// and raw numbers (700). Falls back to 400 (normal) for unrecognized values.
pub(crate) fn parse_font_weight(value: &crate::style::FontWeightValue) -> kgx::FontWeight {
    match value {
        crate::style::FontWeightValue::Num(n) => kgx::FontWeight((*n as f32).clamp(1.0, 1000.0)),
        crate::style::FontWeightValue::Str(s) => {
            let lower = s.trim().to_ascii_lowercase();
            match lower.as_str() {
                "100" | "thin" => kgx::FontWeight(100.0),
                "200" | "extralight" | "extra-light" => kgx::FontWeight(200.0),
                "300" | "light" => kgx::FontWeight(300.0),
                "400" | "normal" => kgx::FontWeight(400.0),
                "500" | "medium" => kgx::FontWeight(500.0),
                "600" | "semibold" | "semi-bold" => kgx::FontWeight(600.0),
                "700" | "bold" => kgx::FontWeight(700.0),
                "800" | "extrabold" | "extra-bold" => kgx::FontWeight(800.0),
                "900" | "black" => kgx::FontWeight(900.0),
                _ => lower
                    .parse::<f32>()
                    .map(|n| kgx::FontWeight(n.clamp(1.0, 1000.0)))
                    .unwrap_or(kgx::FontWeight(400.0)),
            }
        }
    }
}

/// Abstracted event callback shared by desktop, browser, and test renderers.
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
pub type EventCallback = Arc<dyn Fn(EventPayload) + Send + Sync>;
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
pub type EventCallback = Rc<dyn Fn(EventPayload)>;

pub(crate) fn raw_dimension_u32(value: f64, label: &str) -> std::result::Result<u32, String> {
    if !value.is_finite() || value <= 0.0 || value.fract() != 0.0 || value > u32::MAX as f64 {
        return Err(format!(
            "Image {label} must be a positive integer, got {value}"
        ));
    }
    Ok(value as u32)
}

#[cfg(feature = "napi-binding")]
pub(crate) fn dimension_u32(value: f64, label: &str) -> Result<u32> {
    raw_dimension_u32(value, label).map_err(Error::from_reason)
}

pub(crate) fn raw_element_id(id: f64) -> std::result::Result<u64, String> {
    if !id.is_finite() || id < 0.0 || id.fract() != 0.0 || id > 9_007_199_254_740_991.0 {
        return Err(format!("Invalid element id: {id}"));
    }
    Ok(id as u64)
}

#[cfg(feature = "napi-binding")]
pub(crate) fn to_element_id(id: f64) -> Result<u64> {
    raw_element_id(id).map_err(Error::from_reason)
}

/// The platform KGX runs on when the Node thread pumps it. A terminal window
/// needs no AppKit, but it uses the same embedded shape: `tick()` pumps it and
/// the wake hook tells JS when to tick.
#[cfg(target_os = "macos")]
pub(crate) enum EmbeddedPlatform {
    Mac(Rc<kgx_macos::MacPlatform>),
    Terminal(Rc<kgx_terminal::TerminalPlatform>),
}

#[cfg(target_os = "macos")]
impl EmbeddedPlatform {
    pub(crate) fn platform(&self) -> Rc<dyn kgx::Platform> {
        match self {
            Self::Mac(platform) => platform.clone(),
            Self::Terminal(platform) => platform.clone(),
        }
    }

    pub(crate) fn pump_events(&self) -> bool {
        match self {
            Self::Mac(platform) => platform.pump_events(),
            Self::Terminal(platform) => platform.pump_events(),
        }
    }

    pub(crate) fn set_wake_hook(&self, hook: Option<Arc<dyn Fn() + Send + Sync>>) {
        match self {
            Self::Mac(_) => kgx_macos::set_frame_wake_hook(hook),
            Self::Terminal(platform) => platform.set_wake_hook(hook),
        }
    }
}

/// `WindowOptions.terminal`, else `KAZUMIGX_TERMINAL=1`.
#[cfg(any(
    target_os = "macos",
    target_os = "windows",
    target_os = "linux",
    target_os = "freebsd"
))]
pub(crate) fn terminal_requested(options: &WindowOptions) -> bool {
    options
        .terminal
        .unwrap_or_else(|| std::env::var("KAZUMIGX_TERMINAL").is_ok_and(|value| value == "1"))
}

/// Whether this Linux session should start directly on bare-metal DRM/KMS (`kgx_compositor`).
/// Explicit `WindowOptions.drm` or `KGX_SESSION=drm` forces DRM; otherwise DRM auto-selects when
/// `drm-backend` is enabled and neither `WAYLAND_DISPLAY` nor `DISPLAY` is present.
#[cfg(target_os = "linux")]
pub(crate) fn drm_requested(options: &WindowOptions, terminal: bool) -> bool {
    if terminal {
        return false;
    }
    if let Some(explicit) = options.drm {
        return explicit;
    }
    if let Ok(session) = std::env::var("KGX_SESSION") {
        let lower = session.trim().to_ascii_lowercase();
        if lower == "drm" {
            return true;
        }
        if matches!(lower.as_str(), "nested" | "wayland" | "x11" | "headless") {
            return false;
        }
    }
    if !cfg!(feature = "drm-backend") {
        return false;
    }
    if std::env::var("KGX_HEADLESS").is_ok_and(|v| v == "1") {
        return false;
    }
    let has_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty());
    let has_x11 = std::env::var_os("DISPLAY").is_some_and(|v| !v.is_empty());
    !has_wayland && !has_x11
}

thread_local! {
    #[cfg(target_os = "macos")]
    pub(crate) static EMBEDDED_PLATFORM: RefCell<Option<EmbeddedPlatform>> = const { RefCell::new(None) };
    #[cfg(target_os = "macos")]
    pub(crate) static KGX_APP: RefCell<Option<kgx::ApplicationHandle>> = const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static WEB_APP: RefCell<Option<kgx::ApplicationHandle>> = const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static WEB_WINDOW: RefCell<Option<kgx::WindowHandle<KazumiGXView>>> = const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static PENDING_DEBUG_OVERLAY: RefCell<Option<kgx::DebugFrameOverlayMode>> =
        const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static PENDING_WINDOW_KEY_EVENTS: RefCell<Option<(bool, bool, u64)>> =
        const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static PENDING_WINDOW_SELECTION_CHANGE: RefCell<Option<(bool, u64)>> =
        const { RefCell::new(None) };
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    static PENDING_FOCUS_ELEMENT: RefCell<Option<u64>> = const { RefCell::new(None) };
}

const SELECTION_SCROLL_TICK_MS: u64 = 24;
const SELECTION_SCROLL_EDGE_PX: f32 = 36.0;
const SELECTION_SCROLL_MAX_STEP_PX: f32 = 24.0;

/// Signed list scroll step for a pointer near a viewport edge.
fn selection_scroll_step(
    bounds: kgx::Bounds<kgx::Pixels>,
    position: kgx::Point<kgx::Pixels>,
) -> f32 {
    let height = f32::from(bounds.size.height);
    if height <= 0.0 {
        return 0.0;
    }
    let edge = SELECTION_SCROLL_EDGE_PX.min(height / 6.0);
    if edge <= 0.0 {
        return 0.0;
    }
    let y = f32::from(position.y);
    let top = f32::from(bounds.top());
    let bottom = f32::from(bounds.bottom());
    let scaled = |penetration: f32| {
        let progress = (penetration / edge).clamp(0.0, 1.0);
        SELECTION_SCROLL_MAX_STEP_PX * progress * progress
    };
    if y < top + edge {
        -scaled(top + edge - y)
    } else if y > bottom - edge {
        scaled(y - (bottom - edge))
    } else {
        0.0
    }
}

pub(crate) fn parse_debug_frame_overlay_mode_str(
    mode: &str,
) -> std::result::Result<kgx::DebugFrameOverlayMode, String> {
    match mode {
        "hidden" => Ok(kgx::DebugFrameOverlayMode::Hidden),
        "minimal" => Ok(kgx::DebugFrameOverlayMode::Minimal),
        "full" => Ok(kgx::DebugFrameOverlayMode::Full),
        other => Err(format!(
            "Unknown debug frame overlay mode {other:?}. Use hidden, minimal, or full."
        )),
    }
}

#[cfg(test)]
mod selection_scroll_tests {
    use super::*;

    #[test]
    fn selection_scroll_ramps_at_viewport_edges() {
        let bounds = kgx::Bounds::new(
            kgx::point(kgx::px(10.0), kgx::px(20.0)),
            kgx::size(kgx::px(300.0), kgx::px(200.0)),
        );
        assert_eq!(
            selection_scroll_step(bounds, kgx::point(kgx::px(20.0), kgx::px(120.0))),
            0.0
        );
        assert!(selection_scroll_step(bounds, kgx::point(kgx::px(20.0), kgx::px(20.0))) < 0.0);
        assert!(selection_scroll_step(bounds, kgx::point(kgx::px(20.0), kgx::px(220.0))) > 0.0);
        assert!(
            selection_scroll_step(bounds, kgx::point(kgx::px(20.0), kgx::px(220.0)))
                > selection_scroll_step(bounds, kgx::point(kgx::px(20.0), kgx::px(200.0)))
        );
    }
}

/// The level of effects with this name. `"auto"` leaves it to the window.
#[cfg(feature = "napi-binding")]
pub(crate) fn parse_render_quality(quality: &str) -> Result<Option<kgx::RenderQuality>> {
    match (quality, kgx::RenderQuality::named(quality)) {
        ("auto", _) => Ok(None),
        (_, Some(level)) => Ok(Some(level)),
        _ => Err(Error::from_reason(format!(
            "Render quality must be auto, full, balanced, light, or basic, not {quality}"
        ))),
    }
}

#[cfg(feature = "napi-binding")]
pub(crate) fn parse_debug_frame_overlay_mode(mode: &str) -> Result<kgx::DebugFrameOverlayMode> {
    parse_debug_frame_overlay_mode_str(mode).map_err(Error::from_reason)
}

pub(crate) fn debug_frame_overlay_mode_name(mode: kgx::DebugFrameOverlayMode) -> &'static str {
    match mode {
        kgx::DebugFrameOverlayMode::Hidden => "hidden",
        kgx::DebugFrameOverlayMode::Minimal => "minimal",
        kgx::DebugFrameOverlayMode::Full => "full",
    }
}

#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) fn debug_frame_overlay_stats_js(
    stats: kgx::DebugFrameOverlayStats,
) -> DebugFrameOverlayStats {
    DebugFrameOverlayStats {
        current_ms: stats.current_ms.map(|ms| ms as f64),
        p90_ms: stats.p90_ms.map(|ms| ms as f64),
        p99_ms: stats.p99_ms.map(|ms| ms as f64),
        max_ms: stats.max_ms.map(|ms| ms as f64),
        frames: stats.frames as f64,
        samples: stats.samples as f64,
    }
}

/// Draw one frame now and present it, so paint-recorded state (bounds, the
/// published frame) is current when this returns. The platform frame loop
/// would draw it a tick later; a forced read cannot wait for that.
#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) fn render_window_now<C: kgx::AppContext>(
    window: kgx::AnyWindowHandle,
    cx: &mut C,
) -> anyhow::Result<()> {
    window.update(cx, |_root, window, cx| {
        window.refresh();
        window.draw(cx).clear(cx);
        window.present_cached_frame();
    })
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) fn recv_ui_response_raw<T>(
    receiver: std::sync::mpsc::Receiver<T>,
    operation: &str,
) -> std::result::Result<T, String> {
    let secs = if cfg!(any(feature = "windows-legacy", feature = "windows-legacy-win95")) {
        30
    } else {
        10
    };
    match receiver.recv_timeout(Duration::from_secs(secs)) {
        Ok(response) => Ok(response),
        Err(RecvTimeoutError::Timeout) => Err(format!(
            "Timed out after {secs} seconds waiting for {operation}"
        )),
        Err(RecvTimeoutError::Disconnected) => Err(format!(
            "The KGX UI thread stopped during {operation}"
        )),
    }
}

#[cfg(all(
    feature = "napi-binding",
    any(target_os = "windows", target_os = "linux", target_os = "freebsd")
))]
fn recv_ui_response<T>(receiver: std::sync::mpsc::Receiver<T>, operation: &str) -> Result<T> {
    recv_ui_response_raw(receiver, operation).map_err(Error::from_reason)
}

#[cfg(target_os = "macos")]
pub(crate) fn with_app_raw<R>(update: impl FnOnce(&mut kgx::App) -> R) -> std::result::Result<R, String> {
    KGX_APP.with(|app| {
        let app = app.borrow();
        let app = app
            .as_ref()
            .ok_or_else(|| "KGX application is not initialized".to_string())?;
        Ok(app.update(update))
    })
}

#[cfg(all(feature = "napi-binding", target_os = "macos"))]
fn with_app<R>(update: impl FnOnce(&mut kgx::App) -> R) -> Result<R> {
    with_app_raw(update).map_err(Error::from_reason)
}


#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) enum MouseInput {
    Click {
        x: f64,
        y: f64,
        button: u32,
        modifiers: kgx::Modifiers,
    },
    Down {
        x: f64,
        y: f64,
        button: u32,
        modifiers: kgx::Modifiers,
    },
    Up {
        x: f64,
        y: f64,
        button: u32,
        modifiers: kgx::Modifiers,
    },
    Move {
        x: f64,
        y: f64,
        pressed_button: Option<u32>,
        modifiers: kgx::Modifiers,
    },
    Wheel {
        x: f64,
        y: f64,
        delta_x: f64,
        delta_y: f64,
        modifiers: kgx::Modifiers,
        touch_phase: kgx::TouchPhase,
    },
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) enum KeyInput {
    Keystrokes(String),
    Down { keystroke: String, is_held: bool },
    Up(String),
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) enum ClockControl {
    Pause,
    Set(f64),
    FastForward(f64),
    Resume,
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) enum UiCommand {
    Invalidate,
    ActivateWindow,
    MinimizeWindow,
    ZoomWindow,
    ToggleFullscreen,
    StartWindowMove,
    StartFileDrag(kgx::FileDragPaths),
    StartWindowResize(kgx::ResizeEdge),
    RequestDecorations(kgx::WindowDecorations),
    SetBlurRegions(Vec<kgx::Bounds<kgx::Pixels>>),
    ResizeWindow {
        width: f32,
        height: f32,
    },
    SetWindowTitle(String),
    UpdateApp(Box<dyn FnOnce(&mut kgx::App) + Send>),
    PromptForPaths {
        options: kgx::PathPromptOptions,
        callback: PathPromptCallback,
    },
    SetDebugFrameOverlay(kgx::DebugFrameOverlayMode),
    SetRenderQuality(Option<kgx::RenderQuality>),
    CycleDebugFrameOverlay {
        response: SyncSender<String>,
    },
    GetDebugFrameOverlay {
        response: SyncSender<String>,
    },
    GetDebugFrameOverlayStats {
        response: SyncSender<DebugFrameOverlayStats>,
    },
    ResetDebugFrameOverlayStats,
    ScrollTo {
        id: u64,
        x: f32,
        y: f32,
    },
    ScrollToItem {
        id: u64,
        index: usize,
        offset: f32,
    },
    ScrollIntoView {
        id: u64,
    },
    SetImagePixels {
        id: u64,
        width: u32,
        height: u32,
        bytes: Vec<u8>,
        format: crate::custom_elements::img::PixelFormat,
        response: SyncSender<std::result::Result<(), String>>,
    },
    SetImage {
        id: u64,
        bytes: Vec<u8>,
        response: SyncSender<std::result::Result<(), String>>,
    },
    RegisterFont {
        bytes: Vec<u8>,
        response: SyncSender<std::result::Result<(), String>>,
    },
    ListFonts {
        response: SyncSender<Vec<String>>,
    },
    GetLayoutBounds {
        id: u64,
        response: SyncSender<Option<crate::automation::ElementBounds>>,
    },
    GetScrollOffset {
        id: u64,
        response: SyncSender<Option<[f64; 2]>>,
    },
    GetScrollState {
        scroll_id: String,
        response: SyncSender<Option<crate::scroll_state::NativeScrollState>>,
    },
    ScrollToId {
        scroll_id: String,
        x: f64,
        y: f64,
        response: SyncSender<bool>,
    },
    GetPerfMetrics {
        response: SyncSender<crate::perf::PerfMetrics>,
    },
    ResetPerfMetrics {
        response: SyncSender<()>,
    },
    SetMotionValue {
        id: String,
        value: f64,
        response: SyncSender<()>,
    },
    AnimateMotionValue {
        id: String,
        spec_json: String,
        response: SyncSender<std::result::Result<(), String>>,
    },
    ConfigureMotionValue {
        id: String,
        config_json: String,
        response: SyncSender<std::result::Result<(), String>>,
    },
    GetListScrollTop {
        id: u64,
        response: SyncSender<Option<[f64; 3]>>,
    },
    IsWindowActive { response: SyncSender<bool> },
    IsWindowFullscreen { response: SyncSender<bool> },
    IsWindowMaximized { response: SyncSender<bool> },
    GetWindowSize {
        response: SyncSender<WindowSize>,
    },
    RenderNow {
        response: SyncSender<()>,
    },
    FocusElement(u64),
    FocusNext,
    FocusPrevious,
    GetFocusedElementId {
        response: SyncSender<Option<u64>>,
    },
    FocusNextWithin(u64),
    FocusPreviousWithin(u64),
    SetWindowKeyEvents {
        key_down: bool,
        key_up: bool,
        event_id: u64,
    },
    SetWindowSelectionChange {
        enabled: bool,
        event_id: u64,
    },
    ControlClock {
        control: ClockControl,
        response: SyncSender<f64>,
    },
    DispatchMouse {
        input: MouseInput,
        response: SyncSender<std::result::Result<(), String>>,
    },
    DispatchKey {
        input: KeyInput,
        response: SyncSender<std::result::Result<(), String>>,
    },
    #[cfg(all(target_os = "windows", feature = "screenshots"))]
    CaptureScreenshot {
        path: String,
        response: SyncSender<std::result::Result<(), String>>,
    },
    Blur,
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
fn refresh_ui_window(
    window: kgx::WindowHandle<KazumiGXView>,
    cx: &mut kgx::AsyncApp,
) -> anyhow::Result<()> {
    window.update(cx, |_view, window, cx| {
        cx.notify();
        if window.drawn_frames() == 0 {
            window.refresh();
        }
    })
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) async fn run_ui_commands(
    mut commands: mpsc::UnboundedReceiver<UiCommand>,
    window: kgx::WindowHandle<KazumiGXView>,
    cx: &mut kgx::AsyncApp,
) {
    while let Some(command) = commands.next().await {
        let result = match command {
            UiCommand::Invalidate => refresh_ui_window(window, cx),
            UiCommand::ActivateWindow => window.update(cx, |_view, window, cx| {
                cx.activate(true);
                window.activate_window();
            }),
            UiCommand::MinimizeWindow => {
                window.update(cx, |_view, window, _cx| window.minimize_window())
            }
            UiCommand::ZoomWindow => window.update(cx, |_view, window, _cx| window.zoom_window()),
            UiCommand::ToggleFullscreen => {
                window.update(cx, |_view, window, _cx| window.toggle_fullscreen())
            }
            UiCommand::StartWindowMove => window.update(cx, |view, window, _cx| {
                view.selection.lock().clear();
                window.start_window_move();
            }),
            UiCommand::StartFileDrag(paths) => window.update(cx, move |_view, window, _cx| {
                window.start_file_drag(paths);
            }),
            UiCommand::StartWindowResize(edge) => window.update(cx, move |view, window, _cx| {
                view.selection.lock().clear();
                window.start_window_resize(edge);
            }),
            UiCommand::RequestDecorations(decorations) => {
                window.update(cx, move |_view, window, _cx| {
                    window.request_decorations(decorations)
                })
            }
            UiCommand::SetBlurRegions(regions) => {
                window.update(cx, move |_view, window, _cx| {
                    window.set_blur_regions(&regions)
                })
            }
            UiCommand::ResizeWindow { width, height } => {
                window.update(cx, move |_view, window, _cx| {
                    window.resize(kgx::size(kgx::px(width), kgx::px(height)))
                })
            }
            UiCommand::SetWindowTitle(title) => window.update(cx, move |view, window, cx| {
                view.window_title = title;
                cx.notify();
                window.refresh();
            }),
            UiCommand::UpdateApp(update) => {
                cx.update(update);
                anyhow::Ok(())
            }
            UiCommand::PromptForPaths { options, callback } => {
                let background_executor = cx.background_executor().clone();
                let receiver = cx.update(|cx| cx.prompt_for_paths(options));
                settle_path_prompt_callback(background_executor, receiver, callback);
                Ok(())
            }
            UiCommand::SetDebugFrameOverlay(mode) => {
                window.update(cx, move |_view, window, _cx| {
                    window.set_debug_frame_overlay_mode(mode);
                })
            }
            UiCommand::SetRenderQuality(quality) => {
                window.update(cx, move |_view, window, _cx| window.set_render_quality(quality))
            }
            UiCommand::CycleDebugFrameOverlay { response } => {
                window.update(cx, move |_view, window, _cx| {
                    window.cycle_debug_frame_overlay_mode();
                    response
                        .send(
                            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).into(),
                        )
                        .ok();
                })
            }
            UiCommand::GetDebugFrameOverlay { response } => {
                window.update(cx, move |_view, window, _cx| {
                    response
                        .send(
                            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).into(),
                        )
                        .ok();
                })
            }
            UiCommand::GetDebugFrameOverlayStats { response } => {
                window.update(cx, move |_view, window, _cx| {
                    response
                        .send(debug_frame_overlay_stats_js(
                            window.debug_frame_overlay_stats(),
                        ))
                        .ok();
                })
            }
            UiCommand::ResetDebugFrameOverlayStats => window.update(cx, |_view, window, _cx| {
                window.reset_debug_frame_overlay_stats();
            }),
            UiCommand::ScrollTo { id, x, y } => window.update(cx, |view, window, cx| {
                view.scroll_to_offset(id, x, y);
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }),
            UiCommand::ScrollToItem { id, index, offset } => window.update(cx, |view, window, cx| {
                view.scroll_to_child(id, index, offset);
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }),
            UiCommand::ScrollIntoView { id } => window.update(cx, |view, window, cx| {
                if view.scroll_element_into_view(id) {
                    cx.notify();
                    window.refresh();
                }
            }),
            UiCommand::SetImagePixels {
                id,
                width,
                height,
                bytes,
                format,
                response,
            } => window.update(cx, move |view, window, cx| {
                response
                    .send(view.set_image_pixels(id, width, height, bytes, format, window, cx))
                    .ok();
            }),
            UiCommand::SetImage {
                id,
                bytes,
                response,
            } => window.update(cx, move |view, window, cx| {
                response
                    .send(view.set_encoded_image(id, bytes, window, cx))
                    .ok();
            }),
            UiCommand::RegisterFont { bytes, response } => {
                window.update(cx, move |view, window, cx| {
                    response.send(view.register_font(bytes, window, cx)).ok();
                })
            }
            UiCommand::ListFonts { response } => {
                window.update(cx, move |view, window, _cx| {
                    response.send(view.list_fonts(window)).ok();
                })
            }
            UiCommand::GetLayoutBounds { id, response } => window.update(cx, |view, window, _| {
                response.send(view.layout_bounds(id, window)).ok();
            }),
            UiCommand::GetScrollOffset { id, response } => window.update(cx, |view, _, _| {
                response.send(view.scroll_offset(id)).ok();
            }),
            UiCommand::GetScrollState { scroll_id, response } => window.update(cx, |view, _, _| {
                response.send(crate::scroll_state::get_scroll_state_by_id(&view.scroll_registry, &scroll_id)).ok();
            }),
            UiCommand::ScrollToId { scroll_id, x, y, response } => window.update(cx, |view, window, cx| {
                let moved = crate::scroll_state::scroll_to_by_id(&view.scroll_registry, &scroll_id, x, y);
                response.send(moved).ok();
                if moved {
                    cx.notify();
                    if window.drawn_frames() == 0 {
                        window.refresh();
                    }
                }
            }),
            UiCommand::GetPerfMetrics { response } => window.update(cx, |view, window, _cx| {
                let retained = view.tree.lock().map(|t| t.elements.len()).unwrap_or(0);
                response
                    .send(crate::perf::snapshot_perf_metrics(window, retained))
                    .ok();
            }),
            UiCommand::ResetPerfMetrics { response } => window.update(cx, |_view, window, _cx| {
                crate::perf::reset_perf_metrics(window);
                response.send(()).ok();
            }),
            UiCommand::SetMotionValue {
                id,
                value,
                response,
            } => {
                let res = window.update(cx, move |view, window, cx| {
                    let now = view.clock.now();
                    if crate::motion_values::set_motion_value(&id, value, now) {
                        cx.notify();
                        if window.drawn_frames() == 0 {
                            window.refresh();
                        }
                    }
                });
                response.send(()).ok();
                res
            }
            UiCommand::AnimateMotionValue {
                id,
                spec_json,
                response,
            } => window.update(cx, move |view, window, cx| {
                let now = view.clock.now();
                let res = crate::motion_values::animate_motion_value(&id, &spec_json, now);
                if res.is_ok() {
                    cx.notify();
                    if window.drawn_frames() == 0 {
                        window.refresh();
                    }
                }
                response.send(res).ok();
            }),
            UiCommand::ConfigureMotionValue {
                id,
                config_json,
                response,
            } => window.update(cx, move |view, window, cx| {
                let now = view.clock.now();
                let res = crate::motion_values::configure_motion_value(&id, &config_json, now);
                if matches!(res, Ok(true)) {
                    cx.notify();
                    if window.drawn_frames() == 0 {
                        window.refresh();
                    }
                }
                response.send(res.map(|_| ())).ok();
            }),
            UiCommand::GetListScrollTop { id, response } => window.update(cx, |view, _, _| {
                response.send(view.virtual_list_scroll_top(id)).ok();
            }),
            UiCommand::IsWindowActive { response } => {
                window.update(cx, move |_view, window, _cx| {
                    let _ = response.send(window.is_window_active());
                })
            }
            UiCommand::IsWindowFullscreen { response } => {
                window.update(cx, move |_view, window, _cx| {
                    let _ = response.send(window.is_fullscreen());
                })
            }
            UiCommand::IsWindowMaximized { response } => {
                window.update(cx, move |_view, window, _cx| {
                    let _ = response.send(window.is_maximized());
                })
            }
            UiCommand::GetWindowSize { response } => {
                window.update(cx, move |_view, window, _cx| {
                    let size = window.viewport_size();
                    response
                        .send(WindowSize {
                            width: f32::from(size.width) as f64,
                            height: f32::from(size.height) as f64,
                        })
                        .ok();
                })
            }
            UiCommand::RenderNow { response } => {
                render_window_now(window.into(), cx).map(|()| {
                    response.send(()).ok();
                })
            }
            UiCommand::FocusElement(id) => window.update(cx, move |view, window, cx| {
                view.request_focus(id, window, cx);
                window.refresh();
            }),
            UiCommand::FocusNext => window.update(cx, |_view, window, cx| window.focus_next(cx)),
            UiCommand::FocusPrevious => {
                window.update(cx, |_view, window, cx| window.focus_prev(cx))
            }
            UiCommand::GetFocusedElementId { response } => {
                window.update(cx, |view, window, _cx| {
                    response.send(view.focused_element_id(window)).ok();
                })
            }
            UiCommand::FocusNextWithin(id) => window.update(cx, |view, window, cx| {
                view.focus_next_within(id, window, cx);
                cx.notify();
                window.refresh();
            }),
            UiCommand::FocusPreviousWithin(id) => window.update(cx, |view, window, cx| {
                view.focus_previous_within(id, window, cx);
                cx.notify();
                window.refresh();
            }),
            UiCommand::SetWindowKeyEvents {
                key_down,
                key_up,
                event_id,
            } => window.update(cx, move |view, window, cx| {
                view.window_key_down = key_down;
                view.window_key_up = key_up;
                view.window_key_event_id = event_id;
                cx.notify();
                window.refresh();
            }),
            UiCommand::SetWindowSelectionChange { enabled, event_id } => {
                window.update(cx, move |view, window, cx| {
                    view.set_selection_change_listener(enabled, event_id);
                    cx.notify();
                    window.refresh();
                })
            }
            UiCommand::ControlClock { control, response } => {
                window.update(cx, move |view, _window, cx| {
                    let now_ms = match control {
                        ClockControl::Pause => view.clock.pause(),
                        ClockControl::Set(now_ms) => view.clock.set_ms(now_ms),
                        ClockControl::FastForward(delta_ms) => view.clock.fast_forward_ms(delta_ms),
                        ClockControl::Resume => view.clock.resume(),
                    };
                    cx.notify();
                    response.send(now_ms).ok();
                })
            }
            UiCommand::DispatchMouse { input, response } => {
                let result =
                    kgx::AnyWindowHandle::from(window).update(cx, move |_view, window, cx| {
                        match input {
                            MouseInput::Click {
                                x,
                                y,
                                button,
                                modifiers,
                            } => {
                                crate::automation::dispatch_click(
                                    window, cx, x, y, button, modifiers,
                                );
                            }
                            MouseInput::Down {
                                x,
                                y,
                                button,
                                modifiers,
                            } => {
                                crate::automation::dispatch_mouse_down(
                                    window, cx, x, y, button, modifiers,
                                );
                            }
                            MouseInput::Up {
                                x,
                                y,
                                button,
                                modifiers,
                            } => {
                                crate::automation::dispatch_mouse_up(
                                    window, cx, x, y, button, modifiers,
                                );
                            }
                            MouseInput::Move {
                                x,
                                y,
                                pressed_button,
                                modifiers,
                            } => {
                                crate::automation::dispatch_mouse_move(
                                    window,
                                    cx,
                                    x,
                                    y,
                                    pressed_button,
                                    modifiers,
                                );
                            }
                            MouseInput::Wheel {
                                x,
                                y,
                                delta_x,
                                delta_y,
                                modifiers,
                                touch_phase,
                            } => {
                                crate::automation::dispatch_scroll_wheel_with_phase(
                                    window,
                                    cx,
                                    x,
                                    y,
                                    delta_x,
                                    delta_y,
                                    modifiers,
                                    touch_phase,
                                );
                            }
                        }
                    });
                response
                    .send(
                        result
                            .as_ref()
                            .map(|_| ())
                            .map_err(|error| format!("{error:#}")),
                    )
                    .ok();
                result
            }
            UiCommand::DispatchKey { input, response } => {
                let result = kgx::AnyWindowHandle::from(window)
                    .update(cx, move |_view, window, cx| match input {
                        KeyInput::Keystrokes(keystrokes) => {
                            crate::automation::dispatch_keystrokes(window, cx, &keystrokes)
                        }
                        KeyInput::Down { keystroke, is_held } => {
                            crate::automation::dispatch_key_down(window, cx, &keystroke, is_held)
                        }
                        KeyInput::Up(keystroke) => {
                            crate::automation::dispatch_key_up(window, cx, &keystroke)
                        }
                    })
                    .and_then(|result| result.map_err(anyhow::Error::msg));
                response
                    .send(
                        result
                            .as_ref()
                            .map(|_| ())
                            .map_err(|error| format!("{error:#}")),
                    )
                    .ok();
                result
            }
            #[cfg(all(target_os = "windows", feature = "screenshots"))]
            UiCommand::CaptureScreenshot { path, response } => {
                let error_response = response.clone();
                let result = kgx::AnyWindowHandle::from(window).update(cx, move |_, window, cx| {
                    response.send(capture::save(window, cx, &path)).ok();
                });
                if let Err(error) = &result {
                    error_response.send(Err(format!("{error:#}"))).ok();
                }
                result
            }
            UiCommand::Blur => window.update(cx, |_view, window, _cx| window.blur()),
        };
        if let Err(error) = result {
            if cx.update(|cx| cx.windows().is_empty()) {
                break;
            }
            log::error!("Failed to handle KGX UI command: {error:#}");
        }
    }
    cx.update(|cx| cx.quit());
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
pub(crate) fn panic_message(payload: Box<dyn std::any::Any + Send>) -> String {
    payload
        .downcast_ref::<&str>()
        .map(|message| (*message).to_string())
        .or_else(|| payload.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "unknown panic".to_string())
}

/// Set by `KazumiGXRenderer::init` when the window is the terminal. Process-wide:
/// a terminal is one surface, so at most one renderer can own it.
pub(crate) static TERMINAL_MODE: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// True when the app renders inside a terminal instead of a native window.
/// There is no titlebar then, so apps should not reserve traffic-light space.
/// False until `init()` ran, so read it while rendering, not at module scope.
#[cfg(feature = "napi-binding")]
#[napi]
pub fn is_terminal() -> bool {
    TERMINAL_MODE.load(std::sync::atomic::Ordering::Acquire)
}

/// The main KGX renderer exposed to Node.js.
#[cfg(feature = "napi-binding")]
#[napi(js_name = "KazumiGXRenderer")]
pub struct KazumiGXRenderer {
    event_callback: Mutex<Option<Arc<ThreadsafeFunction<EventPayload>>>>,
    tree: Arc<Mutex<RetainedTree>>,
    initialized: Arc<Mutex<bool>>,
    /// Shared with KazumiGXView so napi methods can read the live selection
    /// without an App context. Paint and napi calls can use different threads.
    selection: SharedSelection,
    /// This renderer's window; any number of renderers share the one macOS application.
    #[cfg(target_os = "macos")]
    pub(crate) window: crate::windowing::WindowSlot,
    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    ui_commands: Arc<Mutex<Option<mpsc::UnboundedSender<UiCommand>>>>,
    /// Last painted bounds and viewport, published by the UI thread after each
    /// frame. Reads use it so they never wait for the UI thread.
    painted_frame: crate::automation::SharedPaintedFrame,
    /// False after `Platform::run` returns. `tick()` reports that so JS can
    /// `process.exit`, matching macOS where `pump_events` returning false is
    /// the last-window-closed signal. The UI thread owns the Win32/Linux loop,
    /// so `tick()` cannot pump it; it only observes this flag.
    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    pub(crate) ui_running: Arc<AtomicBool>,
}

#[cfg(feature = "napi-binding")]
#[napi]
impl KazumiGXRenderer {
    fn event_callback_for_view(&self) -> Option<EventCallback> {
        self.event_callback.lock().unwrap().clone().map(|tsf| {
            Arc::new(move |payload: EventPayload| {
                tsf.call(Ok(payload), ThreadsafeFunctionCallMode::NonBlocking);
            }) as EventCallback
        })
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    pub(crate) fn send_ui_command(&self, command: UiCommand) -> Result<()> {
        if !self.ui_running.load(Ordering::Acquire) {
            return Err(Error::from_reason("The KGX UI thread is not running"));
        }
        self.ui_commands
            .lock()
            .unwrap()
            .as_ref()
            .ok_or_else(|| Error::from_reason("KGX application is not initialized"))?
            .unbounded_send(command)
            .map_err(|_| Error::from_reason("The KGX UI thread is not running"))
    }

    /// Run `update` against the KGX app, on the thread that owns it.
    fn update_app(&self, update: impl FnOnce(&mut kgx::App) + Send + 'static) -> Result<()> {
        #[cfg(target_os = "macos")]
        return with_app(update);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::UpdateApp(Box::new(update)));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Draw a frame now, for reads called with `forceRender`.
    fn render_now(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        {
            return crate::windowing::render_now_raw(&self.window).map_err(Error::from_reason);
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::RenderNow { response })?;
            return recv_ui_response(receiver, "the forced render");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    fn begin_path_prompt(&self, options: kgx::PathPromptOptions, deferred: PathPromptDeferred) {
        #[cfg(target_os = "macos")]
        {
            let prompt = KGX_APP.with(|app| {
                let app = app.borrow();
                let app = app
                    .as_ref()
                    .ok_or_else(|| Error::from_reason("KGX application is not initialized"))?;
                Ok(app.update(|cx| {
                    (
                        cx.background_executor().clone(),
                        cx.prompt_for_paths(options),
                    )
                }))
            });
            match prompt {
                Ok((background_executor, receiver)) => {
                    settle_path_prompt(background_executor, receiver, deferred)
                }
                Err(error) => deferred.reject(error),
            }
            return;
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            if !self.ui_running.load(Ordering::Acquire) {
                deferred.reject(Error::from_reason("The KGX UI thread is not running"));
                return;
            }
            let sender = self.ui_commands.lock().unwrap().as_ref().cloned();
            let Some(sender) = sender else {
                deferred.reject(Error::from_reason("KGX application is not initialized"));
                return;
            };
            let callback: PathPromptCallback = Box::new(move |result| match result {
                Ok(paths) => deferred.resolve(Box::new(move |_env| Ok(paths))),
                Err(error) => deferred.reject(Error::from_reason(error)),
            });
            if let Err(error) =
                sender.unbounded_send(UiCommand::PromptForPaths { options, callback })
            {
                if let UiCommand::PromptForPaths { callback, .. } = error.into_inner() {
                    callback(Err("The KGX UI thread is not running".to_string()));
                }
            }
            return;
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = options;
            deferred.reject(Error::from_reason("Unsupported operating system"));
        }
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    fn dispatch_mouse_input(&self, input: MouseInput) -> Result<()> {
        let (response_sender, response_receiver) = sync_channel(1);
        self.send_ui_command(UiCommand::DispatchMouse {
            input,
            response: response_sender,
        })?;
        recv_ui_response(response_receiver, "the KGX UI command")?.map_err(Error::from_reason)
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    fn dispatch_key_input(&self, input: KeyInput) -> Result<()> {
        let (response_sender, response_receiver) = sync_channel(1);
        self.send_ui_command(UiCommand::DispatchKey {
            input,
            response: response_sender,
        })?;
        recv_ui_response(response_receiver, "the KGX key command")?.map_err(Error::from_reason)
    }

    fn automation_bounds(&self) -> Result<HashMap<u64, crate::automation::ElementBounds>> {
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return Ok(self.painted_frame.all_bounds());

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    fn elements_at(&self, x: f64, y: f64) -> Result<Vec<u64>> {
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let bounds = self.automation_bounds()?;
            let tree = self.tree.lock().unwrap();
            return Ok(tree.elements_at(x, y, &|id| bounds.get(&id).copied()));
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    fn element_bounds(&self, id: u64) -> Result<Option<crate::automation::ElementBounds>> {
        #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return Ok(self.painted_frame.bounds(id));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = id;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    fn control_clock(&self, control: ClockControl) -> Result<f64> {
        let (response, receiver) = sync_channel(1);
        self.send_ui_command(UiCommand::ControlClock { control, response })?;
        recv_ui_response(receiver, "the automation clock command")
    }

    fn request_invalidate(&self) -> Result<()> {
        // React unmount still destroys retained nodes after the user closes the window.
        if *self.initialized.lock().unwrap() && !self.is_window_open() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return self.invalidate_window();

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::Invalidate);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    #[napi(constructor)]
    pub fn new(event_callback: Option<ThreadsafeFunction<EventPayload>>) -> Self {
        crate::logging::init_logging();
        Self {
            event_callback: Mutex::new(event_callback.map(Arc::new)),
            tree: Arc::new(Mutex::new(RetainedTree::new())),
            initialized: Arc::new(Mutex::new(false)),
            selection: SharedSelection::default(),
            #[cfg(target_os = "macos")]
            window: crate::windowing::WindowSlot::default(),
            #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
            ui_commands: Arc::new(Mutex::new(None)),
            painted_frame: crate::automation::SharedPaintedFrame::default(),
            #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
            ui_running: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Initialize KGX using the native event-loop architecture for this OS.
    #[napi]
    pub fn init(&self, options: Option<WindowOptions>) -> Result<()> {
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = options;
            return Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ));
        }

        #[cfg(target_os = "macos")]
        return self.init_macos(options);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.init_threaded(options);
    }

    #[cfg(target_os = "macos")]
    fn init_macos(&self, options: Option<WindowOptions>) -> Result<()> {
        if *self.initialized.lock().unwrap() {
            return Err(Error::from_reason("Renderer is already initialized"));
        }
        crate::windowing::open_window(
            &self.window,
            crate::windowing::WindowRequest {
                options: options.unwrap_or_default(),
                tree: self.tree.clone(),
                callback: self.event_callback_for_view(),
                selection: self.selection.clone(),
                painted_frame: self.painted_frame.clone(),
                default_title: "KazumiGX",
                install_launch: true,
            },
        )
        .map_err(Error::from_reason)?;
        *self.initialized.lock().unwrap() = true;
        self.event_callback.lock().unwrap().take();
        Ok(())
    }

    // KGX declares PerMonitorV2 only in the host exe manifest (zed#8936).
    // A napi .node is loaded by node.exe/bun.exe, so that manifest never applies.
    // Call on kazumigx-ui only, before WindowsPlatform::new. Never on the Node thread:
    // the V2 fallback is SetThreadDpiAwarenessContext, which would change bun itself.
    #[cfg(all(target_os = "windows", feature = "windows-modern"))]
    fn enable_per_monitor_dpi() {
        use windows::Win32::UI::HiDpi::{
            AreDpiAwarenessContextsEqual, GetThreadDpiAwarenessContext,
            SetProcessDpiAwarenessContext, SetThreadDpiAwarenessContext,
            DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
        };

        unsafe {
            let current = GetThreadDpiAwarenessContext();
            if AreDpiAwarenessContextsEqual(current, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)
                .as_bool()
            {
                return;
            }
            if SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2).is_ok() {
                return;
            }
            if SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE).is_ok() {
                return;
            }
            // Process awareness is already locked (node/bun manifest). This thread has no HWND yet.
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
    fn init_threaded(&self, options: Option<WindowOptions>) -> Result<()> {
        let options = options.unwrap_or_default();
        if *self.initialized.lock().unwrap() {
            return Err(Error::from_reason("Renderer is already initialized"));
        }

        let width = options.width.unwrap_or(800.0);
        let height = options.height.unwrap_or(600.0);
        let title = options.title.clone().unwrap_or_else(|| "KazumiGX".to_string());
        // `focus: false` must also skip `cx.activate`: the window flag only
        // decides key status inside the app, activation is what steals focus.
        let activate = options.focus.unwrap_or(true);
        let window_options = options.clone();
        let tree = self.tree.clone();
        let selection = self.selection.clone();
        let painted_frame = self.painted_frame.clone();
        let callback = self.event_callback_for_view();
        let (command_sender, command_receiver) = mpsc::unbounded();
        let (startup_sender, startup_receiver) = sync_channel(1);
        let exit_startup_sender = startup_sender.clone();
        let ui_running = self.ui_running.clone();
        let ui_running_for_run = ui_running.clone();
        let ui_commands_for_run = self.ui_commands.clone();
        let terminal = terminal_requested(&options);
        #[cfg(target_os = "linux")]
        let drm = drm_requested(&options, terminal);
        #[cfg(all(target_os = "linux", not(feature = "drm-backend")))]
        if drm {
            return Err(Error::from_reason(
                "This build of @kgx/native has no DRM/KMS backend: rebuild with `--features drm-backend`",
            ));
        }
        #[cfg(target_os = "windows")]
        if terminal {
            return Err(Error::from_reason(
                "Terminal rendering is not supported on Windows",
            ));
        }

        std::thread::Builder::new()
            .name("kazumigx-ui".to_string())
            .spawn(move || {
                #[cfg(all(target_os = "windows", feature = "windows-modern"))]
                Self::enable_per_monitor_dpi();
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    #[cfg(any(target_os = "linux", target_os = "freebsd"))]
                    let application = if terminal {
                        match kgx_terminal::application() {
                            Ok(application) => application,
                            Err(error) => {
                                startup_sender.send(Err(format!("{error:#}"))).ok();
                                return;
                            }
                        }
                    } else {
                        #[cfg(all(target_os = "linux", feature = "drm-backend"))]
                        let app = if drm {
                            match kgx_compositor::drm_application() {
                                Ok(application) => application,
                                Err(error) => {
                                    startup_sender.send(Err(format!("{error:#}"))).ok();
                                    return;
                                }
                            }
                        } else {
                            kgx_platform::application()
                        };
                        #[cfg(not(all(target_os = "linux", feature = "drm-backend")))]
                        let app = kgx_platform::application();
                        app
                    };
                    #[cfg(target_os = "windows")]
                    let application = kgx_platform::application();
                    // Default is already LastWindowClosed on Windows/Linux.
                    // Set it anyway so a KGX default change cannot leave bun
                    // running after the last window closes, as on macOS.
                    application
                        .with_quit_mode(kgx::QuitMode::LastWindowClosed)
                        .run(move |cx| {
                            crate::custom_elements::input::init(cx);
                            crate::custom_elements::img::init(cx);
                            if terminal {
                                crate::custom_elements::input::init_terminal(cx);
                            }
                            let size = kgx::size(kgx::px(width as f32), kgx::px(height as f32));
                            // A layer-shell surface is positioned by the compositor from its
                            // anchor, so it opens at the origin; a normal window is centered.
                            let bounds = if window_options.layer_shell.is_some() {
                                kgx::Bounds {
                                    origin: kgx::point(kgx::px(0.0), kgx::px(0.0)),
                                    size,
                                }
                            } else {
                                kgx::Bounds::centered(None, size, cx)
                            };
                            let window = match cx.open_window(
                                to_kgx_window_options(&window_options, bounds),
                                |_window, cx| {
                                    cx.new(|_| {
                                        let mut view =
                                            KazumiGXView::new(tree, callback, title, selection);
                                        view.painted_frame = Some(painted_frame);
                                        view
                                    })
                                },
                            ) {
                                Ok(window) => window,
                                Err(error) => {
                                    startup_sender
                                        .send(Err(format!(
                                            "Failed to open the KGX window: {error}"
                                        )))
                                        .ok();
                                    cx.quit();
                                    return;
                                }
                            };

                            cx.spawn(async move |cx| {
                                run_ui_commands(command_receiver, window, cx).await;
                            })
                            .detach();
                            if activate {
                                cx.activate(true);
                            }
                            ui_running_for_run.store(true, Ordering::Release);
                            startup_sender.send(Ok(())).ok();
                        });
                }));
                ui_running.store(false, Ordering::Release);
                *ui_commands_for_run.lock().unwrap() = None;

                let error = match result {
                    Ok(()) => {
                        "The KGX event loop exited before initialization completed".to_string()
                    }
                    Err(payload) => format!(
                        "The KGX UI thread panicked during initialization: {}",
                        panic_message(payload)
                    ),
                };
                exit_startup_sender.try_send(Err(error)).ok();
            })
            .map_err(|error| {
                Error::from_reason(format!("Failed to spawn the KGX UI thread: {error}"))
            })?;

        startup_receiver
            .recv()
            .map_err(|_| Error::from_reason("The KGX UI thread stopped during initialization"))?
            .map_err(Error::from_reason)?;

        {
            let mut commands = self.ui_commands.lock().unwrap();
            if self.ui_running.load(Ordering::Acquire) {
                *commands = Some(command_sender);
            }
        }
        TERMINAL_MODE.store(terminal, std::sync::atomic::Ordering::Release);
        *self.initialized.lock().unwrap() = true;
        self.event_callback.lock().unwrap().take();
        Ok(())
    }

    /// Apply a batch of mutations in a single FFI call.
    ///
    /// Accepts a JSON array of mutation tuples. Each tuple is an array where
    /// the first element is the operation name (string) and remaining elements
    /// are the arguments:
    ///
    ///   ["createElement",    id, "type"]
    ///   ["destroyElement",   id]
    ///   ["appendChild",      parentId, childId]
    ///   ["insertBefore",     parentId, childId, beforeId]
    ///   ["setStyle",         id, { ...style }]
    ///   ["setText",          id, "content"]
    ///   ["setEventListener", id, "eventType", true|false]
    ///   ["setRoot",          id]
    ///   ["setKeyboardFocusDim", true|false]
    ///   ["setCustomProp",    id, "key", value]
    ///
    /// Returns accumulated destroyed IDs from all destroyElement ops.
    /// Acquires the tree mutex ONCE for the entire batch.
    #[napi]
    pub fn apply_batch(&self, json: String) -> Result<Vec<f64>> {
        let started = std::time::Instant::now();
        let mut tree = self.tree.lock().unwrap();
        let destroyed =
            apply_batch_to_tree(&mut tree, json.as_bytes()).map_err(Error::from_reason)?;
        let dirty = tree.take_dirty();
        drop(tree);
        crate::perf::record_apply_batch(started.elapsed().as_nanos() as u64);
        // A re-render that changed nothing sends a batch of identical resends.
        // Waking the window for it makes it rebuild and diff the whole element
        // tree to draw the frame it already has.
        if dirty {
            self.request_invalidate()?;
        } else {
            crate::perf::record_noop_batch();
        }
        Ok(destroyed)
    }

    // ── Frame loop ───────────────────────────────────────────────────

    /// Pump the native event loop. Returns false after the last window closes.
    #[napi]
    pub fn tick(&self) -> Result<bool> {
        let initialized = *self.initialized.lock().unwrap();
        if !initialized {
            return Err(Error::from_reason(
                "Renderer not initialized. Call init() first.",
            ));
        }

        #[cfg(target_os = "macos")]
        {
            return crate::windowing::tick_app().map_err(Error::from_reason);
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let running = self.ui_running.load(Ordering::Acquire);
            if !running {
                self.ui_commands.lock().unwrap().take();
            }
            return Ok(running);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    #[napi]
    pub fn is_initialized(&self) -> bool {
        *self.initialized.lock().unwrap()
    }


    /// Wake JavaScript after the display link queues a frame. Returns true on macOS,
    /// false on other platforms. Call tick() in the callback; it never blocks.
    /// Wakes coalesce while JavaScript is busy and do not keep the process alive.
    /// Pass null to clear the callback. Already queued callbacks may still arrive.
    #[napi]
    pub fn set_frame_wake_callback(&self, callback: Option<Function<(), ()>>) -> Result<bool> {
        #[cfg(target_os = "macos")]
        {
            use std::sync::atomic::{AtomicBool, Ordering};

            let set_wake_hook = |hook: Option<Arc<dyn Fn() + Send + Sync>>| {
                EMBEDDED_PLATFORM.with(|platform| {
                    if let Some(platform) = platform.borrow().as_ref() {
                        platform.set_wake_hook(hook);
                    }
                })
            };
            let Some(callback) = callback else {
                set_wake_hook(None);
                return Ok(true);
            };
            if !self.is_initialized() {
                return Err(Error::from_reason(
                    "Call init() before setting a frame wake callback",
                ));
            }
            let pending = Arc::new(AtomicBool::new(false));
            let handled = pending.clone();
            let wake = callback
                .build_threadsafe_function::<()>()
                .callee_handled::<false>()
                .weak::<true>()
                .build_callback(move |_| {
                    handled.store(false, Ordering::Release);
                    Ok(())
                })?;
            set_wake_hook(Some(Arc::new(move || {
                if !pending.swap(true, Ordering::AcqRel)
                    && wake.call((), ThreadsafeFunctionCallMode::NonBlocking) != napi::Status::Ok
                {
                    pending.store(false, Ordering::Release);
                }
            })));
            return Ok(true);
        }

        #[cfg(not(target_os = "macos"))]
        {
            let _ = callback;
            Ok(false)
        }
    }

    /// Whether JavaScript must call tick() until it returns false.
    ///
    /// macOS: tick() pumps AppKit. Windows/Linux: tick() only reports whether
    /// the UI thread is still inside `Platform::run`. Both return false after
    /// the last window closes so the JS frame loop can exit the process.
    #[napi]
    pub fn requires_tick(&self) -> bool {
        cfg!(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        ))
    }

    /// The paintable size of the window in logical pixels, excluding any
    /// platform title bar. This used to answer a hardcoded 800x600, so anything
    /// that turned a mouse position into layout coordinates pointed at the
    /// wrong place on every window that was not exactly that size.
    #[napi]
    pub fn get_window_size(&self, force_render: Option<bool>) -> Result<WindowSize> {
        if force_render == Some(true) {
            self.render_now()?;
        }
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| {
            let size = window.viewport_size();
            WindowSize {
                width: f32::from(size.width) as f64,
                height: f32::from(size.height) as f64,
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            if let Some((width, height)) = self.painted_frame.viewport() {
                return Ok(WindowSize { width, height });
            }
            // Nothing has painted yet, so there is no published size.
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetWindowSize { response })?;
            return recv_ui_response(receiver, "the window size query");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    #[napi]
    pub fn is_window_active(&self) -> Result<bool> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.is_window_active());
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::IsWindowActive { response })?;
            return recv_ui_response(receiver, "window activity");
        }
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Ok(false)
    }

    #[napi]
    pub fn is_window_fullscreen(&self) -> Result<bool> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.is_fullscreen());
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::IsWindowFullscreen { response })?;
            return recv_ui_response(receiver, "window fullscreen state");
        }
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Ok(false)
    }

    #[napi]
    pub fn is_window_maximized(&self) -> Result<bool> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.is_maximized());
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::IsWindowMaximized { response })?;
            return recv_ui_response(receiver, "window maximized state");
        }
        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Ok(false)
    }

    #[napi]
    pub fn get_window_insets(&self) -> Result<WindowInsets> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| WindowInsets::from_kgx(window.insets()));

        #[cfg(not(target_os = "macos"))]
        Ok(WindowInsets::default())
    }

    /// `"hidden"` | `"minimal"` | `"full"`. Paints into the scene after layout.
    #[napi]
    pub fn set_debug_frame_overlay(&self, mode: String) -> Result<String> {
        let mode = parse_debug_frame_overlay_mode(&mode)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| {
            window.set_debug_frame_overlay_mode(mode);
            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).to_string()
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            self.send_ui_command(UiCommand::SetDebugFrameOverlay(mode))?;
            return self.debug_frame_overlay_mode();
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// `"auto"` | `"full"` | `"balanced"` | `"light"` | `"basic"`: how much the window spends on
    /// blur, glass, shadows and motion. `"auto"` draws everything on a GPU, and on a CPU what the
    /// machine keeps up with.
    #[napi]
    pub fn set_render_quality(&self, quality: String) -> Result<()> {
        let quality = parse_render_quality(&quality)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| window.set_render_quality(quality));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetRenderQuality(quality));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Hidden → minimal → full → hidden.
    #[napi]
    pub fn cycle_debug_frame_overlay(&self) -> Result<String> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| {
            window.cycle_debug_frame_overlay_mode();
            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).to_string()
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::CycleDebugFrameOverlay { response })?;
            return recv_ui_response(receiver, "the debug frame overlay query");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn get_debug_frame_overlay(&self) -> Result<String> {
        self.debug_frame_overlay_mode()
    }

    fn debug_frame_overlay_mode(&self) -> Result<String> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| {
            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).to_string()
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetDebugFrameOverlay { response })?;
            recv_ui_response(receiver, "the debug frame overlay query")
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Clears the last 1000 draw samples. Frame count stays.
    #[napi]
    pub fn reset_debug_frame_overlay_stats(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| {
            window.reset_debug_frame_overlay_stats();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ResetDebugFrameOverlayStats);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Same numbers as the on-screen overlay: current, p90, p99, max, frames.
    #[napi]
    pub fn get_debug_frame_overlay_stats(&self) -> Result<DebugFrameOverlayStats> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| {
            debug_frame_overlay_stats_js(window.debug_frame_overlay_stats())
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetDebugFrameOverlayStats { response })?;
            return recv_ui_response(receiver, "the debug frame overlay stats query");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Bring the window forward and give it focus. This is how a window opened
    /// with `show: false` or `focus: false` is revealed later.
    #[napi]
    pub fn activate_window(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, cx| {
            cx.activate(true);
            window.activate_window();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ActivateWindow);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Minimize the native window.
    #[napi]
    pub fn minimize_window(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.minimize_window());

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::MinimizeWindow);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Run the native zoom or maximize operation.
    #[napi]
    pub fn zoom_window(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.zoom_window());

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ZoomWindow);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Enter or exit native fullscreen.
    #[napi]
    pub fn toggle_fullscreen(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| window.toggle_fullscreen());

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ToggleFullscreen);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Begin an interactive compositor-managed window move (Wayland/X11 CSD).
    #[napi]
    pub fn start_window_move(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|view, window, _cx| {
            view.selection.lock().clear();
            window.start_window_move();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::StartWindowMove);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Drags files out of the window to other programs, while the button of the pointer is held.
    /// Paths have to be absolute.
    #[napi]
    pub fn start_file_drag(&self, paths: Vec<String>) -> Result<()> {
        let paths = kgx::FileDragPaths::new(paths.into_iter().map(|path| {
            let path = std::path::PathBuf::from(path);
            let is_folder = path.is_dir();
            (path, is_folder)
        }));
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| {
            window.start_file_drag(paths);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::StartFileDrag(paths));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Begin an interactive compositor-managed window resize from the named edge
    /// (`n`, `s`, `e`, `w`, `ne`, `nw`, `se`, `sw`).
    #[napi]
    pub fn start_window_resize(&self, edge: String) -> Result<()> {
        let parsed = match edge.to_ascii_lowercase().as_str() {
            "n" | "top" => kgx::ResizeEdge::Top,
            "s" | "bottom" => kgx::ResizeEdge::Bottom,
            "e" | "right" => kgx::ResizeEdge::Right,
            "w" | "left" => kgx::ResizeEdge::Left,
            "ne" | "top-right" | "topright" => kgx::ResizeEdge::TopRight,
            "nw" | "top-left" | "topleft" => kgx::ResizeEdge::TopLeft,
            "se" | "bottom-right" | "bottomright" => kgx::ResizeEdge::BottomRight,
            "sw" | "bottom-left" | "bottomleft" => kgx::ResizeEdge::BottomLeft,
            _ => return Err(Error::from_reason(format!("Unknown resize edge: {edge}"))),
        };

        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, _cx| {
            view.selection.lock().clear();
            window.start_window_resize(parsed);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::StartWindowResize(parsed));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Request client-side (`"client"`) or server-side (`"server"`) window decorations.
    #[napi]
    pub fn request_decorations(&self, mode: String) -> Result<()> {
        let parsed = match mode.to_ascii_lowercase().as_str() {
            "client" => kgx::WindowDecorations::Client,
            "server" => kgx::WindowDecorations::Server,
            _ => {
                return Err(Error::from_reason(format!(
                    "Unknown decoration mode: {mode}"
                )));
            }
        };

        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| window.request_decorations(parsed));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::RequestDecorations(parsed));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Set per-region background blur rectangles in logical window coordinates.
    #[napi]
    pub fn set_blur_regions(&self, rects: Vec<WindowRect>) -> Result<()> {
        let regions: Vec<kgx::Bounds<kgx::Pixels>> = rects
            .into_iter()
            .filter(|rect| rect.width > 0.0 && rect.height > 0.0)
            .map(|rect| {
                kgx::Bounds::new(
                    kgx::point(kgx::px(rect.x as f32), kgx::px(rect.y as f32)),
                    kgx::size(kgx::px(rect.width as f32), kgx::px(rect.height as f32)),
                )
            })
            .collect();

        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| window.set_blur_regions(&regions));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetBlurRegions(regions));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Resize the native window content to the requested logical dimensions.
    #[napi]
    pub fn resize_window(&self, width: f64, height: f64) -> Result<()> {
        let width = (width.max(1.0)) as f32;
        let height = (height.max(1.0)) as f32;

        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| {
            window.resize(kgx::size(kgx::px(width), kgx::px(height)));
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ResizeWindow { width, height });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    #[napi]
    pub fn set_window_title(&self, title: String) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.window_title = title;
            cx.notify();
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetWindowTitle(title));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Post an OS notification. A tag that matches an earlier one replaces it
    /// where the platform supports it; delivery being unavailable is a no-op.
    #[napi]
    pub fn notify(&self, options: crate::notifications::NotificationOptions) -> Result<()> {
        self.update_app(move |cx| cx.show_system_notification(options.into_kgx()))
    }

    /// Remove the delivered or pending notification with this tag.
    #[napi]
    pub fn dismiss_notification(&self, tag: String) -> Result<()> {
        self.update_app(move |cx| cx.dismiss_system_notification(&tag))
    }

    /// Set the identity the OS attributes notifications to.
    ///
    /// Windows drops toasts without an AppUserModelID; this is the only entry
    /// point for it (`WindowOptions.appId` is the Wayland/X11 window class).
    #[napi]
    pub fn set_app_identity(&self, identifier: String, name: String) -> Result<()> {
        self.update_app(move |cx| cx.set_app_identity(&identifier, &name))
    }

    /// Call `callback` when the reader clicks a notification or one of its
    /// actions. A later call replaces the handler.
    #[napi(ts_args_type = "callback: (response: NotificationResponse) => void")]
    pub fn on_notification_response(
        &self,
        callback: Function<crate::notifications::NotificationResponse, ()>,
    ) -> Result<()> {
        let callback = callback
            .build_threadsafe_function()
            .callee_handled::<false>()
            .weak::<true>()
            .build()?;
        self.update_app(move |cx| {
            cx.on_system_notification_response(move |response, _cx| {
                callback.call(response.into(), ThreadsafeFunctionCallMode::NonBlocking);
            })
        })
    }

    /// Write text to the OS clipboard.
    ///
    /// An empty string is a real clipboard entry, so it clears the clipboard
    /// instead of leaving the previous contents behind.
    #[napi]
    pub fn write_to_clipboard(&self, text: String) -> Result<()> {
        self.update_app(move |cx| crate::clipboard::write_text(cx, text))
    }

    /// Read the clipboard's text, or null when it holds no text at all: the
    /// clipboard is empty, or it holds an image or files.
    ///
    /// Synchronous, because every desktop KGX platform reads the platform
    /// clipboard directly. On Windows and Linux the read runs on the UI thread
    /// and only the JavaScript thread waits; the UI thread never blocks.
    #[napi]
    pub fn read_from_clipboard(&self) -> Result<Option<String>> {
        #[cfg(target_os = "macos")]
        return with_app(|cx| crate::clipboard::read(cx));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.update_app(move |cx| {
                response.send(crate::clipboard::read(cx)).ok();
            })?;
            return recv_ui_response(receiver, "the clipboard read");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason(
            "The production KazumiGX renderer does not support this operating system",
        ))
    }

    /// Open the platform path picker. Returns null when the user cancels.
    #[napi(ts_return_type = "Promise<Array<string> | null>")]
    pub fn prompt_for_paths<'env>(
        &self,
        env: &'env Env,
        options: Option<PathPromptOptions>,
    ) -> Result<Object<'env>> {
        let (deferred, promise): (PathPromptDeferred, Object<'env>) = env.create_deferred()?;
        match PathPromptOptions::to_kgx(options) {
            Ok(options) => self.begin_path_prompt(options, deferred),
            Err(error) => deferred.reject(error),
        }
        Ok(promise)
    }

    #[napi]
    pub fn focus_element(&self, element_id: f64) -> Result<()> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.request_focus(id, window, cx);
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusElement(id));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Move focus to the next KGX tab stop.
    #[napi]
    pub fn focus_next(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, cx| window.focus_next(cx));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusNext);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Move focus to the previous KGX tab stop.
    #[napi]
    pub fn focus_previous(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, cx| window.focus_prev(cx));

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusPrevious);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Host id of the focused element, or null when nothing is focused.
    #[napi]
    pub fn get_focused_element_id(&self) -> Result<Option<f64>> {
        #[cfg(target_os = "macos")]
        return self.update_window(|view, window, _cx| {
            view.focused_element_id(window).map(|id| id as f64)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetFocusedElementId { response })?;
            return recv_ui_response(receiver, "the focused element id query")
                .map(|id| id.map(|id| id as f64));
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Move focus to the next tab stop inside `element_id`, wrapping in that subtree.
    #[napi]
    pub fn focus_next_within(&self, element_id: f64) -> Result<()> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.focus_next_within(id, window, cx);
            cx.notify();
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusNextWithin(id));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Move focus to the previous tab stop inside `element_id`, wrapping in that subtree.
    #[napi]
    pub fn focus_previous_within(&self, element_id: f64) -> Result<()> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.focus_previous_within(id, window, cx);
            cx.notify();
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusPreviousWithin(id));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Enable the window key events requested by the React renderer.
    #[napi]
    pub fn set_window_key_events(&self, key_down: bool, key_up: bool, event_id: f64) -> Result<()> {
        let event_id = to_element_id(event_id)?;
        if !key_down && !key_up && *self.initialized.lock().unwrap() && !self.is_window_open() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.window_key_down = key_down;
            view.window_key_up = key_up;
            view.window_key_event_id = event_id;
            cx.notify();
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetWindowKeyEvents {
            key_down,
            key_up,
            event_id,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn blur(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| window.blur());

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::Blur);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Enable the window selectionChange event requested by the React renderer.
    #[napi]
    pub fn set_window_selection_change(&self, enabled: bool, event_id: f64) -> Result<()> {
        let event_id = to_element_id(event_id)?;
        if !enabled && *self.initialized.lock().unwrap() && !self.is_window_open() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.set_selection_change_listener(enabled, event_id);
            cx.notify();
            window.refresh();
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetWindowSelectionChange { enabled, event_id });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    // ── Selection API ────────────────────────────────────────────────

    /// The current text selection joined in document order, or null.
    #[napi]
    pub fn get_selected_text(&self) -> Option<String> {
        self.selection.lock().selected_text()
    }

    /// Drop the current selection and request a repaint.
    #[napi]
    pub fn clear_selection(&self) -> Result<()> {
        self.selection.lock().clear();
        self.request_invalidate()
    }

    // ── Scroll API ───────────────────────────────────────────────────
    // The owning view holds scroll handles, virtual lists and queued scrolls.

    /// Set the scroll offset of a scrollable element.
    /// x and y are negative pixel values (scroll down = more negative y).
    #[napi]
    pub fn scroll_to(&self, element_id: f64, x: f64, y: f64) -> Result<()> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.scroll_to_offset(id, x as f32, y as f32);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollTo {
            id,
            x: x as f32,
            y: y as f32,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Scroll a child into view by its index in the children list.
    ///
    /// For a `<virtual-list>` the scroll is queued and applied on the next
    /// render, after that frame's child splice, so indices computed against a
    /// just-committed child list are never shifted twice. `offsetInItem` is in
    /// pixels and may be negative, which anchors the viewport top above the
    /// item and resolves against measured heights at layout time.
    #[napi]
    pub fn scroll_to_item(
        &self,
        element_id: f64,
        index: f64,
        offset_in_item: Option<f64>,
    ) -> Result<()> {
        let id = to_element_id(element_id)?;
        let index = index as usize;
        let offset = offset_in_item.unwrap_or(0.0) as f32;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            view.scroll_to_child(id, index, offset);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollToItem { id, index, offset });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = offset;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    /// The logical scroll anchor of a `<virtual-list>`:
    /// `[itemIndex, offsetInItemPx, viewportHeightPx]`, or null for anything
    /// else. `itemIndex == item count` is kgx's at-end sentinel.
    ///
    /// Unlike `getScrollOffset` this is exact even while row heights are still
    /// estimates, because it is the anchor kgx itself scrolls by.
    #[napi]
    pub fn get_list_scroll_top(&self, element_id: f64) -> Result<Option<Vec<f64>>> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, _cx| {
            view.virtual_list_scroll_top(id).map(|top| top.to_vec())
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetListScrollTop { id, response })?;
            return Ok(
                recv_ui_response(receiver, "the KGX list scroll query")?.map(|top| top.to_vec())
            );
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Get the current scroll offset of a scrollable element.
    /// Returns [x, y] or null if the element has no scroll handle.
    #[napi]
    pub fn get_scroll_offset(&self, element_id: f64) -> Result<Option<Vec<f64>>> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, _cx| {
            view.scroll_offset(id).map(|offset| offset.to_vec())
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetScrollOffset { id, response })?;
            return Ok(
                recv_ui_response(receiver, "the KGX scroll query")?.map(|[x, y]| vec![x, y])
            );
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn get_scroll_state(
        &self,
        scroll_id: String,
    ) -> Result<Option<crate::scroll_state::NativeScrollState>> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, _cx| {
            crate::scroll_state::get_scroll_state_by_id(&view.scroll_registry, &scroll_id)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetScrollState {
                scroll_id,
                response,
            })?;
            return recv_ui_response(receiver, "the native scroll state query");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = scroll_id;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn scroll_to_id(&self, scroll_id: String, x: f64, y: f64) -> Result<bool> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            let moved = crate::scroll_state::scroll_to_by_id(&view.scroll_registry, &scroll_id, x, y);
            if moved {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            moved
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ScrollToId {
                scroll_id,
                x,
                y,
                response,
            })?;
            return recv_ui_response(receiver, "the native scroll_to_id command");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (scroll_id, x, y);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn get_perf_metrics(&self) -> Result<crate::perf::PerfMetrics> {
        let retained = self.tree.lock().map(|t| t.elements.len()).unwrap_or(0);
        #[cfg(target_os = "macos")]
        return self.update_window(move |_view, window, _cx| {
            crate::perf::snapshot_perf_metrics(window, retained)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let _ = retained;
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetPerfMetrics { response })?;
            return recv_ui_response(receiver, "the perf metrics query");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = retained;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn reset_perf_metrics(&self) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(|_view, window, _cx| {
            crate::perf::reset_perf_metrics(window);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ResetPerfMetrics { response })?;
            return recv_ui_response(receiver, "the perf metrics reset");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn set_incremental_rendering(&self, enabled: Option<bool>) -> bool {
        kgx::set_incremental_rendering_enabled(enabled);
        kgx::incremental_rendering_enabled()
    }

    #[napi]
    pub fn is_incremental_rendering_enabled(&self) -> bool {
        kgx::incremental_rendering_enabled()
    }

    #[napi]
    pub fn set_motion_value(&self, id: String, value: f64) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            let now = view.clock.now();
            if crate::motion_values::set_motion_value(&id, value, now) {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::SetMotionValue {
                id,
                value,
                response,
            })?;
            return recv_ui_response(receiver, "set_motion_value");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (id, value);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn get_motion_value(&self, id: String) -> Result<Option<f64>> {
        Ok(crate::motion_values::get_motion_value(&id))
    }

    #[napi]
    pub fn animate_motion_value(&self, id: String, spec_json: String) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            let now = view.clock.now();
            let res = crate::motion_values::animate_motion_value(&id, &spec_json, now);
            if res.is_ok() {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            res
        })?
        .map_err(Error::from_reason);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::AnimateMotionValue {
                id,
                spec_json,
                response,
            })?;
            return recv_ui_response(receiver, "animate_motion_value")?.map_err(Error::from_reason);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (id, spec_json);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn configure_motion_value(&self, id: String, config_json: String) -> Result<()> {
        // React unmount still tears down motion channels after the window closes.
        if *self.initialized.lock().unwrap() && !self.is_window_open() {
            let _ = crate::motion_values::configure_motion_value(
                &id,
                &config_json,
                std::time::Instant::now(),
            );
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, cx| {
            let now = view.clock.now();
            let res = crate::motion_values::configure_motion_value(&id, &config_json, now);
            if matches!(res, Ok(true)) {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            res.map(|_| ())
        })?
        .map_err(Error::from_reason);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ConfigureMotionValue {
                id,
                config_json,
                response,
            })?;
            return recv_ui_response(receiver, "configure_motion_value")?
                .map_err(Error::from_reason);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (id, config_json);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    /// Scroll this element's nearest scroll parent until the element is visible.
    #[napi]
    pub fn scroll_into_view(&self, element_id: f64) -> Result<()> {
        let id = to_element_id(element_id)?;
        #[cfg(target_os = "macos")]
        {
            self.update_window(move |view, window, cx| {
                if view.scroll_element_into_view(id) {
                    cx.notify();
                    window.refresh();
                }
            })?;
            return Ok(());
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollIntoView { id });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Paint packed pixels onto an `<img>` host node. `format` is `"rgba"`
    /// (default) or `"bgra"`; BGRA skips the per-pixel swizzle.
    #[napi]
    pub fn set_image_pixels(
        &self,
        element_id: f64,
        width: f64,
        height: f64,
        pixels: Buffer,
        format: Option<String>,
    ) -> Result<()> {
        let id = to_element_id(element_id)?;
        let width = dimension_u32(width, "width")?;
        let height = dimension_u32(height, "height")?;
        let format = crate::custom_elements::img::PixelFormat::parse(format.as_deref())
            .map_err(Error::from_reason)?;
        let bytes = crate::custom_elements::img::copy_pixels_to_bgra(
            width,
            height,
            pixels.as_ref(),
            format,
        )
        .map_err(Error::from_reason)?;
        let format = crate::custom_elements::img::PixelFormat::Bgra;
        #[cfg(target_os = "macos")]
        {
            return self.update_window(move |view, window, cx| {
                view.set_image_pixels(id, width, height, bytes, format, window, cx)
            })?
            .map_err(Error::from_reason);
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::SetImagePixels {
                id,
                width,
                height,
                bytes,
                format,
                response,
            })?;
            return recv_ui_response(receiver, "the image pixel upload")?
                .map_err(Error::from_reason);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Decode PNG, JPEG, WebP, GIF, SVG, BMP, TIFF, ICO, or Netpbm bytes onto
    /// an `<img>` host node. Prefer `setImagePixels` for live waveforms.
    #[napi]
    pub fn set_image(&self, element_id: f64, bytes: Buffer) -> Result<()> {
        let id = to_element_id(element_id)?;
        let bytes = bytes.to_vec();
        #[cfg(target_os = "macos")]
        {
            return self.update_window(move |view, window, cx| {
                view.set_encoded_image(id, bytes, window, cx)
            })?
            .map_err(Error::from_reason);
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::SetImage {
                id,
                bytes,
                response,
            })?;
            return recv_ui_response(receiver, "the encoded image upload")?
                .map_err(Error::from_reason);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Make the fonts in a TrueType or OpenType file (or a collection) usable by
    /// `fontFamily`, under the family names the file declares. Call it before
    /// the text that names the family is first laid out: a family that did not
    /// exist then has already fallen back to another font.
    #[napi]
    pub fn register_font(&self, data: Buffer) -> Result<()> {
        let bytes = data.to_vec();
        #[cfg(target_os = "macos")]
        {
            return self.update_window(move |view, window, cx| view.register_font(bytes, window, cx))?
                .map_err(Error::from_reason);
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::RegisterFont { bytes, response })?;
            return recv_ui_response(receiver, "the font registration")?
                .map_err(Error::from_reason);
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    /// Lists every font family currently available to the platform text system
    /// (both installed system fonts and fonts registered via `registerFont`).
    #[napi]
    pub fn list_fonts(&self) -> Result<Vec<String>> {
        #[cfg(target_os = "macos")]
        {
            return self.update_window(move |view, window, _cx| view.list_fonts(window));
        }

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ListFonts { response })?;
            return recv_ui_response(receiver, "the font list");
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn get_automation_tree(&self, force_render: Option<bool>) -> Result<String> {
        if force_render == Some(true) {
            self.render_now()?;
        }
        let bounds = self.automation_bounds()?;
        let tree = self.tree.lock().unwrap();
        let json = tree.to_automation_json(&bounds);
        serde_json::to_string(&json)
            .map_err(|e| Error::from_reason(format!("JSON serialization failed: {}", e)))
    }

    #[napi]
    pub fn get_element_bounds(
        &self,
        id: f64,
        force_render: Option<bool>,
    ) -> Result<Option<ElementBounds>> {
        let id = to_element_id(id)?;
        if force_render == Some(true) {
            self.render_now()?;
        }
        Ok(self.element_bounds(id)?.map(ElementBounds::from_painted))
    }

    /// Where the last frame laid an element out: its painted bounds, or, for an element of a
    /// scroll container that was left out of the frame as too far from what is in view, the
    /// place it would be painted at. Null when it is not laid out yet.
    #[napi]
    pub fn get_layout_bounds(&self, id: f64) -> Result<Option<ElementBounds>> {
        let id = to_element_id(id)?;
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, window, _cx| {
            view.layout_bounds(id, window).map(ElementBounds::from_painted)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetLayoutBounds { id, response })?;
            return Ok(recv_ui_response(receiver, "the KGX layout query")?
                .map(ElementBounds::from_painted));
        }

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = id;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    /// The elements whose last painted box holds the window point `(x, y)`,
    /// topmost first, like the DOM's `elementsFromPoint`. An element that did
    /// not paint is never listed, `overflow: hidden | scroll` clips what lies
    /// outside it, and `pointer-events: none` is skipped.
    #[napi]
    pub fn get_elements_at(
        &self,
        x: f64,
        y: f64,
        force_render: Option<bool>,
    ) -> Result<Vec<f64>> {
        if force_render == Some(true) {
            self.render_now()?;
        }
        Ok(self
            .elements_at(x, y)?
            .into_iter()
            .map(|id| id as f64)
            .collect())
    }

    #[napi]
    pub fn get_all_text(&self) -> Vec<String> {
        let tree = self.tree.lock().unwrap();
        let mut texts = Vec::new();
        if let Some(root_id) = tree.root_id {
            collect_text(root_id, &tree, &mut texts);
        }
        texts
    }

    #[napi]
    pub fn get_painted_text(&self) -> Vec<String> {
        self.painted_frame.text()
    }

    /// Every highlight wash painted in the last frame, in paint order.
    ///
    /// A quad is invisible to `getPaintedText()`, so this is the only way to
    /// assert on `highlight` without a screenshot.
    #[napi]
    pub fn get_painted_highlights(&self) -> Vec<crate::element_tree::HighlightMatch> {
        self.painted_frame.highlights()
            .into_iter()
            .map(Into::into)
            .collect()
    }

    /// Simulate space-separated keystrokes through the focused element's input pipeline.
    #[napi]
    pub fn simulate_keystrokes(&self, keystrokes: String) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_keystrokes(window, cx, &keystrokes)
        })?
        .map_err(Error::from_reason);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_key_input(KeyInput::Keystrokes(keystrokes));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = keystrokes;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn simulate_key_down(&self, keystroke: String, is_held: Option<bool>) -> Result<()> {
        let is_held = is_held.unwrap_or(false);

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_key_down(window, cx, &keystroke, is_held)
        })?
        .map_err(Error::from_reason);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_key_input(KeyInput::Down { keystroke, is_held });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (keystroke, is_held);
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn simulate_key_up(&self, keystroke: String) -> Result<()> {
        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_key_up(window, cx, &keystroke)
        })?
        .map_err(Error::from_reason);

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_key_input(KeyInput::Up(keystroke));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = keystroke;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    /// `modifiers` uses the `press()` syntax: "cmd", "cmd-shift", "alt".
    #[napi]
    pub fn simulate_click(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<()> {
        let button = button.unwrap_or(0);
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_click(window, cx, x, y, button, modifiers);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_mouse_input(MouseInput::Click {
            x,
            y,
            button,
            modifiers,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y, button);
            Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ))
        }
    }

    #[napi]
    pub fn simulate_mouse_down(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<()> {
        let button = button.unwrap_or(0);
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_down(window, cx, x, y, button, modifiers);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_mouse_input(MouseInput::Down {
            x,
            y,
            button,
            modifiers,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y, button);
            Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ))
        }
    }

    #[napi]
    pub fn simulate_mouse_up(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<()> {
        let button = button.unwrap_or(0);
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_up(window, cx, x, y, button, modifiers);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_mouse_input(MouseInput::Up {
            x,
            y,
            button,
            modifiers,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y, button);
            Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ))
        }
    }

    #[napi]
    pub fn simulate_mouse_move(
        &self,
        x: f64,
        y: f64,
        pressed_button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<()> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_move(window, cx, x, y, pressed_button, modifiers);
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_mouse_input(MouseInput::Move {
            x,
            y,
            pressed_button,
            modifiers,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y, pressed_button);
            Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ))
        }
    }

    /// Dispatch a wheel event through the same KGX hit test the trackpad uses.
    /// Deltas are pixels: negative `delta_y` scrolls down, negative `delta_x`
    /// pans right, matching `TestKazumiGXRenderer::simulate_scroll_wheel`.
    #[napi]
    pub fn simulate_scroll_wheel(
        &self,
        x: f64,
        y: f64,
        delta_x: f64,
        delta_y: f64,
        modifiers: Option<String>,
        touch_phase: Option<String>,
    ) -> Result<()> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        let phase = crate::automation::parse_touch_phase(touch_phase.as_deref());

        #[cfg(target_os = "macos")]
        return self.update_window_without_view(move |window, cx| {
            crate::automation::dispatch_scroll_wheel_with_phase(
                window, cx, x, y, delta_x, delta_y, modifiers, phase,
            );
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.dispatch_mouse_input(MouseInput::Wheel {
            x,
            y,
            delta_x,
            delta_y,
            modifiers,
            touch_phase: phase,
        });

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = (x, y, delta_x, delta_y, modifiers, phase);
            Err(Error::from_reason(
                "The production KazumiGX renderer does not support this operating system",
            ))
        }
    }

    #[napi]
    pub fn clock_pause(&self) -> Result<f64> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, cx| {
            let now_ms = view.clock.pause();
            cx.notify();
            now_ms
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.control_clock(ClockControl::Pause);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn clock_set(&self, now_ms: f64) -> Result<f64> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, cx| {
            let now_ms = view.clock.set_ms(now_ms);
            cx.notify();
            now_ms
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.control_clock(ClockControl::Set(now_ms));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = now_ms;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn clock_fast_forward(&self, delta_ms: f64) -> Result<f64> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, cx| {
            let now_ms = view.clock.fast_forward_ms(delta_ms);
            cx.notify();
            now_ms
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.control_clock(ClockControl::FastForward(delta_ms));

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        {
            let _ = delta_ms;
            Err(Error::from_reason("Unsupported operating system"))
        }
    }

    #[napi]
    pub fn clock_resume(&self) -> Result<f64> {
        #[cfg(target_os = "macos")]
        return self.update_window(move |view, _window, cx| {
            let now_ms = view.clock.resume();
            cx.notify();
            now_ms
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.control_clock(ClockControl::Resume);

        #[cfg(not(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux",
            target_os = "freebsd"
        )))]
        Err(Error::from_reason("Unsupported operating system"))
    }

    #[napi]
    pub fn capture_screenshot(&self, path: String) -> Result<()> {
        #[cfg(all(target_os = "macos", feature = "screenshots"))]
        {
            return self.update_window_without_view(move |window, cx| capture::save(window, cx, &path))?
                .map_err(Error::from_reason);
        }

        #[cfg(all(target_os = "windows", feature = "screenshots"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::CaptureScreenshot { path, response })?;
            return recv_ui_response(receiver, "screenshot capture")?.map_err(Error::from_reason);
        }

        #[cfg(not(all(
            feature = "screenshots",
            any(target_os = "macos", target_os = "windows")
        )))]
        {
            let _ = path;
            Err(Error::from_reason(
                "captureScreenshot needs macOS or Windows, and an engine built with `screenshots`",
            ))
        }
    }
}

pub(crate) fn collect_text(id: u64, tree: &RetainedTree, texts: &mut Vec<String>) {
    if let Some(element) = tree.elements.get(&id) {
        if let Some(ref content) = element.content {
            texts.push(content.clone());
        }
        for &child_id in &element.children {
            collect_text(child_id, tree, texts);
        }
    }
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn start_web_app(
    tree: Arc<Mutex<RetainedTree>>,
    selection: SharedSelection,
    event_callback: EventCallback,
    backend: kgx_platform::WebBackendPreference,
) -> Result<(), wasm_bindgen::JsValue> {
    if WEB_APP.with(|stored| stored.borrow().is_some()) {
        return Err(wasm_bindgen::JsValue::from_str(
            "KazumiGX web is already running",
        ));
    }
    kgx_platform::web_init();
    let app = kgx_platform::single_threaded_web_with_backend(backend).run_embedded(move |cx| {
        crate::custom_elements::input::init(cx);
        let window = cx.open_window(Default::default(), |window, cx| {
            if let Some(mode) = PENDING_DEBUG_OVERLAY.with(|pending| pending.borrow_mut().take()) {
                window.set_debug_frame_overlay_mode(mode);
            }
            cx.new(|_| {
                let mut view = KazumiGXView::new(
                    tree,
                    Some(event_callback),
                    "KazumiGX Web".to_string(),
                    selection,
                );
                if let Some((key_down, key_up, event_id)) =
                    PENDING_WINDOW_KEY_EVENTS.with(|pending| pending.borrow_mut().take())
                {
                    view.window_key_down = key_down;
                    view.window_key_up = key_up;
                    view.window_key_event_id = event_id;
                }
                if let Some((enabled, event_id)) =
                    PENDING_WINDOW_SELECTION_CHANGE.with(|pending| pending.borrow_mut().take())
                {
                    view.set_selection_change_listener(enabled, event_id);
                }
                view
            })
        });
        match window {
            Ok(window) => WEB_WINDOW.with(|stored| *stored.borrow_mut() = Some(window)),
            Err(error) => log::error!("Failed to open the KazumiGX web window: {error:#}"),
        }
        cx.activate(true);
    });
    WEB_APP.with(|stored| *stored.borrow_mut() = Some(app));
    Ok(())
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn web_element_id(id: f64) -> Result<u64, wasm_bindgen::JsValue> {
    raw_element_id(id).map_err(|error| wasm_bindgen::JsValue::from_str(&error))
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn web_number_array(values: impl IntoIterator<Item = f64>) -> wasm_bindgen::JsValue {
    let result = js_sys::Array::new();
    for value in values {
        result.push(&value.into());
    }
    result.into()
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn web_string_array(values: impl IntoIterator<Item = String>) -> wasm_bindgen::JsValue {
    let result = js_sys::Array::new();
    for value in values {
        result.push(&value.into());
    }
    result.into()
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn update_web_window<R>(
    update: impl FnOnce(&mut KazumiGXView, &mut kgx::Window, &mut kgx::Context<KazumiGXView>) -> R,
) -> Result<R, wasm_bindgen::JsValue> {
    WEB_APP.with(|app| {
        let app = app.borrow();
        let app = app
            .as_ref()
            .ok_or_else(|| wasm_bindgen::JsValue::from_str("KazumiGX web is not initialized"))?;
        app.update(|cx| {
            WEB_WINDOW.with(|window| {
                let window = (*window.borrow()).ok_or_else(|| {
                    wasm_bindgen::JsValue::from_str("KazumiGX web window is not ready")
                })?;
                window
                    .update(cx, update)
                    .map_err(|error| wasm_bindgen::JsValue::from_str(&error.to_string()))
            })
        })
    })
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn update_web_window_without_view<R>(
    update: impl FnOnce(&mut kgx::Window, &mut kgx::App) -> R,
) -> Result<R, wasm_bindgen::JsValue> {
    WEB_APP.with(|app| {
        let app = app.borrow();
        let app = app
            .as_ref()
            .ok_or_else(|| wasm_bindgen::JsValue::from_str("KazumiGX web is not initialized"))?;
        app.update(|cx| {
            WEB_WINDOW.with(|window| {
                let window = (*window.borrow()).ok_or_else(|| {
                    wasm_bindgen::JsValue::from_str("KazumiGX web window is not ready")
                })?;
                kgx::AnyWindowHandle::from(window)
                    .update(cx, move |_view, window, cx| update(window, cx))
                    .map_err(|error| wasm_bindgen::JsValue::from_str(&error.to_string()))
            })
        })
    })
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn notify_web() {
    if let Err(error) = update_web_window(|_view, _window, cx| cx.notify()) {
        if WEB_WINDOW.with(|window| window.borrow().is_some()) {
            log::error!("Failed to invalidate the KazumiGX web window: {error:?}");
        }
    }
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn web_event_callback(callback: js_sys::Function) -> EventCallback {
    Rc::new(move |payload| {
        let Ok(json) = serde_json::to_string(&payload) else {
            log::error!("Failed to serialize KazumiGX browser event");
            return;
        };
        let Ok(payload) = js_sys::JSON::parse(&json) else {
            log::error!("Failed to create KazumiGX browser event object");
            return;
        };
        let callback = callback.clone();
        let task = wasm_bindgen::closure::Closure::once_into_js(move || {
            if let Err(error) = callback.call2(
                &wasm_bindgen::JsValue::UNDEFINED,
                &wasm_bindgen::JsValue::NULL,
                &payload,
            ) {
                log::error!("KazumiGX browser event callback failed: {error:?}");
            }
        });
        let task: js_sys::Function = task.unchecked_into();
        if let Some(window) = web_sys::window() {
            window.queue_microtask(&task);
        }
    })
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = KazumiGXRenderer)]
pub struct WebKazumiGXRenderer {
    tree: Arc<Mutex<RetainedTree>>,
    selection: SharedSelection,
    event_callback: EventCallback,
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
#[wasm_bindgen::prelude::wasm_bindgen(js_class = KazumiGXRenderer)]
impl WebKazumiGXRenderer {
    #[wasm_bindgen::prelude::wasm_bindgen(constructor)]
    pub fn new(event_callback: js_sys::Function) -> Self {
        Self {
            tree: Arc::new(Mutex::new(RetainedTree::new())),
            selection: SharedSelection::default(),
            event_callback: web_event_callback(event_callback),
        }
    }

    pub fn init(&self, options: wasm_bindgen::JsValue) -> Result<(), wasm_bindgen::JsValue> {
        use kgx_platform::WebBackendPreference;
        let preference = if options.is_null() || options.is_undefined() {
            wasm_bindgen::JsValue::UNDEFINED
        } else {
            js_sys::Reflect::get(&options, &wasm_bindgen::JsValue::from_str("webBackend"))?
        };
        let backend = match preference.as_string().as_deref() {
            None if preference.is_undefined() => WebBackendPreference::Auto,
            Some("auto") => WebBackendPreference::Auto,
            Some("webgpu") => WebBackendPreference::WebGpu,
            Some("webgl2") => WebBackendPreference::WebGl,
            _ => return Err(wasm_bindgen::JsValue::from_str("Invalid KazumiGX webBackend")),
        };
        start_web_app(
            self.tree.clone(),
            self.selection.clone(),
            self.event_callback.clone(),
            backend,
        )
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = applyBatch)]
    pub fn apply_batch(
        &self,
        json: String,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let mut tree = self.tree.lock().unwrap();
        let destroyed = apply_batch_to_tree(&mut tree, json.as_bytes())
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        let dirty = tree.take_dirty();
        drop(tree);
        if dirty {
            notify_web();
        } else {
            crate::perf::record_noop_batch();
        }
        Ok(web_number_array(destroyed))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = isInitialized)]
    pub fn is_initialized(&self) -> bool {
        WEB_APP.with(|app| app.borrow().is_some())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = requiresTick)]
    pub fn requires_tick(&self) -> bool {
        false
    }

    pub fn tick(&self) {}

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getWindowSize)]
    pub fn get_window_size(&self) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let window = web_sys::window()
            .ok_or_else(|| wasm_bindgen::JsValue::from_str("Browser window is unavailable"))?;
        let size = js_sys::Object::new();
        js_sys::Reflect::set(&size, &"width".into(), &window.inner_width()?)?;
        js_sys::Reflect::set(&size, &"height".into(), &window.inner_height()?)?;
        Ok(size.into())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getWindowInsets)]
    pub fn get_window_insets(&self) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let insets = update_web_window(|_view, window, _cx| window.insets())?;
        window_insets_js(insets)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setWindowTitle)]
    pub fn set_window_title(&self, title: String) -> Result<(), wasm_bindgen::JsValue> {
        update_web_window(move |view, _window, cx| {
            view.window_title = title;
            cx.notify();
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = promptForPaths)]
    pub fn prompt_for_paths(&self, _options: wasm_bindgen::JsValue) -> js_sys::Promise {
        js_sys::Promise::reject(
            &js_sys::Error::new("promptForPaths is not supported on the web").into(),
        )
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = focusElement)]
    pub fn focus_element(&self, element_id: f64) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        PENDING_FOCUS_ELEMENT.with(|pending| *pending.borrow_mut() = Some(id));
        notify_web();
        Ok(())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = focusNext)]
    pub fn focus_next(&self) -> Result<(), wasm_bindgen::JsValue> {
        update_web_window(|_view, window, cx| window.focus_next(cx))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = focusPrevious)]
    pub fn focus_previous(&self) -> Result<(), wasm_bindgen::JsValue> {
        update_web_window(|_view, window, cx| window.focus_prev(cx))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getFocusedElementId)]
    pub fn get_focused_element_id(&self) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let id = update_web_window(|view, window, _cx| view.focused_element_id(window))?;
        Ok(match id {
            Some(id) => wasm_bindgen::JsValue::from_f64(id as f64),
            None => wasm_bindgen::JsValue::NULL,
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = focusNextWithin)]
    pub fn focus_next_within(&self, element_id: f64) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        update_web_window(move |view, window, cx| {
            view.focus_next_within(id, window, cx);
            cx.notify();
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = focusPreviousWithin)]
    pub fn focus_previous_within(&self, element_id: f64) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        update_web_window(move |view, window, cx| {
            view.focus_previous_within(id, window, cx);
            cx.notify();
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setWindowKeyEvents)]
    pub fn set_window_key_events(
        &self,
        key_down: bool,
        key_up: bool,
        event_id: f64,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let event_id = web_element_id(event_id)?;
        // Graphics init is async. createRoot() sets this before WEB_WINDOW exists.
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            PENDING_WINDOW_KEY_EVENTS.with(|pending| {
                *pending.borrow_mut() = Some((key_down, key_up, event_id));
            });
            return Ok(());
        }
        update_web_window(move |view, _window, cx| {
            view.window_key_down = key_down;
            view.window_key_up = key_up;
            view.window_key_event_id = event_id;
            cx.notify();
        })
    }

    pub fn blur(&self) -> Result<(), wasm_bindgen::JsValue> {
        update_web_window(|_view, window, _cx| window.blur())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setWindowSelectionChange)]
    pub fn set_window_selection_change(
        &self,
        enabled: bool,
        event_id: f64,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let event_id = web_element_id(event_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            PENDING_WINDOW_SELECTION_CHANGE.with(|pending| {
                *pending.borrow_mut() = Some((enabled, event_id));
            });
            return Ok(());
        }
        update_web_window(move |view, _window, cx| {
            view.set_selection_change_listener(enabled, event_id);
            cx.notify();
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getSelectedText)]
    pub fn get_selected_text(&self) -> wasm_bindgen::JsValue {
        self.selection
            .lock()
            .selected_text()
            .map_or(wasm_bindgen::JsValue::NULL, |value| {
                wasm_bindgen::JsValue::from_str(&value)
            })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = clearSelection)]
    pub fn clear_selection(&self) {
        self.selection.lock().clear();
        notify_web();
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = scrollTo)]
    pub fn scroll_to(&self, element_id: f64, x: f64, y: f64) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(());
        }
        update_web_window(move |view, window, cx| {
            view.scroll_to_offset(id, x as f32, y as f32);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = scrollToItem)]
    pub fn scroll_to_item(
        &self,
        element_id: f64,
        index: f64,
        offset_in_item: Option<f64>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(());
        }
        let index = index as usize;
        let offset = offset_in_item.unwrap_or(0.0) as f32;
        update_web_window(move |view, window, cx| {
            view.scroll_to_child(id, index, offset);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = scrollIntoView)]
    pub fn scroll_into_view(&self, element_id: f64) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        update_web_window(move |view, window, cx| {
            if view.scroll_element_into_view(id) {
                cx.notify();
                window.refresh();
            }
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setImagePixels)]
    pub fn set_image_pixels(
        &self,
        element_id: f64,
        width: f64,
        height: f64,
        pixels: js_sys::Uint8Array,
        format: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        let width = raw_dimension_u32(width, "width")
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        let height = raw_dimension_u32(height, "height")
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        let format = crate::custom_elements::img::PixelFormat::parse(format.as_deref())
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        let bytes = pixels.to_vec();
        update_web_window(move |view, window, cx| {
            view.set_image_pixels(id, width, height, bytes, format, window, cx)
                .map_err(|error| wasm_bindgen::JsValue::from_str(&error))
        })?
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setImage)]
    pub fn set_image(
        &self,
        element_id: f64,
        bytes: js_sys::Uint8Array,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        let bytes = bytes.to_vec();
        update_web_window(move |view, window, cx| {
            view.set_encoded_image(id, bytes, window, cx)
                .map_err(|error| wasm_bindgen::JsValue::from_str(&error))
        })?
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getListScrollTop)]
    pub fn get_list_scroll_top(
        &self,
        element_id: f64,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(wasm_bindgen::JsValue::NULL);
        }
        let top = update_web_window(move |view, _, _| view.virtual_list_scroll_top(id))?;
        let Some(top) = top else {
            return Ok(wasm_bindgen::JsValue::NULL);
        };
        Ok(web_number_array(top))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getScrollOffset)]
    pub fn get_scroll_offset(
        &self,
        element_id: f64,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(wasm_bindgen::JsValue::NULL);
        }
        let offset = update_web_window(move |view, _, _| view.scroll_offset(id))?;
        let Some([x, y]) = offset else {
            return Ok(wasm_bindgen::JsValue::NULL);
        };
        Ok(web_number_array([x, y]))
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getScrollState)]
    pub fn get_scroll_state(
        &self,
        scroll_id: String,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(wasm_bindgen::JsValue::NULL);
        }
        let state = update_web_window(move |view, _, _| {
            crate::scroll_state::get_scroll_state_by_id(&view.scroll_registry, &scroll_id)
        })?;
        let Some(state) = state else {
            return Ok(wasm_bindgen::JsValue::NULL);
        };
        let json = serde_json::to_string(&state).map_err(|error| {
            wasm_bindgen::JsValue::from_str(&format!("Failed to serialize scroll state: {error}"))
        })?;
        js_sys::JSON::parse(&json)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = scrollToId)]
    pub fn scroll_to_id(
        &self,
        scroll_id: String,
        x: f64,
        y: f64,
    ) -> Result<bool, wasm_bindgen::JsValue> {
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            return Ok(false);
        }
        update_web_window(move |view, window, cx| {
            let moved = crate::scroll_state::scroll_to_by_id(&view.scroll_registry, &scroll_id, x, y);
            if moved {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            moved
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setMotionValue)]
    pub fn set_motion_value(&self, id: String, value: f64) -> Result<(), wasm_bindgen::JsValue> {
        if crate::motion_values::set_motion_value(&id, value, web_time::Instant::now()) {
            notify_web();
        }
        Ok(())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getMotionValue)]
    pub fn get_motion_value(&self, id: String) -> Option<f64> {
        crate::motion_values::get_motion_value(&id)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = animateMotionValue)]
    pub fn animate_motion_value(
        &self,
        id: String,
        spec_json: String,
    ) -> Result<(), wasm_bindgen::JsValue> {
        crate::motion_values::animate_motion_value(&id, &spec_json, web_time::Instant::now())
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        notify_web();
        Ok(())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = configureMotionValue)]
    pub fn configure_motion_value(
        &self,
        id: String,
        config_json: String,
    ) -> Result<(), wasm_bindgen::JsValue> {
        crate::motion_values::configure_motion_value(&id, &config_json, web_time::Instant::now())
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        notify_web();
        Ok(())
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getAutomationTree)]
    pub fn get_automation_tree(&self) -> Result<String, wasm_bindgen::JsValue> {
        notify_web();
        let bounds = if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            HashMap::new()
        } else { update_web_window(|_, window, _| crate::automation::all_bounds(window))? };
        let tree = self.tree.lock().unwrap();
        serde_json::to_string(&tree.to_automation_json(&bounds)).map_err(|error| {
            wasm_bindgen::JsValue::from_str(&format!("JSON serialization failed: {error}"))
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getElementBounds)]
    pub fn get_element_bounds(
        &self,
        element_id: f64,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) { return Ok(wasm_bindgen::JsValue::NULL); }
        let Some(bounds) = update_web_window(move |_, window, _| crate::automation::get_bounds(window, id))? else {
            return Ok(wasm_bindgen::JsValue::NULL);
        };
        element_bounds_js(bounds)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getLayoutBounds)]
    pub fn get_layout_bounds(
        &self,
        element_id: f64,
    ) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
        let id = web_element_id(element_id)?;
        if WEB_WINDOW.with(|window| window.borrow().is_none()) { return Ok(wasm_bindgen::JsValue::NULL); }
        let Some(bounds) = update_web_window(move |view, window, _| view.layout_bounds(id, window))? else {
            return Ok(wasm_bindgen::JsValue::NULL);
        };
        element_bounds_js(bounds)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getAllText)]
    pub fn get_all_text(&self) -> wasm_bindgen::JsValue {
        let tree = self.tree.lock().unwrap();
        let mut texts = Vec::new();
        if let Some(root_id) = tree.root_id {
            collect_text(root_id, &tree, &mut texts);
        }
        web_string_array(texts)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getPaintedText)]
    pub fn get_painted_text(&self) -> wasm_bindgen::JsValue {
        if WEB_WINDOW.with(|window| window.borrow().is_none()) { return web_string_array(Vec::new()); }
        match update_web_window(|_, window, _| crate::text::painted_text(window)) {
            Ok(text) => web_string_array(text),
            Err(error) => { log::error!("Failed to read painted text: {error:?}"); web_string_array(Vec::new()) }
        }
    }

    /// The same array of objects the napi build returns.
    ///
    /// Through `serde_json` and `JSON.parse`, not `serde-wasm-bindgen`: this is
    /// a test-only API, and both crates here are already dependencies. Building
    /// the nested value by hand with `js_sys` is 20 lines of noise.
    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getPaintedHighlights)]
    pub fn get_painted_highlights(&self) -> wasm_bindgen::JsValue {
        if WEB_WINDOW.with(|window| window.borrow().is_none()) { return js_sys::Array::new().into(); }
        let painted = match update_web_window(|_, window, _| crate::text::painted_highlights(window)) {
            Ok(painted) => painted,
            Err(error) => { log::error!("Failed to read painted highlights: {error:?}"); return wasm_bindgen::JsValue::NULL; }
        };
        let matches: Vec<crate::element_tree::HighlightMatch> = painted
            .into_iter()
            .map(Into::into)
            .collect();
        serde_json::to_string(&matches)
            .ok()
            .and_then(|json| js_sys::JSON::parse(&json).ok())
            .unwrap_or(wasm_bindgen::JsValue::NULL)
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = simulateClick)]
    pub fn simulate_click(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        update_web_window_without_view(move |window, cx| {
            crate::automation::dispatch_click(window, cx, x, y, button.unwrap_or(0), modifiers);
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = simulateMouseDown)]
    pub fn simulate_mouse_down(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        update_web_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_down(
                window,
                cx,
                x,
                y,
                button.unwrap_or(0),
                modifiers,
            );
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = simulateMouseUp)]
    pub fn simulate_mouse_up(
        &self,
        x: f64,
        y: f64,
        button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        update_web_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_up(window, cx, x, y, button.unwrap_or(0), modifiers);
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = simulateMouseMove)]
    pub fn simulate_mouse_move(
        &self,
        x: f64,
        y: f64,
        pressed_button: Option<u32>,
        modifiers: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        update_web_window_without_view(move |window, cx| {
            crate::automation::dispatch_mouse_move(window, cx, x, y, pressed_button, modifiers);
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = simulateScrollWheel)]
    pub fn simulate_scroll_wheel(
        &self,
        x: f64,
        y: f64,
        delta_x: f64,
        delta_y: f64,
        modifiers: Option<String>,
        touch_phase: Option<String>,
    ) -> Result<(), wasm_bindgen::JsValue> {
        let modifiers = crate::automation::parse_modifiers(modifiers.as_deref());
        let phase = crate::automation::parse_touch_phase(touch_phase.as_deref());
        update_web_window_without_view(move |window, cx| {
            crate::automation::dispatch_scroll_wheel_with_phase(
                window, cx, x, y, delta_x, delta_y, modifiers, phase,
            );
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = clockPause)]
    pub fn clock_pause(&self) -> Result<f64, wasm_bindgen::JsValue> {
        update_web_window(|view, _window, cx| {
            let now_ms = view.clock.pause();
            cx.notify();
            now_ms
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = clockSet)]
    pub fn clock_set(&self, now_ms: f64) -> Result<f64, wasm_bindgen::JsValue> {
        update_web_window(move |view, _window, cx| {
            let now_ms = view.clock.set_ms(now_ms);
            cx.notify();
            now_ms
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = clockFastForward)]
    pub fn clock_fast_forward(&self, delta_ms: f64) -> Result<f64, wasm_bindgen::JsValue> {
        update_web_window(move |view, _window, cx| {
            let now_ms = view.clock.fast_forward_ms(delta_ms);
            cx.notify();
            now_ms
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = clockResume)]
    pub fn clock_resume(&self) -> Result<f64, wasm_bindgen::JsValue> {
        update_web_window(|view, _window, cx| {
            let now_ms = view.clock.resume();
            cx.notify();
            now_ms
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = setDebugFrameOverlay)]
    pub fn set_debug_frame_overlay(&self, mode: String) -> Result<String, wasm_bindgen::JsValue> {
        let mode = parse_debug_frame_overlay_mode_str(&mode)
            .map_err(|error| wasm_bindgen::JsValue::from_str(&error))?;
        // Graphics init is async. render() sets the overlay before WEB_WINDOW exists.
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            PENDING_DEBUG_OVERLAY.with(|pending| *pending.borrow_mut() = Some(mode));
            return Ok(debug_frame_overlay_mode_name(mode).to_string());
        }
        update_web_window(move |_view, window, cx| {
            window.set_debug_frame_overlay_mode(mode);
            cx.notify();
            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).to_string()
        })
    }

    #[wasm_bindgen::prelude::wasm_bindgen(js_name = getDebugFrameOverlay)]
    pub fn get_debug_frame_overlay(&self) -> Result<String, wasm_bindgen::JsValue> {
        if WEB_WINDOW.with(|window| window.borrow().is_none()) {
            let pending = PENDING_DEBUG_OVERLAY.with(|pending| *pending.borrow());
            return Ok(debug_frame_overlay_mode_name(
                pending.unwrap_or(kgx::DebugFrameOverlayMode::Hidden),
            )
            .to_string());
        }
        update_web_window(|_view, window, _cx| {
            debug_frame_overlay_mode_name(window.debug_frame_overlay_mode()).to_string()
        })
    }
}

#[cfg(feature = "napi-binding")]
impl Drop for KazumiGXRenderer {
    fn drop(&mut self) {
        // The frame wake hook is shared by every window; the last renderer clears it.
        #[cfg(target_os = "macos")]
        if *self.initialized.lock().unwrap() && crate::windowing::release_renderer(&self.window) {
            EMBEDDED_PLATFORM
                .try_with(|platform| {
                    if let Some(platform) = platform.borrow().as_ref() {
                        platform.set_wake_hook(None);
                    }
                })
                .ok();
        }
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        self.ui_commands.lock().unwrap().take();
    }
}

// ── KGX View ────────────────────────────────────────────────────────

/// The root view of a KazumiGX window. Custom elements render with its
/// `Context`, so they can create entities, focus handles and subscriptions.
pub struct KazumiGXView {
    pub(crate) tree: Arc<Mutex<RetainedTree>>,
    pub(crate) event_callback: Option<EventCallback>,
    pub(crate) window_title: String,
    pub(crate) window_key_down: bool,
    pub(crate) window_key_up: bool,
    pub(crate) window_key_event_id: u64,
    pub(crate) window_selection_change: bool,
    pub(crate) window_selection_event_id: u64,
    /// Last identity delivered through `selectionChange`. Only written once an
    /// event is really queued, so adding the listener later still reports.
    reported_selection: Option<u64>,
    /// Persistent FocusHandles keyed by element ID.
    /// Created lazily for elements with keyboard or focus/blur listeners.
    /// Handles persist across renders so KGX maintains focus state.
    pub(crate) focus_handles: HashMap<u64, kgx::FocusHandle>,
    focus_id_to_element: rustc_hash::FxHashMap<kgx::FocusId, u64>,
    focus_revision: Option<u64>,
    host_styles: crate::style::cache::HostStyles,
    viewport: crate::viewport::ViewportCache,
    pending_focus_element: Option<PendingFocus>,
    /// Active focus/blur subscriptions keyed by element and event type.
    pub(crate) focus_subscriptions: HashMap<(u64, String), kgx::Subscription>,
    /// Registry for custom element types (input, editor, diff, etc.).
    /// Stores factories (one per type) and live instances (one per element ID).
    pub(crate) custom_registry: CustomElementRegistry,
    /// Persistent ScrollHandles keyed by element ID.
    /// Created lazily for elements with overflow: "scroll" (or per-axis scroll).
    /// Handles persist across renders so KGX maintains scroll offset state.
    pub(crate) scroll_handles: HashMap<u64, kgx::ScrollHandle>,
    pub(crate) scroll_registry: crate::scroll_state::ScrollRegistry,
    /// Applied after the next child splice; only this view may drain the queue.
    pending_virtual_list_scrolls: RefCell<HashMap<u64, kgx::ListOffset>>,
    /// Native animation clocks keyed by retained element ID.
    pub(crate) motion_states: HashMap<u64, crate::motion::MotionState>,
    motion_revision: Option<u64>,
    motion_active: bool,
    /// Asks for the next picture of the motions that need no picture in every frame.
    motion_step_task: Option<kgx::Task<()>>,
    pruned_removal_revision: Option<u64>,
    pruned_event_revision: Option<u64>,
    /// Live text selection, shared with the paint closures and the napi methods.
    pub(crate) selection: SharedSelection,
    /// Where each finished frame is published for the JS thread. Only set when
    /// the UI thread is not the JS thread (Windows and Linux).
    pub(crate) painted_frame: Option<crate::automation::SharedPaintedFrame>,
    /// Persistent measurement and scroll state for React-backed virtual lists.
    virtual_lists: HashMap<u64, VirtualListEntry>,
    /// Latest pointer sample and list during selection edge scrolling.
    selection_drag_position: Option<kgx::Point<kgx::Pixels>>,
    selection_scroll_list: Option<u64>,
    selection_scroll_task: Option<kgx::Task<()>>,
    /// Motion / review clock. Live wall time unless automation freezes it.
    pub(crate) clock: crate::automation::AutomationClock,
    /// Resolved `highlight` state, keyed by the element that declared it.
    /// Empty in every app that does not use search.
    highlights: HashMap<u64, HighlightCacheEntry>,
    /// What `onLayout` and `onScrollChange` last reported, for the elements that
    /// have the listener. Shared with the paint closures that compare against it.
    paint_reports: SharedPaintReports,
    /// Primary mouse-down targets for click gesture matching across frames.
    click_press: SharedClickPress,
    /// Persistent KGX prepaint/paint replay records for background and interior subtrees.
    subtree_cache: crate::cache::subtree::SharedSubtreeCache,
    /// Tracks recent scroll offset changes so edge-fade transitions finish before freezing a scroller.
    scroll_activity_ms: rustc_hash::FxHashMap<u64, (u32, u32, f64)>,
}

#[derive(Default)]
pub(crate) struct ClickPressState {
    pressed: HashSet<u64>,
    releasing: HashSet<u64>,
    /// Pressed through a child that blocks the pointer.
    covered: HashSet<u64>,
    drag_targets: Vec<u64>,
    handled_this_event: HashSet<u64>,
}

impl ClickPressState {
    pub(crate) fn begin_press(&mut self) {
        self.pressed.clear();
        self.releasing.clear();
        self.covered.clear();
        self.drag_targets.clear();
        self.handled_this_event.clear();
    }

    pub(crate) fn record_press(&mut self, id: u64) {
        self.pressed.insert(id);
    }

    pub(crate) fn record_covered(&mut self, id: u64) {
        self.covered.insert(id);
    }

    pub(crate) fn was_covered(&self, id: u64) -> bool {
        self.covered.contains(&id)
    }

    /// Ends the click of this release for the elements around the one that stopped it. The
    /// mouse-up itself goes on, as in a browser, so what is pressed around it is let go.
    pub(crate) fn stop_click(&mut self) {
        self.releasing.clear();
    }

    pub(crate) fn record_drag_target(&mut self, id: u64) {
        if !self.drag_targets.contains(&id) {
            self.drag_targets.push(id);
        }
    }

    pub(crate) fn begin_move(&mut self) {
        self.handled_this_event.clear();
    }

    pub(crate) fn mark_handled(&mut self, id: u64) {
        self.handled_this_event.insert(id);
    }

    pub(crate) fn begin_release(&mut self) {
        self.releasing = std::mem::take(&mut self.pressed);
        self.handled_this_event.clear();
    }

    pub(crate) fn was_pressed(&self, id: u64) -> bool {
        self.releasing.contains(&id)
    }
}

pub(crate) type SharedClickPress = Rc<RefCell<ClickPressState>>;

#[derive(Default)]
pub(crate) struct PaintReports {
    /// Border-box size last delivered through `onLayout`.
    sizes: HashMap<u64, (f32, f32)>,
    /// Scroll offset last seen for `onScrollChange`. Recorded on the first paint
    /// without an event, so only movement is reported.
    scrolls: HashMap<u64, (f32, f32)>,
    contents: HashMap<u64, (f32, f32)>,
}

pub(crate) type SharedPaintReports = Rc<RefCell<PaintReports>>;

/// Two-level cache for one element's `highlight`.
///
/// The group list is keyed by `search_revision`, which a query change does NOT
/// move, so typing in a find bar never re-walks or re-folds text. The matches
/// are additionally keyed by the matcher hash, which excludes `activeIndex` and
/// the colours, so moving the find cursor only re-colours what it already found.
///
/// Do not key the group list on `subtree_revision`: `highlight` is a custom
/// prop, so every keystroke moves that revision and the cache would do nothing.
/// `highlight_cache_tests` at the bottom of this file compares `Arc` identity
/// and fails if either level regresses. A timing budget does not catch it: on
/// the 1000-turn chat the broken version is 2.7ms against 1.9ms.
struct HighlightCacheEntry {
    revision: u64,
    groups: Arc<crate::text::GroupList>,
    matcher_hash: u64,
    /// The spec plus the located matches. Ordinals and colours are decided at
    /// paint, so a colour or `activeIndex` change reuses this whole value.
    context: Arc<crate::text::HighlightContext>,
    /// Last identity delivered through `onHighlight`. Only written once an
    /// event is really queued, so adding the listener later still reports.
    reported: Option<u64>,
}

fn emit_motion_settled(
    callback: &Option<EventCallback>,
    tree: &crate::retained_tree::RetainedTree,
    completions: &[(u64, u64)],
) {
    for &(id, generation) in completions {
        let Some(element) = tree.elements.get(&id) else {
            continue;
        };
        if !element.events().contains("motionComplete") {
            continue;
        }
        emit_event_full(callback, id, "motionComplete", |payload| {
            payload.motion_generation = Some(generation as f64);
        });
    }
}

struct MotionSyncResult {
    any_active: bool,
    settled: Vec<(u64, u64)>,
    active_ids: rustc_hash::FxHashSet<u64>,
    any_active_with_listener: bool,
    /// How long the picture of all of them may stay.
    step: Duration,
}

fn sync_motion_states(
    tree: &crate::retained_tree::RetainedTree,
    states: &mut HashMap<u64, crate::motion::MotionState>,
    now: web_time::Instant,
) -> MotionSyncResult {
    states.retain(|id, _| tree.motion_ids.contains(id));
    let mut active = false;
    let mut settled = Vec::new();
    let mut active_ids = rustc_hash::FxHashSet::default();
    let mut any_active_with_listener = false;
    let mut step: Option<Duration> = None;

    for &id in &tree.motion_ids {
        let Some(element) = tree.elements.get(&id) else {
            continue;
        };
        let Some(source) = element.custom_props().get("motion") else {
            continue;
        };
        let state = match states.entry(id) {
            std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
            std::collections::hash_map::Entry::Vacant(entry) => {
                match crate::motion::MotionState::new(source, now) {
                    Ok(state) => entry.insert(state),
                    Err(error) => {
                        log::warn!("Invalid motion description for element {id}: {error}");
                        entry.insert(crate::motion::MotionState::invalid(source, now))
                    }
                }
            }
        };
        if let Err(error) = state.sync(source, now) {
            log::warn!("Invalid motion update for element {id}: {error}");
        }
        let frame = state.frame(now);
        if frame.active {
            active = true;
            step = Some(step.map_or(frame.step, |step| step.min(frame.step)));
            active_ids.insert(id);
            if element.events().contains("motionComplete") {
                any_active_with_listener = true;
            }
        }
        if frame.just_settled {
            settled.push((id, frame.generation));
        }
    }

    MotionSyncResult {
        any_active: active,
        settled,
        active_ids,
        any_active_with_listener,
        step: step.unwrap_or_default(),
    }
}

/// A step that ends within a frame of the screen saves no picture.
const SHORTEST_MOTION_STEP: Duration = Duration::from_millis(17);
/// The next picture is asked for a little early, so that it is ready for the frame it is meant for.
const MOTION_STEP_LEAD: Duration = Duration::from_millis(6);

impl KazumiGXView {
    /// Asks for the next picture of what moves: in the next frame, or after `step` when nothing
    /// goes far enough before.
    fn ask_for_motion(&mut self, step: Duration, window: &kgx::Window, cx: &mut kgx::Context<Self>) {
        if step <= SHORTEST_MOTION_STEP {
            self.motion_step_task = None;
            window.request_animation_frame();
            return;
        }
        self.motion_step_task = Some(cx.spawn(async move |view, cx| {
            cx.background_executor().timer(step - MOTION_STEP_LEAD).await;
            view.update(cx, |_, cx| cx.notify()).ok();
        }));
    }
}

fn emit_highlight_events(callback: &Option<EventCallback>, events: &[(u64, usize)]) {
    for &(id, total) in events {
        emit_event_full(callback, id, "highlight", |payload| {
            payload.match_count = Some(total as f64);
        });
    }
}

thread_local! {
    /// Bumped once per KGX key dispatch, before any key listener runs.
    static KEYSTROKE_ID: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
    /// Bumped once per KGX pointer / scroll-wheel dispatch in Capture phase.
    static EVENT_DISPATCH_ID: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

fn next_event_dispatch_id() {
    EVENT_DISPATCH_ID.with(|id| id.set(id.get() + 1));
}

fn current_event_dispatch_id() -> f64 {
    EVENT_DISPATCH_ID.with(|id| id.get() as f64)
}

fn custom_prop_matches_event(
    element: &crate::retained_tree::RetainedElement,
    prop_name: &str,
    event_type: &str,
) -> bool {
    match element.custom_props().get(prop_name) {
        Some(serde_json::Value::Bool(v)) => *v,
        Some(serde_json::Value::Array(items)) => items
            .iter()
            .any(|v| v.as_str() == Some(event_type) || v.as_str() == Some("*")),
        Some(serde_json::Value::String(s)) => s == event_type || s == "*",
        _ => false,
    }
}

fn element_prevents_default(
    element: &crate::retained_tree::RetainedElement,
    event_type: &str,
) -> bool {
    custom_prop_matches_event(element, "preventDefaultEvents", event_type)
}

fn element_stops_propagation(
    element: &crate::retained_tree::RetainedElement,
    event_type: &str,
) -> bool {
    custom_prop_matches_event(element, "stopPropagationEvents", event_type)
}

/// Emit a key event stamped with the current dispatch's keystroke id.
///
/// JS handlers run after KGX finished dispatching (the event callback is
/// non-blocking), so they cannot stop KGX propagation. The id lets the JS host
/// group one keystroke's element events and its trailing window event, and
/// apply `preventDefault` / `stopPropagation` across them.
pub(crate) fn emit_key_event(
    callback: &Option<EventCallback>,
    element_id: u64,
    event_type: &str,
    keystroke: &kgx::Keystroke,
    is_held: Option<bool>,
) {
    let keystroke_id = KEYSTROKE_ID.with(|id| id.get());
    emit_event_full(callback, element_id, event_type, |payload| {
        payload.key = Some(keystroke.key.clone());
        payload.key_char = keystroke.key_char.clone();
        payload.is_held = is_held;
        payload.modifiers = Some(keystroke.modifiers.into());
        payload.keystroke_id = Some(keystroke_id as f64);
    });
}

fn next_keystroke_id() {
    KEYSTROKE_ID.with(|id| id.set(id.get() + 1));
}

fn window_key_events(
    callback: Option<EventCallback>,
    key_down: bool,
    key_up: bool,
    event_id: u64,
) -> impl kgx::IntoElement {
    use kgx::prelude::*;

    kgx::canvas(
        |_, _, _| (),
        move |_, _, window, _| {
            // Root capture runs first in KGX's key dispatch, before every
            // element listener, so each keystroke gets a fresh id even when an
            // element later stops propagation.
            let callback_down = callback.clone();
            window.on_root_key_event(move |event: &kgx::KeyDownEvent, phase, _window, _cx| {
                if phase == kgx::DispatchPhase::Capture {
                    next_keystroke_id();
                    return;
                }
                if key_down {
                    emit_key_event(
                        &callback_down,
                        event_id,
                        "windowKeyDown",
                        &event.keystroke,
                        Some(event.is_held),
                    );
                }
                // Tab is a navigation key, never text, like in a browser field.
                // Every element listener already ran; stopping here only keeps
                // the platform from inserting "\t" into the focused <input>
                // and, on the web, keeps focus on KGX's hidden keyboard
                // element. The JS host decides whether focus moves.
                if event.keystroke.key == "tab" {
                    _cx.stop_propagation();
                }
            });
            let callback_up = callback.clone();
            window.on_root_key_event(move |event: &kgx::KeyUpEvent, phase, _window, _cx| {
                if phase == kgx::DispatchPhase::Capture {
                    next_keystroke_id();
                    return;
                }
                if key_up {
                    emit_key_event(&callback_up, event_id, "windowKeyUp", &event.keystroke, None);
                }
            });
        },
    )
    .absolute()
    .w(kgx::px(0.0))
    .h(kgx::px(0.0))
}

/// Resolve one element's `highlight` prop, reusing both cache levels.
///
/// Returns the context, plus the match count when `has_listener` and the result
/// differs from the last one this element reported. Identity, not count:
/// swapping a query for a different one with the same number of hits is still a
/// new result.
fn resolve_highlight(
    cache: &mut HashMap<u64, HighlightCacheEntry>,
    tree: &RetainedTree,
    id: u64,
    value: &serde_json::Value,
    theme: &Theme,
    has_listener: bool,
) -> Option<(Arc<crate::text::HighlightContext>, Option<usize>)> {
    let set = crate::text::HighlightSet::parse(value, theme)?;
    // `search_revision`, NOT `subtree_revision`: `highlight` is a custom prop,
    // so the general revision moves on every keystroke and this cache would
    // never hit for the one case it exists for.
    let revision = tree.elements.get(&id)?.search_revision;
    let matcher_hash = set.matcher_hash();

    let cached = cache
        .get(&id)
        .filter(|entry| entry.revision == revision && entry.matcher_hash == matcher_hash);
    let context = match cached {
        // Nothing moved at all. Returning the same `Arc` keeps the whole
        // subtree's inherited value identical, which the cache tests assert.
        Some(entry) if entry.context.set == set => entry.context.clone(),
        // Same matches, different colours or find cursor: reuse the located
        // matches and swap only the spec. No text is scanned.
        Some(entry) => {
            let context = Arc::new(crate::text::HighlightContext {
                declaration: id,
                set,
                matches: entry.context.matches.clone(),
            });
            cache.get_mut(&id)?.context = context.clone();
            context
        }
        None => {
            let groups = match cache.get(&id) {
                Some(entry) if entry.revision == revision => entry.groups.clone(),
                _ => Arc::new(crate::text::GroupList::collect(tree, id)),
            };
            let context = Arc::new(crate::text::HighlightContext {
                declaration: id,
                matches: Arc::new(crate::text::search::resolve(&groups, &set)),
                set,
            });
            let reported = cache.get(&id).and_then(|entry| entry.reported);
            cache.insert(
                id,
                HighlightCacheEntry {
                    revision,
                    groups,
                    matcher_hash,
                    context: context.clone(),
                    reported,
                },
            );
            context
        }
    };

    if !has_listener {
        return Some((context, None));
    }
    let identity = context.matches.identity();
    let entry = cache.get_mut(&id)?;
    if entry.reported == Some(identity) {
        return Some((context, None));
    }
    entry.reported = Some(identity);
    let total = context.matches.total;
    Some((context, Some(total)))
}

impl KazumiGXView {
    pub(crate) fn new(
        tree: Arc<Mutex<RetainedTree>>,
        event_callback: Option<EventCallback>,
        window_title: String,
        selection: SharedSelection,
    ) -> Self {
        let viewport = crate::viewport::ViewportCache::default();
        let spacers = viewport.spacers.clone();
        Self {
            tree,
            event_callback,
            window_title,
            window_key_down: false,
            window_key_up: false,
            window_key_event_id: 0,
            window_selection_change: false,
            window_selection_event_id: 0,
            reported_selection: None,
            focus_handles: HashMap::new(),
            focus_id_to_element: Default::default(),
            focus_revision: None,
            host_styles: Default::default(),
            viewport,
            pending_focus_element: None,
            focus_subscriptions: HashMap::new(),
            custom_registry: CustomElementRegistry::with_defaults(),
            scroll_handles: HashMap::new(),
            scroll_registry: Default::default(),
            pending_virtual_list_scrolls: Default::default(),
            motion_states: HashMap::new(),
            motion_revision: None,
            motion_active: false,
            motion_step_task: None,
            pruned_removal_revision: None,
            pruned_event_revision: None,
            selection,
            painted_frame: None,
            virtual_lists: HashMap::new(),
            selection_drag_position: None,
            selection_scroll_list: None,
            selection_scroll_task: None,
            clock: crate::automation::AutomationClock::new(),
            highlights: HashMap::new(),
            paint_reports: SharedPaintReports::default(),
            click_press: SharedClickPress::default(),
            subtree_cache: std::rc::Rc::new(RefCell::new(crate::cache::subtree::SubtreeCache::new(
                spacers,
            ))),
            scroll_activity_ms: Default::default(),
        }
    }

    pub(crate) fn set_live_image(
        &mut self,
        id: u64,
        image: std::sync::Arc<kgx::RenderImage>,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> std::result::Result<(), String> {
        {
            let tree = self.tree.lock().unwrap();
            let element = tree
                .elements
                .get(&id)
                .ok_or_else(|| format!("Unknown element id {id}"))?;
            if element.element_type != "img" {
                return Err(format!(
                    "setImage is only valid on <img>, got <{}>",
                    element.element_type
                ));
            }
        }
        let new_size = image.size(0);
        let previous = self.custom_registry.set_live_image(id, image)?;
        let same_size = previous
            .as_ref()
            .is_some_and(|prev| prev.size(0) == new_size);
        {
            let mut tree = self.tree.lock().unwrap();
            if same_size {
                tree.mark_paint_changed(id);
            } else {
                tree.mark_render_changed(id);
            }
        }
        if let Some(previous) = previous {
            window.drop_image(previous).ok();
        }
        cx.notify();
        if !same_size || !kgx::incremental_rendering_enabled() {
            window.refresh();
        }
        Ok(())
    }

    pub(crate) fn set_image_pixels(
        &mut self,
        id: u64,
        width: u32,
        height: u32,
        bytes: Vec<u8>,
        format: crate::custom_elements::img::PixelFormat,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> std::result::Result<(), String> {
        let image =
            crate::custom_elements::img::render_image_from_pixels(width, height, bytes, format)?;
        self.set_live_image(id, image, window, cx)
    }

    pub(crate) fn set_encoded_image(
        &mut self,
        id: u64,
        bytes: Vec<u8>,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> std::result::Result<(), String> {
        let image = crate::custom_elements::img::render_image_from_encoded(
            bytes,
            cx.svg_renderer(),
        )?;
        self.set_live_image(id, image, window, cx)
    }

    pub(crate) fn scroll_element_into_view(&self, id: u64) -> bool {
        let Some((scroller_id, child_index)) = self.scroll_target(id) else {
            return false;
        };
        if self.scroll_virtual_list_to_item(scroller_id, child_index, 0.0) {
            return true;
        }
        if let Some(handle) = self.scroll_handles.get(&scroller_id) {
            handle.scroll_to_item(child_index);
            return true;
        }
        false
    }

    /// See `getLayoutBounds`.
    pub(crate) fn layout_bounds(
        &mut self,
        id: u64,
        window: &kgx::Window,
    ) -> Option<crate::automation::ElementBounds> {
        crate::automation::get_bounds(window, id).or_else(|| {
            let tree = self.tree.lock().unwrap();
            let bounds = self.viewport.place(id, &tree, &self.scroll_handles)?;
            Some(crate::automation::ElementBounds::from_kgx(bounds))
        })
    }

    fn scroll_target(&self, id: u64) -> Option<(u64, usize)> {
        let tree = self.tree.lock().unwrap();
        let mut current = id;
        loop {
            let element = tree.elements.get(&current)?;
            let parent_id = element.parent?;
            let parent = tree.elements.get(&parent_id)?;
            let index = parent.children.iter().position(|child| *child == current)?;
            if let Some(entry) = self.virtual_lists.get(&parent_id) {
                return Some((parent_id, entry.logical_index_of(current)?));
            }
            if self.scroll_handles.contains_key(&parent_id) {
                return Some((parent_id, index));
            }
            current = parent_id;
        }
    }

    pub(crate) fn set_selection_change_listener(&mut self, enabled: bool, event_id: u64) {
        self.window_selection_change = enabled;
        self.window_selection_event_id = event_id;
        self.reported_selection = None;
    }

    /// Emit `selectionChange` when the selected range set changed this frame.
    ///
    /// Reads the same `SelectionState` as `getSelectedText`. Keyed on identity
    /// so an unchanged frame does not emit. Empty on mount is not a change.
    /// `reported_selection` is written only when an event is queued, so adding
    /// `onSelectionChange` later still reports a live selection.
    fn emit_selection_change(&mut self, callback: &Option<EventCallback>) {
        if !self.window_selection_change {
            return;
        }
        let selection = self.selection.lock();
        let identity = selection.identity();
        if self.reported_selection == Some(identity) {
            return;
        }
        if identity == 0 && self.reported_selection.is_none() {
            return;
        }
        let value = selection.selected_text();
        drop(selection);
        self.reported_selection = Some(identity);
        emit_event_full(
            callback,
            self.window_selection_event_id,
            "selectionChange",
            |payload| {
                payload.value = value;
            },
        );
    }

    fn build_virtual_child(
        &mut self,
        list_id: u64,
        index: usize,
        expected_child_id: u64,
        inherited: Inherited,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> kgx::AnyElement {
        use kgx::prelude::*;

        let row_focus_handle = self.virtual_lists.get_mut(&list_id).and_then(|entry| {
            entry.seen_rows.insert(expected_child_id);
            (entry.child_at(index) == Some(expected_child_id))
                .then(|| {
                    index
                        .checked_sub(entry.window_start)
                        .and_then(|offset| entry.row_focus_handles.get(offset).cloned())
                })
                .flatten()
                .flatten()
        });

        let tree_arc = self.tree.clone();
        let tree = tree_arc.lock().unwrap();
        let window_start = self
            .virtual_lists
            .get(&list_id)
            .map(|entry| entry.window_start)
            .unwrap_or(0);
        let child_matches = tree.elements.get(&list_id).and_then(|list| {
            index
                .checked_sub(window_start)
                .and_then(|offset| list.children.get(offset))
        }) == Some(&expected_child_id);
        if !child_matches {
            let height = self
                .virtual_lists
                .get(&list_id)
                .and_then(|entry| entry.config.estimated_item_height)
                .unwrap_or(1.0);
            return unmounted_virtual_row(height);
        }

        let callback = self.event_callback.clone();
        let now = self.clock.now();
        let time_secs = (self.clock.now_ms() / 1000.0) as f32;
        let mv_active = crate::motion_values::tick_motion_values(now);
        let motion_sync =
            if !self.motion_active && self.motion_revision == Some(tree.motion_revision) {
                MotionSyncResult {
                    any_active: false,
                    settled: Vec::new(),
                    active_ids: Default::default(),
                    any_active_with_listener: false,
                    step: Duration::ZERO,
                }
            } else {
                let result = sync_motion_states(&tree, &mut self.motion_states, now);
                self.motion_revision = Some(tree.motion_revision);
                self.motion_active = result.any_active;
                result
            };
        let motion_active = motion_sync.any_active;
        let motion_settled = motion_sync.settled;
        let active_motion_ids = motion_sync.active_ids;
        let offscreen_listener_motion = motion_sync.any_active_with_listener;
        let mut highlight_events = Vec::new();

        // Re-resolve against the tree as it is NOW. kgx calls this during
        // layout and prepaint, after the root render returned, and on Windows
        // and Linux the Node thread can commit new text in between. Reusing the
        // captured ranges would paint a wash over the wrong glyphs, or at a byte
        // offset that is no longer a character boundary.
        let mut inherited = inherited;
        if let Some(declaration) = inherited.highlight.as_ref().map(|ctx| ctx.declaration) {
            inherited.highlight = tree
                .elements
                .get(&declaration)
                .and_then(|element| element.custom_props().get("highlight"))
                .and_then(|value| {
                    resolve_highlight(
                        &mut self.highlights,
                        &tree,
                        declaration,
                        value,
                        &Theme::dark(),
                        false,
                    )
                })
                .map(|(context, _)| context);
        }

        let keyboard_focus = self.keyboard_focus_path(&tree, window, cx);
        let empty_pinned = rustc_hash::FxHashSet::default();
        let empty_scroll_hashes = rustc_hash::FxHashMap::default();
        let mut build_ctx = BuildCtx {
            tree: &tree,
            host_styles: &mut self.host_styles,
            viewport: &mut self.viewport,
            pinned_ancestors: &empty_pinned,
            sticky_ancestors: &empty_pinned,
            viewport_clip: None,
            ancestor_own_hash: 0,
            culling_allowed: false,
            event_callback: &callback,
            focus_handles: &self.focus_handles,
            scroll_handles: &mut self.scroll_handles,
            scroll_registry: &self.scroll_registry,
            pending_virtual_list_scrolls: &self.pending_virtual_list_scrolls,
            custom_registry: &mut self.custom_registry,
            virtual_lists: &mut self.virtual_lists,
            motion_states: &mut self.motion_states,
            now,
            time_secs,
            selection: self.selection.clone(),
            inherited,
            highlights: &mut self.highlights,
            paint_reports: &self.paint_reports,
            click_press: &self.click_press,
            highlight_events: &mut highlight_events,
            keyboard_focus,
            has_animated_shader: false,
            active_motion_ids: &active_motion_ids,
            has_built_active_motion: false,
            built_elements: 0,
            replayed_elements: 0,
            subtree_cache: &self.subtree_cache,
            kazumigx_view_id: cx.entity_id(),
            weak_view: cx.weak_entity(),
            hoist_portals: false,
            interior_cache_allowed: false,
            layout_clean: false,
            sub_scroll_hashes: &empty_scroll_hashes,
            settling_scroll_ancestors: &empty_pinned,
            focus_hash: 0,
            motion_epoch: 0,
            bg_pointer_hash: 0,
            pointer_branch: &empty_pinned,
            has_blocked_cache_feature: true,
            fallback_root_size: None,
        };
        let child = build_element(expected_child_id, &mut build_ctx, window, cx);
        crate::perf::add_frame_built_elements(build_ctx.built_elements as u64);
        let has_animated_shader = build_ctx.has_animated_shader;
        let has_built_active_motion = build_ctx.has_built_active_motion;
        emit_highlight_events(&callback, &highlight_events);
        emit_motion_settled(&callback, &tree, &motion_settled);
        if has_built_active_motion
            || offscreen_listener_motion
            || (motion_active && active_motion_ids.is_empty())
            || mv_active
            || has_animated_shader
        {
            window.request_animation_frame();
        }
        let Some(focus_handle) = row_focus_handle else {
            return child;
        };
        kgx::div()
            .id(kgx::SharedString::from(format!(
                "__kazumigx_virtual_row_{}_{}",
                list_id, expected_child_id
            )))
            .w_full()
            .track_focus(&focus_handle)
            .child(child)
            .into_any_element()
    }

    pub(crate) fn queue_virtual_list_scroll(
        &self,
        id: u64,
        index: usize,
        offset_in_item: f32,
    ) -> bool {
        if !self.virtual_lists.contains_key(&id) {
            return false;
        }
        self.pending_virtual_list_scrolls.borrow_mut().insert(id, kgx::ListOffset {
            item_ix: index,
            offset_in_item: kgx::px(offset_in_item),
        });
        true
    }

    pub(crate) fn scroll_virtual_list_to_item(
        &self,
        id: u64,
        index: usize,
        offset_in_item: f32,
    ) -> bool {
        if !self.queue_virtual_list_scroll(id, index, offset_in_item) {
            return false;
        }
        emit_event_full(&self.event_callback, id, "visibleRange", |payload| {
            payload.start_index = Some(index as f64);
            payload.end_index = Some((index + 1) as f64);
        });
        true
    }

    /// The list's logical scroll anchor as
    /// `[item_ix, offset_in_item_px, viewport_height_px]`.
    ///
    /// `item_ix == item count` is kgx's at-end sentinel (a bottom-aligned
    /// list resting at its very end); the viewport height is what lets a
    /// caller convert that into a position relative to the trailing rows.
    pub(crate) fn virtual_list_scroll_top(&self, id: u64) -> Option<[f64; 3]> {
        let state = &self.virtual_lists.get(&id)?.state;
        let top = state.logical_scroll_top();
        Some([
            top.item_ix as f64,
            f64::from(f32::from(top.offset_in_item)),
            f64::from(f32::from(state.viewport_bounds().size.height)),
        ])
    }

    pub(crate) fn set_virtual_list_offset(&self, id: u64, x: f32, y: f32) -> bool {
        let Some(entry) = self.virtual_lists.get(&id) else {
            return false;
        };
        entry
            .state
            .set_offset_from_scrollbar(kgx::point(kgx::px(x), kgx::px(y)));
        true
    }

    pub(crate) fn virtual_list_offset(&self, id: u64) -> Option<[f64; 2]> {
        let offset = self
            .virtual_lists
            .get(&id)?
            .state
            .scroll_px_offset_for_scrollbar();
        Some([
            f64::from(f32::from(offset.x)),
            f64::from(f32::from(offset.y)),
        ])
    }

    pub(crate) fn reveal_virtual_list_ancestor(&self, id: u64) -> bool {
        let tree_arc = self.tree.clone();
        let tree = tree_arc.lock().unwrap();
        let mut current = id;
        let location = loop {
            let Some(parent_id) = tree
                .elements
                .get(&current)
                .and_then(|element| element.parent)
            else {
                break None;
            };
            if let Some(entry) = self.virtual_lists.get(&parent_id) {
                break entry.logical_index_of(current).map(|index| (parent_id, index));
            }
            current = parent_id;
        };
        drop(tree);

        let Some((list_id, index)) = location else {
            return false;
        };
        self.scroll_virtual_list_to_item(list_id, index, 0.0)
    }
}

/// Everything `build_element` threads through the tree.
///
/// Split into a struct because the recursion needs eight-plus shared references
/// and adding one more to every call site is how this file rots. `window` and
/// `cx` stay separate parameters: they are `&mut` and kgx reborrows them.
pub(crate) struct BuildCtx<'a> {
    pub tree: &'a RetainedTree,
    host_styles: &'a mut crate::style::cache::HostStyles,
    viewport: &'a mut crate::viewport::ViewportCache,
    pinned_ancestors: &'a rustc_hash::FxHashSet<u64>,
    sticky_ancestors: &'a rustc_hash::FxHashSet<u64>,
    viewport_clip: Option<crate::viewport::ActiveScrollClip>,
    ancestor_own_hash: u64,
    culling_allowed: bool,
    pub event_callback: &'a Option<EventCallback>,
    pub focus_handles: &'a HashMap<u64, kgx::FocusHandle>,
    pub scroll_handles: &'a mut HashMap<u64, kgx::ScrollHandle>,
    scroll_registry: &'a crate::scroll_state::ScrollRegistry,
    pending_virtual_list_scrolls: &'a RefCell<HashMap<u64, kgx::ListOffset>>,
    pub custom_registry: &'a mut CustomElementRegistry,
    virtual_lists: &'a mut HashMap<u64, VirtualListEntry>,
    pub motion_states: &'a mut HashMap<u64, crate::motion::MotionState>,
    pub now: web_time::Instant,
    pub time_secs: f32,
    pub selection: SharedSelection,
    /// Inherited text state, resolved the way CSS inherits it. The renderer's
    /// own theme only seeds the root selection wash; custom elements resolve
    /// their own theme from their `theme` prop.
    pub inherited: Inherited,
    /// Persistent `highlight` caches, keyed by the declaring element.
    highlights: &'a mut HashMap<u64, HighlightCacheEntry>,
    paint_reports: &'a SharedPaintReports,
    pub click_press: &'a SharedClickPress,
    /// `onHighlight` payloads queued during the build.
    ///
    /// Never emitted inline: a handler that calls `setState` repaints, which
    /// would re-enter the build and emit again. They are flushed once the root
    /// build has returned.
    highlight_events: &'a mut Vec<(u64, usize)>,
    /// See `KazumiGXView::keyboard_focus_path`.
    pub keyboard_focus: Option<Arc<[u64]>>,
    /// Any element painted this frame declared an animated custom WGSL shader (`shader.animated = true`).
    pub has_animated_shader: bool,
    /// Element IDs whose motion track is currently active on this frame.
    active_motion_ids: &'a rustc_hash::FxHashSet<u64>,
    /// True if any built (visible/materialized) element on this frame has an active motion.
    pub has_built_active_motion: bool,
    /// Number of retained elements visited by `build_element` during this frame.
    pub built_elements: usize,
    /// Elements in the layers that were replayed instead of built.
    pub replayed_elements: u64,
    subtree_cache: &'a crate::cache::subtree::SharedSubtreeCache,
    kazumigx_view_id: kgx::EntityId,
    weak_view: kgx::WeakEntity<KazumiGXView>,
    hoist_portals: bool,
    interior_cache_allowed: bool,
    /// Whether no layout changed since the last frame.
    layout_clean: bool,
    sub_scroll_hashes: &'a rustc_hash::FxHashMap<u64, u64>,
    settling_scroll_ancestors: &'a rustc_hash::FxHashSet<u64>,
    focus_hash: u64,
    motion_epoch: u64,
    bg_pointer_hash: u64,
    pointer_branch: &'a rustc_hash::FxHashSet<u64>,
    has_blocked_cache_feature: bool,
    fallback_root_size: Option<(u64, kgx::Size<kgx::Pixels>)>,
}

/// Style properties that cascade into descendants.
///
/// Not `Copy`: `highlight` holds an `Arc`. Every call site must clone
/// explicitly, including the deferred `build_virtual_child` callback, which kgx
/// may run more than once per frame.
#[derive(Clone)]
pub(crate) struct Inherited {
    /// False once an ancestor sets `userSelect: "none"`.
    pub selectable: bool,
    /// Selection wash colour for this subtree.
    pub selection_wash: kgx::Hsla,
    /// The nearest ancestor's `highlight`, resolved. `None` in every app that
    /// does not use search. It carries the declaring element id, which is what
    /// a virtual-list row re-resolves against: that row is built after the root
    /// render returns, and on Windows and Linux the Node thread can edit text
    /// in between, so a stale range would paint over the wrong glyphs.
    pub highlight: Option<Arc<crate::text::HighlightContext>>,
}

/// Opacity multiplier for every other focusable element while a control has
/// keyboard focus. Paint only, so it moves nothing.
const KEYBOARD_FOCUS_DIM: f32 = 0.4;

/// Keyboard focus look for a focusable element, applied right after
/// `track_focus` (kgx applies focus refinements only to a tracked element).
///
/// Two independent states. `focusVisible` styles the element while it has
/// keyboard focus, like CSS `:focus-visible`. While another control has
/// keyboard focus and the root asks for `keyboardFocusDim`, the element dims
/// unless its style sets it to `false`.
pub(crate) fn apply_focus_visible<E: kgx::InteractiveElement + kgx::Styled>(
    mut el: E,
    id: u64,
    style: Option<&StyleDesc>,
    keyboard_focus: Option<&[u64]>,
) -> E {
    // kgx runs the refinement eagerly, so borrowing the style is fine.
    if let Some(declared) = style.and_then(|style| style.focus_visible.as_deref()) {
        el = el.focus_visible(|refinement| apply_styles(refinement, declared));
    }
    let opted_out = style.and_then(|style| style.keyboard_focus_dim) == Some(false);
    match keyboard_focus {
        // Opacity applies to the subtree, so the focused element's own
        // focusable ancestors must stay at full opacity too.
        Some(path) if !opted_out && !path.contains(&id) => {
            let base = style.and_then(|style| style.opacity).unwrap_or(1.0) as f32;
            el.opacity(base * KEYBOARD_FOCUS_DIM)
        }
        _ => el,
    }
}

impl Inherited {
    fn root(theme: &Theme) -> Self {
        Self {
            selectable: true,
            selection_wash: theme.selection,
            highlight: None,
        }
    }

    /// Apply the inheritable parts of `style` for the subtree below it.
    fn descend(mut self, style: Option<&StyleDesc>) -> Self {
        let Some(style) = style else { return self };
        match style.user_select.as_deref() {
            Some("none") => self.selectable = false,
            Some("text") | Some("auto") => self.selectable = true,
            _ => {}
        }
        if let Some(color) = style
            .selection_color
            .as_deref()
            .and_then(crate::color::parse_color_rgba)
        {
            self.selection_wash = color.into();
        }
        self
    }
}

fn json_usize(value: &serde_json::Value) -> Option<usize> {
    value
        .as_u64()
        .map(|n| n as usize)
        .or_else(|| {
            value
                .as_f64()
                .filter(|n| *n >= 0.0 && n.is_finite())
                .map(|n| n as usize)
        })
        .or_else(|| value.as_i64().filter(|n| *n >= 0).map(|n| n as usize))
}

fn window_start_from_element(element: &crate::retained_tree::RetainedElement) -> usize {
    element
        .custom_props()
        .get("windowStart")
        .and_then(json_usize)
        .unwrap_or(0)
}

#[derive(Clone, Copy, PartialEq)]
struct VirtualListConfig {
    alignment: kgx::ListAlignment,
    follow_tail: bool,
    overdraw: f32,
    estimated_item_height: Option<f32>,
    item_count: Option<usize>,
}

impl VirtualListConfig {
    fn from_element(element: &crate::retained_tree::RetainedElement) -> Self {
        let prop = |key: &str| element.custom_props().get(key);
        let alignment = match prop("alignment").and_then(serde_json::Value::as_str) {
            Some("bottom") => kgx::ListAlignment::Bottom,
            _ => kgx::ListAlignment::Top,
        };
        let follow_tail = prop("followTail")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false);
        let overdraw = prop("overdraw")
            .and_then(serde_json::Value::as_f64)
            .unwrap_or(512.0)
            .max(0.0) as f32;
        let estimated_item_height = prop("estimatedItemHeight")
            .and_then(serde_json::Value::as_f64)
            .filter(|height| *height > 0.0)
            .map(|height| height as f32);
        let item_count = estimated_item_height.and_then(|_| prop("itemCount").and_then(json_usize));
        Self {
            alignment,
            follow_tail,
            overdraw,
            estimated_item_height,
            item_count,
        }
    }

    fn logical_count(self, child_len: usize) -> usize {
        self.item_count.unwrap_or(child_len)
    }

    fn make_state(
        self,
        item_count: usize,
        focus_handles: &[Option<kgx::FocusHandle>],
    ) -> kgx::ListState {
        let mut state = kgx::ListState::new(item_count, self.alignment, kgx::px(self.overdraw));
        if focus_handles.len() == item_count {
            state.splice_focusable(0..item_count, focus_handles.iter().cloned());
        } else {
            state.splice_focusable(0..item_count, (0..item_count).map(|_| None));
        }
        if let Some(height) = self.estimated_item_height {
            state = state.with_uniform_item_height(kgx::px(height));
        }
        if self.follow_tail {
            state.set_follow_mode(kgx::FollowMode::Tail);
        }
        state
    }
}

struct VirtualListEntry {
    state: kgx::ListState,
    config: VirtualListConfig,
    window_start: usize,
    child_ids: Vec<u64>,
    child_revisions: Vec<u64>,
    row_focus_handles: Vec<Option<kgx::FocusHandle>>,
    seen_rows: HashSet<u64>,
    /// What the rows were last read from. While it stays the same, a frame does not look at them:
    /// a list may have thousands, and most frames only scroll it.
    source: Option<VirtualListSource>,
}

#[derive(PartialEq)]
struct VirtualListSource {
    /// `subtree_revision` of the list, which every change to a row or to their order raises.
    revision: u64,
    config: VirtualListConfig,
    window_start: usize,
    focusable_rows: HashSet<u64>,
}

impl VirtualListEntry {
    fn new(
        config: VirtualListConfig,
        window_start: usize,
        child_ids: Vec<u64>,
        child_revisions: Vec<u64>,
        row_focus_handles: Vec<Option<kgx::FocusHandle>>,
    ) -> Self {
        let item_count = config.logical_count(child_ids.len());
        let state = config.make_state(item_count, &row_focus_handles);
        if row_focus_handles.len() != item_count {
            for (offset, handle) in row_focus_handles.iter().enumerate() {
                if handle.is_some() {
                    let logical = window_start + offset;
                    if logical < item_count {
                        state.splice_focusable(
                            logical..logical + 1,
                            std::iter::once(handle.clone()),
                        );
                    }
                }
            }
        }
        Self {
            state,
            config,
            window_start,
            child_ids,
            child_revisions,
            row_focus_handles,
            seen_rows: HashSet::new(),
            source: None,
        }
    }

    fn child_at(&self, logical_index: usize) -> Option<u64> {
        logical_index
            .checked_sub(self.window_start)
            .and_then(|offset| self.child_ids.get(offset).copied())
    }

    fn logical_index_of(&self, child_id: u64) -> Option<usize> {
        self.child_ids
            .iter()
            .position(|id| *id == child_id)
            .map(|offset| self.window_start + offset)
    }

    fn sync(
        &mut self,
        config: VirtualListConfig,
        window_start: usize,
        child_ids: Vec<u64>,
        child_revisions: Vec<u64>,
        focusable_rows: &HashSet<u64>,
        cx: &mut kgx::Context<KazumiGXView>,
    ) {
        let focus_unchanged = self.child_ids == child_ids
            && self.row_focus_handles.len() == child_ids.len()
            && self
                .child_ids
                .iter()
                .zip(&self.row_focus_handles)
                .all(|(id, handle)| handle.is_some() == focusable_rows.contains(id));
        if self.config == config
            && self.window_start == window_start
            && focus_unchanged
            && self.child_revisions == child_revisions
        {
            return;
        }

        let old_rows: HashMap<u64, (u64, Option<kgx::FocusHandle>)> = self
            .child_ids
            .iter()
            .copied()
            .zip(self.child_revisions.iter().copied())
            .zip(self.row_focus_handles.iter().cloned())
            .map(|((id, revision), focus_handle)| (id, (revision, focus_handle)))
            .collect();
        let row_focus_handles: Vec<Option<kgx::FocusHandle>> = child_ids
            .iter()
            .map(|id| {
                focusable_rows.contains(id).then(|| {
                    old_rows
                        .get(id)
                        .and_then(|(_, focus_handle)| focus_handle.clone())
                        .unwrap_or_else(|| cx.focus_handle())
                })
            })
            .collect();
        if self.config != config {
            let scroll_top = self.state.logical_scroll_top();
            let should_follow =
                config.follow_tail && (!self.config.follow_tail || self.state.is_following_tail());
            let mut replacement = Self::new(
                config,
                window_start,
                child_ids,
                child_revisions,
                row_focus_handles,
            );
            replacement.seen_rows = std::mem::take(&mut self.seen_rows);
            replacement
                .seen_rows
                .retain(|id| replacement.child_ids.contains(id));
            if !should_follow {
                replacement.state.scroll_to(scroll_top);
            }
            *self = replacement;
            return;
        }

        // kgx anchors a list on a logical item, so splicing rows in at the
        // front keeps the rows already on screen and pushes the new ones above
        // the viewport. A browser anchors too, but suppresses it at scrollTop 0,
        // so a prepend is visible. Match the browser: remember a list pinned to
        // the top and put it back after the splice.
        //
        // While the content is shorter than the viewport kgx re-anchors to
        // item 0 every layout, so the drift only appears once the list
        // overflows. That is why `example-app` looked stuck at two rows.
        //
        // The guard is `is_following_tail()`, not `config.follow_tail`: a
        // following list that does not fill its viewport also ends layout
        // anchored at {0, 0}, and `scroll_to` would call `stop_following` on it.
        // Once the user scrolls up to the top, following is already stopped, so
        // a top-aligned `followTail` list still gets the browser behaviour.
        let top = self.state.logical_scroll_top();
        let was_pinned_to_top = matches!(config.alignment, kgx::ListAlignment::Top)
            && !self.state.is_following_tail()
            && top.item_ix == 0
            && top.offset_in_item <= kgx::px(0.0);

        // A windowed list's children are a sliding viewport. Splicing by
        // child position would treat a scroll as a rewrite of items 0..N.
        if config.item_count.is_none() && self.child_ids != child_ids {
            let prefix = self
                .child_ids
                .iter()
                .zip(&child_ids)
                .take_while(|(old, new)| old == new)
                .count();
            let suffix = self.child_ids[prefix..]
                .iter()
                .rev()
                .zip(child_ids[prefix..].iter().rev())
                .take_while(|(old, new)| old == new)
                .count();
            self.state.splice_focusable(
                prefix..self.child_ids.len().saturating_sub(suffix),
                row_focus_handles[prefix..row_focus_handles.len().saturating_sub(suffix)]
                    .iter()
                    .cloned(),
            );
            if let Some(height) = config.estimated_item_height {
                self.state = self
                    .state
                    .clone()
                    .with_uniform_item_height(kgx::px(height));
            }
        }

        for (offset, (&id, focus_handle)) in child_ids.iter().zip(&row_focus_handles).enumerate() {
            let logical = window_start + offset;
            let focusability_changed = old_rows
                .get(&id)
                .is_some_and(|(_, old_handle)| old_handle.is_some() != focus_handle.is_some());
            if focusability_changed {
                self.state
                    .splice_focusable(logical..logical + 1, std::iter::once(focus_handle.clone()));
            }
        }

        let mut changed_start = None;
        for (offset, (&id, &revision)) in child_ids.iter().zip(&child_revisions).enumerate() {
            let logical = window_start + offset;
            let changed = old_rows
                .get(&id)
                .is_some_and(|(old_revision, _)| *old_revision != revision);
            match (changed_start, changed) {
                (None, true) => changed_start = Some(logical),
                (Some(start), false) => {
                    self.state.remeasure_items(start..logical);
                    changed_start = None;
                }
                _ => {}
            }
        }
        if let Some(start) = changed_start {
            self.state
                .remeasure_items(start..window_start + child_ids.len());
        }
        self.remeasure_unknown_rows(window_start, &child_ids, &old_rows);
        if was_pinned_to_top {
            self.state.scroll_to(kgx::ListOffset::default());
        }

        self.window_start = window_start;
        self.child_ids = child_ids;
        self.child_revisions = child_revisions;
        self.row_focus_handles = row_focus_handles;
    }

    fn remeasure_unknown_rows(
        &mut self,
        window_start: usize,
        child_ids: &[u64],
        known: &HashMap<u64, (u64, Option<kgx::FocusHandle>)>,
    ) {
        let mut range_start = None;
        for (offset, id) in child_ids.iter().enumerate() {
            let logical = window_start + offset;
            let is_new = !known.contains_key(id);
            match (range_start, is_new) {
                (None, true) => range_start = Some(logical),
                (Some(start), false) => {
                    self.state.remeasure_items(start..logical);
                    range_start = None;
                }
                _ => {}
            }
        }
        if let Some(start) = range_start {
            self.state
                .remeasure_items(start..window_start + child_ids.len());
        }
    }
}

impl KazumiGXView {
    pub(crate) fn request_focus(&mut self, id: u64, window: &mut kgx::Window, cx: &mut kgx::Context<Self>) {
        self.reveal_virtual_list_ancestor(id);
        if let Some(handle) = self.focus_handles.get(&id) {
            self.pending_focus_element = None;
            handle.focus(window, cx);
        } else {
            self.pending_focus_element = Some(PendingFocus::new(id, window, cx));
        }
        cx.notify();
    }

    pub(crate) fn focused_element_id(&self, window: &kgx::Window) -> Option<u64> {
        self.focus_handles
            .iter()
            .find_map(|(id, handle)| handle.is_focused(window).then_some(*id))
    }

    fn descendant_ids(&self, ancestor: u64) -> HashSet<u64> {
        let tree = self.tree.lock().unwrap();
        let mut ids = HashSet::new();
        fn walk(tree: &RetainedTree, id: u64, ids: &mut HashSet<u64>) {
            ids.insert(id);
            let Some(element) = tree.elements.get(&id) else {
                return;
            };
            for child in &element.children {
                walk(tree, *child, ids);
            }
        }
        walk(&tree, ancestor, &mut ids);
        ids
    }

    fn focus_among(
        &self,
        ancestor: u64,
        forward: bool,
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) {
        let ids = self.descendant_ids(ancestor);
        let allowed: HashSet<kgx::FocusId> = self
            .focus_handles
            .iter()
            .filter_map(|(id, handle)| ids.contains(id).then_some(handle.id()))
            .collect();
        if forward {
            window.focus_next_among(|id| allowed.contains(id), cx);
        } else {
            window.focus_prev_among(|id| allowed.contains(id), cx);
        }
    }

    pub(crate) fn focus_next_within(
        &self,
        ancestor: u64,
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) {
        self.focus_among(ancestor, true, window, cx);
    }

    pub(crate) fn focus_previous_within(
        &self,
        ancestor: u64,
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) {
        self.focus_among(ancestor, false, window, cx);
    }

    fn on_selection_mouse_move(
        &mut self,
        position: kgx::Point<kgx::Pixels>,
        cx: &mut kgx::Context<Self>,
    ) {
        if !self.selection.lock().is_dragging() {
            self.stop_selection_scroll();
            return;
        }
        let list_id = self
            .selection_scroll_list
            .filter(|id| {
                self.virtual_lists.get(id).is_some_and(|entry| {
                    let bounds = entry.state.viewport_bounds();
                    position.x >= bounds.left() && position.x <= bounds.right()
                })
            })
            .or_else(|| {
                self.virtual_lists
                    .iter()
                    .find(|(_, entry)| entry.state.viewport_bounds().contains(&position))
                    .map(|(id, _)| *id)
            });
        let Some(list_id) = list_id else {
            self.stop_selection_scroll();
            return;
        };
        self.selection_drag_position = Some(position);
        self.selection_scroll_list = Some(list_id);
        self.schedule_selection_scroll(cx);
    }

    fn stop_selection_scroll(&mut self) {
        self.selection_drag_position = None;
        self.selection_scroll_list = None;
        self.selection_scroll_task = None;
    }

    fn schedule_selection_scroll(&mut self, cx: &mut kgx::Context<Self>) {
        if self.selection_scroll_task.is_some() || !self.selection.lock().is_dragging() {
            return;
        }
        let (Some(position), Some(list_id)) =
            (self.selection_drag_position, self.selection_scroll_list)
        else {
            return;
        };
        let Some(entry) = self.virtual_lists.get(&list_id) else {
            return;
        };
        if selection_scroll_step(entry.state.viewport_bounds(), position) == 0.0 {
            return;
        }
        self.selection_scroll_task = Some(cx.spawn(async move |view, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(SELECTION_SCROLL_TICK_MS))
                .await;
            if let Err(error) = view.update(cx, |view, cx| {
                view.selection_scroll_task = None;
                view.step_selection_scroll(cx);
            }) {
                log::debug!("selection scroll stopped after view teardown: {error}");
            }
        }));
    }

    fn step_selection_scroll(&mut self, cx: &mut kgx::Context<Self>) {
        if !self.selection.lock().is_dragging() {
            self.stop_selection_scroll();
            return;
        }
        let (Some(position), Some(list_id)) =
            (self.selection_drag_position, self.selection_scroll_list)
        else {
            return;
        };
        let Some(entry) = self.virtual_lists.get(&list_id) else {
            self.stop_selection_scroll();
            return;
        };
        let step = selection_scroll_step(entry.state.viewport_bounds(), position);
        if step == 0.0 {
            return;
        }

        let before = entry.state.logical_scroll_top();
        let selection = self.selection.clone();
        let entity = cx.entity_id();
        let Some(selection_moved) = cx.with_window(entity, |window, _| {
            crate::text::paint::update_drag_at(window, &selection, position)
        }) else {
            self.stop_selection_scroll();
            return;
        };
        entry.state.scroll_by(kgx::px(step));
        let after = entry.state.logical_scroll_top();
        let list_moved =
            after.item_ix != before.item_ix || after.offset_in_item != before.offset_in_item;
        if !selection_moved && !list_moved {
            self.stop_selection_scroll();
            return;
        }
        cx.notify();
        self.schedule_selection_scroll(cx);
    }

    /// Sync focus handles with the current element tree.
    /// Creates handles for new focusable elements, subscribes on_focus/on_blur,
    /// and cleans up handles for destroyed elements.
    /// The control holding focus while the user navigates with the keyboard,
    /// and its ancestors, or None. Text fields do not count: typing is keyboard
    /// input too, and dimming the window while someone types is noise. A mouse
    /// move or a focus change refreshes the window, so it is recomputed each
    /// frame.
    fn focused_element_id_fast(&self, window: &kgx::Window, cx: &kgx::App) -> Option<u64> {
        let focused = window.focused(cx)?.id();
        self.focus_id_to_element.get(&focused).copied()
    }

    fn keyboard_focus_path(
        &self,
        tree: &RetainedTree,
        window: &kgx::Window,
        cx: &kgx::App,
    ) -> Option<Arc<[u64]>> {
        if !tree.keyboard_focus_dim() || !window.last_input_was_keyboard() {
            return None;
        }
        let id = self.focused_element_id_fast(window, cx)?;
        let element = tree.elements.get(&id)?;
        if matches!(element.element_type.as_str(), "input" | "textarea") {
            return None;
        }
        let path: Vec<u64> = std::iter::successors(Some(id), |id| {
            tree.elements.get(id).and_then(|element| element.parent)
        })
        .collect();
        Some(path.into())
    }

    fn sync_focus_handles(
        &mut self,
        tree: &RetainedTree,
        callback: &Option<EventCallback>,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) {
        // Checked before this frame's autoFocus runs: an explicit request
        // outranks autoFocus, but not a Tab or click that came after it.
        if self.pending_focus_element.is_some_and(|pending| {
            window.focused(cx).map(|handle| handle.id()) != pending.focused_at_request
        }) {
            self.pending_focus_element = None;
        }
        if self.focus_revision == Some(tree.focus_revision) {
            self.apply_pending_focus(window, cx);
            return;
        }
        self.focus_revision = Some(tree.focus_revision);

        // Create handles for elements that need focus but don't have one yet.
        for &id in &tree.focusable_ids {
            let Some(element) = tree.elements.get(&id) else {
                continue;
            };
            let tab_index = element.tab_index().or_else(|| {
                matches!(element.element_type.as_str(), "input" | "textarea").then_some(0)
            });

            if !self.focus_handles.contains_key(&id) {
                let handle = match tab_index {
                    Some(index) => cx.focus_handle().tab_index(index).tab_stop(index >= 0),
                    None => cx.focus_handle(),
                };
                // Focus once, at creation. Re-focusing every frame would
                // steal focus back from whatever the user clicked next.
                if element.auto_focus {
                    handle.focus(window, cx);
                }
                self.focus_handles.insert(id, handle);
            } else if let (Some(handle), Some(index)) =
                (self.focus_handles.get(&id).cloned(), tab_index)
            {
                self.focus_handles
                    .insert(id, handle.tab_index(index).tab_stop(index >= 0));
            } else if let Some(handle) = self.focus_handles.get(&id).cloned() {
                self.focus_handles.insert(id, handle.tab_stop(false));
            }
        }

        self.apply_pending_focus(window, cx);

        self.focus_subscriptions.retain(|(id, event), _| {
            tree.elements
                .get(id)
                .is_some_and(|element| element.events().contains(event))
        });
        for &id in &tree.focusable_ids {
            let (Some(element), Some(handle)) =
                (tree.elements.get(&id), self.focus_handles.get(&id).cloned())
            else {
                continue;
            };
            let focus_key = (id, "focus".to_string());
            if element.events().contains("focus")
                && !self.focus_subscriptions.contains_key(&focus_key)
            {
                let callback = callback.clone();
                let subscription = cx.on_focus(&handle, window, move |_this, _window, _cx| {
                    emit_event_full(&callback, id, "focus", |_| {});
                });
                self.focus_subscriptions.insert(focus_key, subscription);
            }
            let blur_key = (id, "blur".to_string());
            if element.events().contains("blur")
                && !self.focus_subscriptions.contains_key(&blur_key)
            {
                let callback = callback.clone();
                let subscription = cx.on_blur(&handle, window, move |_this, _window, _cx| {
                    emit_event_full(&callback, id, "blur", |_| {});
                });
                self.focus_subscriptions.insert(blur_key, subscription);
            }
        }

        // Clean up handles for elements that no longer exist.
        self.focus_handles
            .retain(|id, _| tree.focusable_ids.contains(id));
        self.focus_id_to_element.clear();
        for (&id, handle) in &self.focus_handles {
            self.focus_id_to_element.insert(handle.id(), id);
        }
    }

    fn apply_pending_focus(&mut self, window: &mut kgx::Window, cx: &mut kgx::App) {
        // An explicit request can arrive before the batch that creates the element.
        if let Some(handle) = self
            .pending_focus_element
            .and_then(|pending| self.focus_handles.get(&pending.id))
        {
            handle.focus(window, cx);
            self.pending_focus_element = None;
        }
    }
}

/// A `focusElement` request for an element whose focus handle does not exist
/// yet. It is dropped when focus moves any other way first (Tab, a click, a
/// newer request), so a late element never steals focus from the user.
#[derive(Clone, Copy)]
struct PendingFocus {
    id: u64,
    focused_at_request: Option<kgx::FocusId>,
}

impl PendingFocus {
    fn new(id: u64, window: &kgx::Window, cx: &kgx::App) -> Self {
        Self {
            id,
            focused_at_request: window.focused(cx).map(|handle| handle.id()),
        }
    }
}

impl kgx::Render for KazumiGXView {
    fn render(
        &mut self,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> impl kgx::IntoElement {
        use kgx::IntoElement;

        window.set_window_title(&self.window_title);

        #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
        if let Some(id) = PENDING_FOCUS_ELEMENT.with(|pending| pending.borrow_mut().take()) {
            self.pending_focus_element = Some(PendingFocus::new(id, window, cx));
        }

        // Clone Arc so we don't borrow self.tree — frees self for focus_handles access.
        let tree_arc = self.tree.clone();
        let tree = tree_arc.lock().unwrap();
        let callback = self.event_callback.clone();

        // Sync focus handles before building elements.
        self.sync_focus_handles(&tree, &callback, window, cx);
        self.host_styles.prune();
        self.viewport.begin_frame(&tree);

        if self.pruned_removal_revision != Some(tree.removal_revision) {
            self.pruned_removal_revision = Some(tree.removal_revision);
            // Ensure custom element instances are destroyed when their IDs disappear.
            self.custom_registry
                .prune_missing(|id| tree.elements.contains_key(&id), window);

            // Clean up scroll handles for destroyed elements (IDs removed from tree).
            // Scrollability-based cleanup (element still exists but style changed
            // from scroll to non-scroll) is handled inside build_host_container().
            self.scroll_handles
                .retain(|id, _| tree.elements.contains_key(id));
            crate::scroll_state::prune_scroll_registry(
                &self.scroll_registry,
                &self.scroll_handles.keys().copied().collect(),
            );
            self.virtual_lists
                .retain(|id, _| tree.elements.contains_key(id));
            self.subtree_cache
                .borrow_mut()
                .prune_missing(|id| tree.elements.contains_key(&id));
            self.scroll_activity_ms
                .retain(|id, _| tree.elements.contains_key(id));
        }
        // Pruned by listener, not existence: dropping `onLayout` and adding it
        // back reports the size again, like a fresh observer.
        if self.pruned_event_revision != Some(tree.event_revision) {
            self.pruned_event_revision = Some(tree.event_revision);
            let mut reports = self.paint_reports.borrow_mut();
            if !reports.sizes.is_empty() {
                reports.sizes.retain(|id, _| {
                    tree.elements
                        .get(id)
                        .is_some_and(|element| element.events().contains("layout"))
                });
            }
            if !reports.scrolls.is_empty() {
                reports.scrolls.retain(|id, _| {
                    tree.elements
                        .get(id)
                        .is_some_and(|element| element.events().contains("scrollChange"))
                });
            }
            if !reports.contents.is_empty() {
                reports.contents.retain(|id, _| {
                    tree.elements
                        .get(id)
                        .is_some_and(|element| element.events().contains("contentSize"))
                });
            }
        }
        // Build the element tree. custom_registry, focus_handles, and scroll_handles
        // are different fields of self, so Rust allows borrowing all simultaneously.
        let theme = Theme::dark();
        let now = self.clock.now();
        window.set_frame_time(now);
        let time_secs = (self.clock.now_ms() / 1000.0) as f32;
        let mv_active = crate::motion_values::tick_motion_values(now);
        let motion_sync =
            if !self.motion_active && self.motion_revision == Some(tree.motion_revision) {
                MotionSyncResult {
                    any_active: false,
                    settled: Vec::new(),
                    active_ids: Default::default(),
                    any_active_with_listener: false,
                    step: Duration::ZERO,
                }
            } else {
                let result = sync_motion_states(&tree, &mut self.motion_states, now);
                self.motion_revision = Some(tree.motion_revision);
                self.motion_active = result.any_active;
                result
            };
        let motion_step = motion_sync.step;
        let motion_active = motion_sync.any_active;
        let motion_settled = motion_sync.settled;
        let active_motion_ids = motion_sync.active_ids;
        let offscreen_listener_motion = motion_sync.any_active_with_listener;
        // Pruned by DECLARATION, not existence: an element that drops its
        // `highlight` prop keeps living, and its cached group list holds a copy
        // of every string in its subtree.
        if !self.highlights.is_empty() {
            self.highlights.retain(|id, _| {
                tree.elements
                    .get(id)
                    .is_some_and(|element| element.custom_props().contains_key("highlight"))
            });
        }
        let mut highlight_events = Vec::new();
        let keyboard_focus = self.keyboard_focus_path(&tree, window, cx);
        let selection_active = {
            let sel = self.selection.lock();
            sel.is_active() || sel.is_dragging()
        };
        let culling_allowed = !selection_active;
        let pinned_ancestors = {
            let mut extra_pins: Vec<u64> = Vec::new();
            if let Some(focused_id) = self.focused_element_id_fast(window, cx) {
                extra_pins.push(focused_id);
            }
            if let Some(pending) = self.pending_focus_element {
                extra_pins.push(pending.id);
            }
            if !tree.layout_observer_ids.is_empty() {
                let reports = self.paint_reports.borrow();
                for &id in &tree.layout_observer_ids {
                    let Some(element) = tree.elements.get(&id) else {
                        continue;
                    };
                    let needs_layout = element.events().contains("layout")
                        && !reports.sizes.contains_key(&id);
                    let needs_scroll = element.events().contains("scrollChange")
                        && !reports.scrolls.contains_key(&id);
                    let needs_content = element.events().contains("contentSize")
                        && !reports.contents.contains_key(&id);
                    if needs_layout || needs_scroll || needs_content {
                        extra_pins.push(id);
                    }
                }
            }
            if !active_motion_ids.is_empty() {
                extra_pins.extend(active_motion_ids.iter().copied());
            }
            if !tree.motion_bind_ids.is_empty() {
                for &id in &tree.motion_bind_ids {
                    if tree
                        .elements
                        .get(&id)
                        .and_then(|el| el.style.as_deref())
                        .and_then(|s| s.motion_bind.as_ref())
                        .is_some_and(|b| {
                            crate::motion_values::are_motion_bindings_active(b.as_slice(), now)
                        })
                    {
                        extra_pins.push(id);
                    }
                }
            }
            tree.collect_pinned_ancestors(extra_pins)
        };
        let sticky_ancestors = tree.collect_sticky_ancestors();
        let mut has_animated_shader = false;
        let mut has_built_active_motion = false;
        let mut built_elements = 0usize;
        let mut portal_elements: Vec<kgx::AnyElement> = Vec::new();
        let now_ms = self.clock.now_ms();
        self.subtree_cache.borrow_mut().begin_frame();
        crate::perf::reset_frame_build_stats();

        let incremental_enabled = kgx::incremental_rendering_enabled();
        let kazumigx_view_id = cx.entity_id();
        let weak_view = cx.weak_entity();
        let result = match tree.root_id {
            Some(root_id) => {
                let root_inherited = Inherited::root(&theme);
                let hoist_portals = incremental_enabled;
                let (hoisted_portals, portals_hash) = if hoist_portals {
                    collect_hoisted_portals(
                        &tree,
                        root_id,
                        &root_inherited,
                        &theme,
                        &mut self.highlights,
                        &mut highlight_events,
                    )
                } else {
                    (Vec::new(), 0)
                };

                for handle in self.scroll_handles.values() {
                    if handle.is_overscrolling() {
                        handle.sample_overscroll_for_frame(window, cx);
                    }
                }
                let scoped_scroll = crate::cache::subtree::compute_scoped_scroll_hashes(
                    &tree,
                    &self.scroll_handles,
                    now_ms,
                    &mut self.scroll_activity_ms,
                );
                let bg_scroll_hash = scoped_scroll.root_hash;
                let bg_scroll_settling = scoped_scroll.any_settling;
                let focus_hash = crate::cache::subtree::hash_focus(
                    keyboard_focus.as_deref(),
                    tree.keyboard_focus_dim(),
                );

                let vp = window.viewport_size();
                let vp_bits = (
                    f32::from(vp.width).to_bits(),
                    f32::from(vp.height).to_bits(),
                    window.scale_factor().to_bits(),
                    f32::from(window.rem_size()).to_bits(),
                );
                let root_el = tree.elements.get(&root_id);
                let root_layout_rev = root_el.map(|e| e.layout_revision).unwrap_or(0);
                let root_portal_free_rev = root_el.map(|e| e.portal_free_revision).unwrap_or(0);
                let (root_layout_clean, same_viewport) = {
                    let cache = self.subtree_cache.borrow();
                    let same_viewport = cache.last_viewport_bits == Some(vp_bits);
                    (
                        same_viewport && cache.last_root_layout_revision == Some(root_layout_rev),
                        same_viewport,
                    )
                };
                // Of a tree whose layout changed, what did not change itself is laid out again
                // without being built, as long as its layout nodes are there.
                let replay_allowed =
                    root_layout_clean || (same_viewport && window.keeps_layout_nodes());

                if !replay_allowed {
                    self.subtree_cache.borrow_mut().records.clear();
                }

                let motion_epoch = crate::motion_values::motion_values_epoch()
                    .wrapping_add(kgx::active_style_epoch().rotate_left(29));
                let (bg_pointer_hash, pointer_branch) = compute_bg_pointer_state(
                    window,
                    &tree,
                    &hoisted_portals,
                    window.mouse_position(),
                    &self.click_press,
                );
                let bg_key = crate::cache::subtree::SubtreeCacheKey {
                    revision: root_portal_free_rev,
                    scroll_hash: bg_scroll_hash,
                    inherited_hash: crate::cache::subtree::hash_inherited(&root_inherited),
                    focus_hash,
                    portals_hash,
                    motion_epoch,
                    pointer_hash: bg_pointer_hash,
                };
                let bg_replay = if culling_allowed
                    && incremental_enabled
                    && !bg_scroll_settling
                    && !motion_active
                    && !mv_active
                {
                    self.subtree_cache.borrow().can_replay(
                        crate::cache::subtree::BACKGROUND_LAYER_CACHE_ID,
                        &bg_key,
                        None,
                        kgx::Point::default(),
                        root_layout_clean,
                        window,
                    )
                } else {
                    None
                };

                let empty_scroll_hashes = rustc_hash::FxHashMap::default();
                let empty_settling_ancestors = rustc_hash::FxHashSet::default();
                let bg_built = if let Some((outer_style, raw_device_size, _, _)) = bg_replay {
                    crate::cache::subtree::CachedSubtreeElement::replaying(
                        crate::cache::subtree::BACKGROUND_LAYER_CACHE_ID,
                        bg_key,
                        None,
                        kgx::Point::default(),
                        self.subtree_cache.clone(),
                        kazumigx_view_id,
                        outer_style,
                        raw_device_size,
                        root_layout_clean,
                        weak_view.clone(),
                        crate::cache::subtree::SubtreeFallbackSpec {
                            element_id: root_id,
                            is_background_layer: true,
                            hoist_portals,
                            inherited: root_inherited.clone(),
                            in_viewport: None,
                        },
                    )
                    .into_any_element()
                } else {
                    let prev_unplaced = self.viewport.unplaced;
                    let mut ctx = BuildCtx {
                        tree: &tree,
                        host_styles: &mut self.host_styles,
                        viewport: &mut self.viewport,
                        pinned_ancestors: &pinned_ancestors,
                        sticky_ancestors: &sticky_ancestors,
                        viewport_clip: None,
                        ancestor_own_hash: 0,
                        culling_allowed,
                        event_callback: &callback,
                        focus_handles: &self.focus_handles,
                        scroll_handles: &mut self.scroll_handles,
                        scroll_registry: &self.scroll_registry,
                        pending_virtual_list_scrolls: &self.pending_virtual_list_scrolls,
                        custom_registry: &mut self.custom_registry,
                        virtual_lists: &mut self.virtual_lists,
                        motion_states: &mut self.motion_states,
                        now,
                        time_secs,
                        selection: self.selection.clone(),
                        inherited: root_inherited.clone(),
                        highlights: &mut self.highlights,
                        paint_reports: &self.paint_reports,
                        click_press: &self.click_press,
                        highlight_events: &mut highlight_events,
                        keyboard_focus: keyboard_focus.clone(),
                        has_animated_shader: false,
                        active_motion_ids: &active_motion_ids,
                        has_built_active_motion: false,
                        built_elements: 0,
                        replayed_elements: 0,
                        subtree_cache: &self.subtree_cache,
                        kazumigx_view_id,
                        weak_view: weak_view.clone(),
                        hoist_portals,
                        interior_cache_allowed: culling_allowed
                            && incremental_enabled
                            && replay_allowed,
                        layout_clean: root_layout_clean,
                        sub_scroll_hashes: &scoped_scroll.per_subtree_hash,
                        settling_scroll_ancestors: &scoped_scroll.settling_ancestors,
                        focus_hash,
                        motion_epoch,
                        bg_pointer_hash,
                        pointer_branch: &pointer_branch,
                        has_blocked_cache_feature: false,
                        fallback_root_size: None,
                    };
                    let inner = build_element_uncached(root_id, &mut ctx, window, cx);
                    has_animated_shader |= ctx.has_animated_shader;
                    has_built_active_motion |= ctx.has_built_active_motion;
                    built_elements = built_elements.saturating_add(ctx.built_elements);
                    let base_style = outer_layout_style_for(root_el.and_then(|e| e.style.as_deref()));
                    if culling_allowed && incremental_enabled && !bg_scroll_settling {
                        crate::cache::subtree::CachedSubtreeElement::recording(
                            crate::cache::subtree::BACKGROUND_LAYER_CACHE_ID,
                            bg_key,
                            None,
                            kgx::Point::default(),
                            self.subtree_cache.clone(),
                            kazumigx_view_id,
                            inner,
                            base_style,
                            ctx.has_blocked_cache_feature || !culling_allowed,
                            ctx.viewport.unplaced == prev_unplaced,
                            ctx.built_elements as u64 + ctx.replayed_elements,
                        )
                        .into_any_element()
                    } else {
                        inner
                    }
                };

                {
                    let mut cache = self.subtree_cache.borrow_mut();
                    cache.last_root_layout_revision = Some(root_layout_rev);
                    cache.last_viewport_bits = Some(vp_bits);
                }

                for portal in hoisted_portals {
                    let mut ctx = BuildCtx {
                        tree: &tree,
                        host_styles: &mut self.host_styles,
                        viewport: &mut self.viewport,
                        pinned_ancestors: &pinned_ancestors,
                        sticky_ancestors: &sticky_ancestors,
                        viewport_clip: None,
                        ancestor_own_hash: 0,
                        culling_allowed,
                        event_callback: &callback,
                        focus_handles: &self.focus_handles,
                        scroll_handles: &mut self.scroll_handles,
                        scroll_registry: &self.scroll_registry,
                        pending_virtual_list_scrolls: &self.pending_virtual_list_scrolls,
                        custom_registry: &mut self.custom_registry,
                        virtual_lists: &mut self.virtual_lists,
                        motion_states: &mut self.motion_states,
                        now,
                        time_secs,
                        selection: self.selection.clone(),
                        inherited: portal.inherited,
                        highlights: &mut self.highlights,
                        paint_reports: &self.paint_reports,
                        click_press: &self.click_press,
                        highlight_events: &mut highlight_events,
                        keyboard_focus: keyboard_focus.clone(),
                        has_animated_shader: false,
                        active_motion_ids: &active_motion_ids,
                        has_built_active_motion: false,
                        built_elements: 0,
                        replayed_elements: 0,
                        subtree_cache: &self.subtree_cache,
                        kazumigx_view_id,
                        weak_view: weak_view.clone(),
                        hoist_portals: false,
                        interior_cache_allowed: false,
                        layout_clean: root_layout_clean,
                        sub_scroll_hashes: &empty_scroll_hashes,
                        settling_scroll_ancestors: &empty_settling_ancestors,
                        focus_hash,
                        motion_epoch,
                        bg_pointer_hash: 0,
                        pointer_branch: &pointer_branch,
                        has_blocked_cache_feature: false,
                        fallback_root_size: None,
                    };
                    let built_portal = build_element_uncached(portal.portal_id, &mut ctx, window, cx);
                    has_animated_shader |= ctx.has_animated_shader;
                    has_built_active_motion |= ctx.has_built_active_motion;
                    built_elements = built_elements.saturating_add(ctx.built_elements);
                    portal_elements.push(wrap_portal_typography(built_portal, &portal.ancestor_styles));
                }

                bg_built
            }
            None => {
                self.subtree_cache.borrow_mut().clear();
                kgx::Empty.into_any_element()
            }
        };
        crate::perf::add_frame_built_elements(built_elements as u64);
        // Flushed after the root build so a `setState` in the handler cannot
        // re-enter this build.
        emit_highlight_events(&callback, &highlight_events);
        emit_motion_settled(&callback, &tree, &motion_settled);
        self.emit_selection_change(&callback);

        // The frame reset must paint BEFORE any text, so it is the first child of
        // the root wrapper. Without it the selection registry accumulates stale
        // entries across frames and a drag resolves against elements that are no
        // longer on screen.
        let result = {
            use kgx::prelude::*;
            let drag_move_view = cx.weak_entity();
            let drag_end_view = drag_move_view.clone();
            let root = kgx::div().size_full();
            root.child(menu::window_actions())
                .child(window_key_events(
                    callback.clone(),
                    self.window_key_down,
                    self.window_key_up,
                    self.window_key_event_id,
                ))
                .child(click_press_frame_hooks(
                    self.click_press.clone(),
                    self.tree.clone(),
                    callback.clone(),
                ))
                .child(selection_frame_reset(
                    self.selection.clone(),
                    move |position, app| {
                        // AppKit (and a11y clicks) dispatch with KazumiGXView leased.
                        // Defer until that lease returns or a nested update panics.
                        let drag_move_view = drag_move_view.clone();
                        app.defer(move |app| {
                            drag_move_view
                                .update(app, |view, cx| view.on_selection_mouse_move(position, cx))
                                .ok();
                        });
                    },
                    move |app| {
                        let drag_end_view = drag_end_view.clone();
                        app.defer(move |app| {
                            drag_end_view
                                .update(app, |view, _cx| view.stop_selection_scroll())
                                .ok();
                        });
                    },
                ))
                .child(crate::automation::bounds_frame_reset())
                .child(result)
                .children(portal_elements)
                .children(
                    self.painted_frame
                        .clone()
                        .map(crate::automation::bounds_frame_publish),
                )
                .into_any_element()
        };

        // Queued scrolls for lists absent from this frame must not fire in a later tree.
        self.pending_virtual_list_scrolls.borrow_mut().clear();

        if has_built_active_motion
            || offscreen_listener_motion
            || motion_active
            || mv_active
            || has_animated_shader
        {
            let steady = mv_active || has_animated_shader;
            let step = if steady { Duration::ZERO } else { motion_step };
            self.ask_for_motion(step, window, cx);
        } else {
            self.motion_step_task = None;
        }
        if crate::frame_stats::enabled() {
            let demand = crate::frame_stats::Demand {
                motion: motion_active,
                values: mv_active,
                shader: has_animated_shader,
                step: motion_step,
            };
            crate::frame_stats::count(window, tree.elements.len(), demand, || {
                let named = active_motion_ids.iter().take(8).map(|id| {
                    let motion = tree.elements.get(id).and_then(|one| one.custom_props().get("motion"));
                    let text = motion.map(ToString::to_string).unwrap_or_default();
                    format!("#{id} {}", text.chars().take(220).collect::<String>())
                });
                named.collect::<Vec<_>>().join(" | ")
            });
        }

        result
    }
}

// ── Subtree / Portal Hoisting Helpers ────────────────────────────────

struct HoistedPortalSpec {
    portal_id: u64,
    inherited: Inherited,
    ancestor_styles: Vec<Arc<StyleDesc>>,
}

fn is_inside_any_portal(tree: &RetainedTree, id: u64) -> bool {
    if tree.portal_ids.is_empty() {
        return false;
    }
    let mut curr = Some(id);
    while let Some(cid) = curr {
        if tree.portal_ids.contains(&cid) {
            return true;
        }
        curr = tree.elements.get(&cid).and_then(|e| e.parent);
    }
    false
}

/// Built-in `div`/`text` elements only react to pointer hover/press during paint when they
/// declare `hover`, `active`, or `cursor` styles or register `mouseEnter`/`mouseLeave` listeners.
/// Custom elements may paint pointer state internally.
#[inline]
pub(crate) fn has_pointer_visual_state(element: &crate::retained_tree::RetainedElement) -> bool {
    if !matches!(element.element_type.as_str(), "div" | "text") {
        return true;
    }
    if element
        .style
        .as_deref()
        .is_some_and(|s| s.hover.is_some() || s.active.is_some() || s.cursor.is_some())
    {
        return true;
    }
    let events = element.events();
    !events.is_empty() && (events.contains("mouseEnter") || events.contains("mouseLeave"))
}

fn compute_bg_pointer_state(
    window: &kgx::Window,
    tree: &crate::retained_tree::RetainedTree,
    hoisted_portals: &[HoistedPortalSpec],
    mouse_pos: kgx::Point<kgx::Pixels>,
    click_press: &SharedClickPress,
) -> (u64, rustc_hash::FxHashSet<u64>) {
    use std::hash::{Hash, Hasher};
    let mx = f32::from(mouse_pos.x) as f64;
    let my = f32::from(mouse_pos.y) as f64;
    for portal in hoisted_portals {
        let Some(pel) = tree.elements.get(&portal.portal_id) else {
            continue;
        };
        let occludes = pel
            .custom_props()
            .get("occlude")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        if !occludes {
            continue;
        }
        if pel.custom_props().get("fill").and_then(|v| v.as_str()) == Some("window") {
            return (0, rustc_hash::FxHashSet::default());
        }
        if crate::automation::get_bounds(window, portal.portal_id).is_some_and(|b| {
            mx >= b.x && mx <= b.x + b.width && my >= b.y && my <= b.y + b.height
        }) {
            return (0, rustc_hash::FxHashSet::default());
        }
    }

    let has_portals = !tree.portal_ids.is_empty();
    let hits = crate::automation::with_bounds(window, |bounds| {
        tree.elements_at(mx, my, &|id| bounds.get(&id).copied())
    });
    let mut pressed: Vec<u64> = click_press
        .borrow()
        .pressed
        .iter()
        .copied()
        .filter(|&pid| !has_portals || !is_inside_any_portal(tree, pid))
        .collect();
    pressed.sort_unstable();

    let mut hasher = rustc_hash::FxHasher::default();
    let mut branch = rustc_hash::FxHashSet::default();
    let mut any = false;
    for id in hits {
        if has_portals && is_inside_any_portal(tree, id) {
            continue;
        }
        if !tree.elements.get(&id).is_some_and(has_pointer_visual_state) {
            continue;
        }
        any = true;
        id.hash(&mut hasher);
        let mut cur = Some(id);
        while let Some(cid) = cur {
            if !branch.insert(cid) {
                break;
            }
            cur = tree.elements.get(&cid).and_then(|e| e.parent);
        }
    }
    0x5052_4553_u32.hash(&mut hasher);
    for id in pressed {
        any = true;
        id.hash(&mut hasher);
        let mut cur = Some(id);
        while let Some(cid) = cur {
            if !branch.insert(cid) {
                break;
            }
            cur = tree.elements.get(&cid).and_then(|e| e.parent);
        }
    }
    if !any {
        return (0, branch);
    }
    (hasher.finish().max(1), branch)
}

fn outer_layout_style_for(style: Option<&StyleDesc>) -> kgx::Style {
    let mut resolved = kgx::Style::default();
    if let Some(style_desc) = style {
        let refinement = apply_styles(kgx::StyleRefinement::default(), style_desc);
        kgx::Refineable::refine(&mut resolved, &refinement);
    }
    if style.and_then(|s| s.position.as_deref()).is_none() {
        resolved.position = kgx::Position::Relative;
    }
    resolved
}

pub(crate) fn split_font_stack(raw: &str) -> Option<(String, Option<kgx::FontFallbacks>)> {
    let mut parts = raw
        .split(',')
        .map(|part| part.trim().trim_matches(|c| c == '"' || c == '\''))
        .filter(|part| !part.is_empty());
    let primary = parts.next()?.to_string();
    let fallbacks: Vec<String> = parts.map(ToString::to_string).collect();
    let fallbacks = if fallbacks.is_empty() {
        None
    } else {
        Some(kgx::FontFallbacks::from_fonts(fallbacks))
    };
    Some((primary, fallbacks))
}

fn wrap_portal_typography(
    portal: kgx::AnyElement,
    ancestor_styles: &[Arc<StyleDesc>],
) -> kgx::AnyElement {
    use kgx::prelude::*;
    let mut wrapper = kgx::div().absolute().top_0().left_0().size_0();
    for style in ancestor_styles {
        if let Some(ref color) = style.color {
            if let Some(parsed) = crate::color::parse_color_rgba(color) {
                wrapper = wrapper.text_color(parsed);
            }
        }
        if let Some(size) = style.font_size {
            wrapper = wrapper.text_size(kgx::px(size as f32));
        }
        if let Some((primary, fallbacks)) = style.font_family.as_deref().and_then(split_font_stack)
        {
            wrapper = wrapper.font_family(primary);
            if let Some(fallbacks) = fallbacks {
                wrapper = wrapper.font_fallbacks(fallbacks);
            }
        }
        if let Some(ref weight) = style.font_weight {
            wrapper = wrapper.font_weight(parse_font_weight(weight));
        }
        match style.font_style.as_deref() {
            Some("italic") => wrapper = wrapper.italic(),
            Some("normal") => wrapper = wrapper.not_italic(),
            _ => {}
        }
        if let Some(lh) = style.line_height {
            if lh > 0.0 {
                wrapper = wrapper.line_height(kgx::px(lh as f32));
            }
        }
        if let Some(spacing) = style.letter_spacing.filter(|spacing| spacing.is_finite()) {
            wrapper = wrapper.letter_spacing(kgx::px(spacing as f32));
        }
        match style.text_align.as_deref() {
            Some("center") => wrapper = wrapper.text_center(),
            Some("right") => wrapper = wrapper.text_right(),
            Some("left") | Some("start") => wrapper = wrapper.text_left(),
            _ => {}
        }
        match style.direction.as_deref() {
            Some("rtl") => wrapper = wrapper.writing_direction(kgx::WritingDirection::Rtl),
            Some("ltr") => wrapper = wrapper.writing_direction(kgx::WritingDirection::Ltr),
            _ => {}
        }
        match style.white_space.as_deref() {
            Some("nowrap") => wrapper = wrapper.whitespace_nowrap(),
            Some("normal") => wrapper = wrapper.whitespace_normal(),
            _ => {}
        }
    }
    wrapper.child(portal).into_any_element()
}

fn collect_hoisted_portals(
    tree: &RetainedTree,
    root_id: u64,
    root_inherited: &Inherited,
    theme: &Theme,
    highlights: &mut HashMap<u64, HighlightCacheEntry>,
    highlight_events: &mut Vec<(u64, usize)>,
) -> (Vec<HoistedPortalSpec>, u64) {
    use std::hash::{Hash, Hasher};
    if tree.portal_ids.is_empty() {
        return (Vec::new(), 0);
    }
    let mut specs = Vec::new();
    let mut hasher = rustc_hash::FxHasher::default();
    let mut ancestors = Vec::new();

    'portal_loop: for &portal_id in &tree.portal_ids {
        if portal_id == root_id {
            continue;
        }
        ancestors.clear();
        let mut curr = tree.elements.get(&portal_id).and_then(|e| e.parent);
        let mut reached_root = false;
        while let Some(cid) = curr {
            if tree.portal_ids.contains(&cid) {
                // Nested inside an outer hoisted portal; let the outer portal build it naturally.
                continue 'portal_loop;
            }
            let Some(el) = tree.elements.get(&cid) else {
                break;
            };
            if let Some(style) = el.style.as_deref() {
                if style.display.as_deref() == Some("none")
                    || style.visibility.as_deref() == Some("hidden")
                {
                    continue 'portal_loop;
                }
            }
            ancestors.push(cid);
            if cid == root_id {
                reached_root = true;
                break;
            }
            curr = el.parent;
        }
        if !reached_root {
            continue;
        }

        ancestors.reverse();
        let mut inherited = root_inherited.clone();
        let mut ancestor_styles = Vec::with_capacity(ancestors.len());
        for &aid in &ancestors {
            if let Some(ael) = tree.elements.get(&aid) {
                if let Some(ref st) = ael.style {
                    ancestor_styles.push(st.clone());
                }
                inherited = inherited.descend(ael.style.as_deref());
                if let Some(value) = ael.custom_props().get("highlight") {
                    let has_listener = ael.events().contains("highlight");
                    let resolved =
                        resolve_highlight(highlights, tree, aid, value, theme, has_listener);
                    if let Some((_, Some(total))) = &resolved {
                        highlight_events.push((aid, *total));
                    }
                    inherited.highlight = resolved.map(|(context, _)| context);
                }
            }
        }
        portal_id.hash(&mut hasher);
        specs.push(HoistedPortalSpec {
            portal_id,
            inherited,
            ancestor_styles,
        });
    }

    (specs, hasher.finish())
}

impl KazumiGXView {
    /// A subtree in a scroll container was replayed, `moved` from where it was laid out before.
    pub(crate) fn viewport_replayed(
        &mut self,
        id: u64,
        moved: kgx::Point<kgx::Pixels>,
        place: crate::viewport::ViewportPlace,
    ) {
        let tree = self.tree.lock().unwrap();
        self.viewport.replayed(id, moved, place, &tree);
    }

    /// A subtree in a scroll container is built where nothing records its place.
    pub(crate) fn viewport_forget(&mut self, id: u64) {
        let tree = self.tree.lock().unwrap();
        self.viewport.forget(id, &tree);
    }

    pub(crate) fn build_fallback_subtree(
        &mut self,
        spec: &crate::cache::subtree::SubtreeFallbackSpec,
        bounds_size: Option<kgx::Size<kgx::Pixels>>,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<Self>,
    ) -> (kgx::AnyElement, kgx::Style, bool, u64) {
        let tree_arc = self.tree.clone();
        let tree = tree_arc.lock().unwrap();
        let callback = self.event_callback.clone();
        let now = self.clock.now();
        window.set_frame_time(now);
        let time_secs = (self.clock.now_ms() / 1000.0) as f32;
        let mv_active = crate::motion_values::has_active_motion_values();
        let motion_sync = sync_motion_states(&tree, &mut self.motion_states, now);
        let active_motion_ids = motion_sync.active_ids;
        let keyboard_focus = self.keyboard_focus_path(&tree, window, cx);
        let pinned_ancestors = {
            let mut extra_pins: Vec<u64> = Vec::new();
            if let Some(focused_id) = self.focused_element_id_fast(window, cx) {
                extra_pins.push(focused_id);
            }
            for &id in &tree.motion_bind_ids {
                if tree
                    .elements
                    .get(&id)
                    .and_then(|el| el.style.as_deref())
                    .and_then(|s| s.motion_bind.as_ref())
                    .is_some_and(|b| {
                        crate::motion_values::are_motion_bindings_active(b.as_slice(), now)
                    })
                {
                    extra_pins.push(id);
                }
            }
            tree.collect_pinned_ancestors(extra_pins)
        };
        let sticky_ancestors = tree.collect_sticky_ancestors();
        let mut highlight_events = Vec::new();
        let focus_hash = crate::cache::subtree::hash_focus(
            keyboard_focus.as_deref(),
            tree.keyboard_focus_dim(),
        );
        let kazumigx_view_id = cx.entity_id();
        let weak_view = cx.weak_entity();

        let empty_pointer_branch = rustc_hash::FxHashSet::default();
        let empty_scroll_hashes = rustc_hash::FxHashMap::default();
        let mut ctx = BuildCtx {
            tree: &tree,
            host_styles: &mut self.host_styles,
            viewport: &mut self.viewport,
            pinned_ancestors: &pinned_ancestors,
            sticky_ancestors: &sticky_ancestors,
            viewport_clip: None,
            ancestor_own_hash: 0,
            culling_allowed: true,
            event_callback: &callback,
            focus_handles: &self.focus_handles,
            scroll_handles: &mut self.scroll_handles,
            scroll_registry: &self.scroll_registry,
            pending_virtual_list_scrolls: &self.pending_virtual_list_scrolls,
            custom_registry: &mut self.custom_registry,
            virtual_lists: &mut self.virtual_lists,
            motion_states: &mut self.motion_states,
            now,
            time_secs,
            selection: self.selection.clone(),
            inherited: spec.inherited.clone(),
            highlights: &mut self.highlights,
            paint_reports: &self.paint_reports,
            click_press: &self.click_press,
            highlight_events: &mut highlight_events,
            keyboard_focus,
            has_animated_shader: false,
            active_motion_ids: &active_motion_ids,
            has_built_active_motion: false,
            built_elements: 0,
            replayed_elements: 0,
            subtree_cache: &self.subtree_cache,
            kazumigx_view_id,
            weak_view,
            hoist_portals: spec.hoist_portals,
            interior_cache_allowed: false,
            layout_clean: false,
            sub_scroll_hashes: &empty_scroll_hashes,
            settling_scroll_ancestors: &empty_pointer_branch,
            focus_hash,
            motion_epoch: crate::motion_values::motion_values_epoch()
                .wrapping_add(kgx::active_style_epoch().rotate_left(29)),
            bg_pointer_hash: 0,
            pointer_branch: &empty_pointer_branch,
            has_blocked_cache_feature: false,
            fallback_root_size: bounds_size
                .filter(|_| !spec.is_background_layer)
                .map(|size| (spec.element_id, size)),
        };
        let element = build_element_uncached(spec.element_id, &mut ctx, window, cx);
        let base_style = outer_layout_style_for(
            tree.elements
                .get(&spec.element_id)
                .and_then(|e| e.style.as_deref()),
        );
        let blocked = ctx.has_blocked_cache_feature;
        let count = ctx.built_elements as u64;
        let replayed = ctx.replayed_elements;
        let steady = ctx.has_animated_shader || mv_active;
        let need_anim = ctx.has_built_active_motion || steady;
        drop(ctx);
        emit_highlight_events(&callback, &highlight_events);
        emit_motion_settled(&callback, &tree, &motion_sync.settled);
        crate::perf::add_frame_built_elements(count);
        if need_anim {
            let step = if steady { Duration::ZERO } else { motion_sync.step };
            self.ask_for_motion(step, window, cx);
        }
        (element, base_style, blocked, count + replayed)
    }
}

// ── Element builders ─────────────────────────────────────────────────

pub(crate) fn build_element(
    id: u64,
    ctx: &mut BuildCtx,
    window: &mut kgx::Window,
    cx: &mut kgx::Context<KazumiGXView>,
) -> kgx::AnyElement {
    use kgx::IntoElement;

    if ctx.hoist_portals && ctx.tree.is_deferred_portal(id) {
        use kgx::Styled as _;
        // Leave an inert 0×0 flex/block placeholder matching `kgx::deferred`'s footprint;
        // the portal itself is rendered as a top-level sibling layer.
        return kgx::div().size_0().into_any_element();
    }

    // What is not displayed has no box and no paint, so nothing below it is built either.
    // `collect_hoisted_portals` already skips portals under `display: none`.
    let undisplayed = ctx.tree.elements.get(&id).is_some_and(|element| {
        element
            .style
            .as_deref()
            .is_some_and(|style| style.display.as_deref() == Some("none"))
    });
    if undisplayed {
        use kgx::Styled as _;
        return kgx::div().hidden().into_any_element();
    }

    let can_wrap_interior = ctx.culling_allowed
        && kgx::incremental_rendering_enabled()
        && !ctx.settling_scroll_ancestors.contains(&id)
        && !ctx.sticky_ancestors.contains(&id)
        && ctx.tree.root_id != Some(id)
        && ctx.tree.elements.get(&id).is_some_and(|el| {
            el.element_type == "div"
                && el.subtree_size >= crate::cache::subtree::MIN_INTERIOR_SUBTREE_ELEMENTS
                && !el.custom_props().contains_key("motion")
                && el.style.as_deref().is_none_or(|s| {
                    s.position.as_deref() != Some("sticky")
                        && s.display.as_deref() != Some("none")
                        && s.visibility.as_deref() != Some("hidden")
                        && s.overflow.as_deref() != Some("scroll")
                        && s.overflow_x.as_deref() != Some("scroll")
                        && s.overflow_y.as_deref() != Some("scroll")
                        && s.scroll_bind.is_none()
                })
        });

    if can_wrap_interior {
        let element = ctx.tree.elements.get(&id).expect("checked above");
        let sub_inherited = ctx.inherited.clone().descend(element.style.as_deref());
        let sub_pointer_hash = if ctx.pointer_branch.contains(&id) {
            ctx.bg_pointer_hash
        } else {
            0
        };
        let sub_scroll_hash = ctx.sub_scroll_hashes.get(&id).copied().unwrap_or(0);
        let sub_motion_epoch = if ctx.pinned_ancestors.contains(&id) {
            ctx.motion_epoch
        } else {
            kgx::active_style_epoch().rotate_left(29)
        };
        let current_scroll_offset = ctx
            .viewport_clip
            .as_ref()
            .map(|clip| clip.scroll_offset)
            .unwrap_or_default();
        let sub_key = crate::cache::subtree::SubtreeCacheKey {
            revision: element.portal_free_revision,
            scroll_hash: sub_scroll_hash,
            inherited_hash: crate::cache::subtree::hash_inherited(&sub_inherited),
            focus_hash: ctx.focus_hash,
            portals_hash: 0,
            motion_epoch: sub_motion_epoch,
            pointer_hash: sub_pointer_hash,
        };
        let parent = element
            .parent
            .and_then(|parent| ctx.tree.elements.get(&parent));
        let parent_style = parent.and_then(|parent| parent.style.clone());
        if ctx.interior_cache_allowed {
            let replay = ctx.subtree_cache.borrow().can_replay(
                id,
                &sub_key,
                parent_style.as_ref(),
                current_scroll_offset,
                ctx.layout_clean,
                window,
            );
            if let Some((outer_style, raw_device_size, settled, count)) = replay {
                ctx.viewport.unplaced += u64::from(!settled);
                ctx.replayed_elements += count;
                return crate::cache::subtree::CachedSubtreeElement::replaying(
                    id,
                    sub_key,
                    parent_style,
                    current_scroll_offset,
                    ctx.subtree_cache.clone(),
                    ctx.kazumigx_view_id,
                    outer_style,
                    raw_device_size,
                    ctx.layout_clean,
                    ctx.weak_view.clone(),
                    crate::cache::subtree::SubtreeFallbackSpec {
                        element_id: id,
                        is_background_layer: false,
                        hoist_portals: ctx.hoist_portals,
                        inherited: ctx.inherited.clone(),
                        in_viewport: ctx.viewport_clip.as_ref().map(|clip| {
                            crate::viewport::ViewportPlace {
                                scroll_root_id: clip.scroll_root_id,
                                epoch: clip.epoch,
                                parent_own_revision: parent
                                    .map_or(0, |parent| parent.own_revision),
                                ancestor_own_hash: ctx.ancestor_own_hash,
                            }
                        }),
                    },
                )
                .into_any_element();
            }
        }

        let prev_blocked = ctx.has_blocked_cache_feature;
        let prev_built = ctx.built_elements;
        let prev_replayed = ctx.replayed_elements;
        let prev_unplaced = ctx.viewport.unplaced;
        ctx.has_blocked_cache_feature = false;
        let inner = build_element_uncached(id, ctx, window, cx);
        let sub_blocked = ctx.has_blocked_cache_feature;
        let sub_count = (ctx.built_elements - prev_built) as u64
            + (ctx.replayed_elements - prev_replayed);
        ctx.has_blocked_cache_feature = prev_blocked || sub_blocked;

        let base_style = outer_layout_style_for(
            ctx.tree
                .elements
                .get(&id)
                .and_then(|el| el.style.as_deref()),
        );
        return crate::cache::subtree::CachedSubtreeElement::recording(
            id,
            sub_key,
            parent_style,
            current_scroll_offset,
            ctx.subtree_cache.clone(),
            ctx.kazumigx_view_id,
            inner,
            base_style,
            sub_blocked,
            ctx.viewport.unplaced == prev_unplaced,
            sub_count,
        )
        .into_any_element();
    }

    build_element_uncached(id, ctx, window, cx)
}

fn build_element_uncached(
    id: u64,
    ctx: &mut BuildCtx,
    window: &mut kgx::Window,
    cx: &mut kgx::Context<KazumiGXView>,
) -> kgx::AnyElement {
    use kgx::IntoElement;

    // Copy the tree reference out of `ctx`, so `element` borrows the tree and
    // not the build context, which the children below need mutably.
    let tree = ctx.tree;
    let Some(element) = tree.elements.get(&id) else {
        return kgx::Empty.into_any_element();
    };
    ctx.built_elements = ctx.built_elements.saturating_add(1);

    let base_style = element.style.as_deref();
    let has_motion = element.custom_props().contains_key("motion");
    let has_scroll_bind = base_style.is_some_and(|s| s.scroll_bind.is_some());
    let has_motion_bind = base_style.is_some_and(|s| s.motion_bind.is_some());
    if has_motion && ctx.active_motion_ids.contains(&id) {
        ctx.has_built_active_motion = true;
        ctx.has_blocked_cache_feature = true;
    }
    if has_motion_bind
        && base_style
            .and_then(|s| s.motion_bind.as_ref())
            .is_some_and(|b| crate::motion_values::are_motion_bindings_active(b.as_slice(), ctx.now))
    {
        ctx.has_blocked_cache_feature = true;
    }
    if base_style
        .and_then(|s| s.shader.as_ref())
        .is_some_and(|sh| sh.animated)
        || element.element_type == "virtual-list"
        || element.element_type == "mirror"
        || (element.element_type == "markdown" && element.events().contains("linkClick"))
    {
        ctx.has_blocked_cache_feature = true;
    }
    let motion_style = if has_motion {
        ctx.motion_states
            .get(&id)
            .and_then(|state| state.visible_style(ctx.now))
    } else {
        None
    };
    let fallback_size = ctx
        .fallback_root_size
        .and_then(|(fid, sz)| (fid == id).then_some(sz));
    let animated_style =
        if motion_style.is_some() || has_scroll_bind || has_motion_bind || fallback_size.is_some()
        {
            let mut resolved = base_style.cloned().unwrap_or_default();
            if let Some(motion_style) = motion_style {
                motion_style.apply_to(&mut resolved);
            }
            if let Some(ref bindings) = resolved.scroll_bind.clone() {
                crate::scroll_state::apply_scroll_bindings_to_style(
                    ctx.scroll_registry,
                    &mut resolved,
                    bindings.as_slice(),
                );
            }
            if let Some(ref bindings) = resolved.motion_bind.clone() {
                crate::motion_values::apply_motion_bindings_to_style(
                    &mut resolved,
                    bindings.as_slice(),
                );
            }
            if let Some(sz) = fallback_size {
                resolved.width = Some(crate::style::DimensionValue::Pixels(
                    f32::from(sz.width) as f64,
                ));
                resolved.height = Some(crate::style::DimensionValue::Pixels(
                    f32::from(sz.height) as f64,
                ));
                resolved.min_width = None;
                resolved.max_width = None;
                resolved.min_height = None;
                resolved.max_height = None;
                resolved.margin = Some(0.0);
                resolved.margin_top = Some(0.0);
                resolved.margin_right = Some(0.0);
                resolved.margin_bottom = Some(0.0);
                resolved.margin_left = Some(0.0);
                resolved.top = None;
                resolved.right = None;
                resolved.bottom = None;
                resolved.left = None;
            }
            Some(resolved)
        } else {
            None
        };
    let style = animated_style.as_ref().or(base_style);

    // Hidden fixed-size containers (e.g. occluded windows/widgets) paint nothing
    // and never steal mouse/wheel hits (see automation/frame.rs & style.rs).
    // Skipping their descendants avoids building/laying out buried windows.
    if element.element_type == "div"
        && style.is_some_and(|s| {
            s.visibility.as_deref() == Some("hidden")
                && s.display.as_deref() != Some("none")
                && matches!(s.width, Some(crate::style::DimensionValue::Pixels(_)))
                && matches!(s.height, Some(crate::style::DimensionValue::Pixels(_)))
        })
        && !element
            .custom_props()
            .contains_key(crate::custom_elements::mirror::NAME)
    {
        let mut el = kgx::div();
        if let Some(s) = style {
            el = apply_styles(el, s);
        }
        return el.into_any_element();
    }

    // Inheritable style resolves once here so both built-ins and custom
    // elements see the same cascade.
    let parent_inherited = ctx.inherited.clone();
    ctx.inherited = parent_inherited.clone().descend(style);

    // A `highlight` here replaces any ancestor's: the nearest declaration wins,
    // and `GroupList::collect` skips nested declarations so an ancestor never
    // resolves or counts matches that will not paint.
    if let Some(value) = element.custom_props().get("highlight") {
        let has_listener = element.events().contains("highlight");
        let resolved = resolve_highlight(
            ctx.highlights,
            ctx.tree,
            id,
            value,
            &Theme::dark(),
            has_listener,
        );
        if let Some((_, Some(total))) = &resolved {
            ctx.highlight_events.push((id, *total));
        }
        ctx.inherited.highlight = resolved.map(|(context, _)| context);
    }

    let built = match element.element_type.as_str() {
        // `<text>` is a `<div>` that happens to carry a string. Giving it its
        // own builder meant every interaction prop on the shared `Props` type
        // (onClick, hover, focus, tabIndex) type-checked, registered a JS
        // listener, and then silently did nothing.
        "div" | "text" => {
            ctx.custom_registry.destroy(id);
            build_host_container(element, style, ctx, window, cx)
        }
        "virtual-list" => {
            ctx.custom_registry.destroy(id);
            build_virtual_list(element, ctx, window, cx)
        }

        // Polymorphic dispatch for all custom elements.
        custom_type => {
            let custom_children: Vec<kgx::AnyElement> = element
                .children
                .iter()
                .copied()
                .filter(|child_id| ctx.tree.elements.contains_key(child_id))
                .map(|child_id| build_element(child_id, ctx, window, cx))
                .collect();
            let inherited = ctx.inherited.clone();
            let render_ctx = CustomRenderContext {
                id,
                now: ctx.now,
                events: element.events(),
                event_callback: ctx.event_callback,
                click_press: ctx.click_press.clone(),
                focus_handle: ctx.focus_handles.get(&id),
                keyboard_focus: ctx.keyboard_focus.clone(),
                style,
                children: custom_children,
                selection: ctx.selection.clone(),
                selectable: inherited.selectable,
                selection_wash: inherited.selection_wash,
                highlight_set: inherited.highlight.clone(),
                props: element.custom_props(),
            };
            let rendered = ctx.custom_registry.render_with_revision(
                custom_type,
                element.custom_props(),
                Some(element.own_revision),
                render_ctx,
                window,
                cx,
            );
            if ctx.custom_registry.has_active_transition_or_load(id) {
                ctx.has_blocked_cache_feature = true;
            }
            rendered
        }
    };

    ctx.inherited = parent_inherited;
    match element.custom_props().get(crate::custom_elements::mirror::NAME) {
        Some(serde_json::Value::String(name)) => {
            crate::custom_elements::mirror::mirrored(name, built)
        }
        _ => built,
    }
}

fn build_virtual_list(
    element: &crate::retained_tree::RetainedElement,
    ctx: &mut BuildCtx,
    window: &mut kgx::Window,
    cx: &mut kgx::Context<KazumiGXView>,
) -> kgx::AnyElement {
    use kgx::prelude::*;

    let focusable_rows: HashSet<u64> = ctx
        .focus_handles
        .keys()
        .filter_map(|element_id| virtual_row_ancestor(ctx.tree, element.id, *element_id))
        .collect();
    let focused_row = ctx
        .focus_handles
        .iter()
        .find_map(|(element_id, handle)| {
            handle
                .is_focused(window)
                .then(|| virtual_row_ancestor(ctx.tree, element.id, *element_id))
                .flatten()
        })
        .or_else(|| {
            ctx.focus_handles.keys().find_map(|element_id| {
                ctx.tree
                    .elements
                    .get(element_id)
                    .is_some_and(|element| element.auto_focus)
                    .then(|| virtual_row_ancestor(ctx.tree, element.id, *element_id))
                    .flatten()
            })
        });
    let config = VirtualListConfig::from_element(element);
    let window_start = if config.item_count.is_some() {
        window_start_from_element(element)
    } else {
        0
    };
    let source = VirtualListSource {
        revision: element.subtree_revision,
        config,
        window_start,
        focusable_rows,
    };
    let tree = ctx.tree;
    let rows = || -> (Vec<u64>, Vec<u64>) {
        element
            .children
            .iter()
            .filter_map(|child_id| {
                let child = tree.elements.get(child_id)?;
                Some((*child_id, child.subtree_revision))
            })
            .unzip()
    };
    let list_state = match ctx.virtual_lists.entry(element.id) {
        std::collections::hash_map::Entry::Occupied(entry) => {
            let entry = entry.into_mut();
            if entry.source.as_ref() != Some(&source) {
                let (child_ids, child_revisions) = rows();
                entry.sync(
                    config,
                    window_start,
                    child_ids,
                    child_revisions,
                    &source.focusable_rows,
                    cx,
                );
                entry.source = Some(source);
            }
            if let Some(row_id) = focused_row.filter(|row_id| !entry.seen_rows.contains(row_id)) {
                if let Some(index) = entry.logical_index_of(row_id) {
                    entry.state.scroll_to(kgx::ListOffset {
                        item_ix: index,
                        offset_in_item: kgx::px(0.0),
                    });
                }
            }
            entry.state.clone()
        }
        std::collections::hash_map::Entry::Vacant(entry) => {
            let (child_ids, child_revisions) = rows();
            let row_focus_handles = child_ids
                .iter()
                .map(|id| source.focusable_rows.contains(id).then(|| cx.focus_handle()))
                .collect();
            let entry = entry.insert(VirtualListEntry::new(
                config,
                window_start,
                child_ids,
                child_revisions,
                row_focus_handles,
            ));
            entry.source = Some(source);
            if let Some(row_id) = focused_row {
                if let Some(index) = entry.logical_index_of(row_id) {
                    entry.state.scroll_to(kgx::ListOffset {
                        item_ix: index,
                        offset_in_item: kgx::px(0.0),
                    });
                }
            }
            entry.state.clone()
        }
    };

    // Queued scrolls apply here, after `sync` spliced this frame's child
    // changes, so the indices JS computed against its committed child list are
    // the indices the splice-adjusted ListState sees.
    if let Some(offset) =
        ctx.pending_virtual_list_scrolls.borrow_mut().remove(&element.id)
    {
        list_state.scroll_to(offset);
    }

    if element.events().contains("visibleRange") {
        let callback = ctx.event_callback.clone();
        let list_id = element.id;
        list_state.set_scroll_handler(move |event, _window, _cx| {
            emit_event_full(&callback, list_id, "visibleRange", |payload| {
                payload.start_index = Some(event.visible_range.start as f64);
                payload.end_index = Some(event.visible_range.end as f64);
            });
        });
    }

    let list_id = element.id;
    // Cloned, not copied: kgx runs this processor once per requested row, so
    // the captured value must survive every call.
    let inherited = ctx.inherited.clone();
    let render_item = cx.processor(move |view, index: usize, window, cx| {
        let Some(entry) = view.virtual_lists.get(&list_id) else {
            return unmounted_virtual_row(1.0);
        };
        let Some(child_id) = entry.child_at(index) else {
            // Empty measures as 0 and poisons ListState. Keep the estimate.
            return unmounted_virtual_row(entry.config.estimated_item_height.unwrap_or(1.0));
        };
        view.build_virtual_child(list_id, index, child_id, inherited.clone(), window, cx)
    });
    let scroll_state = list_state.clone();
    let mut list = kgx::list(list_state, render_item)
        .with_sizing_behavior(kgx::ListSizingBehavior::Auto)
        .id(kgx::ElementId::Name(kgx::SharedString::from(format!(
            "__kazumigx_virtual_list_{}",
            element.id
        ))));
    if let Some(style) = element.style.as_deref() {
        list = apply_styles(list, style);
        apply_overscroll(list.style(), style);
    }
    let list = apply_accessibility(list, element.custom_props(), None).into_any_element();
    match element
        .style
        .as_deref()
        .and_then(|style| ThumbStyle::of(style, false, true))
    {
        Some(thumbs) => ListWithScrollbar {
            list,
            state: scroll_state,
            thumbs,
        }
        .into_any_element(),
        None => list,
    }
}

fn unmounted_virtual_row(height: f32) -> kgx::AnyElement {
    use kgx::prelude::*;
    kgx::div().h(kgx::px(height.max(1.0))).w_full().into_any()
}

fn virtual_row_ancestor(tree: &RetainedTree, list_id: u64, element_id: u64) -> Option<u64> {
    let mut current = element_id;
    loop {
        let parent = tree.elements.get(&current)?.parent?;
        if parent == list_id {
            return Some(current);
        }
        current = parent;
    }
}

fn joined_text_content(
    tree: &RetainedTree,
    element: &crate::retained_tree::RetainedElement,
) -> Option<String> {
    if let Some(content) = element.content.as_deref().filter(|value| !value.is_empty()) {
        return Some(content.to_string());
    }
    let mut joined = String::new();
    for child_id in &element.children {
        let Some(child) = tree.elements.get(child_id) else {
            continue;
        };
        if child.element_type == "text" {
            if let Some(content) = child.content.as_deref() {
                joined.push_str(content);
            }
        }
    }
    (!joined.is_empty()).then_some(joined)
}

fn click_press_frame_hooks(
    click_press: SharedClickPress,
    tree_arc: Arc<Mutex<crate::retained_tree::RetainedTree>>,
    callback: Option<EventCallback>,
) -> impl kgx::IntoElement {
    use kgx::{
        canvas, prelude::*, px, DispatchPhase, MouseButton, MouseDownEvent, MouseMoveEvent,
        MouseUpEvent, ScrollWheelEvent,
    };

    canvas(
        |_, _, _| (),
        move |_, _, window, _| {
            window.on_mouse_event(move |_event: &ScrollWheelEvent, phase, _window, _cx| {
                if phase == DispatchPhase::Capture {
                    next_event_dispatch_id();
                }
            });

            let down_state = click_press.clone();
            window.on_mouse_event(move |event: &MouseDownEvent, phase, _window, _cx| {
                if phase == DispatchPhase::Capture {
                    next_event_dispatch_id();
                    if event.button == MouseButton::Left {
                        down_state.borrow_mut().begin_press();
                    }
                }
            });

            let move_state = click_press.clone();
            let move_tree = tree_arc.clone();
            let move_cb = callback.clone();
            window.on_mouse_event(move |event: &MouseMoveEvent, phase, _window, _cx| {
                if phase == DispatchPhase::Capture {
                    next_event_dispatch_id();
                    move_state.borrow_mut().begin_move();
                    return;
                }
                if event.pressed_button != Some(MouseButton::Left) {
                    return;
                }
                let pending: Vec<u64> = {
                    let st = move_state.borrow();
                    if st.drag_targets.is_empty() {
                        return;
                    }
                    st.drag_targets
                        .iter()
                        .copied()
                        .filter(|id| !st.handled_this_event.contains(id))
                        .collect()
                };
                if pending.is_empty() {
                    return;
                }
                let deliverable: Vec<u64> = {
                    let tree = move_tree.lock().unwrap();
                    pending
                        .into_iter()
                        .filter(|id| {
                            tree.elements
                                .get(id)
                                .is_some_and(|el| el.events().contains("mouseMove"))
                        })
                        .collect()
                };
                let (x, y) = point_to_xy(event.position);
                for target_id in deliverable {
                    let mods = event.modifiers.into();
                    emit_event_full(&move_cb, target_id, "mouseMove", |p| {
                        p.x = Some(x);
                        p.y = Some(y);
                        p.modifiers = Some(mods);
                        p.pressed_button = Some(0);
                    });
                }
            });

            let up_state = click_press.clone();
            let up_tree = tree_arc.clone();
            let up_cb = callback.clone();
            window.on_mouse_event(move |event: &MouseUpEvent, phase, _window, _cx| {
                if phase == DispatchPhase::Capture {
                    next_event_dispatch_id();
                    if event.button == MouseButton::Left {
                        up_state.borrow_mut().begin_release();
                    }
                    return;
                }
                if event.button != MouseButton::Left {
                    return;
                }
                let pending: Vec<u64> = {
                    let mut st = up_state.borrow_mut();
                    let targets = std::mem::take(&mut st.drag_targets);
                    targets
                        .into_iter()
                        .filter(|id| !st.handled_this_event.contains(id))
                        .collect()
                };
                if pending.is_empty() {
                    return;
                }
                let deliverable: Vec<u64> = {
                    let tree = up_tree.lock().unwrap();
                    pending
                        .into_iter()
                        .filter(|id| {
                            tree.elements
                                .get(id)
                                .is_some_and(|el| el.events().contains("mouseUp"))
                        })
                        .collect()
                };
                let (x, y) = point_to_xy(event.position);
                let click_count = event.click_count as u32;
                for target_id in deliverable {
                    let mods = event.modifiers.into();
                    emit_event_full(&up_cb, target_id, "mouseUp", |p| {
                        p.x = Some(x);
                        p.y = Some(y);
                        p.button = Some(0);
                        p.click_count = Some(click_count);
                        p.modifiers = Some(mods);
                    });
                }
            });
        },
    )
    .absolute()
    .w(px(0.0))
    .h(px(0.0))
}

pub(crate) fn apply_layer_occlusion<E: kgx::InteractiveElement>(
    el: E,
    style: &StyleDesc,
) -> E {
    match crate::style::layer_occlusion(style) {
        crate::style::LayerOcclusion::None => el,
        crate::style::LayerOcclusion::BlockMouseExceptScroll => el.block_mouse_except_scroll(),
        crate::style::LayerOcclusion::BlockMouse => el.occlude(),
    }
}

pub(crate) fn emit_mouse_down(
    callback: &Option<EventCallback>,
    id: u64,
    event: &kgx::MouseDownEvent,
) {
    emit_event_full(callback, id, "mouseDown", |p| {
        let (x, y) = point_to_xy(event.position);
        p.dispatch_id = Some(current_event_dispatch_id());
        p.x = Some(x);
        p.y = Some(y);
        p.button = Some(mouse_button_to_u32(event.button));
        p.click_count = Some(event.click_count as u32);
        p.modifiers = Some(event.modifiers.into());
    });
}

pub(crate) fn wire_primary_click<E: kgx::StatefulInteractiveElement>(
    el: E,
    id: u64,
    callback: Option<EventCallback>,
    click_press: SharedClickPress,
    prevent_default: bool,
    stop_propagation: bool,
) -> E {
    let press_down = click_press.clone();
    let press_up = click_press;
    // KGX's higher-level on_click gesture is not finalized by the embedded
    // macOS pump. Bubble listeners run in reverse registration order, so attach
    // click's mouse-up before any user onMouseUp listener to keep onMouseUp
    // ahead of onClick. Requiring the same element to have been hovered on
    // primary mouse-down prevents a modal/backdrop that closes on mouse-down
    // from leaking a phantom click to elements underneath.
    el.capture_mouse_press(kgx::MouseButton::Left, move |_event, covered, _window, _cx| {
        let mut press = press_down.borrow_mut();
        press.record_press(id);
        if covered {
            press.record_covered(id);
        }
    })
    // The box around may follow the pointer, and what is in it can still be pressed.
    .on_mouse_release(kgx::MouseButton::Left, move |mouse_event, covered, window, _cx| {
        if !press_up.borrow().was_pressed(id) {
            return;
        }
        let from_child = covered || press_up.borrow().was_covered(id);
        if prevent_default {
            window.prevent_default();
        }
        if stop_propagation {
            press_up.borrow_mut().stop_click();
        }
        emit_event_full(&callback, id, "click", |p| {
            let (x, y) = point_to_xy(mouse_event.position);
            p.dispatch_id = Some(current_event_dispatch_id());
            p.x = Some(x);
            p.y = Some(y);
            p.button = Some(0);
            p.modifiers = Some(mouse_event.modifiers.into());
            p.click_count = Some(mouse_event.click_count as u32);
            p.is_right_click = Some(false);
            p.from_child = from_child.then_some(true);
        });
    })
}

/// The one builder for `<div>` and `<text>`.
///
/// Both get the same stable KGX id, so kgx keeps their interactive element
/// state (hover, active, pointer capture, scroll, accessibility node) across
/// frames, and both wire the whole shared `Props` surface.
pub(crate) fn build_host_container(
    element: &crate::retained_tree::RetainedElement,
    style: Option<&StyleDesc>,
    ctx: &mut BuildCtx,
    window: &mut kgx::Window,
    cx: &mut kgx::Context<KazumiGXView>,
) -> kgx::AnyElement {
    use kgx::prelude::*;

    // `ElementId::Integer` rather than a formatted name: host ids are already
    // unique per renderer, and every `<div>` and `<text>` builds one of these on
    // every frame, so the string allocation was pure overhead. Custom elements
    // use `ElementId::Name`, which is a different variant and cannot collide.
    let mut el = kgx::div().id(kgx::ElementId::Integer(element.id));

    if let Some(style) = style {
        if style.shader.as_ref().is_some_and(|shader| shader.animated) {
            ctx.has_animated_shader = true;
        }
        if let Some(interned) = element
            .style
            .as_ref()
            .filter(|interned| std::ptr::eq(interned.as_ref(), style))
        {
            let cached = ctx.host_styles.resolve_entry(interned);
            *el.style() = cached.refinement.clone();
            if let Some(shaders) = cached.shaders.as_deref() {
                el = crate::compositor::apply_resolved_background_shaders(
                    el,
                    shaders,
                    ctx.time_secs,
                );
            }
            el = apply_interactive_states(el, style);
        } else {
            el = apply_interactive_styles(el, style);
            el = crate::compositor::apply_background_shaders(el, style, ctx.time_secs);
        }

        el = apply_layer_occlusion(el, style);
    }

    // In CSS flexbox, a direct in-flow child of a vertical scroll container keeps
    // its intrinsic content height instead of shrinking to the scrollport height.
    // Taffy defaults flex_shrink to 1.0, which collapses scrollable flex-column
    // wrappers down to viewport height and reports scroll_max = 0 unless prevented.
    if style.is_none_or(|s| {
        s.flex_shrink.is_none()
            && s.flex_grow.is_none()
            && !matches!(s.position.as_deref(), Some("absolute" | "fixed"))
    }) && element
        .parent
        .and_then(|pid| ctx.tree.elements.get(&pid))
        .is_some_and(|parent| {
            parent.style.as_deref().is_some_and(|ps| {
                let ry = ps.overflow_y.as_deref().or(ps.overflow.as_deref());
                ry == Some("scroll")
                    && ps.display.as_deref() != Some("grid")
                    && !matches!(ps.flex_direction.as_deref(), Some("row" | "row-reverse"))
            })
        })
    {
        el.style().flex_shrink = Some(0.0);
    }

    // ── Overflow: scroll ─────────────────────────────────────────────
    // overflow_scroll() requires StatefulInteractiveElement (only on Stateful<Div>),
    // so we handle it here rather than in apply_styles (which takes E: Styled).
    //
    // CSS precedence: axis-specific props (overflowX/Y) override the shorthand
    // (overflow). E.g. { overflow: "scroll", overflowY: "hidden" } → scroll X only.
    //
    // overflow-x only works as a flex viewport. Default display is Block, so a
    // wide child fills the parent instead of overflowing. Zed's code-block path:
    // flex + min_w_0 on the scroller, flex_none on the child.
    let mut overflow_x_only = false;
    let mut is_scroll_container = false;
    if let Some(style) = style {
        // Resolve each axis: axis-specific overrides shorthand.
        let resolved_x = style.overflow_x.as_deref().or(style.overflow.as_deref());
        let resolved_y = style.overflow_y.as_deref().or(style.overflow.as_deref());

        let needs_scroll_x = resolved_x == Some("scroll");
        let needs_scroll_y = resolved_y == Some("scroll");

        if needs_scroll_x && needs_scroll_y {
            el = el.overflow_scroll();
            // KGX zeroes the smaller of the two deltas by default, so one
            // diagonal wheel moves one axis. A browser moves both, and a
            // two-axis container is exactly where a user expects that.
            el.style().allow_concurrent_scroll = Some(true);
        } else if needs_scroll_x {
            overflow_x_only = true;
            el = el
                .flex()
                .min_w_0()
                .overflow_x_scroll()
                .restrict_scroll_to_axis();
        } else if needs_scroll_y {
            el = el.overflow_y_scroll().restrict_scroll_to_axis();
        }

        if let Some(policy) = parse_scroll_policy(style.scroll_policy.as_deref()) {
            el.style().scroll_policy = Some(policy);
            match policy {
                kgx::ScrollPolicy::Vertical | kgx::ScrollPolicy::Horizontal => {
                    el.style().restrict_scroll_to_axis = Some(true);
                    el.style().allow_concurrent_scroll = Some(false);
                }
                kgx::ScrollPolicy::Both | kgx::ScrollPolicy::Free => {
                    el.style().restrict_scroll_to_axis = Some(false);
                    el.style().allow_concurrent_scroll = Some(true);
                }
                kgx::ScrollPolicy::DirectionLocked => {
                    el.style().restrict_scroll_to_axis = Some(true);
                    el.style().allow_concurrent_scroll = Some(false);
                }
                kgx::ScrollPolicy::Auto => {}
            }
        }

        apply_overscroll(el.style(), style);

        // Attach a persistent ScrollHandle when scrolling is enabled.
        // The handle persists across renders (stored in KazumiGXView::scroll_handles)
        // so KGX maintains the scroll offset between frames.
        if needs_scroll_x || needs_scroll_y {
            is_scroll_container = true;
            let handle = ctx
                .scroll_handles
                .entry(element.id)
                .or_insert_with(kgx::ScrollHandle::new);
            el = el.track_scroll(handle);
        } else {
            // Element is no longer scrollable — remove stale handle.
            ctx.scroll_handles.remove(&element.id);
        }
    } else {
        // No style at all — remove stale handle if it existed.
        ctx.scroll_handles.remove(&element.id);
    }

    // If a FocusHandle was pre-created for this element (by sync_focus_handles),
    // attach it via track_focus. This makes the element focusable — clicking it
    // or tabbing to it gives it keyboard focus. The handle persists across renders
    // because it's stored in KazumiGXView::focus_handles.
    if style.and_then(|style| style.position.as_deref()).is_none() {
        el = el.relative();
    }
    let parent_own_rev = element
        .parent
        .and_then(|pid| ctx.tree.elements.get(&pid))
        .map(|parent| parent.own_revision)
        .unwrap_or(0);
    let viewport_target = ctx.viewport_clip.as_ref().map(|clip| {
        crate::viewport::ViewportRecordTarget {
            collector: ctx.viewport.collector(),
            scroll_handles: clip.scroll_handles.clone(),
            element_id: element.id,
            parent_id: element.parent,
            scroll_root_id: clip.scroll_root_id,
            epoch: clip.epoch,
            subtree_revision: element.subtree_revision,
            parent_own_revision: parent_own_rev,
            ancestor_own_hash: ctx.ancestor_own_hash,
            visual_margin: crate::viewport::spacer::visual_margin_of(style),
            clips_children: crate::viewport::spacer::clips_children(style),
        }
    });
    el = crate::automation::track_host_bounds(
        el,
        element.id,
        selection_start_flag(style),
        paint_reporter(element.id, element.events(), ctx),
        viewport_target,
    );

    if let Some(handle) = ctx.focus_handles.get(&element.id) {
        el = el.track_focus(handle);
        el = apply_focus_visible(el, element.id, style, ctx.keyboard_focus.as_deref());
    }
    if let Some(tab_index) = element
        .custom_props()
        .get("tabIndex")
        .and_then(|value| value.as_i64())
        .and_then(|index| isize::try_from(index).ok())
    {
        el = el.tab_index(tab_index).tab_stop(tab_index >= 0);
    }

    // React text instances (`createTextInstance`) are also type `text` and
    // hold `content`. Only the host `<text>` (no content of its own) gets
    // Label. The inner nodes stay out of the AX tree so VoiceOver does not
    // hear the same string twice.
    if window.is_a11y_active() {
        let is_text_host = element.element_type == "text" && element.content.is_none();
        let default_role = is_text_host.then_some(kgx::Role::Label);
        el = apply_accessibility(el, element.custom_props(), default_role);
        if is_text_host && element.custom_props().get("aria-valuetext").is_none() {
            if let Some(content) = joined_text_content(ctx.tree, element) {
                el = el.aria_value(content);
            }
        }
    }

    // Wire up events.
    // Some events (on_hover, on_aux_click) require a stateful element (.id()),
    // which we already set above. Others (on_mouse_down, on_key_down) work
    // on any InteractiveElement.
    if element.events().contains("click") {
        let id = element.id;
        let callback = ctx.event_callback.clone();
        el = wire_primary_click(
            el,
            id,
            callback,
            ctx.click_press.clone(),
            element_prevents_default(element, "click"),
            element_stops_propagation(element, "click"),
        );
        el = apply_a11y_click(el, element.events(), id, ctx.event_callback);
    }

    for event_type in element.events() {
        let id = element.id;
        let callback = ctx.event_callback.clone();
        let prevent_def = element_prevents_default(element, event_type.as_str());
        let stop_prop = element_stops_propagation(element, event_type.as_str());
        match event_type.as_str() {
            // ── Aux click (non-primary), like the DOM `auxclick` ──
            "auxClick" => {
                el = el.on_aux_click(move |click_event, window, cx| {
                    if prevent_def {
                        window.prevent_default();
                    }
                    if stop_prop {
                        cx.stop_propagation();
                    }
                    emit_event_full(&callback, id, "auxClick", |p| {
                        let (x, y) = point_to_xy(click_event.position());
                        p.dispatch_id = Some(current_event_dispatch_id());
                        p.x = Some(x);
                        p.y = Some(y);
                        p.modifiers = Some(click_event.modifiers().into());
                        p.click_count = Some(click_event.click_count() as u32);
                        p.is_right_click = Some(click_event.is_right_click());
                    });
                });
            }

            // ── Mouse down (all buttons) ─────────────────────────
            "mouseDown" => {
                // Wire all three buttons so JS gets right-click, middle-click, etc.
                for &button in &[
                    kgx::MouseButton::Left,
                    kgx::MouseButton::Middle,
                    kgx::MouseButton::Right,
                ] {
                    let callback = callback.clone();
                    let drag_press = ctx.click_press.clone();
                    el = el.on_mouse_down(button, move |mouse_event, window, cx| {
                        if prevent_def {
                            window.prevent_default();
                        }
                        if stop_prop {
                            cx.stop_propagation();
                        }
                        if mouse_event.button == kgx::MouseButton::Left {
                            drag_press.borrow_mut().record_drag_target(id);
                        }
                        emit_mouse_down(&callback, id, mouse_event);
                    });
                }
            }

            // ── Mouse up (all buttons) ───────────────────────────
            "mouseUp" => {
                for &button in &[
                    kgx::MouseButton::Left,
                    kgx::MouseButton::Middle,
                    kgx::MouseButton::Right,
                ] {
                    let callback = callback.clone();
                    let drag_press = ctx.click_press.clone();
                    el = el.on_mouse_up(button, move |mouse_event, window, cx| {
                        if prevent_def {
                            window.prevent_default();
                        }
                        if stop_prop {
                            cx.stop_propagation();
                        }
                        if mouse_event.button == kgx::MouseButton::Left {
                            drag_press.borrow_mut().mark_handled(id);
                        }
                        emit_event_full(&callback, id, "mouseUp", |p| {
                            let (x, y) = point_to_xy(mouse_event.position);
                            p.dispatch_id = Some(current_event_dispatch_id());
                            p.x = Some(x);
                            p.y = Some(y);
                            p.button = Some(mouse_button_to_u32(mouse_event.button));
                            p.click_count = Some(mouse_event.click_count as u32);
                            p.modifiers = Some(mouse_event.modifiers.into());
                        });
                    });
                }
            }

            // ── Mouse move ───────────────────────────────────────
            "mouseMove" => {
                let drag_press = ctx.click_press.clone();
                el = el.on_mouse_move(move |mouse_event, window, cx| {
                    if prevent_def {
                        window.prevent_default();
                    }
                    if stop_prop {
                        cx.stop_propagation();
                    }
                    drag_press.borrow_mut().mark_handled(id);
                    emit_event_full(&callback, id, "mouseMove", |p| {
                        let (x, y) = point_to_xy(mouse_event.position);
                        p.dispatch_id = Some(current_event_dispatch_id());
                        p.x = Some(x);
                        p.y = Some(y);
                        p.modifiers = Some(mouse_event.modifiers.into());
                        p.pressed_button = mouse_event.pressed_button.map(mouse_button_to_u32);
                    });
                });
            }

            // ── Hover (mouseEnter + mouseLeave) ──────────────────
            // KGX's on_hover fires with true on enter, false on leave.
            // We split into two distinct event types for the React side.
            "mouseEnter" | "mouseLeave" => {
                // Only wire once even if both mouseEnter and mouseLeave are registered.
                // Check if we already wired on_hover via the other event.
                let has_enter = element.events().contains("mouseEnter");
                let has_leave = element.events().contains("mouseLeave");
                // Wire on first encounter (mouseEnter sorts before mouseLeave).
                if event_type.as_str() == "mouseEnter" || !has_enter {
                    let callback_enter = if has_enter {
                        ctx.event_callback.clone()
                    } else {
                        None
                    };
                    let callback_leave = if has_leave {
                        ctx.event_callback.clone()
                    } else {
                        None
                    };
                    el = el.on_hover(move |&is_hovered, _window, _cx| {
                        if is_hovered {
                            emit_event_full(&callback_enter, id, "mouseEnter", |p| {
                                p.hovered = Some(true);
                            });
                        } else {
                            emit_event_full(&callback_leave, id, "mouseLeave", |p| {
                                p.hovered = Some(false);
                            });
                        }
                    });
                }
            }

            // ── Mouse down outside ───────────────────────────────
            // Fires when the user clicks OUTSIDE this element.
            // Critical for "click outside to close" pattern (dropdowns, modals).
            "mouseDownOutside" => {
                el = el.on_mouse_down_out(move |mouse_event, _window, _cx| {
                    emit_event_full(&callback, id, "mouseDownOutside", |p| {
                        let (x, y) = point_to_xy(mouse_event.position);
                        p.x = Some(x);
                        p.y = Some(y);
                        p.button = Some(mouse_button_to_u32(mouse_event.button));
                        p.modifiers = Some(mouse_event.modifiers.into());
                    });
                });
            }

            // ── File drop (Finder / OS paths) ────────────────────
            "fileDrop" => {
                el = el.on_drop(move |dropped: &kgx::ExternalPaths, window, _cx| {
                    emit_file_drop(&callback, id, dropped, window.mouse_position());
                });
            }

            // ── Scroll wheel ─────────────────────────────────────
            "scroll" => {
                el = el.on_scroll_wheel(move |scroll_event, window, cx| {
                    // In KGX, preventing scroll default must also stop propagation so
                    // enclosing `overflow_y_scroll` containers do not scroll the page.
                    if prevent_def {
                        window.prevent_default();
                        cx.stop_propagation();
                    } else if stop_prop {
                        cx.stop_propagation();
                    }
                    emit_event_full(&callback, id, "scroll", |p| {
                        let (x, y) = point_to_xy(scroll_event.position);
                        p.dispatch_id = Some(current_event_dispatch_id());
                        p.x = Some(x);
                        p.y = Some(y);
                        p.modifiers = Some(scroll_event.modifiers.into());
                        p.precise = Some(scroll_event.delta.precise());

                        // Convert ScrollDelta to pixel values.
                        // For Lines delta, we use a default line height of 20px.
                        let line_height = kgx::px(20.0);
                        let pixel_delta = scroll_event.delta.pixel_delta(line_height);
                        p.delta_x = Some(f64::from(f32::from(pixel_delta.x)));
                        p.delta_y = Some(f64::from(f32::from(pixel_delta.y)));

                        p.touch_phase = Some(match scroll_event.touch_phase {
                            kgx::TouchPhase::Started => "started".to_string(),
                            kgx::TouchPhase::Moved => "moved".to_string(),
                            kgx::TouchPhase::Ended => "ended".to_string(),
                            kgx::TouchPhase::Cancelled => "cancelled".to_string(),
                        });
                    });
                });
            }

            // ── Pinch / Rotate gesture ───────────────────────────
            "pinch" => {
                el = el.on_pinch(move |pinch_event, window, cx| {
                    if prevent_def {
                        window.prevent_default();
                        cx.stop_propagation();
                    } else if stop_prop {
                        cx.stop_propagation();
                    }
                    emit_event_full(&callback, id, "pinch", |p| {
                        let (x, y) = point_to_xy(pinch_event.position);
                        p.dispatch_id = Some(current_event_dispatch_id());
                        p.x = Some(x);
                        p.y = Some(y);
                        p.modifiers = Some(pinch_event.modifiers.into());
                        p.delta_y = Some(f64::from(pinch_event.delta));
                        p.rotation = Some(f64::from(pinch_event.rotation));
                        p.touch_phase = Some(match pinch_event.phase {
                            kgx::TouchPhase::Started => "started".to_string(),
                            kgx::TouchPhase::Moved => "moved".to_string(),
                            kgx::TouchPhase::Ended => "ended".to_string(),
                            kgx::TouchPhase::Cancelled => "cancelled".to_string(),
                        });
                    });
                });
            }

            // ── Key down ─────────────────────────────────────────
            // Requires .focusable() (set above). Element must be focused
            // (clicked or tabbed to) for these to fire.
            "keyDown" => {
                el = el.on_key_down(move |key_event, window, cx| {
                    if prevent_def {
                        window.prevent_default();
                    }
                    if stop_prop {
                        cx.stop_propagation();
                    }
                    emit_key_event(
                        &callback,
                        id,
                        "keyDown",
                        &key_event.keystroke,
                        Some(key_event.is_held),
                    );
                });
            }

            // ── Key up ───────────────────────────────────────────
            "keyUp" => {
                el = el.on_key_up(move |key_event, window, cx| {
                    if prevent_def {
                        window.prevent_default();
                    }
                    if stop_prop {
                        cx.stop_propagation();
                    }
                    emit_key_event(&callback, id, "keyUp", &key_event.keystroke, None);
                });
            }

            // ── Focus / Blur ─────────────────────────────────────
            // Event emission is handled by FocusHandle subscriptions
            // set up in KazumiGXView::sync_focus_handles(). The handle is
            // attached to this element via .track_focus() above.
            "focus" | "blur" => {}

            _ => {}
        }
    }

    if !element.events().contains("scroll")
        && (element_prevents_default(element, "scroll")
            || element_stops_propagation(element, "scroll"))
    {
        let prevent = element_prevents_default(element, "scroll");
        el = el.on_scroll_wheel(move |_scroll_event, window, cx| {
            if prevent {
                window.prevent_default();
            }
            cx.stop_propagation();
        });
    }

    if !element.events().contains("pinch")
        && (element_prevents_default(element, "pinch")
            || element_stops_propagation(element, "pinch"))
    {
        let prevent = element_prevents_default(element, "pinch");
        el = el.on_pinch(move |_pinch_event, window, cx| {
            if prevent {
                window.prevent_default();
            }
            cx.stop_propagation();
        });
    }

    if element.events().contains("mouseDown") && element.events().contains("mouseMove") {
        el = el.capture_pointer();
    }

    // Text content — selectable, same as a <text> leaf.
    // An empty string paints no glyphs, so it must take no space: kgx's text
    // layout still reserves a full line for "", and Solid's universal renderer
    // creates an empty placeholder text node for every dynamic hole (`<Show>`,
    // `{cond && x}`). Emitting those as full-height lines inflated every
    // conditional row. React never sends empty text, so this is a no-op there.
    if let Some(content) = element.content.as_deref().filter(|value| !value.is_empty()) {
        el = el.child(text_content(element, content, ctx));
    }

    // Children — apply automatic viewport virtualization inside active scrollers.
    let sticky_insets = style.and_then(crate::sticky::StickyInsets::from_style);
    let prev_clip = ctx.viewport_clip.clone();
    let prev_ancestor_hash = ctx.ancestor_own_hash;
    ctx.ancestor_own_hash =
        crate::viewport::mix_ancestor_hash(prev_ancestor_hash, element.own_revision);
    if is_scroll_container {
        if let Some(handle) = ctx.scroll_handles.get(&element.id).cloned() {
            let allow = ctx.culling_allowed && ctx.inherited.highlight.is_none();
            let clip = ctx.viewport.enter_scroll_container(
                element,
                &handle,
                prev_clip.as_ref(),
                window,
                allow,
            );
            ctx.viewport.unplaced += u64::from(allow && !clip.culling_enabled);
            ctx.viewport_clip = Some(clip);
        }
    } else if sticky_insets.is_some() {
        // Sticky elements stay pinned inside the enclosing scrollport even when
        // their natural slot scrolls out of view; never cull their descendants.
        ctx.viewport_clip = None;
    }

    let child_plan = match ctx.viewport_clip.as_ref() {
        Some(clip)
            if clip.culling_enabled
                && ctx.inherited.highlight.is_none()
                && ctx
                    .viewport
                    .should_cull_children_of(element, is_scroll_container) =>
        {
            let scrolls_to_child = is_scroll_container
                && ctx
                    .scroll_handles
                    .get(&element.id)
                    .is_some_and(|handle| handle.has_pending_scroll());
            Some(crate::viewport::plan::plan_host_children(
                element,
                style,
                overflow_x_only || scrolls_to_child,
                ctx.viewport,
                clip,
                ctx.ancestor_own_hash,
                ctx.pinned_ancestors,
                ctx.tree,
            ))
        }
        _ => None,
    };

    if let (Some(plan), Some(clip)) = (child_plan, ctx.viewport_clip.clone()) {
        for item in plan {
            let child = match item {
                crate::viewport::plan::ChildPlan::Build(child_id) => {
                    let unplaced = ctx.viewport_clip.as_ref().is_some_and(|clip| {
                        let child = ctx.tree.elements.get(&child_id);
                        child.is_some_and(|child| ctx.viewport.is_unplaced(child, clip))
                    });
                    ctx.viewport.unplaced += u64::from(unplaced);
                    build_element(child_id, ctx, window, cx)
                }
                crate::viewport::plan::ChildPlan::Placeholder(child_id) => {
                    if let Some(child_el) = ctx.tree.elements.get(&child_id) {
                        ctx.viewport
                            .make_single_placeholder(child_el, ctx.tree, ctx.focus_handles, &clip)
                            .unwrap_or_else(|| build_element(child_id, ctx, window, cx))
                    } else {
                        kgx::Empty.into_any_element()
                    }
                }
                crate::viewport::plan::ChildPlan::CollapsedRun {
                    slot,
                    start,
                    end,
                    main,
                    style: spacer_style,
                    has_focusable,
                } => ctx.viewport.make_collapsed_run_spacer(
                    element.id,
                    slot,
                    &element.children[start..end],
                    main,
                    spacer_style,
                    &clip,
                    has_focusable,
                    ctx.tree,
                    ctx.focus_handles,
                ),
            };
            el = if overflow_x_only {
                el.child(kgx::div().flex_none().child(child))
            } else {
                el.child(child)
            };
        }
    } else {
        for &child_id in &element.children {
            let child = build_element(child_id, ctx, window, cx);
            el = if overflow_x_only {
                el.child(kgx::div().flex_none().child(child))
            } else {
                el.child(child)
            };
        }
    }

    ctx.viewport_clip = prev_clip;
    ctx.ancestor_own_hash = prev_ancestor_hash;

    let sticky_queue = if is_scroll_container {
        let queue: crate::sticky::StickyQueueHandle = Default::default();
        // Flush sticky descendants after normal children so they paint above
        // scrolled siblings, inside this scroll container's clip mask, and
        // before edge scroll shadows / scrollbar thumbs.
        el = el.child(crate::sticky::sticky_flush_layer(queue.clone()));
        Some(queue)
    } else {
        None
    };

    // Last, so scroll state updates, edge shadows, and thumbs paint over content.
    if let (Some(style), Some(handle)) = (style, ctx.scroll_handles.get(&element.id)) {
        let has_x = style.overflow_x.as_deref().or(style.overflow.as_deref()) == Some("scroll");
        let has_y = style.overflow_y.as_deref().or(style.overflow.as_deref()) == Some("scroll");
        if style.scroll_id.is_some() || style.scroll_shadow.is_some() {
            let shadow_spec = crate::scroll_shadow::ResolvedScrollShadow::from_desc(
                style.scroll_shadow.as_ref(),
                has_x,
                has_y,
            );
            el = crate::scroll_shadow::apply_scroll_fade_mask(el, shadow_spec);
            el = el.child(scroll_state_and_shadow_overlay(
                ctx.scroll_registry.clone(),
                element.id,
                style.scroll_id.clone(),
                handle.clone(),
                shadow_spec,
            ));
        }
        if let Some(thumbs) = ThumbStyle::of(style, has_x, has_y) {
            el = el.child(scrollbar_overlay(handle.clone(), thumbs));
        }
    }

    let mut built = el.into_any_element();
    if let Some(queue) = sticky_queue {
        built = crate::sticky::wrap_scroll_container(built, queue);
    } else if element.children.iter().any(|child_id| {
        ctx.tree
            .elements
            .get(child_id)
            .and_then(|child| child.style.as_deref())
            .is_some_and(|s| s.position.as_deref() == Some("sticky"))
    }) {
        built = crate::sticky::wrap_containing_block(built);
    }
    if let Some(insets) = sticky_insets {
        built = crate::sticky::wrap_sticky_element(built, insets);
    }
    built
}

fn apply_overscroll(refinement: &mut kgx::StyleRefinement, style: &StyleDesc) {
    let both = style.overscroll_behavior.as_deref();
    if let Some(value) = style.overscroll_behavior_x.as_deref().or(both) {
        refinement.overscroll_behavior.x = Some(parse_overscroll_behavior(Some(value)));
    }
    if let Some(value) = style.overscroll_behavior_y.as_deref().or(both) {
        refinement.overscroll_behavior.y = Some(parse_overscroll_behavior(Some(value)));
    }
    if let Some(overscroll) = &style.overscroll {
        refinement.overscroll_tuning = Some(overscroll.tuning());
    }
}

fn parse_overscroll_behavior(value: Option<&str>) -> kgx::OverscrollBehavior {
    match value {
        Some("contain") => kgx::OverscrollBehavior::Contain,
        Some("none") => kgx::OverscrollBehavior::None,
        _ => kgx::OverscrollBehavior::Auto,
    }
}

fn parse_scroll_policy(value: Option<&str>) -> Option<kgx::ScrollPolicy> {
    Some(match value? {
        "auto" => kgx::ScrollPolicy::Auto,
        "vertical" => kgx::ScrollPolicy::Vertical,
        "horizontal" => kgx::ScrollPolicy::Horizontal,
        "both" => kgx::ScrollPolicy::Both,
        "directionLocked" | "direction-locked" => kgx::ScrollPolicy::DirectionLocked,
        "free" => kgx::ScrollPolicy::Free,
        _ => return None,
    })
}

fn scroll_state_and_shadow_overlay(
    registry: crate::scroll_state::ScrollRegistry,
    element_id: u64,
    scroll_id: Option<String>,
    handle: kgx::ScrollHandle,
    shadow: crate::scroll_shadow::ResolvedScrollShadow,
) -> kgx::AnyElement {
    use kgx::prelude::*;

    kgx::canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let offset = handle.offset();
            let max = handle.max_offset();
            let opacities = crate::scroll_shadow::compute_edge_opacities(
                offset,
                max,
                shadow.ramp_px(),
                if shadow.is_fade { 1.0 } else { shadow.opacity },
                shadow.edges,
            );
            crate::scroll_state::update_scroll_state(
                &registry,
                element_id,
                scroll_id.as_deref(),
                &handle,
                bounds.size,
                offset,
                max,
                opacities,
                window.frame_time(),
            );
            if shadow.enabled {
                crate::scroll_shadow::paint_scroll_shadows(
                    window,
                    bounds.origin - handle.visual_offset(),
                    bounds.size,
                    shadow,
                    opacities,
                );
            }
        },
    )
    .absolute()
    .top_0()
    .left_0()
    .size_full()
    .into_any_element()
}

/// A classic scrollbar's default thickness.
const SCROLLBAR_WIDTH: f32 = 6.0;
/// The shortest a thumb gets, however long the content.
const MIN_SCROLLBAR_THUMB: f32 = 20.0;

/// Where a thumb starts and how long it is along one axis, in the track's own
/// coordinates. `track` is the viewport's extent, `max_scroll` how far the
/// content can move, and `offset` how far it has (zero or negative). `None`
/// when the content fits, so there is nothing to show.
fn scrollbar_thumb(track: f32, max_scroll: f32, offset: f32) -> Option<(f32, f32)> {
    if track <= 0.0 || max_scroll <= 1.0 {
        return None;
    }
    let length =
        (track * track / (track + max_scroll)).clamp(MIN_SCROLLBAR_THUMB.min(track), track);
    let progress = (-offset / max_scroll).clamp(0.0, 1.0);
    Some((progress * (track - length), length))
}

/// Where a thumb starts and how long it is along one axis with rubber-band compression
/// during overscroll, matching `NSScrollView` / `UIScrollView`. Positive `overscroll` pulls
/// content past the start edge (thumb pinned to 0); negative pulls past the end edge (thumb
/// pinned to `track`).
fn scrollbar_thumb_overscrolled(
    track: f32,
    max_scroll: f32,
    offset: f32,
    overscroll: f32,
) -> Option<(f32, f32)> {
    let (start, length) = scrollbar_thumb(track, max_scroll, offset)?;
    let abs_over = overscroll.abs();
    if abs_over <= 0.0 || !abs_over.is_finite() {
        return Some((start, length));
    }
    let min_compressed = (MIN_SCROLLBAR_THUMB * 0.5).min(length);
    let compressed = (length * length / (length + abs_over)).max(min_compressed);
    let pinned_start = if overscroll > 0.0 {
        0.0
    } else {
        (track - compressed).max(0.0)
    };
    Some((pinned_start, compressed))
}

/// What a scroller asks its thumbs to look like, and along which axes it has any.
#[derive(Clone, Copy)]
struct ThumbStyle {
    color: kgx::Hsla,
    thickness: f32,
    horizontal: bool,
    vertical: bool,
}

impl ThumbStyle {
    /// `None` unless the style names a `scrollbarColor` that parses.
    fn of(style: &StyleDesc, horizontal: bool, vertical: bool) -> Option<Self> {
        let color = style
            .scrollbar_color
            .as_deref()
            .and_then(crate::color::parse_color_rgba)?;
        Some(Self {
            color: color.into(),
            thickness: style.scrollbar_width.unwrap_or(SCROLLBAR_WIDTH as f64) as f32,
            horizontal,
            vertical,
        })
    }
}

/// Paints the thumbs of a viewport at `origin` with `size`. `max` is how far
/// its content can move, `offset` how far it has (zero or negative), and
/// `overscroll` any transient rubber-band displacement past an edge.
fn paint_scrollbars(
    window: &mut kgx::Window,
    origin: kgx::Point<kgx::Pixels>,
    size: kgx::Size<kgx::Pixels>,
    max: kgx::Point<kgx::Pixels>,
    offset: kgx::Point<kgx::Pixels>,
    overscroll: kgx::Point<kgx::Pixels>,
    thumbs: ThumbStyle,
) {
    let ThumbStyle {
        color,
        thickness,
        horizontal,
        vertical,
    } = thumbs;
    let (width, height) = (f32::from(size.width), f32::from(size.height));
    let along = |show: bool,
                 track: f32,
                 max_scroll: kgx::Pixels,
                 offset: kgx::Pixels,
                 over: kgx::Pixels| {
        show.then(|| {
            scrollbar_thumb_overscrolled(
                track,
                f32::from(max_scroll),
                f32::from(offset),
                f32::from(over),
            )
        })
        .flatten()
    };
    let mut across = along(vertical, height, max.y, offset.y, overscroll.y);
    let mut sideways = along(horizontal, width, max.x, offset.x, overscroll.x);
    if across.is_some() && sideways.is_some() {
        // Leave the corner to whichever thumb reaches it first.
        across = along(vertical, height - thickness, max.y, offset.y, overscroll.y);
        sideways = along(
            horizontal,
            width - thickness,
            max.x,
            offset.x,
            overscroll.x,
        );
    }
    let paint = |window: &mut kgx::Window, x: f32, y: f32, w: f32, h: f32| {
        // Whole pixels, so a thumb is as crisp as a browser's.
        let rect = kgx::Bounds::new(
            kgx::point(
                origin.x + kgx::px(x.round()),
                origin.y + kgx::px(y.round()),
            ),
            kgx::size(kgx::px(w.round()), kgx::px(h.round())),
        );
        window.paint_quad(kgx::quad(
            rect,
            kgx::px(thickness / 2.0),
            color,
            kgx::px(0.0),
            kgx::transparent_black(),
            kgx::BorderStyle::default(),
        ));
    };
    if let Some((start, length)) = across {
        paint(window, width - thickness, start, thickness, length);
    }
    if let Some((start, length)) = sideways {
        paint(window, start, height - thickness, length, thickness);
    }
}

/// The thumbs of a scroll container, painted from its own scroll offset in the
/// frame the content moves in, so a wheel tick costs nothing beyond that frame.
///
/// It is the container's last child, absolutely placed over its padding box.
/// Children of a scroller are painted shifted by the scroll offset, so the
/// viewport is this box moved back by it. It has no hitbox and takes no input.
fn scrollbar_overlay(handle: kgx::ScrollHandle, thumbs: ThumbStyle) -> kgx::AnyElement {
    use kgx::prelude::*;

    kgx::canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let offset = handle.offset();
            let visual_offset = handle.visual_offset();
            paint_scrollbars(
                window,
                bounds.origin - visual_offset,
                bounds.size,
                handle.max_offset(),
                offset,
                visual_offset - offset,
                thumbs,
            );
        },
    )
    .absolute()
    .top_0()
    .left_0()
    .size_full()
    .into_any_element()
}

/// How far a virtual list can scroll and has, for `paint_scrollbars`. Rows the
/// list has not measured count as the average measured row, not as the single
/// `estimatedItemHeight`, which a list of tall rows would otherwise miss by
/// a few times. Before any row is measured the list's own totals stand.
fn list_scroll_extent(
    state: &kgx::ListState,
) -> (kgx::Point<kgx::Pixels>, kgx::Point<kgx::Pixels>) {
    match state.averaged_scroll_extent() {
        Some((max, offset)) => (
            kgx::point(kgx::px(0.0), max),
            kgx::point(kgx::px(0.0), -offset),
        ),
        None => (
            state.max_offset_for_scrollbar(),
            state.scroll_px_offset_for_scrollbar(),
        ),
    }
}

/// A virtual list with its thumb painted over it.
///
/// A list element takes no children, and wrapping it in a box would change the
/// layout its style asks for. This lays out, prepaints and paints as the list
/// does (it answers with the list's own layout node), then draws the thumb in
/// the list's bounds from what its `ListState` has measured: the same totals
/// the list scrolls by, so the thumb and the scroll position cannot disagree.
struct ListWithScrollbar {
    list: kgx::AnyElement,
    state: kgx::ListState,
    thumbs: ThumbStyle,
}

impl kgx::IntoElement for ListWithScrollbar {
    type Element = Self;

    fn into_element(self) -> Self {
        self
    }
}

impl kgx::Element for ListWithScrollbar {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<kgx::ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&kgx::GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) -> (kgx::LayoutId, ()) {
        (self.list.request_layout(window, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&kgx::GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        _: kgx::Bounds<kgx::Pixels>,
        _: &mut (),
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) {
        self.list.prepaint(window, cx);
    }

    fn paint(
        &mut self,
        _: Option<&kgx::GlobalElementId>,
        _: Option<&kgx::InspectorElementId>,
        bounds: kgx::Bounds<kgx::Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut kgx::Window,
        cx: &mut kgx::App,
    ) {
        self.list.paint(window, cx);
        let (max, offset) = list_scroll_extent(&self.state);
        paint_scrollbars(
            window,
            bounds.origin,
            bounds.size,
            max,
            offset,
            kgx::point(kgx::px(0.0), self.state.overscroll_displacement()),
            self.thumbs,
        );
    }
}

#[cfg(test)]
mod scrollbar_tests {
    use super::{scrollbar_thumb, scrollbar_thumb_overscrolled};

    #[test]
    fn a_thumb_is_the_viewports_share_of_the_content() {
        // 100 of 300: a third of the track.
        let (start, length) = scrollbar_thumb(100.0, 200.0, 0.0).unwrap();
        assert_eq!(start, 0.0);
        assert!((length - 100.0 / 3.0).abs() < 0.01);
    }

    #[test]
    fn a_thumb_runs_the_whole_track_as_the_content_runs_its_distance() {
        let (_, length) = scrollbar_thumb(100.0, 200.0, 0.0).unwrap();
        let (start, same_length) = scrollbar_thumb(100.0, 200.0, -200.0).unwrap();
        assert_eq!(length, same_length);
        assert!(
            (start + length - 100.0).abs() < 0.01,
            "ends at the end of the track"
        );
        let (halfway, _) = scrollbar_thumb(100.0, 200.0, -100.0).unwrap();
        assert!((halfway - (100.0 - length) / 2.0).abs() < 0.01);
    }

    #[test]
    fn a_thumb_stays_inside_the_track_when_the_offset_overshoots() {
        let (start, length) = scrollbar_thumb(100.0, 200.0, -450.0).unwrap();
        assert!((start + length - 100.0).abs() < 0.01);
        assert_eq!(scrollbar_thumb(100.0, 200.0, 30.0).unwrap().0, 0.0);
    }

    #[test]
    fn a_thumb_is_never_shorter_than_a_grabbable_length_nor_longer_than_the_track() {
        assert_eq!(scrollbar_thumb(100.0, 100_000.0, 0.0).unwrap().1, 20.0);
        assert_eq!(scrollbar_thumb(10.0, 100_000.0, 0.0).unwrap().1, 10.0);
    }

    #[test]
    fn content_that_fits_has_no_thumb() {
        assert_eq!(scrollbar_thumb(100.0, 0.0, 0.0), None);
        assert_eq!(
            scrollbar_thumb(100.0, 0.5, 0.0),
            None,
            "a fraction of a pixel is rounding"
        );
        assert_eq!(scrollbar_thumb(0.0, 200.0, 0.0), None);
    }

    #[test]
    fn overscroll_compresses_and_pins_the_thumb_to_the_edge() {
        let (_, base_len) = scrollbar_thumb(300.0, 600.0, 0.0).unwrap();
        let (top_start, top_len) = scrollbar_thumb_overscrolled(300.0, 600.0, 0.0, 40.0).unwrap();
        assert_eq!(top_start, 0.0);
        assert!(top_len < base_len && top_len >= 10.0, "{top_len} vs {base_len}");

        let (bot_start, bot_len) =
            scrollbar_thumb_overscrolled(300.0, 600.0, -600.0, -40.0).unwrap();
        assert!((bot_start + bot_len - 300.0).abs() < 0.01);
        assert_eq!(bot_len, top_len);

        assert_eq!(
            scrollbar_thumb_overscrolled(300.0, 600.0, -100.0, 0.0),
            scrollbar_thumb(300.0, 600.0, -100.0)
        );
    }
}

/// A selectable text run owned by `element`. Runs are left to kgx so the
/// text keeps inheriting colour, weight and family from ancestor styles.
///
/// The run's group is its parent host element, because React makes a separate
/// host node for every interpolated string. `<text>Hello {name}!</text>` is one
/// logical line painted as three runs that all share the parent's id.
/// A `userSelect: "none"` run still paints highlight washes, because a browser
/// still finds that text with Ctrl+F. Element chrome that must never be found,
/// such as a code gutter, uses `chrome_text` instead.
fn text_content(
    element: &crate::retained_tree::RetainedElement,
    content: &str,
    ctx: &BuildCtx,
) -> kgx::AnyElement {
    selectable_text(crate::text::SelectableText {
        group: crate::text::search::group_id(ctx.tree, element.id),
        selectable: ctx.inherited.selectable,
        highlight: ctx
            .inherited
            .highlight
            .clone()
            .map(crate::text::HighlightSource::Resolved),
        ..crate::text::SelectableText::new(
            element.id,
            0,
            kgx::SharedString::from(content.to_string()),
            None,
            ctx.selection.clone(),
            ctx.inherited.selection_wash,
        )
    })
}

/// Explicit `userSelect` on this node. `None` means inherit; the ancestor
/// that set the value already owns the start region.
fn selection_start_flag(style: Option<&StyleDesc>) -> Option<bool> {
    match style.and_then(|style| style.user_select.as_deref()) {
        Some("none") => Some(false),
        Some("text") | Some("auto") => Some(true),
        _ => None,
    }
}

// ── Style application ────────────────────────────────────────────────

pub(crate) fn apply_width<E: kgx::Styled>(el: E, dim: &crate::style::DimensionValue) -> E {
    match dim {
        crate::style::DimensionValue::Pixels(v) => el.w(kgx::px(*v as f32)),
        crate::style::DimensionValue::Percentage(v) if *v >= 0.999 => el.w_full(),
        crate::style::DimensionValue::Percentage(v) => el.w(kgx::relative(*v as f32)),
        crate::style::DimensionValue::Auto => el,
    }
}

pub(crate) fn apply_height<E: kgx::Styled>(el: E, dim: &crate::style::DimensionValue) -> E {
    match dim {
        crate::style::DimensionValue::Pixels(v) => el.h(kgx::px(*v as f32)),
        crate::style::DimensionValue::Percentage(v) if *v >= 0.999 => el.h_full(),
        crate::style::DimensionValue::Percentage(v) => el.h(kgx::relative(*v as f32)),
        crate::style::DimensionValue::Auto => el,
    }
}

/// Base styles plus kgx's `hover` and `active` refinements.
///
/// Every stateful KGX root must go through this, never `apply_styles` alone.
/// `StyleDesc` carries `hover` and `active` for every element type, so a custom
/// element that only applied the base styles accepted the prop, serialized it,
/// and dropped it. kgx reads both refinements from the element state behind the
/// element's `ElementId`, so the caller must have called `.id(..)` first.
pub(crate) fn apply_interactive_styles<E>(el: E, style: &StyleDesc) -> E
where
    E: kgx::Styled + kgx::StatefulInteractiveElement,
{
    apply_interactive_states(apply_styles(el, style), style)
}

fn apply_interactive_states<E>(mut el: E, style: &StyleDesc) -> E
where
    E: kgx::Styled + kgx::StatefulInteractiveElement,
{
    if let Some(hover_style) = style.hover.as_deref() {
        el = el.hover(|refinement| apply_styles(refinement, hover_style));
    }
    if let Some(active_style) = style.active.as_deref() {
        el = el.active(|refinement| apply_styles(refinement, active_style));
    }
    // `focusVisible` needs the focus handle, so `apply_focus_visible` applies
    // it where the element calls track_focus.
    el
}

pub(crate) fn apply_styles<E: kgx::Styled>(mut el: E, style: &StyleDesc) -> E {
    match style.display.as_deref() {
        Some("flex") => el = el.flex(),
        Some("grid") => el = el.grid(),
        Some("none") => el = el.hidden(),
        _ => {}
    }
    if let Some(cols) = style.grid_template_columns {
        let count = cols.round().clamp(1.0, 64.0) as u16;
        el = match style.grid_column_min.as_deref() {
            Some("min-content") => el.grid_cols_min_content(count),
            Some("max-content") => el.grid_cols_max_content(count),
            _ => el.grid_cols(count),
        };
    }
    if let Some(rows) = style.grid_template_rows {
        let count = rows.round().clamp(1.0, 64.0) as u16;
        el = match style.grid_row_min.as_deref() {
            Some("min-content") => el.grid_rows_min_content(count),
            Some("max-content") => el.grid_rows_max_content(count),
            _ => el.grid_rows(count),
        };
    }
    if style.flex_direction.as_deref() == Some("column") {
        el = el.flex_col();
    }
    if style.flex_direction.as_deref() == Some("row") {
        el = el.flex_row();
    }
    match style.flex_wrap.as_deref() {
        Some("wrap") => el = el.flex_wrap(),
        Some("wrap-reverse") => el = el.flex_wrap_reverse(),
        Some("nowrap") => el = el.flex_nowrap(),
        _ => {}
    }
    if let Some(grow) = style.flex_grow {
        el.style().flex_grow = Some(grow as f32);
    }
    if let Some(shrink) = style.flex_shrink {
        el.style().flex_shrink = Some(shrink as f32);
    }
    if let Some(basis) = style.flex_basis {
        el = el.flex_basis(kgx::px(basis as f32));
    }
    match style.align_items.as_deref() {
        Some("center") => el = el.items_center(),
        Some("start") | Some("flex-start") => el = el.items_start(),
        Some("end") | Some("flex-end") => el = el.items_end(),
        Some("stretch") => el = el.items_stretch(),
        Some("baseline") => el = el.items_baseline(),
        _ => {}
    }
    match style.align_content.as_deref() {
        Some("center") => el = el.content_center(),
        Some("start") | Some("flex-start") => el = el.content_start(),
        Some("end") | Some("flex-end") => el = el.content_end(),
        Some("between") | Some("space-between") => el = el.content_between(),
        Some("around") | Some("space-around") => el = el.content_around(),
        Some("evenly") | Some("space-evenly") => el = el.content_evenly(),
        Some("stretch") => el = el.content_stretch(),
        Some("normal") => el = el.content_normal(),
        _ => {}
    }
    match style.justify_content.as_deref() {
        Some("center") => el = el.justify_center(),
        Some("start") | Some("flex-start") => el = el.justify_start(),
        Some("end") | Some("flex-end") => el = el.justify_end(),
        Some("between") | Some("space-between") => el = el.justify_between(),
        Some("around") | Some("space-around") => el = el.justify_around(),
        Some("evenly") | Some("space-evenly") => el = el.justify_evenly(),
        _ => {}
    }
    match style.align_self.as_deref() {
        Some("center") => {
            el.style().align_self = Some(kgx::AlignItems::Center);
        }
        Some("start") | Some("flex-start") => {
            el.style().align_self = Some(kgx::AlignItems::FlexStart);
        }
        Some("end") | Some("flex-end") => {
            el.style().align_self = Some(kgx::AlignItems::FlexEnd);
        }
        Some("stretch") => {
            el.style().align_self = Some(kgx::AlignItems::Stretch);
        }
        Some("baseline") => {
            el.style().align_self = Some(kgx::AlignItems::Baseline);
        }
        _ => {}
    }
    if let Some(gap) = style.gap {
        el = el.gap(kgx::px(gap as f32));
    }
    // Per-axis gaps were in the style type and implemented nowhere. They come
    // after `gap` so the axis value wins, matching CSS shorthand order.
    if let Some(gap) = style.row_gap {
        el = el.gap_y(kgx::px(gap as f32));
    }
    if let Some(gap) = style.column_gap {
        el = el.gap_x(kgx::px(gap as f32));
    }
    if let Some(ref w) = style.width {
        el = apply_width(el, w);
    }
    if let Some(ref h) = style.height {
        el = apply_height(el, h);
    }
    if let Some(ref min_w) = style.min_width {
        match min_w {
            crate::style::DimensionValue::Pixels(v) => el = el.min_w(kgx::px(*v as f32)),
            crate::style::DimensionValue::Percentage(v) => el = el.min_w(kgx::relative(*v as f32)),
            crate::style::DimensionValue::Auto => {}
        }
    }
    if let Some(ref min_h) = style.min_height {
        match min_h {
            crate::style::DimensionValue::Pixels(v) => el = el.min_h(kgx::px(*v as f32)),
            crate::style::DimensionValue::Percentage(v) => el = el.min_h(kgx::relative(*v as f32)),
            crate::style::DimensionValue::Auto => {}
        }
    }
    if let Some(ref max_w) = style.max_width {
        match max_w {
            crate::style::DimensionValue::Pixels(v) => el = el.max_w(kgx::px(*v as f32)),
            crate::style::DimensionValue::Percentage(v) => el = el.max_w(kgx::relative(*v as f32)),
            crate::style::DimensionValue::Auto => {}
        }
    }
    if let Some(ref max_h) = style.max_height {
        match max_h {
            crate::style::DimensionValue::Pixels(v) => el = el.max_h(kgx::px(*v as f32)),
            crate::style::DimensionValue::Percentage(v) => el = el.max_h(kgx::relative(*v as f32)),
            crate::style::DimensionValue::Auto => {}
        }
    }
    if let Some(p) = style.padding {
        el = el.p(kgx::px(p as f32));
    }
    if let Some(pt) = style.padding_top {
        el = el.pt(kgx::px(pt as f32));
    }
    if let Some(pr) = style.padding_right {
        el = el.pr(kgx::px(pr as f32));
    }
    if let Some(pb) = style.padding_bottom {
        el = el.pb(kgx::px(pb as f32));
    }
    if let Some(pl) = style.padding_left {
        el = el.pl(kgx::px(pl as f32));
    }
    if let Some(m) = style.margin {
        el = el.m(kgx::px(m as f32));
    }
    if let Some(mt) = style.margin_top {
        el = el.mt(kgx::px(mt as f32));
    }
    if let Some(mr) = style.margin_right {
        el = el.mr(kgx::px(mr as f32));
    }
    if let Some(mb) = style.margin_bottom {
        el = el.mb(kgx::px(mb as f32));
    }
    if let Some(ml) = style.margin_left {
        el = el.ml(kgx::px(ml as f32));
    }
    // Taffy has no viewport-fixed position, and KGX has no scrolling document,
    // so "fixed" lays out exactly like "absolute". `should_occlude` already
    // treated the two the same; without this arm a "fixed" box stayed in flow.
    // "sticky" stays in normal flow (`Position::Relative`); its top/right/
    // bottom/left values are sticky threshold insets applied in `sticky.rs`,
    // NOT relative Taffy offsets.
    let is_sticky = style.position.as_deref() == Some("sticky");
    match style.position.as_deref() {
        Some("absolute") | Some("fixed") => el = el.absolute(),
        Some("relative") | Some("sticky") => el = el.relative(),
        _ => {}
    }
    if !is_sticky {
        if let Some(ref top) = style.top {
            el = el.top(top.length());
        }
        if let Some(ref right) = style.right {
            el = el.right(right.length());
        }
        if let Some(ref bottom) = style.bottom {
            el = el.bottom(bottom.length());
        }
        if let Some(ref left) = style.left {
            el = el.left(left.length());
        }
    }
    if let Some(ratio) = style.aspect_ratio {
        if ratio > 0.0 && ratio.is_finite() {
            el = el.aspect_ratio(ratio as f32);
            // The layout turns a least height into a least width through the ratio, even past a
            // width that was asked for. A browser does so only for a size that is `auto`.
            if style.min_height.is_some() && style.width.is_some() && style.min_width.is_none() {
                el = el.min_w(kgx::px(0.0));
            }
            if style.min_width.is_some() && style.height.is_some() && style.min_height.is_none() {
                el = el.min_h(kgx::px(0.0));
            }
        }
    }
    if let Some(background) = style.resolved_background() {
        el = el.bg(background);
    }
    if let Some(ref color) = style.color {
        if let Some(color) = crate::color::parse_color_rgba(color) {
            el = el.text_color(color);
        }
    }
    if let Some(size) = style.font_size {
        el = el.text_size(kgx::px(size as f32));
    }
    if let Some((primary, fallbacks)) = style.font_family.as_deref().and_then(split_font_stack) {
        el = el.font_family(primary);
        if let Some(fallbacks) = fallbacks {
            el = el.font_fallbacks(fallbacks);
        }
    }
    if let Some(ref weight) = style.font_weight {
        el = el.font_weight(parse_font_weight(weight));
    }
    match style.font_style.as_deref() {
        Some("italic") => el = el.italic(),
        Some("normal") => el = el.not_italic(),
        _ => {}
    }
    // `textAlign` was in the style type but implemented nowhere.
    match style.text_align.as_deref() {
        Some("center") => el = el.text_center(),
        Some("right") => el = el.text_right(),
        Some("left") | Some("start") => el = el.text_left(),
        _ => {}
    }
    match style.direction.as_deref() {
        Some("rtl") => el = el.writing_direction(kgx::WritingDirection::Rtl),
        Some("ltr") => el = el.writing_direction(kgx::WritingDirection::Ltr),
        _ => {}
    }
    match style.white_space.as_deref() {
        Some("nowrap") => el = el.whitespace_nowrap(),
        Some("normal") => el = el.whitespace_normal(),
        _ => {}
    }
    match style.text_overflow.as_deref() {
        Some("ellipsis") => el = el.text_ellipsis(),
        Some("ellipsis-start") => el = el.text_ellipsis_start(),
        _ => {}
    }
    if let Some(clamp) = style.line_clamp {
        if clamp >= 1.0 {
            el = el.line_clamp(clamp as usize);
        }
    }
    match style.text_decoration.as_deref() {
        Some("underline") => el = el.underline(),
        Some("line-through") => el = el.line_through(),
        Some("underline line-through") => el = el.underline().line_through(),
        Some("none") => el = el.text_decoration_none(),
        _ => {}
    }
    // `line_height` was accepted by the style type but never applied, so
    // multi-line text always used kgx's default leading.
    if let Some(line_height) = style.line_height {
        if line_height > 0.0 {
            el = el.line_height(kgx::px(line_height as f32));
        }
    }
    if let Some(spacing) = style.letter_spacing.filter(|spacing| spacing.is_finite()) {
        el = el.letter_spacing(kgx::px(spacing as f32));
    }
    if let Some(radius) = style.border_radius {
        el = el.rounded(kgx::px(radius as f32));
    }
    // Apply corner longhands after the shorthand so the explicit corner wins.
    if let Some(radius) = style.border_top_left_radius {
        el = el.rounded_tl(kgx::px(radius as f32));
    }
    if let Some(radius) = style.border_top_right_radius {
        el = el.rounded_tr(kgx::px(radius as f32));
    }
    if let Some(radius) = style.border_bottom_left_radius {
        el = el.rounded_bl(kgx::px(radius as f32));
    }
    if let Some(radius) = style.border_bottom_right_radius {
        el = el.rounded_br(kgx::px(radius as f32));
    }
    // `borderWidth: 0` must clear a border, not be ignored: an element that
    // draws its own border needs a way for the caller to remove it.
    if let Some(width) = style.border_width {
        el = el.border(kgx::px(width.max(0.0) as f32));
    }
    if let Some(width) = style.border_top_width {
        el = el.border_t(kgx::px(width.max(0.0) as f32));
    }
    if let Some(width) = style.border_right_width {
        el = el.border_r(kgx::px(width.max(0.0) as f32));
    }
    if let Some(width) = style.border_bottom_width {
        el = el.border_b(kgx::px(width.max(0.0) as f32));
    }
    if let Some(width) = style.border_left_width {
        el = el.border_l(kgx::px(width.max(0.0) as f32));
    }
    if let Some(ref color) = style.border_color {
        if let Some(color) = crate::color::parse_color_rgba(color) {
            el = el.border_color(color);
        }
    }
    if let Some(colors) = crate::style_extras::border_side_colors(style) {
        el.style().border_colors = Some(colors);
    }
    if let Some(shadows) = crate::style_extras::text_shadows(style) {
        el.text_style().shadows = Some(shadows);
    }
    match style.border_style.as_deref() {
        Some("dashed") => el = el.border_dashed(),
        Some("solid") => el.style().border_style = Some(kgx::BorderStyle::Solid),
        _ => {}
    }
    el = crate::compositor::apply_compositor_styles(el, style);
    if style.outline_width.is_some() || style.outline_color.is_some() {
        let color = style
            .outline_color
            .as_deref()
            .and_then(crate::color::parse_color_rgba)
            .unwrap_or_else(|| kgx::transparent_black().into());
        el = el.outline(kgx::Outline {
            width: kgx::px(style.outline_width.unwrap_or(1.0).max(0.0) as f32),
            color: color.into(),
            offset: kgx::px(style.outline_offset.unwrap_or(0.0) as f32),
        });
    }
    if style.visibility.as_deref() == Some("hidden") {
        el = el.invisible();
    }
    if let Some(opacity) = style.opacity {
        el = el.opacity(opacity as f32);
    }
    if let Some(cursor) = style.cursor.as_deref().and_then(crate::style::parse_cursor) {
        el = el.cursor(cursor);
    }
    // Overflow: hidden is on the Styled trait, so we handle it here.
    // overflow: "scroll" requires StatefulInteractiveElement — handled in build_host_container().
    // CSS precedence: axis-specific (overflowX/Y) overrides the shorthand (overflow).
    {
        let resolved_x = style.overflow_x.as_deref().or(style.overflow.as_deref());
        let resolved_y = style.overflow_y.as_deref().or(style.overflow.as_deref());
        // Only apply hidden here — scroll is handled in build_host_container.
        if resolved_x == Some("hidden") && resolved_y == Some("hidden") {
            el = el.overflow_hidden();
        } else if resolved_x == Some("hidden") {
            el = el.overflow_x_hidden();
        } else if resolved_y == Some("hidden") {
            el = el.overflow_y_hidden();
        }
    }

    el
}

// ── Event emission ───────────────────────────────────────────────────

/// Helper to convert a KGX Point<Pixels> to (f64, f64).
pub(crate) fn point_to_xy(p: kgx::Point<kgx::Pixels>) -> (f64, f64) {
    (f64::from(f32::from(p.x)), f64::from(f32::from(p.y)))
}

/// Paths that are valid UTF-8, or None when the drop is empty or not Unicode.
/// `to_string_lossy` would invent a path that does not exist on disk.
fn file_drop_paths(dropped: &kgx::ExternalPaths) -> Option<Vec<String>> {
    let paths = dropped.paths();
    if paths.is_empty() {
        return None;
    }
    let mut out = Vec::with_capacity(paths.len());
    for path in paths {
        out.push(path.to_str()?.to_string());
    }
    Some(out)
}

pub(crate) fn emit_file_drop(
    callback: &Option<EventCallback>,
    element_id: u64,
    dropped: &kgx::ExternalPaths,
    position: kgx::Point<kgx::Pixels>,
) {
    let Some(paths) = file_drop_paths(dropped) else {
        return;
    };
    emit_event_full(callback, element_id, "fileDrop", |payload| {
        let (x, y) = point_to_xy(position);
        payload.x = Some(x);
        payload.y = Some(y);
        payload.paths = Some(paths);
    });
}

/// Convert KGX MouseButton to our u32 encoding: 0=left, 1=middle, 2=right.
pub(crate) fn mouse_button_to_u32(button: kgx::MouseButton) -> u32 {
    match button {
        kgx::MouseButton::Left => 0,
        kgx::MouseButton::Middle => 1,
        kgx::MouseButton::Right => 2,
        kgx::MouseButton::Navigate(_) => 3,
    }
}

/// The paint-driven events of one element, as one reporter for `on_painted`.
///
/// `onLayout`: its border box after the first paint with the listener, then again
/// each time its size changes. A move without a resize reports nothing, so
/// scrolling a list does not queue an event per row.
///
/// `onScrollChange`: its scroll offset each time it differs from the last paint,
/// whatever moved it. The wheel is only one cause; a scrollbar drag or
/// `scrollTo` moves it too, and kgx raises no event for those.
///
/// `onContentSize`: the size of what scrolls in it, as `onLayout` does its own.
///
/// Events are queued after the paint that saw the change, never from inside it.
/// The browser build calls the listener synchronously, and a handler that sets
/// state would re-enter the frame that is being painted.
fn paint_reporter(
    id: u64,
    events: &HashSet<String>,
    ctx: &BuildCtx,
) -> Option<crate::automation::PaintReporter> {
    let layout = events.contains("layout");
    let handle = |event| {
        let handle = ctx.scroll_handles.get(&id).filter(|_| events.contains(event));
        handle.cloned()
    };
    let scroll = handle("scrollChange");
    let content = handle("contentSize");
    if !layout && scroll.is_none() && content.is_none() {
        return None;
    }
    let callback = ctx.event_callback.clone()?;
    let reports = ctx.paint_reports.clone();
    Some(Rc::new(move |bounds, cx| {
        if layout {
            report_layout(id, bounds, &reports, &callback, cx);
        }
        if let Some(handle) = &scroll {
            report_scroll(id, handle.offset(), &reports, &callback, cx);
        }
        if let Some(handle) = &content {
            report_content(id, handle, &reports, &callback, cx);
        }
    }))
}

fn report_layout(
    id: u64,
    bounds: kgx::Bounds<kgx::Pixels>,
    reports: &SharedPaintReports,
    callback: &EventCallback,
    cx: &mut kgx::App,
) {
    let size = (
        f32::from(bounds.size.width),
        f32::from(bounds.size.height),
    );
    {
        let mut reports = reports.borrow_mut();
        let unchanged = reports.sizes.get(&id).is_some_and(|last| {
            (last.0 - size.0).abs() < PAINT_REPORT_EPSILON
                && (last.1 - size.1).abs() < PAINT_REPORT_EPSILON
        });
        if unchanged {
            return;
        }
        reports.sizes.insert(id, size);
    }
    let callback = Some(callback.clone());
    cx.defer(move |_| {
        emit_event_full(&callback, id, "layout", |payload| {
            payload.x = Some(f64::from(f32::from(bounds.origin.x)));
            payload.y = Some(f64::from(f32::from(bounds.origin.y)));
            payload.width = Some(f64::from(size.0));
            payload.height = Some(f64::from(size.1));
        });
    });
}

fn report_content(
    id: u64,
    handle: &kgx::ScrollHandle,
    reports: &SharedPaintReports,
    callback: &EventCallback,
    cx: &mut kgx::App,
) {
    let (view, hidden) = (handle.bounds().size, handle.max_offset());
    let size = (f32::from(view.width + hidden.x), f32::from(view.height + hidden.y));
    let last = reports.borrow_mut().contents.insert(id, size);
    if last.is_some_and(|last| {
        (last.0 - size.0).abs() < PAINT_REPORT_EPSILON
            && (last.1 - size.1).abs() < PAINT_REPORT_EPSILON
    }) {
        return;
    }
    let callback = Some(callback.clone());
    cx.defer(move |_| {
        emit_event_full(&callback, id, "contentSize", |payload| {
            payload.width = Some(f64::from(size.0));
            payload.height = Some(f64::from(size.1));
        });
    });
}

fn report_scroll(
    id: u64,
    offset: kgx::Point<kgx::Pixels>,
    reports: &SharedPaintReports,
    callback: &EventCallback,
    cx: &mut kgx::App,
) {
    let offset = (f32::from(offset.x), f32::from(offset.y));
    {
        let mut reports = reports.borrow_mut();
        match reports.scrolls.get(&id).copied() {
            // The first paint only sets the baseline.
            None => {
                reports.scrolls.insert(id, offset);
                return;
            }
            Some(last)
                if (last.0 - offset.0).abs() < PAINT_REPORT_EPSILON
                    && (last.1 - offset.1).abs() < PAINT_REPORT_EPSILON =>
            {
                return;
            }
            Some(_) => {
                reports.scrolls.insert(id, offset);
            }
        }
    }
    let callback = Some(callback.clone());
    cx.defer(move |_| {
        emit_event_full(&callback, id, "scrollChange", |payload| {
            payload.scroll_x = Some(f64::from(offset.0));
            payload.scroll_y = Some(f64::from(offset.1));
        });
    });
}

/// Values closer than this are the same value. Layout is deterministic, so this
/// only absorbs float noise from fractional scale factors.
const PAINT_REPORT_EPSILON: f32 = 0.01;

/// General-purpose event emitter. Builds a default EventPayload, lets the
/// caller customize it via a closure, then sends it through the callback.
/// Production: queues on Node.js event loop via ThreadsafeFunction.
/// Tests: pushes to a synchronous Vec for drainEvents().
pub fn emit_event_full(
    callback: &Option<EventCallback>,
    element_id: u64,
    event_type: &str,
    build: impl FnOnce(&mut EventPayload),
) {
    if let Some(cb) = callback {
        let mut payload = EventPayload {
            element_id: element_id as f64,
            event_type: event_type.to_string(),
            ..Default::default()
        };
        build(&mut payload);
        cb(payload);
    }
}

// ── Batch processing ─────────────────────────────────────────────

/// Parsed batch operation — typed enum for atomic validation.
/// All ops are parsed and validated BEFORE any tree mutation occurs.
/// This prevents partial application on malformed batches.
enum BatchOp<'a> {
    CreateElement {
        id: u64,
        element_type: String,
    },
    DestroyElement {
        id: u64,
    },
    AppendChild {
        parent_id: u64,
        child_id: u64,
    },
    InsertBefore {
        parent_id: u64,
        child_id: u64,
        before_id: u64,
    },
    /// The payload stays as raw JSON until apply time.
    ///
    /// Two reasons. A parsed `StyleDesc` is ~1.4 KB, and a `Vec<BatchOp>` is as
    /// wide as its widest variant, so inlining one made a 220k-op mount reserve
    /// over 300 MB before it parsed a single op. And the tree hash-conses
    /// styles by content, so it needs the bytes: hashing ~110 bytes is far
    /// cheaper than building 80 `Option` fields and throwing 99.8% of them away.
    SetStyle {
        id: u64,
        style: &'a serde_json::value::RawValue,
    },
    SetText {
        id: u64,
        content: String,
    },
    SetEventListener {
        id: u64,
        event_type: String,
        has_handler: bool,
    },
    SetRoot {
        id: u64,
    },
    SetKeyboardFocusDim {
        enabled: bool,
    },
    SetCustomProp {
        id: u64,
        key: String,
        value: serde_json::Value,
    },
}

/// A batch failure. The message names the op index, so it survives the trip
/// back to JS as a plain `Error`.
pub type BatchResult<T> = std::result::Result<T, String>;

/// Decode the batch straight from its JSON bytes into `Vec<BatchOp>`.
///
/// There is deliberately no `Vec<serde_json::Value>` in between. That tree cost
/// a `String` per key and per value, every payload was then deep-cloned out of
/// it, and `from_value` parsed the clone a second time, so one style was
/// allocated three times. A 220k-op mount made 1.5M allocations that way.
///
/// Everything the `Value` version guaranteed still holds, and each one is
/// load-bearing:
///
/// * an unknown opcode is a hard error, not a skipped op. Silently ignoring one
///   would let a JS/Rust version skew desync the tree instead of throwing
/// * ids go through `raw_element_id`, so non-finite, negative, fractional and
///   out-of-safe-range values are still rejected
/// * `hasHandler` is accepted as a bool or a number
/// * errors still name the op index. `serde_json` reports a byte offset, which
///   is useless when you are chasing a desync
fn parse_batch_ops(bytes: &[u8]) -> BatchResult<Vec<BatchOp<'_>>> {
    serde_json::from_slice::<BatchOps>(bytes)
        .map(|batch| batch.0)
        .map_err(|error| format!("Failed to parse batch: {error}"))
}

struct BatchOps<'a>(Vec<BatchOp<'a>>);

impl<'de> serde::Deserialize<'de> for BatchOps<'de> {
    fn deserialize<D: serde::Deserializer<'de>>(
        deserializer: D,
    ) -> std::result::Result<Self, D::Error> {
        struct OpsVisitor;

        impl<'de> serde::de::Visitor<'de> for OpsVisitor {
            type Value = BatchOps<'de>;

            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("an array of mutation tuples")
            }

            fn visit_seq<A: serde::de::SeqAccess<'de>>(
                self,
                mut seq: A,
            ) -> std::result::Result<BatchOps<'de>, A::Error> {
                let mut ops = Vec::with_capacity(seq.size_hint().unwrap_or(64));
                loop {
                    // The index is attached here because this is the only place
                    // that knows it.
                    let index = ops.len();
                    match seq.next_element::<BatchOp<'de>>() {
                        Ok(Some(op)) => ops.push(op),
                        Ok(None) => break,
                        Err(error) => {
                            return Err(serde::de::Error::custom(format!(
                                "Batch op {index}: {error}"
                            )))
                        }
                    }
                }
                Ok(BatchOps(ops))
            }
        }

        deserializer.deserialize_seq(OpsVisitor)
    }
}

/// A string argument, borrowed from the input when the JSON has no escapes.
///
/// The owned copy happens exactly once, on the way into the `BatchOp`. The
/// `Value` path allocated twice: into `Value::String`, then into the op.
struct StrArg<'a>(std::borrow::Cow<'a, str>);

impl<'de> serde::Deserialize<'de> for StrArg<'de> {
    fn deserialize<D: serde::Deserializer<'de>>(
        deserializer: D,
    ) -> std::result::Result<Self, D::Error> {
        use std::borrow::Cow;
        struct V;
        impl<'de> serde::de::Visitor<'de> for V {
            type Value = StrArg<'de>;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("a string")
            }
            fn visit_borrowed_str<E: serde::de::Error>(
                self,
                v: &'de str,
            ) -> std::result::Result<StrArg<'de>, E> {
                Ok(StrArg(Cow::Borrowed(v)))
            }
            fn visit_str<E: serde::de::Error>(
                self,
                v: &str,
            ) -> std::result::Result<StrArg<'de>, E> {
                Ok(StrArg(Cow::Owned(v.to_owned())))
            }
            fn visit_string<E: serde::de::Error>(
                self,
                v: String,
            ) -> std::result::Result<StrArg<'de>, E> {
                Ok(StrArg(Cow::Owned(v)))
            }
        }
        deserializer.deserialize_str(V)
    }
}

fn next_arg<'de, A, T>(seq: &mut A, what: &str) -> std::result::Result<T, A::Error>
where
    A: serde::de::SeqAccess<'de>,
    T: serde::Deserialize<'de>,
{
    seq.next_element()?
        .ok_or_else(|| serde::de::Error::custom(format!("missing {what}")))
}

/// Read an element id. Ids cross napi as JS numbers, so they are read as `f64`
/// and validated exactly as `batch_id` did.
fn next_id<'de, A: serde::de::SeqAccess<'de>>(
    seq: &mut A,
    what: &str,
) -> std::result::Result<u64, A::Error> {
    let raw: f64 = next_arg(seq, what)?;
    raw_element_id(raw).map_err(serde::de::Error::custom)
}

impl<'de> serde::Deserialize<'de> for BatchOp<'de> {
    fn deserialize<D: serde::Deserializer<'de>>(
        deserializer: D,
    ) -> std::result::Result<Self, D::Error> {
        struct V;

        impl<'de> serde::de::Visitor<'de> for V {
            type Value = BatchOp<'de>;

            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("a [opcode, ...args] mutation tuple")
            }

            fn visit_seq<A: serde::de::SeqAccess<'de>>(
                self,
                mut seq: A,
            ) -> std::result::Result<BatchOp<'de>, A::Error> {
                let name: StrArg<'de> = next_arg(&mut seq, "op name")?;
                let op = match name.0.as_ref() {
                    "createElement" => BatchOp::CreateElement {
                        id: next_id(&mut seq, "id")?,
                        element_type: next_arg::<A, StrArg>(&mut seq, "element type")?
                            .0
                            .into_owned(),
                    },
                    "destroyElement" => BatchOp::DestroyElement {
                        id: next_id(&mut seq, "id")?,
                    },
                    "appendChild" => BatchOp::AppendChild {
                        parent_id: next_id(&mut seq, "parent id")?,
                        child_id: next_id(&mut seq, "child id")?,
                    },
                    "insertBefore" => BatchOp::InsertBefore {
                        parent_id: next_id(&mut seq, "parent id")?,
                        child_id: next_id(&mut seq, "child id")?,
                        before_id: next_id(&mut seq, "before id")?,
                    },
                    "setStyle" => BatchOp::SetStyle {
                        id: next_id(&mut seq, "id")?,
                        style: next_arg(&mut seq, "style")?,
                    },
                    "setText" => BatchOp::SetText {
                        id: next_id(&mut seq, "id")?,
                        content: next_arg::<A, StrArg>(&mut seq, "text")?.0.into_owned(),
                    },
                    "setEventListener" => BatchOp::SetEventListener {
                        id: next_id(&mut seq, "id")?,
                        event_type: next_arg::<A, StrArg>(&mut seq, "event type")?
                            .0
                            .into_owned(),
                        has_handler: next_arg(&mut seq, "hasHandler")?,
                    },
                    "setRoot" => BatchOp::SetRoot {
                        id: next_id(&mut seq, "id")?,
                    },
                    "setKeyboardFocusDim" => BatchOp::SetKeyboardFocusDim {
                        enabled: next_arg(&mut seq, "enabled")?,
                    },
                    "setCustomProp" => BatchOp::SetCustomProp {
                        id: next_id(&mut seq, "id")?,
                        key: next_arg::<A, StrArg>(&mut seq, "prop key")?.0.into_owned(),
                        value: next_arg(&mut seq, "custom prop value")?,
                    },
                    other => {
                        return Err(serde::de::Error::custom(format!(
                            "unknown operation: {other:?}"
                        )))
                    }
                };
                // Trailing arguments are tolerated, as they were when the op was
                // an indexed array.
                while seq.next_element::<serde::de::IgnoredAny>()?.is_some() {}
                Ok(op)
            }
        }

        deserializer.deserialize_seq(V)
    }
}

/// Turn one raw `setStyle` payload into a shared style.
///
fn intern_style_payload(
    styles: &mut StyleTable,
    payload: &serde_json::value::RawValue,
) -> BatchResult<Arc<StyleDesc>> {
    let raw = payload.get().trim();
    styles.intern(raw.as_bytes())
}

/// Resolve every `setStyle` payload in the batch, in op order.
///
/// This is the last fallible step, so it runs before the apply loop and borrows
/// only the style table. The borrow checker then proves no element was touched
/// when it returns `Err`, which is what makes a batch atomic. An earlier
/// version interned inside the apply loop, so a malformed style at the end of a
/// batch left everything before it applied and then threw.
fn resolve_styles(
    styles: &mut StyleTable,
    ops: &[BatchOp<'_>],
) -> BatchResult<Vec<Arc<StyleDesc>>> {
    let mut resolved = Vec::new();
    for (index, op) in ops.iter().enumerate() {
        if let BatchOp::SetStyle { style, .. } = op {
            let shared = intern_style_payload(styles, style)
                .map_err(|error| format!("Batch op {index} setStyle parse error: {error}"))?;
            resolved.push(shared);
        }
    }
    Ok(resolved)
}

/// Apply a batch of mutation tuples to a RetainedTree.
/// Shared between KazumiGXRenderer::apply_batch and TestKazumiGXRenderer::apply_batch.
/// Returns accumulated destroyed IDs (as f64) from all destroyElement ops.
///
/// ATOMIC: the batch is decoded and every style is resolved before a single
/// element is touched. If any op is malformed the tree is left unchanged and an
/// error is returned. Nothing after that point can fail, so JS and Rust cannot
/// desync when a batch is retried.
///
/// Batch format: JSON array of tuples [opcode, ...args].
/// See KazumiGXRenderer::apply_batch for opcode documentation.
///
/// Public so `examples/bench_serde.rs` times this exact function. A replica in
/// the bench would drift, and the numbers would then describe code nobody runs.
pub fn apply_batch_to_tree(tree: &mut RetainedTree, bytes: &[u8]) -> BatchResult<Vec<f64>> {
    // Phase 1: decode. No mutation.
    let parsed = parse_batch_ops(bytes)?;

    // Phase 2: resolve styles. Touches the style table only; a failure here
    // sweeps back out whatever this call interned.
    let styles = resolve_styles(&mut tree.styles, &parsed).inspect_err(|_| tree.styles.sweep())?;
    let mut styles = styles.into_iter();

    // Phase 3: apply. Cannot fail.
    let mut destroyed_ids: Vec<f64> = Vec::new();
    for batch_op in parsed {
        match batch_op {
            BatchOp::CreateElement { id, element_type } => {
                tree.create_element(id, element_type);
            }
            BatchOp::DestroyElement { id } => {
                let destroyed = tree.destroy_element(id);
                destroyed_ids.extend(destroyed.iter().map(|&id| id as f64));
            }
            BatchOp::AppendChild {
                parent_id,
                child_id,
            } => {
                tree.append_child(parent_id, child_id);
            }
            BatchOp::InsertBefore {
                parent_id,
                child_id,
                before_id,
            } => {
                tree.insert_before(parent_id, child_id, before_id);
            }
            BatchOp::SetStyle { id, .. } => {
                let shared = styles.next().expect("one resolved style per setStyle op");
                tree.set_style(id, shared);
            }
            BatchOp::SetText { id, content } => {
                tree.set_text(id, content);
            }
            BatchOp::SetEventListener {
                id,
                event_type,
                has_handler,
            } => {
                tree.set_event_listener(id, event_type, has_handler);
            }
            BatchOp::SetRoot { id } => {
                tree.set_root(id);
            }
            BatchOp::SetKeyboardFocusDim { enabled } => {
                tree.set_keyboard_focus_dim(enabled);
            }
            BatchOp::SetCustomProp { id, key, value } => {
                tree.set_custom_prop(id, key, value);
            }
        }
    }

    // Release styles nothing references any more. Without this a dragged
    // element, which produces a distinct style every frame, would grow the
    // table for as long as the app runs. The element count is what catches the
    // opposite case, a batch that destroyed most of the tree.
    let live_elements = tree.elements.len();
    tree.styles.maybe_sweep(live_elements);

    Ok(destroyed_ids)
}

// ── Types ────────────────────────────────────────────────────────────

#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) type PathPromptReceiver =
    oneshot::Receiver<anyhow::Result<Option<Vec<std::path::PathBuf>>>>;

#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) type PathPromptCallback =
    Box<dyn FnOnce(std::result::Result<Option<Vec<String>>, String>) + Send>;

#[cfg(feature = "napi-binding")]
type PathPromptResolver = Box<dyn FnOnce(Env) -> Result<Option<Vec<String>>> + Send>;

#[cfg(feature = "napi-binding")]
type PathPromptDeferred = JsDeferred<Option<Vec<String>>, PathPromptResolver>;

#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) fn path_prompt_result_raw(
    result: anyhow::Result<Option<Vec<std::path::PathBuf>>>,
) -> std::result::Result<Option<Vec<String>>, String> {
    result
        .map_err(|error| error.to_string())?
        .filter(|paths| !paths.is_empty())
        .map(|paths| {
            paths
                .into_iter()
                .map(|path| {
                    path.into_os_string()
                        .into_string()
                        .map_err(|_| "The selected path is not valid Unicode".to_string())
                })
                .collect()
        })
        .transpose()
}

#[cfg(feature = "napi-binding")]
fn path_prompt_result(
    result: anyhow::Result<Option<Vec<std::path::PathBuf>>>,
) -> Result<Option<Vec<String>>> {
    path_prompt_result_raw(result).map_err(Error::from_reason)
}

#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
pub(crate) fn settle_path_prompt_callback(
    executor: kgx::BackgroundExecutor,
    receiver: PathPromptReceiver,
    callback: PathPromptCallback,
) {
    executor
        .spawn(async move {
            let result = receiver
                .await
                .map_err(|_| "The path prompt closed without a result".to_string())
                .and_then(path_prompt_result_raw);
            callback(result);
        })
        .detach();
}

#[cfg(feature = "napi-binding")]
fn settle_path_prompt(
    executor: kgx::BackgroundExecutor,
    receiver: PathPromptReceiver,
    deferred: PathPromptDeferred,
) {
    settle_path_prompt_callback(
        executor,
        receiver,
        Box::new(move |result| match result {
            Ok(paths) => deferred.resolve(Box::new(move |_env| Ok(paths))),
            Err(error) => deferred.reject(Error::from_reason(error)),
        }),
    );
}

#[derive(Debug, Clone, Default)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct PathPromptOptions {
    /// Select files. Defaults to true unless `directories` is true.
    pub files: Option<bool>,
    /// Select directories. Defaults to false.
    pub directories: Option<bool>,
    /// Allow several paths. Defaults to false.
    pub multiple: Option<bool>,
    /// Label for the picker confirmation button.
    pub prompt: Option<String>,
}

impl PathPromptOptions {
    #[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
    pub(crate) fn to_kgx_raw(
        options: Option<Self>,
    ) -> std::result::Result<kgx::PathPromptOptions, String> {
        let options = options.unwrap_or_default();
        let directories = options.directories.unwrap_or(false);
        let files = options.files.unwrap_or(!directories);
        if !files && !directories {
            return Err("promptForPaths requires files or directories".to_string());
        }
        if files && directories && !cfg!(target_os = "macos") {
            return Err(
                "Selecting files and directories together is only supported on macOS".to_string(),
            );
        }
        Ok(kgx::PathPromptOptions {
            files,
            directories,
            multiple: options.multiple.unwrap_or(false),
            prompt: options.prompt.map(Into::into),
        })
    }

    #[cfg(feature = "napi-binding")]
    pub(crate) fn to_kgx(options: Option<Self>) -> Result<kgx::PathPromptOptions> {
        Self::to_kgx_raw(options).map_err(Error::from_reason)
    }
}

#[cfg(feature = "napi-binding")]
pub struct PromptForPathsTask {
    receiver: Option<Result<PathPromptReceiver>>,
}

#[cfg(feature = "napi-binding")]
impl PromptForPathsTask {
    pub(crate) fn new(receiver: Result<PathPromptReceiver>) -> Self {
        Self {
            receiver: Some(receiver),
        }
    }
}

#[cfg(feature = "napi-binding")]
#[napi]
impl Task for PromptForPathsTask {
    type Output = Option<Vec<String>>;
    type JsValue = Option<Vec<String>>;

    fn compute(&mut self) -> Result<Self::Output> {
        let receiver = self
            .receiver
            .take()
            .ok_or_else(|| Error::from_reason("Path prompt was already awaited"))??;
        let result = futures::executor::block_on(receiver)
            .map_err(|_| Error::from_reason("The path prompt closed without a result"))?;
        path_prompt_result(result)
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output)
    }
}

#[derive(Debug, Clone)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct WindowSize {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Default)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct EdgeInsets {
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
    pub left: f64,
}

#[derive(Debug, Clone, Default)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct WindowInsets {
    pub safe_area: EdgeInsets,
    pub ime: EdgeInsets,
    pub effective: EdgeInsets,
}

impl WindowInsets {
    pub(crate) fn from_kgx(insets: kgx::WindowInsets) -> Self {
        let effective = insets.effective();
        Self {
            safe_area: EdgeInsets::from_kgx(insets.safe_area),
            ime: EdgeInsets::from_kgx(insets.ime),
            effective: EdgeInsets::from_kgx(effective),
        }
    }
}

impl EdgeInsets {
    fn from_kgx(insets: kgx::Edges<kgx::Pixels>) -> Self {
        Self {
            top: f32::from(insets.top) as f64,
            right: f32::from(insets.right) as f64,
            bottom: f32::from(insets.bottom) as f64,
            left: f32::from(insets.left) as f64,
        }
    }
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn edge_insets_js(
    insets: kgx::Edges<kgx::Pixels>,
) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
    let object = js_sys::Object::new();
    for (key, value) in [
        ("top", insets.top),
        ("right", insets.right),
        ("bottom", insets.bottom),
        ("left", insets.left),
    ] {
        js_sys::Reflect::set(
            &object,
            &wasm_bindgen::JsValue::from_str(key),
            &wasm_bindgen::JsValue::from_f64(f32::from(value) as f64),
        )?;
    }
    Ok(object.into())
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn window_insets_js(
    insets: kgx::WindowInsets,
) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
    let effective = insets.effective();
    let object = js_sys::Object::new();
    for (key, value) in [
        ("safeArea", edge_insets_js(insets.safe_area)?),
        ("ime", edge_insets_js(insets.ime)?),
        ("effective", edge_insets_js(effective)?),
    ] {
        js_sys::Reflect::set(&object, &wasm_bindgen::JsValue::from_str(key), &value)?;
    }
    Ok(object.into())
}

/// Last painted box for a host element.
#[derive(Debug, Clone)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct ElementBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl ElementBounds {
    pub(crate) fn from_painted(bounds: crate::automation::ElementBounds) -> Self {
        Self {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
        }
    }
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn element_bounds_js(
    bounds: crate::automation::ElementBounds,
) -> Result<wasm_bindgen::JsValue, wasm_bindgen::JsValue> {
    let object = js_sys::Object::new();
    for (key, value) in [
        ("x", bounds.x),
        ("y", bounds.y),
        ("width", bounds.width),
        ("height", bounds.height),
    ] {
        js_sys::Reflect::set(
            &object,
            &wasm_bindgen::JsValue::from_str(key),
            &wasm_bindgen::JsValue::from_f64(value),
        )?;
    }
    Ok(object.into())
}

/// Recorded draw times from the debug frame overlay.
#[cfg(any(feature = "napi-binding", feature = "embedded-host"))]
#[derive(Debug, Clone)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct DebugFrameOverlayStats {
    pub current_ms: Option<f64>,
    pub p90_ms: Option<f64>,
    pub p99_ms: Option<f64>,
    pub max_ms: Option<f64>,
    pub frames: f64,
    pub samples: f64,
}

/// Wayland `wlr-layer-shell` surface options. Linux/Wayland only; ignored on
/// every other platform. When present on `WindowOptions`, the window is opened
/// as a compositor-anchored surface (a bar, dock, notification overlay or
/// wallpaper) with no native titlebar instead of a normal floating window.
/// `width` / `height` then only constrain the axis the surface is not
/// stretched along by its `anchor`.
#[derive(Debug, Clone, Default)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct LayerShellOptions {
    /// Compositor surface namespace, used for window rules. Cannot be changed
    /// after the surface is created. Defaults to the empty string.
    pub namespace: Option<String>,
    /// `"background"` | `"bottom"` | `"top"` | `"overlay"`. Defaults to `"top"`.
    pub layer: Option<String>,
    /// Screen edges to anchor to: any combination of `"top"`, `"bottom"`,
    /// `"left"`, `"right"`. Anchoring two opposite edges stretches the surface
    /// across that axis. Defaults to `["top", "left", "right"]` (a top bar).
    pub anchor: Option<Vec<String>>,
    /// Logical pixels to reserve along the anchored edge so other windows do
    /// not overlap the surface. `0` lets the compositor decide, a negative
    /// value asks it not to reserve any space.
    pub exclusive_zone: Option<f64>,
    /// Which edge the exclusive zone applies to when it cannot be inferred from
    /// a single-edge `anchor`. Same values as one `anchor` entry.
    pub exclusive_edge: Option<String>,
    /// Gap between the surface and its anchor edge(s), in CSS order:
    /// `[top, right, bottom, left]`. Must have exactly four entries or it is
    /// ignored.
    pub margin: Option<Vec<f64>>,
    /// `"none"` | `"on-demand"` | `"exclusive"`. Defaults to `"none"`: a bar or
    /// overlay that never takes keyboard focus.
    pub keyboard_interactivity: Option<String>,
}

#[derive(Debug, Clone)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct WindowRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone)]
#[cfg_attr(feature = "napi-binding", napi(object))]
#[cfg_attr(feature = "embedded-host", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "embedded-host", serde(rename_all = "camelCase"))]
pub struct WindowOptions {
    pub title: Option<String>,
    /// The name used inside the macOS "Hide" and "Quit" menu items. Defaults to
    /// `title`. It does NOT set the title of the application menu itself: macOS
    /// takes that from the executable, and only a `.app` bundle changes it.
    pub app_name: Option<String>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub min_width: Option<f64>,
    pub min_height: Option<f64>,
    pub resizable: Option<bool>,
    pub maximized: Option<bool>,
    pub fullscreen: Option<bool>,
    /// Plain alpha transparency. Prefer `window_background` when you need blur.
    pub transparent: Option<bool>,
    /// Hide the native titlebar so the app can draw chrome under the traffic lights.
    pub titlebar_transparent: Option<bool>,
    /// `"client"` | `"server"`. On Linux/Wayland, requests client-side or server-side
    /// decorations via `xdg-decoration`. Defaults to server-side unless unset.
    pub decorations: Option<String>,
    /// `"opaque"` | `"transparent"` | `"blurred"`. `transparent: true` is the
    /// same as `"transparent"` when this is unset.
    pub window_background: Option<String>,
    pub traffic_light_x: Option<f64>,
    pub traffic_light_y: Option<f64>,
    /// Give the window key focus when it opens. `false` opens it behind the
    /// active app, like `open -g`. Ignored on Linux.
    pub focus: Option<bool>,
    /// Show the window when it opens. `false` opens it hidden; call
    /// `activateWindow()` to reveal it. Ignored on Linux.
    pub show: Option<bool>,
    /// Application id: Wayland `app_id` / X11 `WM_CLASS`. Desktop environments
    /// use it to group windows and match window rules. Required in practice for
    /// a `layerShell` surface a compositor is meant to target by rule.
    pub app_id: Option<String>,
    /// Open the window as a Wayland `wlr-layer-shell` surface instead of a
    /// normal window. Linux/Wayland only; ignored elsewhere.
    pub layer_shell: Option<LayerShellOptions>,
    /// Render inside the current terminal with the kitty graphics protocol
    /// instead of opening a native window. The window fills the terminal, so
    /// size and window chrome options are ignored. macOS and Linux. Defaults
    /// to the `KAZUMIGX_TERMINAL=1` environment variable.
    pub terminal: Option<bool>,
    /// Launch directly on bare-metal Linux DRM/KMS + GBM + libseat + libinput instead of a
    /// nested Wayland/X11 window. Defaults to `KGX_SESSION=drm`, or auto-selects when neither
    /// `WAYLAND_DISPLAY` nor `DISPLAY` is set in builds with `drm-backend`.
    pub drm: Option<bool>,
}

impl Default for WindowOptions {
    fn default() -> Self {
        Self {
            title: Some("KazumiGX".to_string()),
            app_name: None,
            width: Some(800.0),
            height: Some(600.0),
            min_width: None,
            min_height: None,
            resizable: Some(true),
            maximized: Some(false),
            fullscreen: Some(false),
            transparent: Some(false),
            titlebar_transparent: Some(false),
            decorations: None,
            window_background: None,
            traffic_light_x: None,
            traffic_light_y: None,
            focus: Some(true),
            show: Some(true),
            app_id: None,
            layer_shell: None,
            terminal: None,
            drm: None,
        }
    }
}

#[cfg(target_os = "linux")]
fn layer_shell_anchor_bit(name: &str) -> kgx::layer_shell::Anchor {
    use kgx::layer_shell::Anchor;
    match name.trim().to_ascii_lowercase().as_str() {
        "top" => Anchor::TOP,
        "bottom" => Anchor::BOTTOM,
        "left" => Anchor::LEFT,
        "right" => Anchor::RIGHT,
        _ => Anchor::empty(),
    }
}

#[cfg(target_os = "linux")]
fn to_layer_shell_options(options: &LayerShellOptions) -> kgx::layer_shell::LayerShellOptions {
    use kgx::layer_shell::{Anchor, KeyboardInteractivity, Layer};

    let layer = match options.layer.as_deref() {
        Some("background") => Layer::Background,
        Some("bottom") => Layer::Bottom,
        Some("overlay") => Layer::Overlay,
        _ => Layer::Top,
    };
    let anchor = match options.anchor.as_deref() {
        Some(names) if !names.is_empty() => names.iter().fold(Anchor::empty(), |acc, name| {
            acc | layer_shell_anchor_bit(name)
        }),
        _ => Anchor::TOP | Anchor::LEFT | Anchor::RIGHT,
    };
    let keyboard_interactivity = match options.keyboard_interactivity.as_deref() {
        Some("on-demand") => KeyboardInteractivity::OnDemand,
        Some("exclusive") => KeyboardInteractivity::Exclusive,
        _ => KeyboardInteractivity::None,
    };
    let margin = options.margin.as_ref().and_then(|m| match m.as_slice() {
        [top, right, bottom, left] => Some((
            kgx::px(*top as f32),
            kgx::px(*right as f32),
            kgx::px(*bottom as f32),
            kgx::px(*left as f32),
        )),
        _ => None,
    });

    kgx::layer_shell::LayerShellOptions {
        namespace: options.namespace.clone().unwrap_or_default(),
        layer,
        anchor,
        exclusive_zone: options.exclusive_zone.map(|z| kgx::px(z as f32)),
        exclusive_edge: options
            .exclusive_edge
            .as_deref()
            .map(layer_shell_anchor_bit),
        margin,
        keyboard_interactivity,
    }
}

pub(crate) fn to_kgx_window_options(
    options: &WindowOptions,
    bounds: kgx::Bounds<kgx::Pixels>,
) -> kgx::WindowOptions {
    let title = options.title.clone().unwrap_or_else(|| "KazumiGX".to_string());
    let titlebar_transparent = options.titlebar_transparent.unwrap_or(false);
    let traffic_light_position = match (options.traffic_light_x, options.traffic_light_y) {
        (Some(x), Some(y)) => Some(kgx::point(kgx::px(x as f32), kgx::px(y as f32))),
        _ => None,
    };
    let window_background = match options.window_background.as_deref() {
        Some("transparent") => kgx::WindowBackgroundAppearance::Transparent,
        Some("blurred") => kgx::WindowBackgroundAppearance::Blurred,
        Some("opaque") => kgx::WindowBackgroundAppearance::Opaque,
        _ if options.transparent.unwrap_or(false) => kgx::WindowBackgroundAppearance::Transparent,
        _ => kgx::WindowBackgroundAppearance::Opaque,
    };
    let window_min_size = match (options.min_width, options.min_height) {
        (Some(width), Some(height)) => {
            Some(kgx::size(kgx::px(width as f32), kgx::px(height as f32)))
        }
        _ => None,
    };
    let window_bounds = if options.fullscreen.unwrap_or(false) {
        kgx::WindowBounds::Fullscreen(bounds)
    } else if options.maximized.unwrap_or(false) {
        kgx::WindowBounds::Maximized(bounds)
    } else {
        kgx::WindowBounds::Windowed(bounds)
    };
    let window_decorations = match options.decorations.as_deref() {
        Some("client") => Some(kgx::WindowDecorations::Client),
        Some("server") => Some(kgx::WindowDecorations::Server),
        _ => None,
    };
    #[cfg_attr(not(target_os = "linux"), allow(unused_mut))]
    let mut kgx_options = kgx::WindowOptions {
        window_bounds: Some(window_bounds),
        titlebar: Some(kgx::TitlebarOptions {
            title: Some(title.into()),
            appears_transparent: titlebar_transparent,
            traffic_light_position,
        }),
        is_resizable: options.resizable.unwrap_or(true),
        window_background,
        window_decorations,
        window_min_size,
        focus: options.focus.unwrap_or(true),
        show: options.show.unwrap_or(true),
        app_id: options.app_id.clone(),
        ..Default::default()
    };

    // A layer-shell surface has no titlebar and is placed by the compositor
    // from its anchor, not by `window_bounds.origin`. The `WindowKind` variant
    // only exists on a Wayland-enabled Linux kgx build.
    #[cfg(target_os = "linux")]
    if let Some(layer_shell) = &options.layer_shell {
        kgx_options.titlebar = None;
        kgx_options.kind = kgx::WindowKind::LayerShell(to_layer_shell_options(layer_shell));
    }

    kgx_options
}

#[cfg(test)]
mod highlight_cache_tests {
    use super::*;

    fn tree_with_text() -> RetainedTree {
        let mut tree = RetainedTree::new();
        tree.create_element(1, "div".to_string());
        tree.create_element(2, "text".to_string());
        tree.append_child(1, 2);
        tree.set_text(2, "a fox and a fox".to_string());
        tree
    }

    fn query(text: &str) -> serde_json::Value {
        serde_json::json!({ "query": text })
    }

    fn declare(tree: &mut RetainedTree, value: &serde_json::Value) {
        tree.set_custom_prop(1, "highlight".to_string(), value.clone());
    }

    /// The whole reason `search_revision` exists. `highlight` is a custom prop,
    /// so keying the group list on `subtree_revision` means every keystroke
    /// re-walks and re-folds the subtree. The pointer comparison is the proof;
    /// a timing budget over a realistic app is far too coarse to catch it.
    #[test]
    fn pointer_visual_state_skips_plain_divs_and_texts() {
        let mut tree = RetainedTree::new();
        tree.create_element(1, "div".to_string());
        tree.create_element(2, "text".to_string());
        tree.create_element(3, "div".to_string());
        tree.create_element(4, "div".to_string());
        tree.create_element(5, "button".to_string());
        tree.create_element(6, "div".to_string());
        tree.set_event_listener(6, "mouseEnter".to_string(), true);

        let mut hover_style = crate::style::StyleDesc::default();
        hover_style.hover = Some(Box::new(crate::style::StyleDesc::default()));
        tree.elements.get_mut(&3).unwrap().style = Some(std::sync::Arc::new(hover_style));

        let mut cursor_style = crate::style::StyleDesc::default();
        cursor_style.cursor = Some("pointer".to_string());
        tree.elements.get_mut(&4).unwrap().style = Some(std::sync::Arc::new(cursor_style));

        assert!(!has_pointer_visual_state(&tree.elements[&1]));
        assert!(!has_pointer_visual_state(&tree.elements[&2]));
        assert!(has_pointer_visual_state(&tree.elements[&3]));
        assert!(has_pointer_visual_state(&tree.elements[&4]));
        assert!(has_pointer_visual_state(&tree.elements[&5]));
        assert!(has_pointer_visual_state(&tree.elements[&6]));
    }

    #[test]
    fn a_query_change_reuses_the_group_list() {
        let theme = Theme::dark();
        let mut tree = tree_with_text();
        let mut cache = HashMap::new();

        declare(&mut tree, &query("f"));
        resolve_highlight(&mut cache, &tree, 1, &query("f"), &theme, false).expect("resolves");
        let first = Arc::as_ptr(&cache[&1].groups);

        declare(&mut tree, &query("fo"));
        resolve_highlight(&mut cache, &tree, 1, &query("fo"), &theme, false).expect("resolves");
        assert_eq!(
            Arc::as_ptr(&cache[&1].groups),
            first,
            "a query change must not rebuild the group list"
        );
    }

    /// Moving a find cursor changes no text and no matcher, so it must re-use
    /// the located matches. Colours and ordinals are decided at paint.
    #[test]
    fn a_cursor_move_reuses_the_located_matches() {
        let theme = Theme::dark();
        let mut tree = tree_with_text();
        let mut cache = HashMap::new();
        let spec = |active: u64| serde_json::json!({ "query": "fox", "activeIndex": active });

        declare(&mut tree, &spec(0));
        resolve_highlight(&mut cache, &tree, 1, &spec(0), &theme, true).expect("resolves");
        let matches = Arc::as_ptr(&cache[&1].context.matches);

        declare(&mut tree, &spec(1));
        let (context, changed) =
            resolve_highlight(&mut cache, &tree, 1, &spec(1), &theme, true).expect("resolves");
        assert_eq!(Arc::as_ptr(&context.matches), matches, "no rescan");
        assert_eq!(changed, None, "a cursor move is not a new result");
        assert_eq!(
            context.set.specs[0].active_index,
            Some(1),
            "spec still swapped"
        );
    }

    /// Editing the text must invalidate, or the wash paints over stale offsets.
    #[test]
    fn a_text_change_rebuilds_the_group_list() {
        let theme = Theme::dark();
        let mut tree = tree_with_text();
        let mut cache = HashMap::new();

        declare(&mut tree, &query("fox"));
        resolve_highlight(&mut cache, &tree, 1, &query("fox"), &theme, true).expect("resolves");
        let first = Arc::as_ptr(&cache[&1].groups);

        tree.set_text(2, "one fox only".to_string());
        let (_, changed) =
            resolve_highlight(&mut cache, &tree, 1, &query("fox"), &theme, true).expect("resolves");
        assert_ne!(Arc::as_ptr(&cache[&1].groups), first);
        assert_eq!(changed, Some(1), "two matches became one");
    }

    /// A review caught this: `reported` used to be written even with no
    /// listener, so mounting without `onHighlight` and adding it later reported
    /// nothing, forever.
    #[test]
    fn adding_the_listener_later_still_reports() {
        let theme = Theme::dark();
        let mut tree = tree_with_text();
        let mut cache = HashMap::new();

        declare(&mut tree, &query("fox"));
        let (_, changed) = resolve_highlight(&mut cache, &tree, 1, &query("fox"), &theme, false)
            .expect("resolves");
        assert_eq!(changed, None, "nothing to report without a listener");

        let (_, changed) =
            resolve_highlight(&mut cache, &tree, 1, &query("fox"), &theme, true).expect("resolves");
        assert_eq!(changed, Some(2), "the listener gets the current count");

        let (_, changed) =
            resolve_highlight(&mut cache, &tree, 1, &query("fox"), &theme, true).expect("resolves");
        assert_eq!(changed, None, "and only once");
    }
}

/// The `applyBatch` protocol. This is the surface JS talks to, so every rule it
/// relies on is asserted here against real JSON bytes rather than through a
/// hand-built `Vec<BatchOp>`.
#[cfg(test)]
mod batch_tests {
    use super::*;

    fn apply(tree: &mut RetainedTree, json: &str) -> BatchResult<Vec<f64>> {
        apply_batch_to_tree(tree, json.as_bytes())
    }

    /// Everything a mutation can reach, so an unwanted partial apply shows up
    /// as a diff instead of hiding in a field the test forgot to read.
    fn describe(tree: &RetainedTree) -> String {
        let mut ids: Vec<_> = tree.elements.keys().copied().collect();
        ids.sort_unstable();
        let mut out = format!("root={:?}\n", tree.root_id);
        for id in ids {
            let element = &tree.elements[&id];
            let mut events: Vec<_> = element.events().iter().cloned().collect();
            events.sort();
            let mut props: Vec<_> = element.custom_props().iter().collect();
            props.sort_by(|(a, _), (b, _)| a.cmp(b));
            out += &format!(
                "{id} type={} text={:?} style={:?} children={:?} parent={:?} events={events:?} props={props:?} rev={}/{}\n",
                element.element_type,
                element.content,
                element.style.as_deref(),
                element.children,
                element.parent,
                element.subtree_revision,
                element.search_revision,
            );
        }
        out
    }

    /// Whether the batch left something a frame would draw differently. The
    /// window is only woken for these, so a wrong `false` is a stale screen and
    /// a wrong `true` is a wasted frame.
    fn dirty_after(tree: &mut RetainedTree, json: &str) -> bool {
        apply(tree, json).expect("valid batch");
        tree.take_dirty()
    }

    const MOUNT: &str = r##"[
        ["createElement",1,"div"],["createElement",2,"text"],["createElement",3,"div"],
        ["appendChild",1,2],["appendChild",1,3],["setRoot",1],
        ["setStyle",1,{"width":100,"backgroundColor":"#112233"}],
        ["setStyle",3,{"height":10}],
        ["setText",2,"hello"],
        ["setEventListener",3,"click",true],
        ["setCustomProp",3,"aria-label","row"],
        ["setCustomProp",3,"testId","row"],
        ["setCustomProp",3,"autoFocus",true],
        ["setKeyboardFocusDim",true]
    ]"##;

    #[test]
    fn mounting_marks_the_tree_dirty() {
        let mut tree = RetainedTree::new();
        assert!(dirty_after(&mut tree, MOUNT));
    }

    #[test]
    fn resending_everything_unchanged_is_not_dirty() {
        let mut tree = RetainedTree::new();
        apply(&mut tree, MOUNT).expect("valid batch");
        tree.take_dirty();

        // The same ops again, with the style keys reordered: interning keys on
        // raw bytes, so this reaches `set_style` as a different `Arc`.
        let resend = r##"[
            ["setRoot",1],
            ["setStyle",1,{"backgroundColor":"#112233","width":100}],
            ["setStyle",3,{"height":10}],
            ["setText",2,"hello"],
            ["setEventListener",3,"click",true],
            ["setCustomProp",3,"aria-label","row"],
            ["setCustomProp",3,"testId","row"],
            ["setCustomProp",3,"autoFocus",true],
            ["setKeyboardFocusDim",true],
            ["setCustomProp",3,"missing",null]
        ]"##;
        assert!(!dirty_after(&mut tree, resend));
    }

    #[test]
    fn each_kind_of_change_is_dirty() {
        let changes = [
            r#"[["setStyle",3,{"height":11}]]"#,
            r#"[["setText",2,"changed"]]"#,
            r#"[["setEventListener",3,"click",false]]"#,
            r#"[["setEventListener",3,"mouseDown",true]]"#,
            r#"[["setCustomProp",3,"aria-label","other"]]"#,
            r#"[["setCustomProp",3,"aria-label",null]]"#,
            r#"[["setCustomProp",3,"testId","other"]]"#,
            r#"[["setCustomProp",3,"autoFocus",false]]"#,
            r#"[["setKeyboardFocusDim",false]]"#,
            r#"[["createElement",4,"div"]]"#,
            r#"[["destroyElement",3]]"#,
            r#"[["insertBefore",1,3,2]]"#,
            r#"[["setRoot",3]]"#,
        ];
        for change in changes {
            let mut tree = RetainedTree::new();
            apply(&mut tree, MOUNT).expect("valid batch");
            tree.take_dirty();
            assert!(dirty_after(&mut tree, change), "{change} must repaint");
        }
    }

    #[test]
    fn a_rejected_batch_does_not_leave_the_tree_dirty() {
        let mut tree = RetainedTree::new();
        apply(&mut tree, MOUNT).expect("valid batch");
        tree.take_dirty();

        apply(&mut tree, r#"[["setText",2,"changed"],["setStyle",2,123]]"#)
            .expect_err("malformed style");

        assert!(!tree.take_dirty());
    }

    /// The regression test for batch atomicity. `intern_style_payload` used to
    /// run inside the apply loop, so this batch created the element, set its
    /// text, and only then threw — leaving JS to retry against a tree that had
    /// already moved.
    #[test]
    fn a_malformed_style_applies_nothing_at_all() {
        let mut tree = RetainedTree::new();
        apply(&mut tree, r#"[["createElement",1,"div"],["setRoot",1]]"#).expect("valid batch");
        let before = describe(&tree);
        let styles_before = tree.styles.len();

        let error = apply(
            &mut tree,
            r#"[["createElement",2,"div"],["setText",2,"changed"],["setStyle",2,123]]"#,
        )
        .expect_err("a malformed style must reject the batch");

        assert_eq!(describe(&tree), before, "the tree must be untouched");
        assert_eq!(
            tree.styles.len(),
            styles_before,
            "the failed batch must not leave styles interned"
        );
        assert!(error.contains("setStyle"), "{error}");
    }

    /// A style that fails halfway through a long batch is unfindable without
    /// its index; serde reports a byte offset, which names nothing.
    #[test]
    fn a_style_error_names_its_op_index() {
        let mut tree = RetainedTree::new();
        let error = apply(
            &mut tree,
            r#"[["createElement",1,"div"],["setStyle",1,{"color":"red"}],["setStyle",1,{"color":5}]]"#,
        )
        .expect_err("a bad style rejects the batch");
        assert!(
            error.starts_with("Batch op 2 setStyle parse error:"),
            "{error}"
        );
    }

    /// `null` is not "no style". Treating it as `{}` would silently clear every
    /// declared property instead of telling JS it sent something wrong.
    #[test]
    fn a_null_style_is_an_error() {
        let mut tree = RetainedTree::new();
        let error = apply(
            &mut tree,
            r#"[["createElement",1,"div"],["setStyle",1,null]]"#,
        )
        .expect_err("null is not a style");
        assert!(
            error.contains("Batch op 1 setStyle parse error:"),
            "{error}"
        );
        assert!(tree.elements.is_empty(), "and the batch stays atomic");
    }

    /// Skipping an unknown opcode would let a JS/Rust version skew desync the
    /// tree quietly. It has to throw.
    #[test]
    fn an_unknown_opcode_is_an_error() {
        let mut tree = RetainedTree::new();
        let error = apply(&mut tree, r#"[["teleportElement",1]]"#).expect_err("unknown opcode");
        assert!(error.contains("unknown operation"), "{error}");
        assert!(tree.elements.is_empty());
    }

    /// Every op that takes an id must validate it. A fractional or oversized id
    /// would truncate into a *different* element, which is a silent desync.
    #[test]
    fn an_invalid_id_is_rejected_in_every_id_position() {
        let templates = [
            r#"[["createElement",ID,"div"]]"#,
            r#"[["destroyElement",ID]]"#,
            r#"[["appendChild",ID,2]]"#,
            r#"[["appendChild",1,ID]]"#,
            r#"[["insertBefore",ID,2,3]]"#,
            r#"[["insertBefore",1,ID,3]]"#,
            r#"[["insertBefore",1,2,ID]]"#,
            r#"[["setStyle",ID,{}]]"#,
            r#"[["setText",ID,"x"]]"#,
            r#"[["setEventListener",ID,"click",true]]"#,
            r#"[["setRoot",ID]]"#,
            r#"[["setCustomProp",ID,"k",1]]"#,
        ];
        // 1e999 overflows f64, 9007199254740992 is Number.MAX_SAFE_INTEGER + 1.
        let bad_ids = ["-1", "1.5", "9007199254740992", "1e999"];

        for template in templates {
            for bad in bad_ids {
                let json = template.replace("ID", bad);
                let mut tree = RetainedTree::new();
                let error = apply(&mut tree, &json).expect_err(&format!("{json} must be rejected"));
                assert!(error.contains("Batch op 0"), "{json}: {error}");
                assert!(tree.elements.is_empty(), "{json} mutated the tree");
                assert_eq!(tree.root_id, None, "{json} mutated the root");
            }
        }
    }

    #[test]
    fn has_handler_requires_a_bool() {
        for (payload, expected) in [("true", true), ("false", false)] {
            let mut tree = RetainedTree::new();
            let json =
                format!(r#"[["createElement",1,"div"],["setEventListener",1,"click",{payload}]]"#);
            apply(&mut tree, &json).expect("boolean handler state");
            assert_eq!(
                tree.elements[&1].events().contains("click"),
                expected,
                "hasHandler {payload}"
            );
        }

        for payload in ["0", "1", "0.5", r#""true""#] {
            let mut tree = RetainedTree::new();
            let json =
                format!(r#"[["createElement",1,"div"],["setEventListener",1,"click",{payload}]]"#);
            apply(&mut tree, &json).expect_err(&format!("hasHandler {payload} is not a boolean"));
        }
    }

    #[test]
    fn a_malformed_op_tuple_is_an_error() {
        let cases = [
            (r#"[42]"#, "a non-array op"),
            (r#"[["createElement",1]]"#, "a missing argument"),
            (r#"[[7,1,"div"]]"#, "a non-string op name"),
        ];
        for (json, what) in cases {
            let mut tree = RetainedTree::new();
            let error = apply(&mut tree, json).expect_err(what);
            assert!(
                error.starts_with("Failed to parse batch:"),
                "{what}: {error}"
            );
            assert!(tree.elements.is_empty(), "{what} mutated the tree");
        }
    }

    /// Interning keys on raw bytes, so re-ordered keys are two `Arc`s. They are
    /// still the same style, and a repaint per key order would be a real cost
    /// on any app that builds style objects conditionally.
    #[test]
    fn a_reordered_style_does_not_repaint() {
        let mut tree = RetainedTree::new();
        apply(
            &mut tree,
            r#"[["createElement",1,"div"],["setStyle",1,{"color":"red","left":10}]]"#,
        )
        .expect("valid batch");
        let revision = tree.elements[&1].subtree_revision;

        apply(&mut tree, r#"[["setStyle",1,{"left":10,"color":"red"}]]"#).expect("valid batch");
        assert_eq!(
            tree.elements[&1].subtree_revision, revision,
            "the same style in another key order is not a change"
        );
    }

    /// Three ways an interned style loses its last element reference.
    #[test]
    fn a_style_is_released_when_nothing_references_it() {
        let mut tree = RetainedTree::new();
        apply(&mut tree, r#"[["createElement",1,"div"]]"#).expect("valid batch");

        // Set on an id that does not exist: nothing keeps the style alive.
        apply(&mut tree, r#"[["setStyle",99,{"color":"red"}]]"#).expect("missing ids are ignored");
        tree.styles.sweep();
        assert_eq!(tree.styles.len(), 0, "a style nobody took must be released");

        apply(&mut tree, r#"[["setStyle",1,{"color":"red"}]]"#).expect("valid batch");
        tree.styles.sweep();
        assert_eq!(tree.styles.len(), 1);

        // Replaced.
        apply(&mut tree, r#"[["setStyle",1,{"color":"blue"}]]"#).expect("valid batch");
        tree.styles.sweep();
        assert_eq!(tree.styles.len(), 1, "the replaced style must be released");

        // Destroyed.
        apply(&mut tree, r#"[["destroyElement",1]]"#).expect("valid batch");
        tree.styles.sweep();
        assert_eq!(tree.styles.len(), 0);
    }
}

#[cfg(test)]
mod path_prompt_options_tests {
    use super::*;

    #[test]
    fn defaults_to_one_file_and_maps_directory_prompts() {
        let defaults = PathPromptOptions::to_kgx(None).expect("default prompt");
        assert!(defaults.files);
        assert!(!defaults.directories);
        assert!(!defaults.multiple);
        assert!(defaults.prompt.is_none());

        let directories = PathPromptOptions::to_kgx(Some(PathPromptOptions {
            directories: Some(true),
            multiple: Some(true),
            prompt: Some("Choose folder".to_string()),
            ..PathPromptOptions::default()
        }))
        .expect("directory prompt");
        assert!(!directories.files);
        assert!(directories.directories);
        assert!(directories.multiple);
        assert_eq!(directories.prompt.as_deref(), Some("Choose folder"));
    }

    #[test]
    fn rejects_a_prompt_that_selects_nothing() {
        let error = PathPromptOptions::to_kgx(Some(PathPromptOptions {
            files: Some(false),
            directories: Some(false),
            ..PathPromptOptions::default()
        }))
        .expect_err("an empty path prompt must fail");
        assert!(error.reason.contains("requires files or directories"));
    }

    #[test]
    fn mixed_selection_matches_platform_support() {
        let result = PathPromptOptions::to_kgx(Some(PathPromptOptions {
            files: Some(true),
            directories: Some(true),
            ..PathPromptOptions::default()
        }));
        if cfg!(target_os = "macos") {
            assert!(result.is_ok());
        } else {
            assert!(result
                .expect_err("mixed selection must fail")
                .reason
                .contains("only supported on macOS"));
        }
    }

    #[test]
    fn an_empty_platform_selection_is_cancellation() {
        assert_eq!(path_prompt_result(Ok(Some(Vec::new()))).unwrap(), None);
    }
}

#[cfg(test)]
mod window_options_tests {
    use super::*;

    fn mapped(options: WindowOptions) -> kgx::WindowOptions {
        let bounds = kgx::Bounds {
            origin: kgx::point(kgx::px(0.0), kgx::px(0.0)),
            size: kgx::size(kgx::px(800.0), kgx::px(600.0)),
        };
        to_kgx_window_options(&options, bounds)
    }

    #[test]
    fn defaults_open_a_focused_visible_window() {
        let kgx_options = mapped(WindowOptions::default());
        assert!(kgx_options.focus);
        assert!(kgx_options.show);
    }

    #[test]
    fn unset_focus_and_show_still_default_to_true() {
        let kgx_options = mapped(WindowOptions {
            focus: None,
            show: None,
            ..WindowOptions::default()
        });
        assert!(kgx_options.focus);
        assert!(kgx_options.show);
    }

    #[test]
    fn focus_false_leaves_the_window_visible() {
        let kgx_options = mapped(WindowOptions {
            focus: Some(false),
            ..WindowOptions::default()
        });
        assert!(!kgx_options.focus);
        assert!(kgx_options.show);
    }

    #[test]
    fn show_false_keeps_focus_independent() {
        let kgx_options = mapped(WindowOptions {
            show: Some(false),
            ..WindowOptions::default()
        });
        assert!(!kgx_options.show);
        assert!(kgx_options.focus);
    }

    #[test]
    fn existing_options_are_still_mapped() {
        let kgx_options = mapped(WindowOptions {
            title: Some("Background".to_string()),
            resizable: Some(false),
            window_background: Some("blurred".to_string()),
            min_width: Some(320.0),
            min_height: Some(240.0),
            focus: Some(false),
            ..WindowOptions::default()
        });
        let titlebar = kgx_options.titlebar.expect("titlebar options");
        assert_eq!(titlebar.title.as_deref(), Some("Background"));
        assert!(!kgx_options.is_resizable);
        assert_eq!(
            kgx_options.window_background,
            kgx::WindowBackgroundAppearance::Blurred
        );
        assert_eq!(
            kgx_options.window_min_size,
            Some(kgx::size(kgx::px(320.0), kgx::px(240.0)))
        );
    }

    #[test]
    fn app_id_is_forwarded() {
        let kgx_options = mapped(WindowOptions {
            app_id: Some("kite-panel".to_string()),
            ..WindowOptions::default()
        });
        assert_eq!(kgx_options.app_id.as_deref(), Some("kite-panel"));
    }

    #[test]
    fn maximized_and_traffic_lights_are_forwarded() {
        let kgx_options = mapped(WindowOptions {
            maximized: Some(true),
            titlebar_transparent: Some(true),
            traffic_light_x: Some(22.0),
            traffic_light_y: Some(22.0),
            ..WindowOptions::default()
        });
        assert!(matches!(
            kgx_options.window_bounds,
            Some(kgx::WindowBounds::Maximized(_))
        ));
        let titlebar = kgx_options.titlebar.expect("titlebar options");
        assert!(titlebar.appears_transparent);
        assert_eq!(
            titlebar.traffic_light_position,
            Some(kgx::point(kgx::px(22.0), kgx::px(22.0)))
        );
    }

    #[test]
    fn without_layer_shell_the_window_is_normal_with_a_titlebar() {
        let kgx_options = mapped(WindowOptions::default());
        assert_eq!(kgx_options.kind, kgx::WindowKind::Normal);
        assert!(kgx_options.titlebar.is_some());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn layer_shell_options_map_to_a_layer_shell_window_kind() {
        use kgx::layer_shell::{Anchor, KeyboardInteractivity, Layer};

        let kgx_options = mapped(WindowOptions {
            app_id: Some("kite-panel".to_string()),
            layer_shell: Some(LayerShellOptions {
                namespace: Some("kite-panel".to_string()),
                layer: Some("top".to_string()),
                anchor: Some(vec![
                    "top".to_string(),
                    "left".to_string(),
                    "right".to_string(),
                ]),
                exclusive_zone: Some(34.0),
                exclusive_edge: Some("top".to_string()),
                margin: Some(vec![0.0, 0.0, 0.0, 0.0]),
                keyboard_interactivity: Some("none".to_string()),
            }),
            ..WindowOptions::default()
        });

        assert!(kgx_options.titlebar.is_none());
        match kgx_options.kind {
            kgx::WindowKind::LayerShell(opts) => {
                assert_eq!(opts.namespace, "kite-panel");
                assert_eq!(opts.layer, Layer::Top);
                assert_eq!(opts.anchor, Anchor::TOP | Anchor::LEFT | Anchor::RIGHT);
                assert_eq!(opts.exclusive_zone, Some(kgx::px(34.0)));
                assert_eq!(opts.exclusive_edge, Some(Anchor::TOP));
                assert_eq!(
                    opts.margin,
                    Some((kgx::px(0.0), kgx::px(0.0), kgx::px(0.0), kgx::px(0.0)))
                );
                assert_eq!(opts.keyboard_interactivity, KeyboardInteractivity::None);
            }
            other => panic!("expected a layer-shell window kind, got {other:?}"),
        }
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn layer_shell_anchor_defaults_to_a_top_bar() {
        use kgx::layer_shell::Anchor;

        let kgx_options = mapped(WindowOptions {
            layer_shell: Some(LayerShellOptions::default()),
            ..WindowOptions::default()
        });
        match kgx_options.kind {
            kgx::WindowKind::LayerShell(opts) => {
                assert_eq!(opts.anchor, Anchor::TOP | Anchor::LEFT | Anchor::RIGHT);
            }
            other => panic!("expected a layer-shell window kind, got {other:?}"),
        }
    }
}

#[cfg(test)]
mod click_press_tests {
    use super::ClickPressState;

    #[test]
    fn requires_matching_primary_mouse_down_before_click_release() {
        let mut state = ClickPressState::default();
        // Stray mouse-up without mouse-down cannot synthesize a click.
        state.begin_release();
        assert!(!state.was_pressed(42));

        // Pressing backdrop (id 99) and releasing over background card (id 42)
        // after backdrop unmounts must never trigger a click on id 42.
        state.begin_press();
        state.record_press(99);
        state.begin_release();
        assert!(state.was_pressed(99));
        assert!(!state.was_pressed(42));

        // A second release without a new press cannot re-trigger id 99.
        state.begin_release();
        assert!(!state.was_pressed(99));

        // Pressing and releasing the same control emits click cleanly.
        state.begin_press();
        state.record_press(42);
        state.begin_release();
        assert!(state.was_pressed(42));
    }

    #[test]
    fn a_stopped_click_ends_for_the_elements_around() {
        let mut state = ClickPressState::default();
        state.begin_press();
        state.record_press(1);
        state.record_covered(1);
        state.record_press(2);
        state.begin_release();
        assert!(state.was_covered(1) && !state.was_covered(2));
        assert!(state.was_pressed(2));
        state.stop_click();
        assert!(!state.was_pressed(1));
        state.begin_press();
        assert!(!state.was_covered(1));
    }
}
