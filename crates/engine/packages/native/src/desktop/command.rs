// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a shell asks of the compositor, as `@kgx/compositor` sends it.

use serde::Deserialize;

/// The windows are named by the ids of the reported state. A window that is gone is no error: its
/// client may have closed it while the command was on its way.
#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "kebab-case", deny_unknown_fields)]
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
    /// The shell drags windows and lets them fill the screen when their clients ask for it.
    Holds { on: bool },
    /// The keys that belong to the shell also while a client has the keyboard, such as `alt-tab`.
    Shortcuts { keys: Vec<String> },
    /// Where the screens lie in the shell's window, the main one first. Without any, the window is
    /// one screen.
    Screens { screens: Vec<Screen> },
    /// Sets how client-side vs server-side decoration requests are handled (`prefer-server`,
    /// `force-server`, or `follow-client`).
    Decorations { policy: String },
    /// Reconfigures a physical or virtual DRM output (mode, refresh rate, scale, position,
    /// transform, DPMS).
    #[serde(rename_all = "camelCase")]
    ConfigureOutput {
        name: String,
        x: Option<i32>,
        y: Option<i32>,
        width: Option<u32>,
        height: Option<u32>,
        refresh_mhz: Option<u32>,
        scale: Option<f64>,
        transform: Option<String>,
        dpms: Option<bool>,
    },
    /// Creates a headless virtual output (e.g. for ScreenCast extend mode).
    #[serde(rename_all = "camelCase")]
    CreateVirtualOutput {
        id: Option<String>,
        width: u32,
        height: u32,
        refresh_mhz: Option<u32>,
    },
    /// Destroys a virtual output by name.
    RemoveVirtualOutput { name: String },
    /// Reconfigures live `libinput` trackpad/mouse parameters and `xkbcommon` keyboard layout.
    #[serde(rename_all = "camelCase")]
    ConfigureInput {
        natural_scroll: Option<bool>,
        tap_to_click: Option<bool>,
        tap_and_drag: Option<bool>,
        tap_drag_lock: Option<bool>,
        clickfinger: Option<bool>,
        disable_while_typing: Option<bool>,
        edge_scroll: Option<bool>,
        scroll_factor: Option<f64>,
        accel_speed: Option<f64>,
        accel_flat: Option<bool>,
        left_handed: Option<bool>,
        mouse_natural_scroll: Option<bool>,
        mouse_scroll_factor: Option<f64>,
        mouse_accel_speed: Option<f64>,
        mouse_accel_flat: Option<bool>,
        mouse_left_handed: Option<bool>,
        mouse_middle_emulation: Option<bool>,
        double_click_ms: Option<u32>,
        keyboard_layout: Option<String>,
        keyboard_variant: Option<String>,
        keyboard_model: Option<String>,
        keyboard_options: Option<String>,
        /// Which of the layouts is in use, counted from the first.
        keyboard_group: Option<u32>,
        /// Effective modifier style (`"command"` for Mac, `"control"` for PC/standard keyboards).
        key_style: Option<String>,
    },
    /// Engages or releases the Rust-level session lock gate.
    Lock {
        locked: bool,
        force: Option<bool>,
    },
    /// Starts a direct compositor frame capture stream for a physical or virtual output.
    StartCapture {
        id: String,
        output: String,
        fps: Option<u32>,
        /// Whether the pointer is a part of the pictures.
        #[serde(default)]
        pointer: bool,
    },
    /// Stops an active frame capture stream.
    StopCapture { id: String },
    /// Writes text, file paths, and/or PNG image bytes into the compositor clipboard.
    #[serde(rename_all = "camelCase")]
    SetClipboard {
        text: Option<String>,
        files: Option<Vec<String>>,
        image_png_base64: Option<String>,
    },
    /// Registers a lazy virtual Wayland data offer for a remote Shared Clipboard peer.
    #[serde(rename_all = "camelCase")]
    OfferRemoteClipboard {
        offer_id: String,
        peer_id: String,
        mime_types: Vec<String>,
    },
    /// Streams pulled remote clipboard bytes back into the awaiting client pipe fd.
    #[serde(rename_all = "camelCase")]
    ResolveRemoteClipboard {
        request_id: u64,
        bytes_base64: Option<String>,
    },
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

const VALID_TRANSFORMS: &[&str] = &[
    "normal",
    "0",
    "90",
    "180",
    "270",
    "flipped",
    "flipped-90",
    "flipped-180",
    "flipped-270",
];

fn valid_name(name: &str) -> bool {
    (1..=LONGEST_NAME).contains(&name.len())
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

pub(crate) fn parse(json: &str) -> Result<Command, String> {
    let command: Command = serde_json::from_str(json)
        .map_err(|error| format!("Invalid compositor command: {error}"))?;
    let sane = match command {
        Command::Place { x, y, .. } => {
            let places = -FARTHEST..=FARTHEST;
            places.contains(&x) && places.contains(&y)
        }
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
        Command::ConfigureOutput {
            ref name,
            x,
            y,
            width,
            height,
            refresh_mhz,
            scale,
            ref transform,
            ..
        } => {
            let places = -FARTHEST..=FARTHEST;
            valid_name(name)
                && x.is_none_or(|v| places.contains(&v))
                && y.is_none_or(|v| places.contains(&v))
                && width.is_none_or(|v| (64..=16_384).contains(&v))
                && height.is_none_or(|v| (64..=16_384).contains(&v))
                && refresh_mhz.is_none_or(|v| (1_000..=500_000).contains(&v))
                && scale.is_none_or(|v| v.is_finite() && (0.5..=8.0).contains(&v))
                && transform
                    .as_deref()
                    .is_none_or(|t| VALID_TRANSFORMS.contains(&t))
        }
        Command::CreateVirtualOutput {
            ref id,
            width,
            height,
            refresh_mhz,
        } => {
            id.as_deref().is_none_or(|v| v.is_empty() || valid_name(v))
                && (320..=7_680).contains(&width)
                && (240..=4_320).contains(&height)
                && refresh_mhz.is_none_or(|v| (15_000..=240_000).contains(&v))
        }
        Command::RemoveVirtualOutput { ref name } => valid_name(name),
        Command::ConfigureInput {
            scroll_factor,
            accel_speed,
            mouse_scroll_factor,
            mouse_accel_speed,
            double_click_ms,
            ref keyboard_layout,
            ref keyboard_variant,
            ref keyboard_model,
            ref keyboard_options,
            keyboard_group,
            ref key_style,
            ..
        } => {
            keyboard_group.is_none_or(|v| v < 4)
                && key_style
                    .as_deref()
                    .is_none_or(|s| s == "command" || s == "control")
                && scroll_factor.is_none_or(|v| v.is_finite() && (0.1..=5.0).contains(&v))
                && accel_speed.is_none_or(|v| v.is_finite() && (-1.0..=1.0).contains(&v))
                && mouse_scroll_factor.is_none_or(|v| v.is_finite() && (0.1..=5.0).contains(&v))
                && mouse_accel_speed.is_none_or(|v| v.is_finite() && (-1.0..=1.0).contains(&v))
                && double_click_ms.is_none_or(|v| (150..=1200).contains(&v))
                && keyboard_layout.as_deref().is_none_or(|s| s.len() <= LONGEST_NAME)
                && keyboard_variant.as_deref().is_none_or(|s| s.len() <= LONGEST_NAME)
                && keyboard_model.as_deref().is_none_or(|s| s.len() <= LONGEST_NAME)
                && keyboard_options.as_deref().is_none_or(|s| s.len() <= 256)
        }
        Command::StartCapture {
            ref id,
            ref output,
            fps,
            ..
        } => {
            valid_name(id)
                && valid_name(output)
                && fps.is_none_or(|v| (1..=120).contains(&v))
        }
        Command::StopCapture { ref id } => valid_name(id),
        Command::SetClipboard {
            ref text,
            ref files,
            ref image_png_base64,
        } => {
            text.as_ref().is_none_or(|s| s.len() <= 2 * 1024 * 1024)
                && files.as_ref().is_none_or(|list| {
                    list.len() <= 256
                        && list
                            .iter()
                            .all(|p| !p.is_empty() && p.len() <= 4096 && p.starts_with('/'))
                })
                && image_png_base64
                    .as_ref()
                    .is_none_or(|b| b.len() <= 6 * 1024 * 1024)
                && (text.is_some()
                    || files.as_ref().is_some_and(|l| !l.is_empty())
                    || image_png_base64.is_some())
        }
        Command::OfferRemoteClipboard {
            ref offer_id,
            ref peer_id,
            ref mime_types,
        } => {
            !offer_id.is_empty()
                && offer_id.len() <= 128
                && !peer_id.is_empty()
                && peer_id.len() <= 128
                && !mime_types.is_empty()
                && mime_types.len() <= 32
                && mime_types.iter().all(|m| !m.is_empty() && m.len() <= 128)
        }
        Command::ResolveRemoteClipboard {
            request_id,
            ref bytes_base64,
        } => {
            request_id > 0
                && bytes_base64
                    .as_ref()
                    .is_none_or(|b| b.len() <= 12 * 1024 * 1024)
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
        let screen = Screen {
            name: "DP-1".into(),
            x: 0,
            y: -9,
            width: 80,
            height: 60,
        };
        assert_eq!(screens, Ok(Command::Screens { screens: vec![screen] }));
        let decorations = parse(r#"{"type":"decorations","policy":"force-server"}"#);
        assert_eq!(
            decorations,
            Ok(Command::Decorations {
                policy: "force-server".into()
            })
        );
        let output = parse(
            r#"{"type":"configure-output","name":"eDP-1","width":2560,"height":1600,"refreshMhz":60000,"scale":2,"transform":"normal","dpms":true}"#,
        );
        assert!(matches!(output, Ok(Command::ConfigureOutput { .. })));
        let virt = parse(
            r#"{"type":"create-virtual-output","width":1920,"height":1080,"refreshMhz":60000}"#,
        );
        assert!(matches!(virt, Ok(Command::CreateVirtualOutput { .. })));
        let input = parse(
            r#"{"type":"configure-input","naturalScroll":true,"tapToClick":true,"tapAndDrag":true,"tapDragLock":false,"edgeScroll":false,"scrollFactor":1.2,"accelFlat":false,"leftHanded":false,"mouseNaturalScroll":false,"mouseScrollFactor":1.5,"mouseAccelSpeed":0.25,"mouseAccelFlat":true,"mouseLeftHanded":false,"mouseMiddleEmulation":true,"doubleClickMs":400,"keyboardLayout":"us,ua","keyboardGroup":1,"keyStyle":"control"}"#,
        );
        assert!(matches!(input, Ok(Command::ConfigureInput { .. })));
        let lock = parse(r#"{"type":"lock","locked":true}"#);
        assert_eq!(
            lock,
            Ok(Command::Lock {
                locked: true,
                force: None
            })
        );
        let capture = parse(r#"{"type":"start-capture","id":"cast-1","output":"VIRTUAL-1","fps":30,"pointer":true}"#);
        assert!(matches!(capture, Ok(Command::StartCapture { pointer: true, .. })));
        let clip = parse(r#"{"type":"set-clipboard","text":"hello","files":["/tmp/a.txt"]}"#);
        assert!(matches!(clip, Ok(Command::SetClipboard { .. })));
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
            r#"{"type":"configure-output","name":"../bad","scale":1}"#,
            r#"{"type":"configure-output","name":"eDP-1","scale":20}"#,
            r#"{"type":"configure-output","name":"eDP-1","transform":"45"}"#,
            r#"{"type":"start-capture","id":"c1","output":"eDP-1","fps":0}"#,
            r#"{"type":"configure-input","mouseScrollFactor":9.0}"#,
            r#"{"type":"configure-input","mouseAccelSpeed":1.5}"#,
            r#"{"type":"configure-input","doubleClickMs":50}"#,
            r#"{"type":"configure-input","keyStyle":"hyper"}"#,
        ] {
            assert!(parse(json).is_err(), "{json}");
        }
    }
}
