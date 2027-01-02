// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Serialization and command bridge between `desktop/session.rs` and `kgx_compositor::drm`.

use serde::Serialize;

#[cfg(feature = "drm-backend")]
use kgx::{App, Entity};
#[cfg(feature = "drm-backend")]
use kgx_compositor::{
    CaptureSessionInfo, Compositor, DrmCommand, KeyboardConfig, OutputConfigRequest, OutputInfo,
    OutputModeInfo, OutputTransform, TouchpadConfig, current_drm_bridge,
};

use super::command::Command;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct OutputModeState {
    width: u32,
    height: u32,
    refresh_mhz: u32,
    preferred: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct OutputState {
    name: String,
    identity: String,
    make: String,
    model: String,
    serial: String,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    scale: f64,
    transform: &'static str,
    dpms: bool,
    #[serde(rename = "virtual")]
    virtual_output: bool,
    current_mode: OutputModeState,
    modes: Vec<OutputModeState>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct CaptureState {
    id: String,
    output: String,
    socket: String,
    width: u32,
    height: u32,
    fps: u32,
    pixel_format: String,
}

#[cfg(feature = "drm-backend")]
impl From<OutputModeInfo> for OutputModeState {
    fn from(m: OutputModeInfo) -> Self {
        Self {
            width: m.width,
            height: m.height,
            refresh_mhz: m.refresh_mhz,
            preferred: m.preferred,
        }
    }
}

#[cfg(feature = "drm-backend")]
impl From<OutputInfo> for OutputState {
    fn from(o: OutputInfo) -> Self {
        Self {
            name: o.name,
            identity: o.identity,
            make: o.make,
            model: o.model,
            serial: o.serial,
            x: o.x,
            y: o.y,
            width: o.width,
            height: o.height,
            scale: o.scale,
            transform: o.transform.as_str(),
            dpms: o.dpms,
            virtual_output: o.virtual_output,
            current_mode: o.current_mode.into(),
            modes: o.modes.into_iter().map(Into::into).collect(),
        }
    }
}

#[cfg(feature = "drm-backend")]
impl From<CaptureSessionInfo> for CaptureState {
    fn from(c: CaptureSessionInfo) -> Self {
        Self {
            id: c.id,
            output: c.output,
            socket: c.socket,
            width: c.width,
            height: c.height,
            fps: c.fps,
            pixel_format: c.pixel_format,
        }
    }
}

pub(super) fn backend_name() -> &'static str {
    #[cfg(feature = "drm-backend")]
    if current_drm_bridge().is_some() {
        return "drm";
    }
    "nested"
}

pub(super) fn outputs_snapshot() -> Vec<OutputState> {
    #[cfg(feature = "drm-backend")]
    if let Some(bridge) = current_drm_bridge() {
        return bridge.outputs().into_iter().map(Into::into).collect();
    }
    Vec::new()
}

pub(super) fn captures_snapshot() -> Vec<CaptureState> {
    #[cfg(feature = "drm-backend")]
    if let Some(bridge) = current_drm_bridge() {
        return bridge.captures().into_iter().map(Into::into).collect();
    }
    Vec::new()
}

/// Attaches the Wayland [`Compositor`] entity to the active UI-thread [`DrmBridge`], wiring
/// per-output Wayland specs and hotplug sync.
#[cfg(feature = "drm-backend")]
pub(super) fn attach_bridge(
    compositor: &Entity<Compositor>,
    cx: &mut App,
    on_change: impl Fn(&Compositor) + 'static,
) {
    let Some(bridge) = current_drm_bridge() else {
        return;
    };
    let initial_specs: Vec<_> = bridge
        .outputs()
        .iter()
        .filter(|o| o.dpms)
        .map(OutputInfo::to_screen_spec)
        .collect();
    if !initial_specs.is_empty() {
        compositor.update(cx, |c, _| c.place_screen_specs(&initial_specs));
    }

    let comp_for_state = compositor.downgrade();
    let app_async = cx.to_async();
    bridge.on_state_change(Box::new(move |outputs, _captures, _locked| {
        let specs: Vec<_> = outputs
            .iter()
            .filter(|o| o.dpms)
            .map(OutputInfo::to_screen_spec)
            .collect();
        let comp = comp_for_state.clone();
        let _ = app_async.update(|cx| {
            let _ = comp.update(cx, |c, cx| {
                if !specs.is_empty() {
                    c.place_screen_specs(&specs);
                }
                c.mark_meta_changed();
                cx.notify();
            });
        });
    }));

    let comp_for_input = compositor.downgrade();
    let app_for_input = cx.to_async();
    bridge.on_locked_input(Box::new(move |input| {
        let comp = comp_for_input.clone();
        let _ = app_for_input.update(|cx| {
            let _ = comp.update(cx, |c, cx| {
                c.input(input);
                cx.notify();
            });
        });
    }));

    let comp_for_activity = compositor.downgrade();
    let app_for_activity = cx.to_async();
    bridge.on_user_activity(Box::new(move || {
        let comp = comp_for_activity.clone();
        let _ = app_for_activity.update(|cx| {
            let _ = comp.update(cx, |c, _| {
                c.notify_idle_activity();
            });
        });
    }));

    let comp_for_clipboard = compositor.downgrade();
    let app_for_clipboard = cx.to_async();
    bridge.on_clipboard_write(Box::new(move |item| {
        let comp = comp_for_clipboard.clone();
        let _ = app_for_clipboard.update(|cx| {
            let _ = comp.update(cx, |c, cx| {
                c.set_shell_clipboard(&item);
                cx.notify();
            });
        });
    }));

    let comp_for_vblank = compositor.downgrade();
    let app_for_vblank = cx.to_async();
    bridge.on_vblank(Box::new(move |pressure| {
        let comp = comp_for_vblank.clone();
        let _ = app_for_vblank.update(|cx| {
            let _ = comp.update(cx, |c, _| {
                c.set_frame_pressure(pressure);
                c.poll_released_buffers();
            });
        });
    }));

    sync_frame_cache(compositor.read(cx));
    on_change(compositor.read(cx));
}

#[cfg(not(feature = "drm-backend"))]
pub(super) fn attach_bridge(
    _compositor: &kgx::Entity<kgx_compositor::Compositor>,
    _cx: &mut kgx::App,
    _on_change: impl Fn(&kgx_compositor::Compositor) + 'static,
) {
}

/// Refreshes cached direct-scanout candidates and lock-surface snapshots on [`DrmBridge`].
pub(super) fn sync_frame_cache(compositor: &kgx_compositor::Compositor) {
    #[cfg(feature = "drm-backend")]
    if let Some(bridge) = current_drm_bridge() {
        let locked = compositor.is_locked();
        let scanouts = if locked {
            Vec::new()
        } else {
            bridge
                .outputs()
                .into_iter()
                .filter(|o| o.dpms && !o.virtual_output)
                .filter_map(|o| {
                    let rect = kgx_compositor::drm::logical_rect_of(o.x, o.y, o.width, o.height);
                    let candidate = compositor.direct_scanout_candidate(rect)?;
                    Some((rect, candidate))
                })
                .collect()
        };
        let lock_surfaces = if locked {
            compositor.lock_surfaces_snapshot()
        } else {
            Vec::new()
        };
        bridge.update_frame_cache(locked, scanouts, lock_surfaces);
    }
    #[cfg(not(feature = "drm-backend"))]
    let _ = compositor;
}

/// Sends lock-surface frame callbacks after a compositor notification while locked.
pub(super) fn finish_lock_frame(compositor: &mut kgx_compositor::Compositor) {
    #[cfg(feature = "drm-backend")]
    if compositor.is_locked() {
        compositor.finish_lock_frame();
    }
    #[cfg(not(feature = "drm-backend"))]
    let _ = compositor;
}

pub(super) fn notify_lock_state(locked: bool) {
    #[cfg(feature = "drm-backend")]
    if let Some(bridge) = current_drm_bridge() {
        bridge.send(DrmCommand::SetLocked(locked));
    }
    #[cfg(not(feature = "drm-backend"))]
    let _ = locked;
}

/// Handles DRM-specific commands (`ConfigureOutput`, virtual outputs, input tuning, captures).
/// Returns `true` if handled.
pub(super) fn handle_drm_command(
    command: &Command,
    compositor: &Entity<Compositor>,
    cx: &mut App,
) -> bool {
    #[cfg(feature = "drm-backend")]
    {
        if let Command::ConfigureInput {
            key_style: Some(style),
            ..
        } = command
        {
            let is_command = style == "command";
            kgx_compositor::set_command_key_style(is_command);
            crate::custom_elements::input::set_command_key_style(is_command);
        }
        let Some(bridge) = current_drm_bridge() else {
            return matches!(
                command,
                Command::ConfigureOutput { .. }
                    | Command::CreateVirtualOutput { .. }
                    | Command::RemoveVirtualOutput { .. }
                    | Command::ConfigureInput { .. }
                    | Command::StartCapture { .. }
                    | Command::StopCapture { .. }
            );
        };
        match command {
            Command::ConfigureOutput {
                name,
                x,
                y,
                width,
                height,
                refresh_mhz,
                scale,
                transform,
                dpms,
            } => {
                bridge.send(DrmCommand::ConfigureOutput(OutputConfigRequest {
                    name: name.clone(),
                    x: *x,
                    y: *y,
                    width: *width,
                    height: *height,
                    refresh_mhz: *refresh_mhz,
                    scale: *scale,
                    transform: transform.as_deref().and_then(OutputTransform::parse),
                    dpms: *dpms,
                }));
                true
            }
            Command::CreateVirtualOutput {
                id,
                width,
                height,
                refresh_mhz,
            } => {
                bridge.send(DrmCommand::CreateVirtualOutput {
                    id: id.clone().unwrap_or_default(),
                    width: *width,
                    height: *height,
                    refresh_mhz: refresh_mhz.unwrap_or(60_000),
                });
                true
            }
            Command::RemoveVirtualOutput { name } => {
                bridge.send(DrmCommand::RemoveVirtualOutput { name: name.clone() });
                true
            }
            Command::ConfigureInput {
                natural_scroll,
                tap_to_click,
                tap_and_drag,
                tap_drag_lock,
                clickfinger,
                disable_while_typing,
                edge_scroll,
                scroll_factor,
                accel_speed,
                accel_flat,
                left_handed,
                mouse_natural_scroll,
                mouse_scroll_factor,
                mouse_accel_speed,
                mouse_accel_flat,
                mouse_left_handed,
                mouse_middle_emulation,
                double_click_ms,
                keyboard_layout,
                keyboard_variant,
                keyboard_model,
                keyboard_options,
                keyboard_group,
                key_style: _,
            } => {
                let mut tp: TouchpadConfig = bridge.touchpad_config();
                let mut pointer_changed = false;
                macro_rules! set_tp {
                    ($opt:expr, $field:ident) => {
                        if let Some(v) = $opt {
                            tp.$field = *v;
                            pointer_changed = true;
                        }
                    };
                }
                set_tp!(natural_scroll, natural_scroll);
                set_tp!(tap_to_click, tap_to_click);
                set_tp!(tap_and_drag, tap_and_drag);
                set_tp!(tap_drag_lock, tap_drag_lock);
                set_tp!(clickfinger, clickfinger);
                set_tp!(disable_while_typing, disable_while_typing);
                set_tp!(edge_scroll, edge_scroll);
                set_tp!(scroll_factor, scroll_factor);
                set_tp!(accel_speed, accel_speed);
                set_tp!(accel_flat, accel_flat);
                set_tp!(left_handed, left_handed);
                set_tp!(mouse_natural_scroll, mouse_natural_scroll);
                set_tp!(mouse_scroll_factor, mouse_scroll_factor);
                set_tp!(mouse_accel_speed, mouse_accel_speed);
                set_tp!(mouse_accel_flat, mouse_accel_flat);
                set_tp!(mouse_left_handed, mouse_left_handed);
                set_tp!(mouse_middle_emulation, mouse_middle_emulation);
                set_tp!(double_click_ms, double_click_ms);
                if pointer_changed {
                    bridge.send(DrmCommand::ConfigureTouchpad(tp));
                }

                if keyboard_layout.is_some()
                    || keyboard_variant.is_some()
                    || keyboard_model.is_some()
                    || keyboard_options.is_some()
                    || keyboard_group.is_some()
                {
                    let mut kb: KeyboardConfig = bridge.keyboard_config();
                    if let Some(v) = keyboard_layout {
                        kb.layout = v.clone();
                    }
                    if let Some(v) = keyboard_variant {
                        kb.variant = v.clone();
                    }
                    if let Some(v) = keyboard_model {
                        kb.model = v.clone();
                    }
                    if let Some(v) = keyboard_options {
                        kb.options = (!v.is_empty()).then(|| v.clone());
                    }
                    if let Some(v) = keyboard_group {
                        kb.group = *v;
                    }
                    bridge.send(DrmCommand::ConfigureKeyboard(kb.clone()));
                    // The programs of others read their keys by themselves.
                    compositor.update(cx, |compositor, _| compositor.set_keyboard(&kb));
                }
                true
            }
            Command::StartCapture { id, output, fps, pointer } => {
                bridge.send(DrmCommand::StartCapture {
                    id: id.clone(),
                    output: output.clone(),
                    fps: fps.unwrap_or(30),
                    pointer: *pointer,
                });
                true
            }
            Command::StopCapture { id } => {
                bridge.send(DrmCommand::StopCapture { id: id.clone() });
                true
            }
            _ => false,
        }
    }
    #[cfg(not(feature = "drm-backend"))]
    {
        let _ = (command, compositor, cx);
        false
    }
}
