// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Key-repeat state and hardware toggle classification for the bare-metal DRM `libinput` backend.

use std::time::Duration;

use kgx::Keystroke;
use smithay::input::keyboard::Keysym;

/// Delay before a held key begins repeating (macOS-like crisp feel).
pub(crate) const REPEAT_DELAY: Duration = Duration::from_millis(320);
/// Interval between repeated keystrokes (~28.5 keys/sec).
pub(crate) const REPEAT_INTERVAL: Duration = Duration::from_millis(35);

/// Transition returned when processing a key press or release.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum RepeatAction {
    /// Leave any active repeat untouched.
    Keep,
    /// Cancel any active key repeat.
    Stop,
    /// Cancel repeat if `u32` matches the currently repeating XKB keycode.
    Release(u32),
    /// Arm repeat for this XKB keycode and resolved keystroke.
    Start(u32, Keystroke),
}

/// Tracks the currently repeating key on the DRM `calloop` event loop.
#[derive(Default)]
pub(crate) struct KeyRepeater {
    generation: u64,
    active_keycode: Option<u32>,
}

impl KeyRepeater {
    /// Arms a new repeating key and returns its generation token.
    pub(crate) fn start(&mut self, keycode: u32) -> u64 {
        self.generation = self.generation.wrapping_add(1);
        self.active_keycode = Some(keycode);
        self.generation
    }

    /// Stops any active repeat (key release, modifier change, or session pause).
    pub(crate) fn stop(&mut self) {
        self.generation = self.generation.wrapping_add(1);
        self.active_keycode = None;
    }

    /// Stops repeat only if `keycode` is the key currently repeating.
    pub(crate) fn release(&mut self, keycode: u32) {
        if self.active_keycode == Some(keycode) {
            self.stop();
        }
    }

    /// Returns `true` if `generation` is still the active repeating key.
    pub(crate) fn is_active(&self, generation: u64) -> bool {
        self.generation == generation && self.active_keycode.is_some()
    }
}

/// One-shot hardware toggles and media transport buttons should not spam when held down, whereas
/// continuous level keys (screen brightness, keyboard backlight, volume) and editing keys should.
pub(crate) fn should_repeat_keysym(sym: Keysym) -> bool {
    !matches!(
        sym,
        Keysym::XF86_AudioMute
            | Keysym::XF86_AudioMicMute
            | Keysym::XF86_AudioPlay
            | Keysym::XF86_AudioPause
            | Keysym::XF86_AudioStop
            | Keysym::XF86_AudioPrev
            | Keysym::XF86_AudioNext
            | Keysym::XF86_LaunchA
            | Keysym::XF86_LaunchB
            | Keysym::XF86_Search
            | Keysym::XF86_ScreenSaver
            | Keysym::XF86_Sleep
            | Keysym::XF86_PowerOff
            | Keysym::XF86_Eject
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn continuous_mac_hardware_keys_repeat_while_toggles_do_not() {
        assert!(should_repeat_keysym(Keysym::XF86_AudioRaiseVolume));
        assert!(should_repeat_keysym(Keysym::XF86_AudioLowerVolume));
        assert!(should_repeat_keysym(Keysym::XF86_MonBrightnessUp));
        assert!(should_repeat_keysym(Keysym::XF86_MonBrightnessDown));
        assert!(should_repeat_keysym(Keysym::XF86_KbdBrightnessUp));
        assert!(should_repeat_keysym(Keysym::XF86_KbdBrightnessDown));
        assert!(should_repeat_keysym(Keysym::BackSpace));

        assert!(!should_repeat_keysym(Keysym::XF86_AudioMute));
        assert!(!should_repeat_keysym(Keysym::XF86_AudioPlay));
        assert!(!should_repeat_keysym(Keysym::XF86_LaunchA));
        assert!(!should_repeat_keysym(Keysym::XF86_LaunchB));
        assert!(!should_repeat_keysym(Keysym::XF86_ScreenSaver));
    }

    #[test]
    fn repeater_invalidates_stale_generations_on_release_or_override() {
        let mut r = KeyRepeater::default();
        let g1 = r.start(42);
        assert!(r.is_active(g1));
        r.release(99);
        assert!(r.is_active(g1));
        let g2 = r.start(43);
        assert!(!r.is_active(g1));
        assert!(r.is_active(g2));
        r.release(43);
        assert!(!r.is_active(g2));
    }
}
