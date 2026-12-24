// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The keys of KGX as those of Linux. KGX names a key by what is printed on it, a Wayland client
//! wants its number.

use kgx::{Capslock, Modifiers};
use smithay::input::keyboard::{Keysym, xkb};

use crate::compositor::Compositor;
use crate::input::Input;
use crate::state::State;

// Of `input-event-codes.h`.
const CAPS_LOCK: u32 = 58;

impl Compositor {
    /// A key of KGX went down or up in a window. Says whether there is such a key.
    pub(crate) fn key(&mut self, name: &str, pressed: bool) -> bool {
        let Some(code) = self.state.key_code(name) else {
            log::debug!("no key of the layout is {name:?}");
            return false;
        };
        self.state
            .input(self.state.aim, Input::Key { code, pressed });
        self.send();
        true
    }

    /// Presses and releases modifier keys until the clients see these.
    pub(crate) fn hold_modifiers(&mut self, modifiers: Modifiers, capslock: Capslock) {
        let held = self.state.keyboard.modifier_state();
        // The left one of each pair.
        let keys = [
            (held.ctrl, modifiers.control, 29),
            (held.shift, modifiers.shift, 42),
            (held.alt, modifiers.alt, 56),
            (held.logo, modifiers.platform, 125),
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
        self.send();
    }
}

impl State {
    /// The key of the layout with this name, the one that needs the fewest modifiers for it.
    fn key_code(&mut self, name: &str) -> Option<u32> {
        let wanted = keysym(name)?;
        let keyboard = self.keyboard.clone();
        keyboard.with_xkb_state(self, |context| {
            let xkb = context.xkb().lock().ok()?;
            let layout = xkb.active_layout();
            // SAFETY: the keymap is only read, while the lock is held.
            let keymap = unsafe { xkb.keymap() };
            let mut best = None;
            for code in keymap.min_keycode().raw()..=keymap.max_keycode().raw() {
                let key = xkb::Keycode::new(code);
                for level in 0..keymap.num_levels_for_key(key, layout.0) {
                    let symbols = keymap.key_get_syms_by_level(key, layout.0, level);
                    if symbols.contains(&wanted) && best.is_none_or(|(least, _)| level < least) {
                        best = Some((level, code));
                    }
                }
            }
            // XKB counts from 8, for reasons of X11.
            best.map(|(_, code)| code - 8)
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
