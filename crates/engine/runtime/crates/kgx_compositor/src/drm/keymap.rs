// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! XKB keymap compilation, `libinput` touchpad device configuration, and keysym mapping.

use kgx::{MouseButton, NavigationDirection, Point, ScrollDelta, TouchPhase, point, px};
use smithay::backend::input::{Axis, AxisSource, PointerAxisEvent};
use smithay::backend::libinput::LibinputInputBackend;
use smithay::input::keyboard::{Keysym, xkb};
use smithay::reexports::input as libinput;

use super::{KeyboardConfig, TouchpadConfig};

const BTN_LEFT: u32 = 0x110;
const BTN_RIGHT: u32 = 0x111;
const BTN_MIDDLE: u32 = 0x112;
const BTN_SIDE: u32 = 0x113;
const BTN_EXTRA: u32 = 0x114;
const SCROLL_WHEEL_PIXELS: f64 = 15.0;
const SCROLL_WHEEL_LINES: f64 = 3.0;

pub(crate) fn compile_keymap(
    ctx: &xkb::Context,
    cfg: &KeyboardConfig,
) -> anyhow::Result<xkb::Keymap> {
    xkb::Keymap::new_from_names(
        ctx,
        &cfg.rules,
        &cfg.model,
        &cfg.layout,
        &cfg.variant,
        cfg.options.clone(),
        xkb::KEYMAP_COMPILE_NO_FLAGS,
    )
    .ok_or_else(|| anyhow::anyhow!("xkbcommon failed to compile keymap for {:?}", cfg.layout))
}

/// Resolved per-device `libinput` configuration derived from [`TouchpadConfig`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct DevicePolicy {
    pub(crate) natural_scroll: bool,
    pub(crate) accel_speed: f64,
    pub(crate) accel_flat: bool,
    pub(crate) left_handed: bool,
    pub(crate) middle_emulation: Option<bool>,
    pub(crate) tap_to_click: Option<bool>,
    pub(crate) tap_and_drag: Option<bool>,
    pub(crate) tap_drag_lock: Option<bool>,
    pub(crate) clickfinger: Option<bool>,
    pub(crate) edge_scroll: Option<bool>,
    pub(crate) disable_while_typing: Option<bool>,
}

/// Returns `true` when `device` behaves as a touchpad rather than a mouse, trackball, or wheel.
pub(crate) fn is_touchpad(device: &libinput::Device) -> bool {
    device.config_tap_finger_count() > 0
        || device.config_dwt_is_available()
        || device.config_click_methods().iter().any(|method| {
            matches!(
                method,
                libinput::ClickMethod::Clickfinger | libinput::ClickMethod::ButtonAreas
            )
        })
}

/// Computes the exact settings applied to a touchpad vs any non-touchpad pointer device.
pub(crate) fn policy_for_device(cfg: TouchpadConfig, touchpad: bool) -> DevicePolicy {
    if touchpad {
        DevicePolicy {
            natural_scroll: cfg.natural_scroll,
            accel_speed: cfg.accel_speed.clamp(-1.0, 1.0),
            accel_flat: cfg.accel_flat,
            left_handed: cfg.left_handed,
            middle_emulation: None,
            tap_to_click: Some(cfg.tap_to_click),
            tap_and_drag: Some(cfg.tap_and_drag),
            tap_drag_lock: Some(cfg.tap_drag_lock),
            clickfinger: Some(cfg.clickfinger),
            edge_scroll: Some(cfg.edge_scroll),
            disable_while_typing: Some(cfg.disable_while_typing),
        }
    } else {
        DevicePolicy {
            natural_scroll: cfg.mouse_natural_scroll,
            accel_speed: cfg.mouse_accel_speed.clamp(-1.0, 1.0),
            accel_flat: cfg.mouse_accel_flat,
            left_handed: cfg.mouse_left_handed,
            middle_emulation: Some(cfg.mouse_middle_emulation),
            tap_to_click: None,
            tap_and_drag: None,
            tap_drag_lock: None,
            clickfinger: None,
            edge_scroll: None,
            disable_while_typing: None,
        }
    }
}

pub(crate) fn configure_device(device: &mut libinput::Device, cfg: TouchpadConfig) {
    let policy = policy_for_device(cfg, is_touchpad(device));

    if device.config_scroll_has_natural_scroll() {
        let _ = device.config_scroll_set_natural_scroll_enabled(policy.natural_scroll);
    }
    if device.config_tap_finger_count() > 0 {
        if let Some(enabled) = policy.tap_to_click {
            let _ = device.config_tap_set_enabled(enabled);
        }
        if let Some(drag) = policy.tap_and_drag {
            let _ = device.config_tap_set_drag_enabled(drag);
        }
        if let Some(lock) = policy.tap_drag_lock {
            let _ = device.config_tap_set_drag_lock_enabled(lock);
        }
    }
    if let Some(clickfinger) = policy.clickfinger {
        let methods = device.config_click_methods();
        let wanted = if clickfinger {
            libinput::ClickMethod::Clickfinger
        } else {
            libinput::ClickMethod::ButtonAreas
        };
        if methods.contains(&wanted) {
            let _ = device.config_click_set_method(wanted);
        }
    }
    if let Some(edge_scroll) = policy.edge_scroll {
        let methods = device.config_scroll_methods();
        let wanted = if edge_scroll {
            libinput::ScrollMethod::Edge
        } else {
            libinput::ScrollMethod::TwoFinger
        };
        if methods.contains(&wanted) {
            let _ = device.config_scroll_set_method(wanted);
        }
    }
    if let Some(dwt) = policy.disable_while_typing
        && device.config_dwt_is_available()
    {
        let _ = device.config_dwt_set_enabled(dwt);
    }
    if device.config_accel_is_available() {
        let profiles = device.config_accel_profiles();
        let profile = if policy.accel_flat {
            libinput::AccelProfile::Flat
        } else {
            libinput::AccelProfile::Adaptive
        };
        if profiles.contains(&profile) {
            let _ = device.config_accel_set_profile(profile);
        }
        let _ = device.config_accel_set_speed(policy.accel_speed);
    }
    if device.config_left_handed_is_available() {
        let _ = device.config_left_handed_set(policy.left_handed);
    }
    if let Some(middle) = policy.middle_emulation
        && device.config_middle_emulation_is_available()
    {
        let _ = device.config_middle_emulation_set_enabled(middle);
    }
}

pub(crate) fn scroll_factor_for_source(cfg: TouchpadConfig, source: AxisSource) -> f64 {
    let raw = match source {
        AxisSource::Finger => cfg.scroll_factor,
        _ => cfg.mouse_scroll_factor,
    };
    raw.clamp(0.1, 5.0)
}

pub(crate) fn scale_axis_v120(raw: f64, factor: f64) -> i32 {
    if raw == 0.0 || !raw.is_finite() {
        return 0;
    }
    let scaled = (raw * factor).round() as i32;
    if scaled == 0 {
        raw.signum() as i32
    } else {
        scaled
    }
}

pub(crate) fn map_axis_event<E: PointerAxisEvent<LibinputInputBackend>>(
    event: &E,
    cfg: TouchpadConfig,
    scrolling_fingers: &mut bool,
) -> Option<(ScrollDelta, TouchPhase, Option<crate::input::Input>)> {
    let source = event.source();
    let factor = scroll_factor_for_source(cfg, source);
    match source {
        AxisSource::Finger | AxisSource::Continuous => {
            let ax = event.amount(Axis::Horizontal).unwrap_or(0.0);
            let ay = event.amount(Axis::Vertical).unwrap_or(0.0);
            if ax == 0.0 && ay == 0.0 {
                if !*scrolling_fingers {
                    return None;
                }
                *scrolling_fingers = false;
                Some((
                    ScrollDelta::Pixels(Point::default()),
                    TouchPhase::Ended,
                    Some(crate::input::Input::ScrollEnded),
                ))
            } else {
                let phase = if std::mem::replace(scrolling_fingers, true) {
                    TouchPhase::Moved
                } else {
                    TouchPhase::Started
                };
                let raw = crate::input::Input::Scrolled {
                    by: (ax * factor, ay * factor),
                    wheel: None,
                };
                Some((
                    ScrollDelta::Pixels(point(px((-ax * factor) as f32), px((-ay * factor) as f32))),
                    phase,
                    Some(raw),
                ))
            }
        }
        _ => {
            let v120_x = event.amount_v120(Axis::Horizontal);
            let v120_y = event.amount_v120(Axis::Vertical);
            let nx = v120_x
                .map(|v| v / 120.0)
                .or_else(|| event.amount(Axis::Horizontal).map(|v| v / SCROLL_WHEEL_PIXELS))
                .unwrap_or(0.0);
            let ny = v120_y
                .map(|v| v / 120.0)
                .or_else(|| event.amount(Axis::Vertical).map(|v| v / SCROLL_WHEEL_PIXELS))
                .unwrap_or(0.0);
            let raw = crate::input::Input::Scrolled {
                by: (nx * SCROLL_WHEEL_PIXELS * factor, ny * SCROLL_WHEEL_PIXELS * factor),
                wheel: Some((
                    scale_axis_v120(v120_x.unwrap_or(nx * 120.0), factor),
                    scale_axis_v120(v120_y.unwrap_or(ny * 120.0), factor),
                )),
            };
            Some((
                ScrollDelta::Lines(point(
                    (-nx * SCROLL_WHEEL_LINES * factor) as f32,
                    (-ny * SCROLL_WHEEL_LINES * factor) as f32,
                )),
                TouchPhase::Moved,
                Some(raw),
            ))
        }
    }
}

pub(crate) fn map_button(code: u32) -> Option<MouseButton> {
    match code {
        BTN_LEFT => Some(MouseButton::Left),
        BTN_RIGHT => Some(MouseButton::Right),
        BTN_MIDDLE => Some(MouseButton::Middle),
        BTN_SIDE => Some(MouseButton::Navigate(NavigationDirection::Back)),
        BTN_EXTRA => Some(MouseButton::Navigate(NavigationDirection::Forward)),
        _ => None,
    }
}

pub(crate) fn keysym_to_kgx_name(sym: Keysym) -> Option<String> {
    let named = match sym {
        Keysym::Return | Keysym::KP_Enter => "enter",
        Keysym::Tab | Keysym::ISO_Left_Tab => "tab",
        Keysym::space => "space",
        Keysym::BackSpace => "backspace",
        Keysym::Delete | Keysym::KP_Delete => "delete",
        Keysym::Escape => "escape",
        Keysym::Insert => "insert",
        Keysym::Left | Keysym::KP_Left => "left",
        Keysym::Right | Keysym::KP_Right => "right",
        Keysym::Up | Keysym::KP_Up => "up",
        Keysym::Down | Keysym::KP_Down => "down",
        Keysym::Home | Keysym::KP_Home => "home",
        Keysym::End | Keysym::KP_End => "end",
        Keysym::Prior | Keysym::KP_Prior => "pageup",
        Keysym::Next | Keysym::KP_Next => "pagedown",
        Keysym::XF86_LaunchA => "xf86launcha",
        Keysym::XF86_LaunchB => "xf86launchb",
        Keysym::XF86_Search => "xf86search",
        Keysym::XF86_ScreenSaver => "xf86screensaver",
        Keysym::XF86_AudioPlay => "xf86audioplay",
        Keysym::XF86_AudioPause => "xf86audiopause",
        Keysym::XF86_AudioNext => "xf86audionext",
        Keysym::XF86_AudioPrev => "xf86audioprev",
        Keysym::XF86_AudioRaiseVolume => "xf86audioraisevolume",
        Keysym::XF86_AudioLowerVolume => "xf86audiolowervolume",
        Keysym::XF86_AudioMute => "xf86audiomute",
        Keysym::XF86_MonBrightnessUp => "xf86monbrightnessup",
        Keysym::XF86_MonBrightnessDown => "xf86monbrightnessdown",
        Keysym::XF86_KbdBrightnessUp => "xf86kbdbrightnessup",
        Keysym::XF86_KbdBrightnessDown => "xf86kbdbrightnessdown",
        Keysym::Shift_L
        | Keysym::Shift_R
        | Keysym::Control_L
        | Keysym::Control_R
        | Keysym::Alt_L
        | Keysym::Alt_R
        | Keysym::Super_L
        | Keysym::Super_R
        | Keysym::Meta_L
        | Keysym::Meta_R
        | Keysym::Caps_Lock => return None,
        _ => {
            if let Some(ch) = xkb::keysym_to_utf32(sym)
                .checked_sub(0)
                .and_then(char::from_u32)
                .filter(|c| !c.is_control() && *c != '\0')
            {
                return Some(ch.to_lowercase().to_string());
            }
            let name = xkb::keysym_get_name(sym);
            if name.is_empty() || name == "NoSymbol" {
                return None;
            }
            return Some(name.to_ascii_lowercase());
        }
    };
    Some(named.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_scroll_direction_splits_touchpad_from_mouse() {
        let cfg = TouchpadConfig::default();
        assert!(cfg.natural_scroll, "touchpad defaults to natural scroll");
        assert!(
            !cfg.mouse_natural_scroll,
            "mice and non-touchpad pointers default to standard non-inverted scroll"
        );

        let touchpad = policy_for_device(cfg, true);
        assert!(touchpad.natural_scroll);
        assert_eq!(touchpad.tap_to_click, Some(true));
        assert_eq!(touchpad.tap_and_drag, Some(true));
        assert_eq!(touchpad.clickfinger, Some(true));
        assert_eq!(touchpad.edge_scroll, Some(false));
        assert_eq!(touchpad.disable_while_typing, Some(true));
        assert_eq!(touchpad.middle_emulation, None);

        let mouse = policy_for_device(cfg, false);
        assert!(!mouse.natural_scroll);
        assert_eq!(mouse.middle_emulation, Some(false));
        assert_eq!(mouse.tap_to_click, None);
        assert_eq!(mouse.clickfinger, None);
        assert_eq!(mouse.disable_while_typing, None);
    }

    #[test]
    fn device_policies_remain_independent_between_mouse_and_touchpad() {
        let cfg = TouchpadConfig {
            natural_scroll: false,
            accel_speed: 0.4,
            accel_flat: false,
            left_handed: true,
            mouse_natural_scroll: true,
            mouse_accel_speed: -0.3,
            mouse_accel_flat: true,
            mouse_left_handed: false,
            mouse_middle_emulation: true,
            ..TouchpadConfig::default()
        };

        let touchpad = policy_for_device(cfg, true);
        assert!(!touchpad.natural_scroll);
        assert_eq!(touchpad.accel_speed, 0.4);
        assert!(!touchpad.accel_flat);
        assert!(touchpad.left_handed);

        let mouse = policy_for_device(cfg, false);
        assert!(mouse.natural_scroll);
        assert_eq!(mouse.accel_speed, -0.3);
        assert!(mouse.accel_flat);
        assert!(!mouse.left_handed);
        assert_eq!(mouse.middle_emulation, Some(true));
    }

    #[test]
    fn scroll_factor_and_v120_scaling_separate_finger_from_wheel() {
        let cfg = TouchpadConfig {
            scroll_factor: 0.75,
            mouse_scroll_factor: 2.0,
            ..TouchpadConfig::default()
        };
        assert_eq!(scroll_factor_for_source(cfg, AxisSource::Finger), 0.75);
        assert_eq!(scroll_factor_for_source(cfg, AxisSource::Wheel), 2.0);
        assert_eq!(scroll_factor_for_source(cfg, AxisSource::WheelTilt), 2.0);
        assert_eq!(scroll_factor_for_source(cfg, AxisSource::Continuous), 2.0);

        assert_eq!(scale_axis_v120(120.0, 1.0), 120);
        assert_eq!(scale_axis_v120(-120.0, 1.5), -180);
        assert_eq!(scale_axis_v120(0.0, 2.0), 0);
        assert_eq!(scale_axis_v120(1.0, 0.1), 1);
        assert_eq!(scale_axis_v120(-1.0, 0.1), -1);
    }
}
