// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a shell asks of the compositor, as `@kgx/compositor` sends it.

use serde::Deserialize;

/// The windows are named by the ids of the reported state. A window that is gone is no error: its
/// client may have closed it while the command was on its way.
#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
pub(crate) enum Command {
    /// Puts the top-left corner of the window at a place in the shell's window.
    Place { window: u64, x: i32, y: i32 },
    /// Asks the client for a size.
    Resize { window: u64, width: i32, height: i32 },
    /// Brings the window to the front and gives it the keyboard.
    Focus { window: u64 },
    /// Takes the keyboard from the window: the shell has it now.
    Blur { window: u64 },
    /// Lets the window fill the shell's window, or gives it back its place.
    Maximize { window: u64, on: bool },
    /// Hides the window until it gets the focus.
    Minimize { window: u64 },
    /// Asks the client to close the window.
    Close { window: u64 },
    /// The keys that belong to the shell also while a client has the keyboard, such as `alt-tab`.
    Shortcuts { keys: Vec<String> },
    /// Where the screens lie in the shell's window, the main one first. Without any, the window is
    /// one screen.
    Screens { screens: Vec<Screen> },
    /// Sets how client-side vs server-side decoration requests are handled (`prefer-server`,
    /// `force-server`, or `follow-client`).
    Decorations { policy: String },
}

#[derive(Debug, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub(crate) struct Screen {
    pub(crate) name: String,
    pub(crate) x: i32,
    pub(crate) y: i32,
    pub(crate) width: i32,
    pub(crate) height: i32,
}

impl Screen {
    fn is_sane(&self) -> bool {
        let places = -FARTHEST..=FARTHEST;
        let sizes = 1..=FARTHEST;
        (1..=LONGEST_NAME).contains(&self.name.len())
            && places.contains(&self.x)
            && places.contains(&self.y)
            && sizes.contains(&self.width)
            && sizes.contains(&self.height)
    }
}

/// Larger than any screen, and far from where the sums of the compositor overflow.
const FARTHEST: i32 = 1 << 16;

const MOST_SHORTCUTS: usize = 256;

const MOST_SCREENS: usize = 16;

const LONGEST_NAME: usize = 128;

pub(crate) fn parse(json: &str) -> Result<Command, String> {
    let command: Command =
        serde_json::from_str(json).map_err(|error| format!("Invalid compositor command: {error}"))?;
    let sane = match command {
        Command::Place { x, y, .. } => {
            let places = -FARTHEST..=FARTHEST;
            places.contains(&x) && places.contains(&y)
        },
        Command::Resize { width, height, .. } => {
            (1..=FARTHEST).contains(&width) && (1..=FARTHEST).contains(&height)
        }
        Command::Shortcuts { ref keys } => keys.len() <= MOST_SHORTCUTS,
        Command::Screens { ref screens } => {
            screens.len() <= MOST_SCREENS && screens.iter().all(Screen::is_sane)
        }
        Command::Decorations { ref policy } => {
            matches!(
                policy.as_str(),
                "prefer-server" | "force-server" | "follow-client"
            )
        }
        _ => true,
    };
    if sane {
        Ok(command)
    } else {
        Err(format!("Invalid compositor command: out of range: {command:?}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_commands_of_the_package() {
        let place = parse(r#"{"type":"place","window":7,"x":-20,"y":34}"#);
        assert_eq!(place, Ok(Command::Place { window: 7, x: -20, y: 34 }));
        let maximize = parse(r#"{"type":"maximize","window":7,"on":false}"#);
        assert_eq!(maximize, Ok(Command::Maximize { window: 7, on: false }));
        let screens = parse(
            r#"{"type":"screens","screens":[{"name":"DP-1","x":0,"y":-9,"width":80,"height":60}]}"#,
        );
        let screen = Screen { name: "DP-1".into(), x: 0, y: -9, width: 80, height: 60 };
        assert_eq!(screens, Ok(Command::Screens { screens: vec![screen] }));
        let decorations = parse(r#"{"type":"decorations","policy":"force-server"}"#);
        assert_eq!(
            decorations,
            Ok(Command::Decorations {
                policy: "force-server".into()
            })
        );
    }

    #[test]
    fn refuses_what_it_does_not_know() {
        for json in [
            "",
            r#"{"type":"kill","window":7}"#,
            r#"{"type":"close"}"#,
            r#"{"type":"close","window":-1}"#,
            r#"{"type":"close","window":7,"force":true}"#,
            r#"{"type":"resize","window":7,"width":0,"height":40}"#,
            r#"{"type":"place","window":7,"x":2000000000,"y":0}"#,
            r#"{"type":"place","window":7,"x":-2147483648,"y":0}"#,
            r#"{"type":"decorations","policy":"unknown"}"#,
            r#"{"type":"screens"}"#,
            r#"{"type":"screens","screens":[{"name":"","x":0,"y":0,"width":80,"height":60}]}"#,
            r#"{"type":"screens","screens":[{"name":"A","x":0,"y":0,"width":0,"height":60}]}"#,
        ] {
            assert!(parse(json).is_err(), "{json}");
        }
    }
}
