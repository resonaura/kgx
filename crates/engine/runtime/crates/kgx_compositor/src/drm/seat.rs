// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `libseat` session management, VT switching (`Ctrl+Alt+F1..F12`), and the hard-wired Rust
//! emergency escape hatch (ADR 0010 §5).

use anyhow::Context as _;
use smithay::backend::session::Session as _;
use smithay::backend::session::libseat::{LibSeatSession, LibSeatSessionNotifier};
use smithay::input::keyboard::Keysym;

/// Configurable emergency session-exit chord handled directly in Rust before KGX/JS.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct KillChord {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub logo: bool,
    pub keysym: Keysym,
}

impl Default for KillChord {
    fn default() -> Self {
        Self {
            ctrl: true,
            alt: true,
            shift: false,
            logo: false,
            keysym: Keysym::BackSpace,
        }
    }
}

impl KillChord {
    /// Parses `KGX_KILL_CHORD` (e.g. `"ctrl-alt-backspace"` or `"ctrl-alt-shift-escape"`),
    /// defaulting to `Ctrl+Alt+Backspace`.
    pub(crate) fn from_env() -> Self {
        match std::env::var("KGX_KILL_CHORD") {
            Ok(val) if !val.trim().is_empty() => Self::parse(&val).unwrap_or_default(),
            _ => Self::default(),
        }
    }

    pub(crate) fn parse(spec: &str) -> Option<Self> {
        let mut chord = Self {
            ctrl: false,
            alt: false,
            shift: false,
            logo: false,
            keysym: Keysym::NoSymbol,
        };
        for part in spec.split(['-', '+']).map(|s| s.trim().to_ascii_lowercase()) {
            match part.as_str() {
                "ctrl" | "control" => chord.ctrl = true,
                "alt" => chord.alt = true,
                "shift" => chord.shift = true,
                "super" | "meta" | "logo" => chord.logo = true,
                "backspace" => chord.keysym = Keysym::BackSpace,
                "escape" | "esc" => chord.keysym = Keysym::Escape,
                "delete" | "del" => chord.keysym = Keysym::Delete,
                "q" => chord.keysym = Keysym::q,
                other => {
                    let sym = smithay::input::keyboard::xkb::keysym_from_name(
                        other,
                        smithay::input::keyboard::xkb::KEYSYM_CASE_INSENSITIVE,
                    );
                    if sym != Keysym::NoSymbol {
                        chord.keysym = sym;
                    }
                }
            }
        }
        (chord.keysym != Keysym::NoSymbol && (chord.ctrl || chord.alt || chord.logo))
            .then_some(chord)
    }

    pub(crate) fn matches(
        &self,
        ctrl: bool,
        alt: bool,
        shift: bool,
        logo: bool,
        sym: Keysym,
    ) -> bool {
        self.ctrl == ctrl
            && self.alt == alt
            && self.shift == shift
            && self.logo == logo
            && (sym == self.keysym
                || (self.keysym == Keysym::BackSpace && sym == Keysym::Terminate_Server))
    }
}

/// Action intercepted directly at the Rust `libinput` layer before JS sees the key.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum HardwareKeyAction {
    SwitchVt(i32),
    TerminateSession,
}

/// Checks whether a key press triggers a VT switch (`Ctrl+Alt+F1..F12` or `XF86Switch_VT_*`)
/// or the emergency session-exit chord.
pub(crate) fn hardware_key_action(
    chord: &KillChord,
    ctrl: bool,
    alt: bool,
    shift: bool,
    logo: bool,
    sym: Keysym,
) -> Option<HardwareKeyAction> {
    if chord.matches(ctrl, alt, shift, logo, sym) {
        return Some(HardwareKeyAction::TerminateSession);
    }
    let raw = sym.raw();
    if (Keysym::XF86_Switch_VT_1.raw()..=Keysym::XF86_Switch_VT_12.raw()).contains(&raw) {
        let vt = (raw - Keysym::XF86_Switch_VT_1.raw()) as i32 + 1;
        return Some(HardwareKeyAction::SwitchVt(vt));
    }
    if ctrl && alt && !shift && !logo && (Keysym::F1.raw()..=Keysym::F12.raw()).contains(&raw) {
        let vt = (raw - Keysym::F1.raw()) as i32 + 1;
        return Some(HardwareKeyAction::SwitchVt(vt));
    }
    None
}

/// Opens a `libseat` session on the active seat (works under `systemd-logind`, `seatd`, and
/// `greetd`).
pub(crate) fn open_libseat() -> anyhow::Result<(LibSeatSession, LibSeatSessionNotifier, String)> {
    let (session, notifier) =
        LibSeatSession::new().context("opening libseat session (ensure seatd or logind is active)")?;
    let seat_name = session.seat();
    log::info!("opened libseat session on seat {seat_name:?}");
    Ok((session, notifier, seat_name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_kill_chord_and_vt_switch_intercept() {
        let chord = KillChord::default();
        assert_eq!(
            hardware_key_action(&chord, true, true, false, false, Keysym::BackSpace),
            Some(HardwareKeyAction::TerminateSession)
        );
        assert_eq!(
            hardware_key_action(&chord, true, true, false, false, Keysym::F3),
            Some(HardwareKeyAction::SwitchVt(3))
        );
        assert_eq!(
            hardware_key_action(&chord, false, false, false, false, Keysym::XF86_Switch_VT_7),
            Some(HardwareKeyAction::SwitchVt(7))
        );
        assert_eq!(
            hardware_key_action(&chord, false, true, false, false, Keysym::BackSpace),
            None
        );
    }

    #[test]
    fn custom_kill_chord_parses() {
        let chord = KillChord::parse("ctrl-alt-shift-escape").expect("parse");
        assert!(chord.matches(true, true, true, false, Keysym::Escape));
        assert!(!chord.matches(true, true, false, false, Keysym::Escape));
    }
}
