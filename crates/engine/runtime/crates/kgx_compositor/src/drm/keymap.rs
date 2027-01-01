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

pub(crate) fn configure_device(device: &mut libinput::Device, cfg: TouchpadConfig) {
    if device.config_scroll_has_natural_scroll() {
        let _ = device.config_scroll_set_natural_scroll_enabled(cfg.natural_scroll);
    }
    if device.config_tap_finger_count() > 0 {
        let _ = device.config_tap_set_enabled(cfg.tap_to_click);
        let _ = device.config_tap_set_drag_enabled(true);
    }
    if device
        .config_click_methods()
        .contains(&libinput::ClickMethod::Clickfinger)
    {
        let method = if cfg.clickfinger {
            libinput::ClickMethod::Clickfinger
        } else {
            libinput::ClickMethod::ButtonAreas
        };
        let _ = device.config_click_set_method(method);
    }
    if device.config_dwt_is_available() {
        let _ = device.config_dwt_set_enabled(cfg.disable_while_typing);
    }
    if device.config_accel_is_available() {
        let _ = device.config_accel_set_profile(libinput::AccelProfile::Adaptive);
        let _ = device.config_accel_set_speed(cfg.accel_speed.clamp(-1.0, 1.0));
    }
}

pub(crate) fn map_axis_event<E: PointerAxisEvent<LibinputInputBackend>>(
    event: &E,
    factor: f64,
    scrolling_fingers: &mut bool,
) -> Option<(ScrollDelta, TouchPhase, Option<crate::input::Input>)> {
    match event.source() {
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
                    v120_x.unwrap_or(nx * 120.0).round() as i32,
                    v120_y.unwrap_or(ny * 120.0).round() as i32,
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
