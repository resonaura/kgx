//! macOS: the menu bar from JavaScript's menus, and the roles' actions.

use super::{keystroke, Entry};
use crate::app_menu::{
    CloseWindow, Hide, HideOthers, MinimizeWindow, Quit, ShowAll, ToggleFullScreen, ZoomWindow,
};
use kgx::{App, KeyBinding, Keystroke, Menu, MenuItem, SharedString, SystemMenuType};
use std::sync::OnceLock;

static APP_NAME: OnceLock<String> = OnceLock::new();

/// The item JavaScript chose, by the id it gave it.
#[derive(Clone, Debug, PartialEq, kgx::Action)]
#[action(namespace = kazumigx_app, no_json)]
pub(crate) struct MenuChoice {
    pub(crate) id: SharedString,
}

/// A disabled item: no handler is ever registered for it.
#[derive(Clone, Debug, PartialEq, kgx::Action)]
#[action(namespace = kazumigx_app, no_json)]
pub(crate) struct Unavailable {
    pub(crate) id: SharedString,
}

/// Types a shortcut into the active window: the Edit roles.
#[derive(Clone, Debug, PartialEq, kgx::Action)]
#[action(namespace = kazumigx_app, no_json)]
pub(crate) struct TypeShortcut {
    pub(crate) keystroke: &'static str,
}

kgx::actions!(kazumigx_app, [About, BringAllToFront]);

/// Registers the handlers the roles use; `crate::app_menu::init` calls it.
pub(crate) fn init(app_name: &str, cx: &mut App) {
    let _ = APP_NAME.set(app_name.to_string());
    cx.on_action(|shortcut: &TypeShortcut, cx: &mut App| {
        let Some(window) = cx.active_window() else {
            return;
        };
        let Ok(keystroke) = Keystroke::parse(shortcut.keystroke) else {
            return;
        };
        // The menu dispatches through this window; type once it is free again.
        cx.defer(move |cx| {
            let _ = window.update(cx, |_, window, cx| window.dispatch_keystroke(keystroke, cx));
        });
    });
    cx.on_action(|_: &About, _cx: &mut App| about_panel());
    cx.on_action(|_: &BringAllToFront, _cx: &mut App| bring_all_to_front());
}

// Menu actions run on the main thread, where AppKit may be called.
// objc 0.2's macros test the retired `cargo-clippy` cfg.
#[allow(unexpected_cfgs)]
fn about_panel() {
    use objc::runtime::Object;
    use objc::{class, msg_send, sel, sel_impl};
    unsafe {
        let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
        let _: () = msg_send![app, orderFrontStandardAboutPanel: std::ptr::null_mut::<Object>()];
    }
}

// objc 0.2's macros test the retired `cargo-clippy` cfg.
#[allow(unexpected_cfgs)]
fn bring_all_to_front() {
    use objc::runtime::Object;
    use objc::{class, msg_send, sel, sel_impl};
    unsafe {
        let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
        let _: () = msg_send![app, arrangeInFront: std::ptr::null_mut::<Object>()];
    }
}

fn label(given: &Option<String>, fallback: &str) -> SharedString {
    given.clone().unwrap_or_else(|| fallback.to_string()).into()
}

fn shortcut(name: SharedString, keystroke: &'static str) -> MenuItem {
    MenuItem::action(name, TypeShortcut { keystroke })
}

/// A role as one item, or as a whole menu for `appMenu`, `editMenu` and `windowMenu`.
fn role(role: &str, given: &Option<String>) -> MenuItem {
    let app = APP_NAME.get().map(String::as_str).unwrap_or("App");
    match role {
        "about" => MenuItem::action(label(given, &format!("About {app}")), About),
        "services" => MenuItem::os_submenu(label(given, "Services"), SystemMenuType::Services),
        "hide" => MenuItem::action(label(given, &format!("Hide {app}")), Hide),
        "hideOthers" => MenuItem::action(label(given, "Hide Others"), HideOthers),
        "unhide" => MenuItem::action(label(given, "Show All"), ShowAll),
        "quit" => MenuItem::action(label(given, &format!("Quit {app}")), Quit),
        "undo" => shortcut(label(given, "Undo"), "cmd-z"),
        "redo" => shortcut(label(given, "Redo"), "cmd-shift-z"),
        "cut" => shortcut(label(given, "Cut"), "cmd-x"),
        "copy" => shortcut(label(given, "Copy"), "cmd-c"),
        "paste" => shortcut(label(given, "Paste"), "cmd-v"),
        "selectAll" => shortcut(label(given, "Select All"), "cmd-a"),
        "minimize" => MenuItem::action(label(given, "Minimize"), MinimizeWindow),
        "zoom" => MenuItem::action(label(given, "Zoom"), ZoomWindow),
        "close" => MenuItem::action(label(given, "Close Window"), CloseWindow),
        "togglefullscreen" => {
            MenuItem::action(label(given, "Toggle Full Screen"), ToggleFullScreen)
        }
        "front" => MenuItem::action(label(given, "Bring All to Front"), BringAllToFront),
        "appMenu" => MenuItem::submenu(
            Menu::new(label(given, app)).items(
                [
                    "about",
                    "-",
                    "services",
                    "-",
                    "hide",
                    "hideOthers",
                    "unhide",
                    "-",
                    "quit",
                ]
                .map(|each| role_or_separator(each)),
            ),
        ),
        "editMenu" => MenuItem::submenu(
            Menu::new(label(given, "Edit")).items(
                ["undo", "redo", "-", "cut", "copy", "paste", "selectAll"]
                    .map(|each| role_or_separator(each)),
            ),
        ),
        // `create_menu_bar` gives AppKit the window list only for a menu named "Window".
        _ => MenuItem::submenu(Menu::new(label(given, "Window")).items(
            ["minimize", "zoom", "-", "front", "-", "close"].map(|each| role_or_separator(each)),
        )),
    }
}

fn role_or_separator(name: &str) -> MenuItem {
    if name == "-" {
        MenuItem::separator()
    } else {
        role(name, &None)
    }
}

fn item(entry: &Entry, bindings: &mut Vec<KeyBinding>) -> Result<MenuItem, String> {
    Ok(match entry {
        Entry::Separator => MenuItem::separator(),
        Entry::Role { role: name, label } => role(name, label),
        Entry::Submenu {
            label,
            enabled,
            items,
        } => MenuItem::submenu(
            Menu::new(label.clone())
                .items(
                    items
                        .iter()
                        .map(|each| item(each, bindings))
                        .collect::<Result<Vec<_>, _>>()?,
                )
                .disabled(*enabled == Some(false)),
        ),
        Entry::Item {
            id,
            label,
            enabled,
            accelerator,
        } => {
            if *enabled == Some(false) {
                // AppKit asks the engine whether an item can run, and the engine says yes
                // to any action with a handler; this one has none. Its shortcut stays off.
                let off = Unavailable {
                    id: id.clone().into(),
                };
                return Ok(MenuItem::action(label.clone(), off).disabled(true));
            }
            let choice = MenuChoice {
                id: id.clone().into(),
            };
            if let Some(accelerator) = accelerator {
                let keys = keystroke(accelerator, true)?;
                Keystroke::parse(&keys)
                    .map_err(|_| format!("Invalid accelerator: {accelerator}."))?;
                bindings.push(KeyBinding::new(&keys, choice.clone(), None));
            }
            MenuItem::action(label.clone(), choice).disabled(*enabled == Some(false))
        }
    })
}

/// Builds the menus; nothing changes unless all of them build.
pub(crate) fn build(entries: &[Entry]) -> Result<(Vec<Menu>, Vec<KeyBinding>), String> {
    let mut bindings = Vec::new();
    let mut menus = Vec::new();
    for entry in entries {
        match item(entry, &mut bindings)? {
            MenuItem::Submenu(menu) => menus.push(menu),
            _ => return Err("The top of an application menu holds menus only.".into()),
        }
    }
    Ok((menus, bindings))
}

/// Replaces the menu bar and the accelerators of the previous one.
pub(crate) fn set(entries: &[Entry], cx: &mut App) -> Result<(), String> {
    let (menus, bindings) = build(entries)?;
    let kept: Vec<KeyBinding> = cx
        .key_bindings()
        .borrow()
        .bindings()
        .filter(|binding| {
            binding
                .action()
                .as_any()
                .downcast_ref::<MenuChoice>()
                .is_none()
        })
        .cloned()
        .collect();
    cx.clear_key_bindings();
    // `set_menus` reads key equivalents out of the keymap: bind first.
    cx.bind_keys(kept.into_iter().chain(bindings));
    cx.set_menus(menus);
    Ok(())
}
