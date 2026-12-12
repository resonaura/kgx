//! Application menus that JavaScript describes (`AppHost.applicationMenu`).
//!
//! `@kgx/app` validates every menu and sends it here as JSON; this module
//! checks it again, builds `kgx` menus from it and binds item accelerators.
//! A chosen item reaches JavaScript as its id through [`MenuChoice`]. Standard
//! roles map to the actions `crate::app_menu` already has. Edit roles carry
//! no key equivalent: one would take cmd-c from the window before text
//! selection and inputs see it (see `crate::app_menu`), so choosing one from
//! the menu types its shortcut into the active window instead.
//!
//! macOS shows the result in the menu bar. Other systems have no menu bar for
//! `kgx` to fill; `@kgx/ui` draws the menu at the top of the window there.

use serde::Deserialize;

pub(crate) const MAX_ITEMS: usize = 64;
pub(crate) const MAX_DEPTH: usize = 4;
const MAX_TEXT: usize = 120;

/// One entry of the menu JSON, as `parseAppMenu` in `@kgx/app` produces it.
#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
pub(crate) enum Entry {
    Item {
        id: String,
        label: String,
        #[serde(default)]
        enabled: Option<bool>,
        #[serde(default)]
        accelerator: Option<String>,
    },
    Separator,
    Submenu {
        label: String,
        #[serde(default)]
        enabled: Option<bool>,
        items: Vec<Entry>,
    },
    Role {
        role: String,
        #[serde(default)]
        label: Option<String>,
    },
}

fn text(value: &str) -> Result<(), String> {
    if value.is_empty() || value.chars().count() > MAX_TEXT {
        return Err("Menu text must be 1 to 120 characters.".into());
    }
    Ok(())
}

/// Parses and bounds the menu JSON; the top level holds menus only.
pub(crate) fn parse(json: &str) -> Result<Vec<Entry>, String> {
    let entries: Vec<Entry> =
        serde_json::from_str(json).map_err(|error| format!("Invalid menu: {error}"))?;
    for entry in &entries {
        match entry {
            Entry::Submenu { .. } => {}
            Entry::Role { role, .. }
                if matches!(role.as_str(), "appMenu" | "editMenu" | "windowMenu") => {}
            _ => {
                return Err(
                    "The top of an application menu holds submenus and menu roles only.".into(),
                );
            }
        }
    }
    check(&entries, 1)?;
    Ok(entries)
}

fn check(entries: &[Entry], depth: usize) -> Result<(), String> {
    if depth > MAX_DEPTH || entries.len() > MAX_ITEMS {
        return Err("A menu has at most 64 entries a level and four levels.".into());
    }
    for entry in entries {
        match entry {
            Entry::Item {
                id,
                label,
                accelerator,
                ..
            } => {
                text(id)?;
                text(label)?;
                if let Some(accelerator) = accelerator {
                    keystroke(accelerator, true)?;
                }
            }
            Entry::Separator => {}
            Entry::Submenu { label, items, .. } => {
                text(label)?;
                check(items, depth + 1)?;
            }
            Entry::Role { role, label } => {
                if let Some(label) = label {
                    text(label)?;
                }
                if !ROLES.contains(&role.as_str()) {
                    return Err(format!("Unknown menu role: {role}."));
                }
            }
        }
    }
    Ok(())
}

pub(crate) const ROLES: [&str; 20] = [
    "about",
    "services",
    "hide",
    "hideOthers",
    "unhide",
    "quit",
    "undo",
    "redo",
    "cut",
    "copy",
    "paste",
    "selectAll",
    "minimize",
    "zoom",
    "close",
    "togglefullscreen",
    "front",
    "appMenu",
    "editMenu",
    "windowMenu",
];

/// Turns an Electron-style accelerator (`CmdOrCtrl+Shift+N`) into a `kgx`
/// keystroke (`cmd-shift-n` on macOS, `ctrl-shift-n` elsewhere).
pub(crate) fn keystroke(accelerator: &str, mac: bool) -> Result<String, String> {
    let invalid = || format!("Invalid accelerator: {accelerator}.");
    let parts: Vec<&str> = accelerator.split('+').collect();
    let (key, modifiers) = parts.split_last().ok_or_else(invalid)?;
    let mut out: Vec<&str> = Vec::new();
    for modifier in modifiers {
        let name = match modifier.to_ascii_lowercase().as_str() {
            "command" | "cmd" | "super" | "meta" if mac => "cmd",
            "super" | "meta" => "super",
            "command" | "cmd" => return Err(invalid()),
            "commandorcontrol" | "cmdorctrl" => {
                if mac {
                    "cmd"
                } else {
                    "ctrl"
                }
            }
            "control" | "ctrl" => "ctrl",
            "alt" | "option" => "alt",
            "shift" => "shift",
            _ => return Err(invalid()),
        };
        if out.contains(&name) {
            return Err(invalid());
        }
        out.push(name);
    }
    let lower = key.to_ascii_lowercase();
    let key = match lower.as_str() {
        "plus" => "+".to_string(),
        "space" | "tab" | "backspace" | "delete" | "insert" | "up" | "down" | "left" | "right"
        | "home" | "end" | "pageup" | "pagedown" => lower,
        "return" | "enter" => "enter".into(),
        "esc" | "escape" => "escape".into(),
        _ if lower.len() == 1
            && lower
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-=,./;'[]\\`".contains(c)) =>
        {
            lower
        }
        _ if lower.starts_with('f')
            && lower[1..]
                .parse::<u8>()
                .is_ok_and(|n| (1..=24).contains(&n)) =>
        {
            lower
        }
        _ => return Err(invalid()),
    };
    out.push(&key);
    Ok(out.join("-"))
}

#[cfg(target_os = "macos")]
mod mac;
#[cfg(target_os = "macos")]
pub(crate) use mac::{init, set};

// napi-derive takes the class's JS name from the struct it expanded earlier, so `lib.rs`
// declares this module after `renderer`.
#[cfg(feature = "napi-binding")]
mod binding;

#[cfg(test)]
mod tests;
