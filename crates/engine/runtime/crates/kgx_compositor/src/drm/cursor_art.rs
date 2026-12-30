// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Original vector artwork for the built-in hardware cursors.
//!
//! Every shape is drawn in points on a 32 pt canvas and rasterised with `resvg` at the exact
//! scale of the display, so a 1.75× panel gets crisp anti-aliased edges instead of a scaled
//! bitmap. Black glyphs carry a white halo and a soft drop shadow so they read on any backdrop.

use kgx::CursorStyle;
use resvg::{tiny_skia, usvg};

/// Side of the drawing canvas, in points.
const CANVAS: f64 = 32.0;
/// Proportions the 32-unit SVG glyphs to match macOS's default pointer size (~14.5 pt with halo).
const ART_SCALE: f64 = 0.68;

const SHADOW: &str = r##"<filter id="s" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0.9" stdDeviation="0.9" flood-color="#000" flood-opacity="0.42"/></filter>"##;

/// The classic tilted arrow, tip at (4, 3).
const ARROW: &str = "M4 3 L4 19.4 L8.05 15.55 L10.65 21.55 L13.25 20.45 L10.7 14.55 L16.2 14.55 Z";

/// A black glyph: white halo stroked underneath, then the fill.
fn glyph(path: &str, halo: f64) -> String {
    format!(
        r##"<path d="{path}" fill="none" stroke="#fff" stroke-width="{halo}" stroke-linejoin="round" stroke-linecap="round"/><path d="{path}" fill="#121214"/>"##
    )
}

/// A line drawing in black with a white halo, such as the I-beam or the crosshair.
fn lines(path: &str) -> String {
    format!(
        r##"<path d="{path}" fill="none" stroke="#fff" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/><path d="{path}" fill="none" stroke="#121214" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>"##
    )
}

/// A white glove with a dark outline and creases, for the hand cursors.
fn glove(outline: &str, creases: &str) -> String {
    format!(
        r##"<path d="{outline}" fill="#fff" stroke="#121214" stroke-width="1.35" stroke-linejoin="round"/><path d="{creases}" fill="none" stroke="#121214" stroke-width="1.05" stroke-linecap="round"/>"##
    )
}

fn arrow_with_badge(badge: &str) -> String {
    format!("{}{badge}", glyph(ARROW, 2.6))
}

const DOUBLE_ARROW: &str = "M5.5 16 L10.6 10.9 L10.6 14.3 L21.4 14.3 L21.4 10.9 L26.5 16 L21.4 21.1 L21.4 17.7 L10.6 17.7 L10.6 21.1 Z";

const SPLIT_ARROW: &str = "M5 16 L9.8 11.2 L9.8 14.4 L13.6 14.4 L13.6 17.6 L9.8 17.6 L9.8 20.8 Z M27 16 L22.2 20.8 L22.2 17.6 L18.4 17.6 L18.4 14.4 L22.2 14.4 L22.2 11.2 Z M15.1 8.5 L16.9 8.5 L16.9 23.5 L15.1 23.5 Z";

fn rotated(body: String, degrees: f64) -> String {
    format!(r#"<g transform="rotate({degrees} 16 16)">{body}</g>"#)
}

/// The SVG body of `style` and its hotspot, in points.
fn artwork(style: CursorStyle) -> Option<(String, (f64, f64))> {
    let centre = (16.0, 16.0);
    let art = match style {
        CursorStyle::Hidden => return None,
        CursorStyle::Arrow => (glyph(ARROW, 2.6), (4.0, 3.0)),
        CursorStyle::IBeam => (
            lines("M12.4 7 Q16 7 16 9.6 Q16 7 19.6 7 M16 9.6 L16 22.4 M12.4 25 Q16 25 16 22.4 Q16 25 19.6 25"),
            centre,
        ),
        CursorStyle::IBeamCursorForVerticalLayout => (
            lines("M7 12.4 Q7 16 9.6 16 Q7 16 7 19.6 M9.6 16 L22.4 16 M25 12.4 Q25 16 22.4 16 Q25 16 25 19.6"),
            centre,
        ),
        CursorStyle::Crosshair => (lines("M16 6 L16 13.5 M16 18.5 L16 26 M6 16 L13.5 16 M18.5 16 L26 16"), centre),
        CursorStyle::PointingHand => (
            glove(
                "M12.1 15 L12.1 5.6 A1.55 1.55 0 0 1 15.2 5.6 L15.2 12.6 A1.5 1.5 0 0 1 18.2 13 L18.2 13.6 A1.5 1.5 0 0 1 21.2 14 L21.2 14.9 A1.35 1.35 0 0 1 23.9 15.3 L23.9 20.2 C23.9 23.3 22.4 25.2 20.9 26.3 L14.3 26.3 C13.3 24.9 11.7 23.3 10.4 21.7 L7.5 18.1 A1.65 1.65 0 0 1 10 16 Z",
                "M15.2 13 L15.2 16.4 M18.2 13.8 L18.2 16.8 M21.2 15 L21.2 17.3",
            ),
            (13.65, 4.2),
        ),
        CursorStyle::OpenHand => (
            glove(
                "M10.4 16.6 L10.4 8.6 A1.3 1.3 0 0 1 13 8.6 L13 14.2 L13.4 14.2 L13.4 6.9 A1.3 1.3 0 0 1 16 6.9 L16 14.2 L16.4 14.2 L16.4 7.9 A1.3 1.3 0 0 1 19 7.9 L19 14.6 L19.4 14.6 L19.4 10.4 A1.2 1.2 0 0 1 21.8 10.4 L21.8 20.4 C21.8 23.6 20.2 25.6 18.6 26.6 L13.6 26.6 C12.6 25.2 10.3 22.4 8.6 20 L6.7 17.2 A1.45 1.45 0 0 1 9 15.6 Z",
                "M13 15.4 L13 17.6 M16 15.4 L16 17.6 M19 15.6 L19 17.6",
            ),
            centre,
        ),
        CursorStyle::ClosedHand => (
            glove(
                "M10.6 15.6 A1.45 1.45 0 0 1 13.4 14.3 A1.45 1.45 0 0 1 16.2 13.9 A1.45 1.45 0 0 1 19 14.3 A1.35 1.35 0 0 1 21.7 15.3 L21.7 20.6 C21.7 23.7 20.1 25.6 18.5 26.6 L13.6 26.6 C12.4 25.1 10.9 23.2 10.6 21.2 Z",
                "M13.4 14.6 L13.4 17 M16.2 14.2 L16.2 16.8 M19 14.6 L19 17 M10.8 18.2 L13.8 18.2",
            ),
            centre,
        ),
        CursorStyle::ResizeLeft | CursorStyle::ResizeRight | CursorStyle::ResizeLeftRight => {
            (glyph(DOUBLE_ARROW, 2.6), centre)
        }
        CursorStyle::ResizeUp | CursorStyle::ResizeDown | CursorStyle::ResizeUpDown => {
            (rotated(glyph(DOUBLE_ARROW, 2.6), 90.0), centre)
        }
        CursorStyle::ResizeUpLeftDownRight => (rotated(glyph(DOUBLE_ARROW, 2.6), 45.0), centre),
        CursorStyle::ResizeUpRightDownLeft => (rotated(glyph(DOUBLE_ARROW, 2.6), -45.0), centre),
        CursorStyle::ResizeColumn => (glyph(SPLIT_ARROW, 2.6), centre),
        CursorStyle::ResizeRow => (rotated(glyph(SPLIT_ARROW, 2.6), 90.0), centre),
        CursorStyle::OperationNotAllowed => (
            arrow_with_badge(
                r##"<circle cx="21.5" cy="22" r="5.6" fill="#fff"/><circle cx="21.5" cy="22" r="4.3" fill="none" stroke="#e5383b" stroke-width="1.6"/><path d="M18.5 25 L24.5 19" stroke="#e5383b" stroke-width="1.6" stroke-linecap="round"/>"##,
            ),
            (4.0, 3.0),
        ),
        CursorStyle::DragCopy => (
            arrow_with_badge(
                r##"<circle cx="21.5" cy="22" r="5.6" fill="#fff"/><circle cx="21.5" cy="22" r="4.6" fill="#2bb24c"/><path d="M21.5 19.4 L21.5 24.6 M18.9 22 L24.1 22" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>"##,
            ),
            (4.0, 3.0),
        ),
        CursorStyle::DragLink => (
            arrow_with_badge(
                r##"<rect x="16.4" y="17" width="10" height="10" rx="2.4" fill="#fff"/><rect x="17.4" y="18" width="8" height="8" rx="1.8" fill="#121214"/><path d="M19.6 24 C19.6 21.4 21 20.4 23.6 20.4 M21.8 19 L23.6 20.4 L21.8 21.8" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>"##,
            ),
            (4.0, 3.0),
        ),
        CursorStyle::ContextualMenu => (
            arrow_with_badge(
                r##"<rect x="16.6" y="16.6" width="11" height="9.6" rx="2" fill="#fff"/><rect x="17.6" y="17.6" width="9" height="7.6" rx="1.4" fill="#121214"/><path d="M19.4 19.8 L24.8 19.8 M19.4 21.4 L24.8 21.4 M19.4 23 L24.8 23" stroke="#fff" stroke-width="0.9" stroke-linecap="round"/>"##,
            ),
            (4.0, 3.0),
        ),
    };
    Some(art)
}

/// Rasterises `style` at `scale` into a `width`×`height` premultiplied BGRA buffer (DRM
/// `ARGB8888`) and returns the hotspot in pixels, or `None` for a hidden cursor.
pub(crate) fn render(
    style: CursorStyle,
    scale: f64,
    width: u32,
    height: u32,
    bgra: &mut [u8],
) -> anyhow::Result<Option<(i32, i32)>> {
    let Some((body, (hx, hy))) = artwork(style) else {
        return Ok(None);
    };
    // Never larger than the buffer the hardware gives a cursor.
    let eff_scale = (scale * ART_SCALE).clamp(0.4, f64::from(width.min(height)) / CANVAS);
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS}" height="{CANVAS}" viewBox="0 0 {CANVAS} {CANVAS}"><defs>{SHADOW}</defs><g filter="url(#s)">{body}</g></svg>"#
    );
    let tree = usvg::Tree::from_str(&svg, &usvg::Options::default())?;
    let mut pixmap = tiny_skia::Pixmap::new(width, height)
        .ok_or_else(|| anyhow::anyhow!("cursor pixmap {width}x{height}"))?;
    let transform = tiny_skia::Transform::from_scale(eff_scale as f32, eff_scale as f32);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    for (src, dst) in pixmap.data().chunks_exact(4).zip(bgra.chunks_exact_mut(4)) {
        dst.copy_from_slice(&[src[2], src[1], src[0], src[3]]);
    }
    let hotspot = |point: f64| ((point * eff_scale).round() as i32).clamp(0, width.min(height) as i32 - 1);
    Ok(Some((hotspot(hx), hotspot(hy))))
}

#[cfg(test)]
mod tests {
    use super::*;

    const STYLES: [CursorStyle; 21] = [
        CursorStyle::Arrow,
        CursorStyle::IBeam,
        CursorStyle::Crosshair,
        CursorStyle::ClosedHand,
        CursorStyle::OpenHand,
        CursorStyle::PointingHand,
        CursorStyle::ResizeLeft,
        CursorStyle::ResizeRight,
        CursorStyle::ResizeLeftRight,
        CursorStyle::ResizeUp,
        CursorStyle::ResizeDown,
        CursorStyle::ResizeUpDown,
        CursorStyle::ResizeUpLeftDownRight,
        CursorStyle::ResizeUpRightDownLeft,
        CursorStyle::ResizeColumn,
        CursorStyle::ResizeRow,
        CursorStyle::IBeamCursorForVerticalLayout,
        CursorStyle::OperationNotAllowed,
        CursorStyle::DragLink,
        CursorStyle::DragCopy,
        CursorStyle::ContextualMenu,
    ];

    #[test]
    fn every_style_renders_antialiased_pixels_with_its_hotspot_inside() {
        for scale in [1.0, 1.75, 2.0] {
            for style in STYLES {
                let (w, h) = (128u32, 128u32);
                let mut buf = vec![0u8; (w * h * 4) as usize];
                let (hx, hy) = render(style, scale, w, h, &mut buf)
                    .expect("render")
                    .expect("visible style");
                let alphas: Vec<u8> = buf.chunks_exact(4).map(|px| px[3]).collect();
                let opaque = alphas.iter().filter(|a| **a == 255).count();
                let partial = alphas.iter().filter(|a| **a > 0 && **a < 255).count();
                assert!(opaque > 20, "{style:?} at {scale}x draws too little: {opaque}");
                assert!(partial > 20, "{style:?} at {scale}x has no anti-aliased edge");
                let extent = (CANVAS * scale * ART_SCALE).ceil() as i32;
                assert!(hx >= 0 && hy >= 0 && hx < extent && hy < extent, "{style:?} hotspot");
                // Premultiplied: no channel may exceed alpha.
                assert!(buf.chunks_exact(4).all(|px| px[0] <= px[3] && px[1] <= px[3] && px[2] <= px[3]));
            }
        }
    }

    #[test]
    fn the_arrow_tip_is_dark_and_hidden_draws_nothing() {
        let (w, h) = (128u32, 128u32);
        let mut buf = vec![0u8; (w * h * 4) as usize];
        let (hx, hy) = render(CursorStyle::Arrow, 2.0, w, h, &mut buf).unwrap().unwrap();
        assert_eq!((hx, hy), (5, 4));
        // Just inside the tip the glyph is dark and opaque.
        let i = (((hy + 3) as u32 * w + (hx + 1) as u32) * 4) as usize;
        assert!(buf[i + 3] > 200 && buf[i] < 80, "tip pixel {:?}", &buf[i..i + 4]);
        let mut empty = vec![0u8; (w * h * 4) as usize];
        assert!(render(CursorStyle::Hidden, 2.0, w, h, &mut empty).unwrap().is_none());
    }
}
