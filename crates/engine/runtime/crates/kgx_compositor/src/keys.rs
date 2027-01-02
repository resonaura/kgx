// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The keys of KGX as those of Linux. KGX names a key by what is printed on it, a Wayland client
//! wants its number.

use std::sync::atomic::{AtomicU8, Ordering};

use kgx::{Capslock, Modifiers};
use smithay::input::keyboard::{Keysym, Layout, XkbConfig, xkb};

use crate::compositor::Compositor;
use crate::input::Input;
use crate::state::State;

// Of `input-event-codes.h`.
const CTRL_L: u32 = 29;
const SHIFT_L: u32 = 42;
const ALT_L: u32 = 56;
const CAPS_LOCK: u32 = 58;
const SUPER_L: u32 = 125;

/// `0` = fall back to `KGX_KEY_STYLE` env, `1` = `control` (PC), `2` = `command` (Mac).
static COMMAND_KEY_STYLE_OVERRIDE: AtomicU8 = AtomicU8::new(0);

/// Updates live Command-to-Ctrl remapping for third-party Linux clients when the user switches
/// keyboard style in Settings (`command` vs `control`).
pub fn set_command_key_style(command: bool) {
    COMMAND_KEY_STYLE_OVERRIDE.store(if command { 2 } else { 1 }, Ordering::Relaxed);
}

fn command_key_style() -> bool {
    match COMMAND_KEY_STYLE_OVERRIDE.load(Ordering::Relaxed) {
        1 => false,
        2 => true,
        _ => std::env::var("KGX_KEY_STYLE").is_ok_and(|value| value.eq_ignore_ascii_case("command")),
    }
}

fn is_terminal_app(app_id: &str) -> bool {
    let lower = app_id.to_ascii_lowercase();
    [
        "alacritty",
        "kitty",
        "foot",
        "wezterm",
        "ghostty",
        "konsole",
        "gnome-terminal",
        "org.gnome.terminal",
        "org.gnome.console",
        "xterm",
        "urxvt",
        "tilix",
        "terminator",
        "xfce4-terminal",
        "lxterminal",
        "sakura",
        "rio",
    ]
    .iter()
    .any(|name| lower == *name || lower.ends_with(&format!(".{name}")))
}

fn is_remappable_command_key(name: &str) -> bool {
    matches!(
        name,
        "a" | "b"
            | "c"
            | "d"
            | "e"
            | "f"
            | "g"
            | "i"
            | "j"
            | "k"
            | "l"
            | "n"
            | "o"
            | "p"
            | "r"
            | "s"
            | "t"
            | "u"
            | "v"
            | "w"
            | "x"
            | "y"
            | "z"
            | "0"
            | "1"
            | "2"
            | "3"
            | "4"
            | "5"
            | "6"
            | "7"
            | "8"
            | "9"
            | "+"
            | "-"
            | "="
            | "["
            | "]"
            | "/"
            | "enter"
            | "backspace"
            | "tab"
    )
}

pub(crate) fn should_remap_command_to_ctrl(
    app_id: Option<&str>,
    key: &str,
    modifiers: Modifiers,
) -> bool {
    if !modifiers.platform || modifiers.control || modifiers.alt || !is_remappable_command_key(key)
    {
        return false;
    }
    match app_id {
        Some(id) if id.starts_with("com.kazumigx.") || is_terminal_app(id) => false,
        _ => true,
    }
}

impl Compositor {
    /// The layouts of the programs, and which of them is in use.
    #[cfg(feature = "drm-backend")]
    pub fn set_keyboard(&mut self, config: &crate::KeyboardConfig) {
        self.state.set_layouts(
            XkbConfig {
                rules: &config.rules,
                model: &config.model,
                layout: &config.layout,
                variant: &config.variant,
                options: config.options.clone(),
            },
            config.group,
        );
        self.send();
    }

    /// A key of KGX went down or up in a window. Says whether there is such a key.
    pub(crate) fn key_with_modifiers(
        &mut self,
        name: &str,
        pressed: bool,
        modifiers: Modifiers,
        capslock: Capslock,
    ) -> bool {
        let Some(code) = self.state.key_code(name) else {
            log::debug!("no key of the layout is {name:?}");
            return false;
        };
        let app_id = self
            .state
            .focused
            .and_then(|id| self.state.window(id))
            .and_then(|window| window.toplevel.names().1);
        let remap =
            command_key_style() && should_remap_command_to_ctrl(app_id.as_deref(), name, modifiers);

        if pressed && remap {
            let mut translated = modifiers;
            translated.platform = false;
            translated.control = true;
            self.sync_client_modifiers(translated, capslock);
            self.state.remapped_cmd_keys.insert(code);
            self.state
                .input(self.state.aim, Input::Key { code, pressed: true });
            self.send();
            return true;
        }
        if !pressed && self.state.remapped_cmd_keys.remove(&code) {
            self.state
                .input(self.state.aim, Input::Key { code, pressed: false });
            if self.state.remapped_cmd_keys.is_empty() {
                self.sync_client_modifiers(modifiers, capslock);
            }
            self.send();
            return true;
        }

        self.sync_client_modifiers(modifiers, capslock);
        self.state
            .input(self.state.aim, Input::Key { code, pressed });
        self.send();
        true
    }

    /// Presses and releases modifier keys until the clients see these.
    pub(crate) fn hold_modifiers(&mut self, modifiers: Modifiers, capslock: Capslock) {
        if !modifiers.platform {
            self.state.remapped_cmd_keys.clear();
        }
        if !self.state.remapped_cmd_keys.is_empty() {
            let mut translated = modifiers;
            translated.platform = false;
            translated.control = true;
            self.sync_client_modifiers(translated, capslock);
        } else {
            self.sync_client_modifiers(modifiers, capslock);
        }
        self.send();
    }

    /// Keeps Smithay's keyboard modifiers aligned with the host window before pointer input
    /// reaches a Wayland client so stale Ctrl/Cmd modifiers cannot leak into clicks or scrolls.
    pub(crate) fn sync_pointer_modifiers(&mut self, modifiers: Modifiers) {
        if !modifiers.platform {
            self.state.remapped_cmd_keys.clear();
        }
        let effective = if !self.state.remapped_cmd_keys.is_empty() {
            let mut translated = modifiers;
            translated.platform = false;
            translated.control = true;
            translated
        } else {
            modifiers
        };
        let held = self.state.keyboard.modifier_state();
        let keys = [
            (held.ctrl, effective.control, CTRL_L),
            (held.shift, effective.shift, SHIFT_L),
            (held.alt, effective.alt, ALT_L),
            (held.logo, effective.platform, SUPER_L),
        ];
        let mut changed = false;
        for (is, wanted, code) in keys {
            if is != wanted {
                self.state.input(
                    self.state.aim,
                    Input::Key {
                        code,
                        pressed: wanted,
                    },
                );
                changed = true;
            }
        }
        if changed {
            self.send();
        }
    }

    /// Releases any non-locking modifiers held in Smithay's seat keyboard when a client loses focus.
    pub(crate) fn clear_client_modifiers(&mut self) {
        self.state.remapped_cmd_keys.clear();
        self.sync_pointer_modifiers(Modifiers::default());
    }

    fn sync_client_modifiers(&mut self, modifiers: Modifiers, capslock: Capslock) {
        let held = self.state.keyboard.modifier_state();
        // The left one of each pair.
        let keys = [
            (held.ctrl, modifiers.control, CTRL_L),
            (held.shift, modifiers.shift, SHIFT_L),
            (held.alt, modifiers.alt, ALT_L),
            (held.logo, modifiers.platform, SUPER_L),
        ];
        for (is, wanted, code) in keys {
            if is != wanted {
                self.state.input(
                    self.state.aim,
                    Input::Key {
                        code,
                        pressed: wanted,
                    },
                );
            }
        }
        if held.caps_lock != capslock.on {
            for pressed in [true, false] {
                self.state.input(
                    self.state.aim,
                    Input::Key {
                        code: CAPS_LOCK,
                        pressed,
                    },
                );
            }
        }
    }
}

impl State {
    pub(crate) fn set_layouts(&mut self, config: XkbConfig<'_>, group: u32) {
        let keyboard = self.keyboard.clone();
        let wanted = format!("{config:?}");
        if self.layouts != wanted {
            if let Err(error) = keyboard.set_xkb_config(self, config) {
                return log::error!("the keyboard layout: {error}");
            }
            self.layouts = wanted;
        }
        keyboard.with_xkb_state(self, |mut context| {
            let last = context.xkb().lock().map_or(0, |xkb| xkb.layouts().count() as u32 - 1);
            context.set_layout(Layout(group.min(last)));
        });
    }

    /// The key of the layout with this name, the one that needs the fewest modifiers for it.
    fn key_code(&mut self, name: &str) -> Option<u32> {
        let wanted = keysym(name)?;
        let keyboard = self.keyboard.clone();
        keyboard.with_xkb_state(self, |context| {
            let xkb = context.xkb().lock().ok()?;
            let active = xkb.active_layout().0;
            // SAFETY: the keymap is only read, while the lock is held.
            let keymap = unsafe { xkb.keymap() };
            let find_in = |layout: u32| {
                let mut best = None;
                for code in keymap.min_keycode().raw()..=keymap.max_keycode().raw() {
                    let key = xkb::Keycode::new(code);
                    for level in 0..keymap.num_levels_for_key(key, layout) {
                        let symbols = keymap.key_get_syms_by_level(key, layout, level);
                        if symbols.contains(&wanted) && best.is_none_or(|(least, _)| level < least)
                        {
                            best = Some((level, code));
                        }
                    }
                }
                // XKB counts from 8, for reasons of X11.
                best.map(|(_, code)| code - 8)
            };
            find_in(active).or_else(|| (active != 0).then(|| find_in(0)).flatten())
        })
    }
}

fn keysym(name: &str) -> Option<Keysym> {
    let named = match name {
        "enter" => Keysym::Return,
        "tab" => Keysym::Tab,
        "space" => Keysym::space,
        "backspace" => Keysym::BackSpace,
        "delete" => Keysym::Delete,
        "escape" => Keysym::Escape,
        "insert" => Keysym::Insert,
        "left" => Keysym::Left,
        "right" => Keysym::Right,
        "up" => Keysym::Up,
        "down" => Keysym::Down,
        "home" => Keysym::Home,
        "end" => Keysym::End,
        "pageup" => Keysym::Prior,
        "pagedown" => Keysym::Next,
        "back" => Keysym::XF86_Back,
        "forward" => Keysym::XF86_Forward,
        _ => {
            let mut characters = name.chars();
            if let (Some(character), None) = (characters.next(), characters.next()) {
                xkb::utf32_to_keysym(character.into())
            } else {
                xkb::keysym_from_name(name, xkb::KEYSYM_CASE_INSENSITIVE)
            }
        }
    };
    (named != Keysym::NoSymbol).then_some(named)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_of_kgx_are_symbols_of_xkb() {
        for (name, symbol) in [
            ("a", Keysym::a),
            ("!", Keysym::exclam),
            ("enter", Keysym::Return),
            ("f5", Keysym::F5),
        ] {
            assert_eq!(keysym(name), Some(symbol), "{name}");
        }
        assert_eq!(keysym("no such key"), None);
    }
}
