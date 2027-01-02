// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Bare-metal Linux DRM/KMS + GBM + `libseat` + `udev` + `libinput` platform backend for
//! `kgx_compositor` (ADR 0010 `kgx.shell.session`).
//!
//! Runs KazumiGX / YuzuOS directly on a Linux TTY or `greetd` session without Sway or any nested
//! host compositor. Each physical DRM connector gets its own native mode, refresh rate, scale,
//! transform, GBM swapchain with zero-copy `kgx_wgpu` Vulkan rendering, hardware cursor plane,
//! and direct scanout bypass.

mod backend;
mod bridge;
mod capture;
mod cursor;
mod cursor_art;
mod dispatcher;
mod event_loop;
mod input;
mod keymap;
mod modes;
mod output;
mod platform;
mod repeat;
mod seat;
mod virtual_output;
mod window;

use std::rc::Rc;

use smithay::utils::Transform;

pub use bridge::{
    DrmBridge, DrmCommand, DirectScanoutCandidate, current_drm_bridge, current_pointer_pos,
    publish_pointer_pos,
};
pub use capture::CaptureSessionInfo;
pub use platform::DrmPlatform;

/// Mode of a physical or virtual DRM output.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct OutputModeInfo {
    pub width: u32,
    pub height: u32,
    /// Refresh rate in millihertz (e.g. `60_000` for 60 Hz).
    pub refresh_mhz: u32,
    pub preferred: bool,
}

/// Output rotation / reflection transform.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum OutputTransform {
    #[default]
    Normal,
    Rotate90,
    Rotate180,
    Rotate270,
    Flipped,
    Flipped90,
    Flipped180,
    Flipped270,
}

impl OutputTransform {
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "normal" | "0" => Some(Self::Normal),
            "90" => Some(Self::Rotate90),
            "180" => Some(Self::Rotate180),
            "270" => Some(Self::Rotate270),
            "flipped" => Some(Self::Flipped),
            "flipped-90" => Some(Self::Flipped90),
            "flipped-180" => Some(Self::Flipped180),
            "flipped-270" => Some(Self::Flipped270),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::Rotate90 => "90",
            Self::Rotate180 => "180",
            Self::Rotate270 => "270",
            Self::Flipped => "flipped",
            Self::Flipped90 => "flipped-90",
            Self::Flipped180 => "flipped-180",
            Self::Flipped270 => "flipped-270",
        }
    }

    pub fn is_rotated_90(self) -> bool {
        matches!(
            self,
            Self::Rotate90 | Self::Rotate270 | Self::Flipped90 | Self::Flipped270
        )
    }

    pub fn to_smithay(self) -> Transform {
        match self {
            Self::Normal => Transform::Normal,
            Self::Rotate90 => Transform::_90,
            Self::Rotate180 => Transform::_180,
            Self::Rotate270 => Transform::_270,
            Self::Flipped => Transform::Flipped,
            Self::Flipped90 => Transform::Flipped90,
            Self::Flipped180 => Transform::Flipped180,
            Self::Flipped270 => Transform::Flipped270,
        }
    }
}

/// Live snapshot of a DRM or virtual compositor output exposed to the shell.
#[derive(Clone, Debug, PartialEq)]
pub struct OutputInfo {
    /// Connector name (e.g. `eDP-1`, `HDMI-A-1`, `VIRTUAL-1`).
    pub name: String,
    /// Stable hardware identity across reconnects (`make model serial`, or connector name).
    pub identity: String,
    pub make: String,
    pub model: String,
    pub serial: String,
    pub physical_mm: (i32, i32),
    /// Logical position in unified desktop points.
    pub x: i32,
    pub y: i32,
    /// Logical size in desktop points (mode divided by `scale`, rotated by `transform`).
    pub width: i32,
    pub height: i32,
    pub scale: f64,
    pub transform: OutputTransform,
    pub dpms: bool,
    pub virtual_output: bool,
    pub current_mode: OutputModeInfo,
    pub modes: Vec<OutputModeInfo>,
}

impl OutputInfo {
    /// Converts this output snapshot into a [`crate::ScreenOutputSpec`] for Wayland clients.
    pub fn to_screen_spec(&self) -> crate::ScreenOutputSpec {
        crate::ScreenOutputSpec {
            name: self.name.clone(),
            make: self.make.clone(),
            model: self.model.clone(),
            physical_mm: self.physical_mm,
            position: (self.x, self.y),
            logical_size: (self.width, self.height),
            physical_size: (
                self.current_mode.width as i32,
                self.current_mode.height as i32,
            ),
            refresh_mhz: self.current_mode.refresh_mhz as i32,
            scale: self.scale,
            transform: self.transform.to_smithay(),
        }
    }
}

/// Runtime reconfiguration request for one output.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct OutputConfigRequest {
    pub name: String,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub refresh_mhz: Option<u32>,
    pub scale: Option<f64>,
    pub transform: Option<OutputTransform>,
    pub dpms: Option<bool>,
}

/// Runtime touchpad, mouse, and pointer tuning applied live to `libinput` devices.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TouchpadConfig {
    /// Natural scrolling on touchpads (`true` by default, macOS style).
    pub natural_scroll: bool,
    pub tap_to_click: bool,
    pub tap_and_drag: bool,
    pub tap_drag_lock: bool,
    pub clickfinger: bool,
    pub disable_while_typing: bool,
    /// When `true`, prefer edge scrolling on touchpads that support it instead of two-finger.
    pub edge_scroll: bool,
    pub scroll_factor: f64,
    pub accel_speed: f64,
    /// When `true`, use flat (linear) acceleration on touchpads instead of adaptive.
    pub accel_flat: bool,
    pub left_handed: bool,
    /// Natural scrolling on mice and all other non-touchpad pointers (`false` by default).
    pub mouse_natural_scroll: bool,
    pub mouse_scroll_factor: f64,
    pub mouse_accel_speed: f64,
    /// When `true`, use flat (linear) acceleration on mice instead of adaptive.
    pub mouse_accel_flat: bool,
    pub mouse_left_handed: bool,
    pub mouse_middle_emulation: bool,
    /// Maximum interval between consecutive clicks counted as a double/triple click (ms).
    pub double_click_ms: u32,
}

impl Default for TouchpadConfig {
    fn default() -> Self {
        // Touchpads default to macOS natural scrolling, tap-to-click, clickfinger, and DWT;
        // mice and other non-touchpad pointers default to standard (non-inverted) scrolling.
        Self {
            natural_scroll: true,
            tap_to_click: true,
            tap_and_drag: true,
            tap_drag_lock: false,
            clickfinger: true,
            disable_while_typing: true,
            edge_scroll: false,
            scroll_factor: 1.0,
            accel_speed: 0.0,
            accel_flat: false,
            left_handed: false,
            mouse_natural_scroll: false,
            mouse_scroll_factor: 1.0,
            mouse_accel_speed: 0.0,
            mouse_accel_flat: false,
            mouse_left_handed: false,
            mouse_middle_emulation: false,
            double_click_ms: 500,
        }
    }
}

/// Runtime keyboard XKB layout configuration applied live to `xkbcommon`.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct KeyboardConfig {
    pub rules: String,
    pub model: String,
    pub layout: String,
    pub variant: String,
    pub options: Option<String>,
    /// Which of the layouts is in use, counted from the first.
    pub group: u32,
}

impl KeyboardConfig {
    /// Reads standard `XKB_DEFAULT_*` environment variables.
    pub fn from_env() -> Self {
        let env = |key: &str| std::env::var(key).unwrap_or_default();
        let options = std::env::var("XKB_DEFAULT_OPTIONS")
            .ok()
            .filter(|v| !v.is_empty());
        Self {
            rules: env("XKB_DEFAULT_RULES"),
            model: env("XKB_DEFAULT_MODEL"),
            layout: env("XKB_DEFAULT_LAYOUT"),
            variant: env("XKB_DEFAULT_VARIANT"),
            options,
            group: 0,
        }
    }
}

/// Creates a KGX [`kgx::Application`] backed directly by Linux DRM/KMS + GBM + `libseat` +
/// `udev` + `libinput`.
pub fn drm_application() -> anyhow::Result<kgx::Application> {
    let platform = DrmPlatform::new()?;
    Ok(kgx::Application::with_platform(Rc::new(platform)))
}

/// Helper constructing a Smithay logical rectangle without exposing Smithay types to callers.
pub fn logical_rect_of(
    x: i32,
    y: i32,
    width: i32,
    height: i32,
) -> smithay::utils::Rectangle<i32, smithay::utils::Logical> {
    smithay::utils::Rectangle::new((x, y).into(), (width, height).into())
}

/// Exact `5/3` (`166.67%`, `200/120` in `wp-fractional-scale-v1`) Retina fractional scale used by
/// default on MacBook Retina internal panels (`2560x1600` -> `1536x960`, `2880x1800` -> `1728x1080`).
pub const RETINA_MACBOOK_SCALE: f64 = 5.0 / 3.0;

fn read_dmi_field(field: &str) -> String {
    std::fs::read_to_string(format!("/sys/class/dmi/id/{field}"))
        .map(|s| s.trim().to_owned())
        .unwrap_or_default()
}

/// Returns `true` when the output is an internal Retina-class panel on an Apple MacBook.
#[allow(clippy::too_many_arguments)]
pub fn is_macbook_retina_panel(
    name: &str,
    make: &str,
    sys_vendor: &str,
    product_name: &str,
    phys_w: u32,
    phys_h: u32,
    mm_w: u32,
    mm_h: u32,
) -> bool {
    let internal =
        name.starts_with("eDP-") || name.starts_with("LVDS-") || name.starts_with("DSI-");
    if !internal {
        return false;
    }
    let apple_edid =
        make.eq_ignore_ascii_case("APP") || make.to_ascii_lowercase().contains("apple");
    let apple_dmi = sys_vendor.to_ascii_lowercase().contains("apple")
        && product_name.to_ascii_lowercase().contains("macbook");
    if !apple_edid && !apple_dmi {
        return false;
    }
    let hi_dpi = if mm_w > 0 && mm_h > 0 {
        let dpi_x = f64::from(phys_w) / (f64::from(mm_w) / 25.4);
        let dpi_y = f64::from(phys_h) / (f64::from(mm_h) / 25.4);
        dpi_x.max(dpi_y) >= 192.0
    } else {
        false
    };
    hi_dpi || phys_w >= 2200 || phys_h >= 1400
}

/// Chooses an initial per-output scale factor from connector type, EDID/DMI identity, pixel size,
/// and physical DPI. Apple MacBook Retina internal panels default to [`RETINA_MACBOOK_SCALE`].
#[allow(clippy::too_many_arguments)]
pub fn auto_scale_for_output_with_identity(
    name: &str,
    make: &str,
    sys_vendor: &str,
    product_name: &str,
    phys_w: u32,
    phys_h: u32,
    mm_w: u32,
    mm_h: u32,
) -> f64 {
    if is_macbook_retina_panel(
        name,
        make,
        sys_vendor,
        product_name,
        phys_w,
        phys_h,
        mm_w,
        mm_h,
    ) {
        return RETINA_MACBOOK_SCALE;
    }
    auto_scale_for_output(name, phys_w, phys_h, mm_w, mm_h)
}

pub(crate) fn auto_scale_for_host_output(
    name: &str,
    make: &str,
    phys_w: u32,
    phys_h: u32,
    mm_w: u32,
    mm_h: u32,
) -> f64 {
    let sys_vendor = read_dmi_field("sys_vendor");
    let product_name = read_dmi_field("product_name");
    auto_scale_for_output_with_identity(
        name,
        make,
        &sys_vendor,
        &product_name,
        phys_w,
        phys_h,
        mm_w,
        mm_h,
    )
}

/// Computes an automatic HiDPI scale factor from native pixel dimensions and physical panel size
/// (e.g. 2.0 for a 2560x1600 laptop eDP panel, 1.0 for standard 1080p monitors).
/// Chooses an initial per-output scale factor from connector type, pixel size, and physical DPI.
pub fn auto_scale_for_output(
    name: &str,
    phys_w: u32,
    phys_h: u32,
    mm_w: u32,
    mm_h: u32,
) -> f64 {
    if mm_w > 0 && mm_h > 0 {
        let dpi_x = f64::from(phys_w) / (f64::from(mm_w) / 25.4);
        let dpi_y = f64::from(phys_h) / (f64::from(mm_h) / 25.4);
        // Average both axes so cm-rounded EDID physical dimensions (e.g. 340x190mm for a
        // 15.6" 1080p panel) do not skew a single axis above the HiDPI threshold.
        let dpi = (dpi_x + dpi_y) * 0.5;
        if dpi >= 192.0 {
            return 2.0;
        }
        if dpi >= 160.0 {
            return 1.5;
        }
        if dpi >= 150.0 {
            return 1.25;
        }
    }
    let internal = name.starts_with("eDP-") || name.starts_with("LVDS-") || name.starts_with("DSI-");
    if internal && (phys_w >= 2200 || phys_h >= 1400) {
        2.0
    } else if phys_w >= 3840 && phys_h >= 2160 {
        2.0
    } else {
        1.0
    }
}

/// Computes logical output size in desktop points from physical mode pixels, scale, and transform.
pub(crate) fn logical_size_of(
    phys_w: u32,
    phys_h: u32,
    scale: f64,
    transform: OutputTransform,
) -> (i32, i32) {
    let scale = scale.clamp(0.5, 8.0);
    let (w, h) = if transform.is_rotated_90() {
        (phys_h, phys_w)
    } else {
        (phys_w, phys_h)
    };
    (
        (f64::from(w) / scale).round().max(1.0) as i32,
        (f64::from(h) / scale).round().max(1.0) as i32,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_scale_handles_retina_laptop_and_1080p_external() {
        // 13.3" 2560x1600 eDP panel (~227 DPI) -> 2.0x Retina.
        assert_eq!(auto_scale_for_output("eDP-1", 2560, 1600, 286, 179), 2.0);
        // 15.6" 1920x1080 laptop panel (both exact 344x193mm and cm-rounded 340x190mm) -> 1.0x.
        assert_eq!(auto_scale_for_output("eDP-1", 1920, 1080, 344, 193), 1.0);
        assert_eq!(auto_scale_for_output("eDP-1", 1920, 1080, 340, 190), 1.0);
        // 14" 1920x1080 laptop panel (~157 DPI) -> 1.25x.
        assert_eq!(auto_scale_for_output("eDP-1", 1920, 1080, 309, 174), 1.25);
        // 13.3" 1920x1080 laptop panel (~166 DPI) -> 1.5x.
        assert_eq!(auto_scale_for_output("eDP-1", 1920, 1080, 294, 165), 1.5);
        // 24" 1920x1080 external HDMI (~92 DPI) -> 1.0x.
        assert_eq!(auto_scale_for_output("HDMI-A-1", 1920, 1080, 527, 296), 1.0);
        // 27" 4K external without EDID mm -> 2.0x.
        assert_eq!(auto_scale_for_output("DP-1", 3840, 2160, 0, 0), 2.0);
        // Logical dimensions respect rotation & scale.
        assert_eq!(
            logical_size_of(2560, 1600, 2.0, OutputTransform::Normal),
            (1280, 800)
        );
        assert_eq!(
            logical_size_of(1920, 1080, 1.0, OutputTransform::Rotate90),
            (1080, 1920)
        );
    }

    #[test]
    fn auto_scale_selects_retina_fraction_for_macbook_internal_panels() {
        // 13.3" MacBook Pro (2560x1600, APP EDID) -> 5/3 (~167%) -> exact 1536x960.
        let mbp13 = auto_scale_for_output_with_identity(
            "eDP-1",
            "APP",
            "Apple Inc.",
            "MacBookPro14,1",
            2560,
            1600,
            290,
            180,
        );
        assert_eq!(mbp13, RETINA_MACBOOK_SCALE);
        assert_eq!(
            logical_size_of(2560, 1600, mbp13, OutputTransform::Normal),
            (1536, 960)
        );
        // 15" MacBook Pro (2880x1800, DMI fallback) -> 5/3 -> exact 1728x1080.
        let mbp15 = auto_scale_for_output_with_identity(
            "eDP-1",
            "Unknown",
            "Apple Inc.",
            "MacBookPro15,1",
            2880,
            1800,
            331,
            207,
        );
        assert_eq!(mbp15, RETINA_MACBOOK_SCALE);
        assert_eq!(
            logical_size_of(2880, 1800, mbp15, OutputTransform::Normal),
            (1728, 1080)
        );
        // Non-Retina MacBook Air (1440x900) stays 1.0x.
        assert_eq!(
            auto_scale_for_output_with_identity(
                "eDP-1",
                "APP",
                "Apple Inc.",
                "MacBookAir7,2",
                1440,
                900,
                286,
                179,
            ),
            1.0
        );
        // External 27" 4K monitor (~163 DPI) plugged into a MacBook uses generic 1.5x, not 5/3.
        assert_eq!(
            auto_scale_for_output_with_identity(
                "DP-1",
                "DEL",
                "Apple Inc.",
                "MacBookPro14,1",
                3840,
                2160,
                597,
                336,
            ),
            1.5
        );
        // Non-Apple 2560x1600 laptop panel keeps generic 2.0x.
        assert_eq!(
            auto_scale_for_output_with_identity(
                "eDP-1",
                "BOE",
                "LENOVO",
                "ThinkPad",
                2560,
                1600,
                286,
                179,
            ),
            2.0
        );
    }

    #[test]
    fn transform_roundtrip() {
        for name in [
            "normal",
            "90",
            "180",
            "270",
            "flipped",
            "flipped-90",
            "flipped-180",
            "flipped-270",
        ] {
            let parsed = OutputTransform::parse(name).expect(name);
            assert_eq!(parsed.as_str(), name);
        }
        assert_eq!(OutputTransform::parse("bad"), None);
    }
}
