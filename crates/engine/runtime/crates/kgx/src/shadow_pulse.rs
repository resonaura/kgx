//! Time-driven easing for `Style::shadow_pulse`, and per-side border painting.

use std::{borrow::Cow, sync::OnceLock};

use web_time::Instant;

use crate::{
    BorderColors, BorderStyle, BoxShadow, Bounds, Corners, Edges, Hsla, Pixels, Rgba,
    ShadowPulse, Window, quad,
};

/// One clock for every pulse, so elements pulsing together stay in step.
fn origin() -> Instant {
    static ORIGIN: OnceLock<Instant> = OnceLock::new();
    *ORIGIN.get_or_init(Instant::now)
}

/// Where a pulse of `period_ms` stands `elapsed_ms` after the clock started: 0 at its own
/// shadows, 1 at the pulse's, eased in and out at both ends.
pub(crate) fn pulse_phase(elapsed_ms: f64, period_ms: f32) -> f32 {
    let period = f64::from(period_ms.max(1.0));
    let u = (elapsed_ms.max(0.0) % (2.0 * period)) / period;
    let swing = if u <= 1.0 { u } else { 2.0 - u };
    (0.5 - 0.5 * (std::f64::consts::PI * swing).cos()) as f32
}

fn lerp_color(a: Hsla, b: Hsla, t: f32) -> Hsla {
    let (a, b) = (Rgba::from(a), Rgba::from(b));
    Hsla::from(Rgba {
        r: a.r + (b.r - a.r) * t,
        g: a.g + (b.g - a.g) * t,
        b: a.b + (b.b - a.b) * t,
        a: a.a + (b.a - a.a) * t,
    })
}

fn lerp_px(a: Pixels, b: Pixels, t: f32) -> Pixels {
    a + (b - a) * t
}

/// A shadow with no colour, standing in for the missing end of a pair.
fn faded(shadow: &BoxShadow) -> BoxShadow {
    let mut out = shadow.clone();
    out.color.a = 0.0;
    out
}

/// Blends two shadow lists pairwise. A shadow present at one end only fades in or out.
pub(crate) fn blend_shadows(from: &[BoxShadow], to: &[BoxShadow], t: f32) -> Vec<BoxShadow> {
    (0..from.len().max(to.len()))
        .map(|i| {
            let a = from.get(i).cloned().unwrap_or_else(|| faded(&to[i]));
            let b = to.get(i).cloned().unwrap_or_else(|| faded(&from[i]));
            BoxShadow {
                color: lerp_color(a.color, b.color, t),
                offset: crate::point(
                    lerp_px(a.offset.x, b.offset.x, t),
                    lerp_px(a.offset.y, b.offset.y, t),
                ),
                blur_radius: lerp_px(a.blur_radius, b.blur_radius, t),
                spread_radius: lerp_px(a.spread_radius, b.spread_radius, t),
                inset: if t < 0.5 { a.inset } else { b.inset },
            }
        })
        .collect()
}

/// The shadows to paint this frame. A pulsing element asks for the next frame.
pub(crate) fn painted_shadows<'a>(
    own: &'a [BoxShadow],
    pulse: Option<&ShadowPulse>,
    window: &mut Window,
) -> Cow<'a, [BoxShadow]> {
    let Some(pulse) = pulse else {
        return Cow::Borrowed(own);
    };
    window.request_animation_frame();
    // Cached subtree paint would replay this frame's shadows; a new epoch keeps the next frame live.
    crate::bump_active_style_epoch();
    let elapsed = origin().elapsed().as_secs_f64() * 1000.0;
    Cow::Owned(blend_shadows(own, &pulse.shadows, pulse_phase(elapsed, pulse.period_ms)))
}

/// Paints each visible side as its own quad, so every side keeps its own colour.
pub(crate) fn paint_border_sides(
    window: &mut Window,
    bounds: Bounds<Pixels>,
    corner_radii: Corners<Pixels>,
    smoothing: f32,
    widths: Edges<Pixels>,
    colors: BorderColors,
    style: BorderStyle,
) {
    let zero = Pixels::ZERO;
    let sides = [
        (colors.top, Edges { top: widths.top, right: zero, bottom: zero, left: zero }),
        (colors.right, Edges { top: zero, right: widths.right, bottom: zero, left: zero }),
        (colors.bottom, Edges { top: zero, right: zero, bottom: widths.bottom, left: zero }),
        (colors.left, Edges { top: zero, right: zero, bottom: zero, left: widths.left }),
    ];
    for (color, side) in sides {
        if color.is_transparent() || !side.any(|width| *width > zero) {
            continue;
        }
        let mut background = color;
        background.a = 0.;
        window.paint_quad(
            quad(bounds, corner_radii, background, side, color, style).corner_smoothing(smoothing),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{hsla, px};

    #[test]
    fn phase_eases_out_and_back() {
        assert_eq!(pulse_phase(0.0, 1000.0), 0.0);
        assert!((pulse_phase(500.0, 1000.0) - 0.5).abs() < 1e-6);
        assert!((pulse_phase(1000.0, 1000.0) - 1.0).abs() < 1e-6);
        assert!((pulse_phase(1500.0, 1000.0) - 0.5).abs() < 1e-6);
        assert!(pulse_phase(2000.0, 1000.0).abs() < 1e-6);
    }

    #[test]
    fn blend_pairs_shadows_and_fades_the_unpaired() {
        let a = BoxShadow::new(px(0.), px(0.), hsla(0., 0., 1., 1.)).blur_radius(px(3.));
        let b = BoxShadow::new(px(0.), px(0.), hsla(0., 0., 1., 1.)).blur_radius(px(1.));
        let mid = blend_shadows(&[a.clone()], &[b, a.clone()], 0.5);
        assert_eq!(mid.len(), 2);
        assert_eq!(mid[0].blur_radius, px(2.));
        assert!((mid[1].color.a - 0.5).abs() < 1e-3);
    }
}
