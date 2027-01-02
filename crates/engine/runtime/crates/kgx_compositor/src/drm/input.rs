// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `libinput` raw input handling, `xkbcommon` keyboard mapping, macOS-grade touchpad defaults,
//! live touchpad/keyboard reconfiguration, and 3/4-finger desktop gesture forwarding.

use std::collections::HashSet;
use std::time::{Duration, Instant};

use kgx::{
    Capslock, DesktopGesture, KeyDownEvent, KeyUpEvent, Keystroke, Modifiers,
    ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, PinchEvent,
    Pixels, PlatformInput, Point, ScrollWheelEvent, TouchPhase, point, px, send_desktop_gesture,
};
use smithay::backend::input::{
    AbsolutePositionEvent as _, ButtonState, GestureBeginEvent as _, GestureEndEvent as _,
    GesturePinchUpdateEvent as _, GestureSwipeUpdateEvent as _, InputEvent, KeyState,
    KeyboardKeyEvent as _, PointerAxisEvent, PointerButtonEvent as _, PointerMotionEvent as _,
    Switch, SwitchState, SwitchToggleEvent,
};
use smithay::backend::libinput::LibinputInputBackend;
use smithay::input::keyboard::{Keysym, xkb};
use smithay::reexports::input as libinput;

use super::keymap::{compile_keymap, configure_device, keysym_to_kgx_name, map_axis_event, map_button};
use super::repeat::{RepeatAction, should_repeat_keysym};
use super::seat::{HardwareKeyAction, KillChord, hardware_key_action};
use super::{KeyboardConfig, TouchpadConfig};

const DOUBLE_CLICK_DISTANCE: f32 = 8.0;
/// Linux evdev `KEY_FN` (MacBook Fn / Globe key); XKB keycodes offset evdev by +8.
const EVDEV_KEY_FN: u32 = 464;
const XKB_KEY_FN: u32 = EVDEV_KEY_FN + 8;

/// Output of processing a single `libinput` event.
pub(crate) enum InputOutcome {
    None,
    Hardware(HardwareKeyAction),
    LidToggled(bool),
    PointerMoved {
        pos: (f64, f64),
        input: PlatformInput,
    },
    Platform {
        events: Vec<PlatformInput>,
        raw: Option<crate::input::Input>,
    },
    DesktopGesture,
}

struct ClickTracker {
    button: MouseButton,
    position: Point<Pixels>,
    time: Instant,
    count: usize,
}

pub(crate) struct LibinputProcessor {
    xkb_context: xkb::Context,
    xkb_keymap: xkb::Keymap,
    xkb_state: xkb::State,
    kill_chord: KillChord,
    touchpad: TouchpadConfig,
    keyboard: KeyboardConfig,
    devices: Vec<libinput::Device>,
    pub(crate) pointer_pos: (f64, f64),
    pub(crate) modifiers: Modifiers,
    pub(crate) capslock: Capslock,
    pressed_keys: HashSet<u32>,
    pressed_button: Option<MouseButton>,
    last_click: Option<ClickTracker>,
    active_swipe_fingers: u32,
    active_pinch_fingers: u32,
    last_pinch_scale: f64,
    scrolling_fingers: bool,
    /// True while `KEY_FN` is held down without any other key or click pressed concurrently.
    fn_down_clean: bool,
    repeat_action: RepeatAction,
}

impl LibinputProcessor {
    pub(crate) fn new(touchpad: TouchpadConfig, keyboard: KeyboardConfig) -> anyhow::Result<Self> {
        let xkb_context = xkb::Context::new(xkb::CONTEXT_NO_FLAGS);
        let xkb_keymap = compile_keymap(&xkb_context, &keyboard)?;
        let xkb_state = xkb::State::new(&xkb_keymap);
        Ok(Self {
            xkb_context,
            xkb_keymap,
            xkb_state,
            kill_chord: KillChord::from_env(),
            touchpad,
            keyboard,
            devices: Vec::new(),
            pointer_pos: (100.0, 100.0),
            modifiers: Modifiers::default(),
            capslock: Capslock::default(),
            pressed_keys: HashSet::new(),
            pressed_button: None,
            last_click: None,
            active_swipe_fingers: 0,
            active_pinch_fingers: 0,
            last_pinch_scale: 1.0,
            scrolling_fingers: false,
            fn_down_clean: false,
            repeat_action: RepeatAction::Keep,
        })
    }

    pub(crate) fn take_repeat_action(&mut self) -> RepeatAction {
        std::mem::replace(&mut self.repeat_action, RepeatAction::Keep)
    }

    pub(crate) fn layout_name(&self) -> String {
        let layout = self.xkb_state.serialize_layout(xkb::STATE_LAYOUT_EFFECTIVE);
        self.xkb_keymap.layout_get_name(layout).to_owned()
    }

    pub(crate) fn apply_touchpad_config(&mut self, config: TouchpadConfig) {
        self.touchpad = config;
        for device in &mut self.devices {
            configure_device(device, config);
        }
    }

    pub(crate) fn apply_keyboard_config(&mut self, config: KeyboardConfig) -> Option<PlatformInput> {
        let before_mods = self.modifiers;
        let before_caps = self.capslock;
        match compile_keymap(&self.xkb_context, &config) {
            Ok(keymap) => {
                // Rebuild xkb_state cleanly so `update_mask` never desynchronizes `update_key`'s
                // internal modifier refcounts (which otherwise leaves Ctrl/Super permanently stuck
                // after switching layouts while holding a modifier key).
                let locked = self.xkb_state.serialize_mods(xkb::STATE_MODS_LOCKED);
                let group = config.group.min(keymap.num_layouts().saturating_sub(1));
                let same = KeyboardConfig { group: self.keyboard.group, ..config.clone() };
                if same != self.keyboard {
                    self.xkb_keymap = keymap;
                    self.pressed_keys.clear();
                }
                self.rebuild_xkb_state(locked, group, same == self.keyboard);
                self.keyboard = config;
                self.sync_modifiers();
            }
            Err(err) => log::error!("applying XKB keyboard configuration failed: {err:#}"),
        }
        (self.modifiers != before_mods || self.capslock != before_caps).then_some(
            PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                modifiers: self.modifiers,
                capslock: self.capslock,
            }),
        )
    }

    fn rebuild_xkb_state(&mut self, locked: u32, group: u32, replay_pressed: bool) {
        self.xkb_state = xkb::State::new(&self.xkb_keymap);
        self.xkb_state.update_mask(0, 0, locked, 0, 0, group);
        if replay_pressed {
            let held: Vec<u32> = self.pressed_keys.iter().copied().collect();
            for raw in held {
                let code = xkb::Keycode::new(raw);
                let sym = self.xkb_state.key_get_one_sym(code);
                if !matches!(
                    sym,
                    Keysym::Caps_Lock | Keysym::Num_Lock | Keysym::Scroll_Lock
                ) {
                    self.xkb_state.update_key(code, xkb::KeyDirection::Down);
                }
            }
        }
    }

    fn rebuild_xkb_state_without_depressed(&mut self) {
        let locked = self.xkb_state.serialize_mods(xkb::STATE_MODS_LOCKED);
        let group = self.xkb_state.serialize_layout(xkb::STATE_LAYOUT_EFFECTIVE);
        self.rebuild_xkb_state(locked, group, false);
    }

    /// Clears depressed keys and modifiers across VT switches, suspend, or keyboard removal.
    pub(crate) fn reset_modifiers(&mut self) -> Option<PlatformInput> {
        let before_mods = self.modifiers;
        let before_caps = self.capslock;
        self.pressed_keys.clear();
        self.fn_down_clean = false;
        self.rebuild_xkb_state_without_depressed();
        self.sync_modifiers();
        (self.modifiers != before_mods || self.capslock != before_caps).then_some(
            PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                modifiers: self.modifiers,
                capslock: self.capslock,
            }),
        )
    }

    pub(crate) fn process(
        &mut self,
        event: InputEvent<LibinputInputBackend>,
        desktop_size: (i32, i32),
    ) -> InputOutcome {
        match event {
            InputEvent::DeviceAdded { mut device } => {
                configure_device(&mut device, self.touchpad);
                self.devices.push(device);
                InputOutcome::None
            }
            InputEvent::DeviceRemoved { device } => {
                self.devices.retain(|d| d != &device);
                if let Some(ev) = self.reset_modifiers() {
                    InputOutcome::Platform {
                        events: vec![ev],
                        raw: None,
                    }
                } else {
                    InputOutcome::None
                }
            }
            InputEvent::SwitchToggle { event } => {
                if SwitchToggleEvent::switch(&event) == Some(Switch::Lid) {
                    InputOutcome::LidToggled(SwitchToggleEvent::state(&event) == SwitchState::On)
                } else {
                    InputOutcome::None
                }
            }
            InputEvent::Keyboard { event } => {
                let code = event.key_code();
                let pressed = event.state() == KeyState::Pressed;
                self.handle_key(code.raw(), pressed)
            }
            InputEvent::PointerMotion { event } => {
                let (dx, dy) = (event.delta_x(), event.delta_y());
                self.move_pointer(
                    self.pointer_pos.0 + dx,
                    self.pointer_pos.1 + dy,
                    desktop_size,
                )
            }
            InputEvent::PointerMotionAbsolute { event } => {
                let (w, h) = (desktop_size.0.max(1) as f64, desktop_size.1.max(1) as f64);
                let x = event.x_transformed(w as i32);
                let y = event.y_transformed(h as i32);
                self.move_pointer(x, y, desktop_size)
            }
            InputEvent::PointerButton { event } => {
                let raw_button = event.button_code();
                let pressed = event.state() == ButtonState::Pressed;
                let Some(button) = map_button(raw_button) else {
                    return InputOutcome::Platform {
                        events: Vec::new(),
                        raw: Some(crate::input::Input::PointerButton {
                            button: raw_button,
                            pressed,
                        }),
                    };
                };
                self.handle_button(raw_button, button, pressed)
            }
            InputEvent::PointerAxis { event } => self.handle_axis(&event),
            InputEvent::GestureSwipeBegin { event } => {
                self.active_swipe_fingers = event.fingers();
                if self.active_swipe_fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::Begin);
                    return InputOutcome::DesktopGesture;
                }
                InputOutcome::None
            }
            InputEvent::GestureSwipeUpdate { event } => {
                if self.active_swipe_fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::Swipe(
                        event.delta_x() as f32,
                        event.delta_y() as f32,
                    ));
                    return InputOutcome::DesktopGesture;
                }
                InputOutcome::None
            }
            InputEvent::GestureSwipeEnd { event } => {
                let fingers = std::mem::take(&mut self.active_swipe_fingers);
                if fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::End(event.cancelled()));
                    return InputOutcome::DesktopGesture;
                }
                InputOutcome::None
            }
            InputEvent::GesturePinchBegin { event } => {
                self.active_pinch_fingers = event.fingers();
                self.last_pinch_scale = 1.0;
                if self.active_pinch_fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::Begin);
                    return InputOutcome::DesktopGesture;
                }
                InputOutcome::Platform {
                    events: vec![PlatformInput::Pinch(PinchEvent {
                        position: self.kgx_pointer(),
                        delta: 0.0,
                        rotation: 0.0,
                        modifiers: self.modifiers,
                        phase: TouchPhase::Started,
                    })],
                    raw: None,
                }
            }
            InputEvent::GesturePinchUpdate { event } => {
                if self.active_pinch_fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::Pinch(event.scale() as f32));
                    return InputOutcome::DesktopGesture;
                }
                let scale = event.scale();
                let delta = (scale - self.last_pinch_scale) as f32;
                self.last_pinch_scale = scale;
                InputOutcome::Platform {
                    events: vec![PlatformInput::Pinch(PinchEvent {
                        position: self.kgx_pointer(),
                        delta,
                        rotation: event.angle_delta() as f32,
                        modifiers: self.modifiers,
                        phase: TouchPhase::Moved,
                    })],
                    raw: None,
                }
            }
            InputEvent::GesturePinchEnd { event } => {
                let fingers = std::mem::take(&mut self.active_pinch_fingers);
                self.last_pinch_scale = 1.0;
                if fingers >= 3 {
                    send_desktop_gesture(DesktopGesture::End(event.cancelled()));
                    return InputOutcome::DesktopGesture;
                }
                InputOutcome::Platform {
                    events: vec![PlatformInput::Pinch(PinchEvent {
                        position: self.kgx_pointer(),
                        delta: 0.0,
                        rotation: 0.0,
                        modifiers: self.modifiers,
                        phase: if event.cancelled() {
                            TouchPhase::Cancelled
                        } else {
                            TouchPhase::Ended
                        },
                    })],
                    raw: None,
                }
            }
            _ => InputOutcome::None,
        }
    }

    fn move_pointer(&mut self, x: f64, y: f64, desktop_size: (i32, i32)) -> InputOutcome {
        let max_x = (desktop_size.0.max(1) - 1) as f64;
        let max_y = (desktop_size.1.max(1) - 1) as f64;
        self.pointer_pos = (x.clamp(0.0, max_x), y.clamp(0.0, max_y));
        let input = PlatformInput::MouseMove(MouseMoveEvent {
            position: self.kgx_pointer(),
            pressed_button: self.pressed_button,
            modifiers: self.modifiers,
        });
        InputOutcome::PointerMoved {
            pos: self.pointer_pos,
            input,
        }
    }

    fn handle_button(&mut self, raw_button: u32, button: MouseButton, pressed: bool) -> InputOutcome {
        self.fn_down_clean = false;
        let pos = self.kgx_pointer();
        let raw = Some(crate::input::Input::PointerButton {
            button: raw_button,
            pressed,
        });
        if pressed {
            self.pressed_button = Some(button);
            let now = Instant::now();
            let double_click_window =
                Duration::from_millis(u64::from(self.touchpad.double_click_ms.clamp(150, 1200)));
            let count = match &self.last_click {
                Some(prev)
                    if prev.button == button
                        && now.duration_since(prev.time) <= double_click_window
                        && (prev.position.x - pos.x).abs() <= px(DOUBLE_CLICK_DISTANCE)
                        && (prev.position.y - pos.y).abs() <= px(DOUBLE_CLICK_DISTANCE) =>
                {
                    prev.count + 1
                }
                _ => 1,
            };
            self.last_click = Some(ClickTracker {
                button,
                position: pos,
                time: now,
                count,
            });
            InputOutcome::Platform {
                events: vec![PlatformInput::MouseDown(MouseDownEvent {
                    button,
                    position: pos,
                    modifiers: self.modifiers,
                    click_count: count,
                    first_mouse: false,
                })],
                raw,
            }
        } else {
            if self.pressed_button == Some(button) {
                self.pressed_button = None;
            }
            let count = self.last_click.as_ref().map_or(1, |c| c.count);
            InputOutcome::Platform {
                events: vec![PlatformInput::MouseUp(MouseUpEvent {
                    button,
                    position: pos,
                    modifiers: self.modifiers,
                    click_count: count,
                })],
                raw,
            }
        }
    }

    fn handle_axis<E: PointerAxisEvent<LibinputInputBackend>>(
        &mut self,
        event: &E,
    ) -> InputOutcome {
        let Some((delta, touch_phase, raw)) =
            map_axis_event(event, self.touchpad, &mut self.scrolling_fingers)
        else {
            return InputOutcome::None;
        };
        InputOutcome::Platform {
            events: vec![PlatformInput::ScrollWheel(ScrollWheelEvent {
                position: self.kgx_pointer(),
                delta,
                modifiers: self.modifiers,
                touch_phase,
                momentum: kgx::ScrollMomentum::None,
            })],
            raw,
        }
    }

    fn handle_key(&mut self, raw_xkb_keycode: u32, pressed: bool) -> InputOutcome {
        let keycode = xkb::Keycode::new(raw_xkb_keycode);
        let sym = self.xkb_state.key_get_one_sym(keycode);
        let is_fn_key = raw_xkb_keycode == XKB_KEY_FN
            || xkb::keysym_get_name(sym).eq_ignore_ascii_case("XF86Fn");

        let before_mods = self.modifiers;
        let before_caps = self.capslock;
        if pressed {
            self.pressed_keys.insert(raw_xkb_keycode);
        } else {
            self.pressed_keys.remove(&raw_xkb_keycode);
        }
        if is_fn_key {
            if pressed {
                self.fn_down_clean =
                    self.pressed_keys.len() == 1 && !self.modifiers.modified();
                return InputOutcome::Platform {
                    events: Vec::new(),
                    raw: Some(crate::input::Input::Key {
                        code: raw_xkb_keycode.saturating_sub(8),
                        pressed: true,
                    }),
                };
            }
            let tapped = std::mem::take(&mut self.fn_down_clean);
            let mut events = Vec::new();
            if tapped {
                let keystroke = Keystroke {
                    modifiers: Modifiers::default(),
                    key: "xf86fn".to_owned(),
                    key_char: None,
                };
                events.push(PlatformInput::KeyDown(KeyDownEvent {
                    keystroke: keystroke.clone(),
                    is_held: false,
                    prefer_character_input: false,
                }));
                events.push(PlatformInput::KeyUp(KeyUpEvent { keystroke }));
            }
            return InputOutcome::Platform {
                events,
                raw: Some(crate::input::Input::Key {
                    code: raw_xkb_keycode.saturating_sub(8),
                    pressed: false,
                }),
            };
        }
        if pressed {
            self.fn_down_clean = false;
        }
        let direction = if pressed {
            xkb::KeyDirection::Down
        } else {
            xkb::KeyDirection::Up
        };
        self.xkb_state.update_key(keycode, direction);
        if !pressed
            && self.pressed_keys.is_empty()
            && self.xkb_state.serialize_mods(xkb::STATE_MODS_DEPRESSED) != 0
        {
            self.rebuild_xkb_state_without_depressed();
        }
        self.sync_modifiers();

        // Intercept VT switches and the emergency exit chord directly in Rust before JS.
        if pressed
            && let Some(action) = hardware_key_action(
                &self.kill_chord,
                self.modifiers.control,
                self.modifiers.alt,
                self.modifiers.shift,
                self.modifiers.platform,
                sym,
            )
        {
            return InputOutcome::Hardware(action);
        }

        let mut events = Vec::new();
        if self.modifiers != before_mods || self.capslock != before_caps {
            self.repeat_action = RepeatAction::Stop;
            events.push(PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                modifiers: self.modifiers,
                capslock: self.capslock,
            }));
        }

        // Resolve layout 0 level 0 for modifier chords so shifted/non-Latin keys match shortcuts.
        let key_sym = if self.modifiers.platform || self.modifiers.control || self.modifiers.alt {
            self.xkb_keymap
                .key_get_syms_by_level(keycode, 0, 0)
                .first()
                .copied()
                .unwrap_or(sym)
        } else {
            sym
        };

        if let Some(key) = keysym_to_kgx_name(key_sym) {
            let key_char = if pressed && !self.modifiers.control && !self.modifiers.alt && !self.modifiers.platform {
                let text = self.xkb_state.key_get_utf8(keycode);
                (!text.is_empty() && !text.chars().all(char::is_control)).then_some(text)
            } else {
                None
            };
            let keystroke = Keystroke {
                modifiers: self.modifiers,
                key,
                key_char,
            };
            if pressed {
                self.repeat_action = if self.xkb_keymap.key_repeats(keycode) && should_repeat_keysym(key_sym) {
                    RepeatAction::Start(raw_xkb_keycode, keystroke.clone())
                } else {
                    RepeatAction::Stop
                };
                events.push(PlatformInput::KeyDown(KeyDownEvent {
                    keystroke,
                    is_held: false,
                    prefer_character_input: false,
                }));
            } else {
                self.repeat_action = RepeatAction::Release(raw_xkb_keycode);
                events.push(PlatformInput::KeyUp(KeyUpEvent { keystroke }));
            }
        } else if !pressed {
            self.repeat_action = RepeatAction::Release(raw_xkb_keycode);
        }
        let raw = Some(crate::input::Input::Key {
            code: raw_xkb_keycode.saturating_sub(8),
            pressed,
        });
        InputOutcome::Platform { events, raw }
    }

    fn sync_modifiers(&mut self) {
        let active = |name: &str| {
            self.xkb_state
                .mod_name_is_active(name, xkb::STATE_MODS_EFFECTIVE)
        };
        self.modifiers = Modifiers {
            control: active(xkb::MOD_NAME_CTRL),
            alt: active(xkb::MOD_NAME_ALT),
            shift: active(xkb::MOD_NAME_SHIFT),
            platform: active(xkb::MOD_NAME_LOGO),
            function: false,
        };
        self.capslock = Capslock {
            on: active(xkb::MOD_NAME_CAPS),
        };
    }

    fn kgx_pointer(&self) -> Point<Pixels> {
        point(px(self.pointer_pos.0 as f32), px(self.pointer_pos.1 as f32))
    }
}
