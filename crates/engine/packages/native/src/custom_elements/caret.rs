//! `<caret>`: the caret of the text editors for editors that are written outside the engine.
//!
//! It takes the same `theme` as `<input>`, so one style decides how every caret looks. It has no
//! width: put it between two letters, and give another `beat` when the person types or moves it,
//! so that it does not vanish in that moment.

use std::time::Duration;

use kgx::{
    canvas, div, fill, point, prelude::*, px, size, Bounds, Entity, PaintQuad, Pixels, Point,
    Task, Window,
};
use web_time::Instant;

use super::{custom_surface, CustomElement, CustomElementFactory, CustomRenderContext};
use crate::caret::{CaretStyle, CaretVariant};
use crate::theme::Theme;

/// Outer-to-inner halo shells: `(share of glow radius, share of glow opacity)`.
const GLOW_LAYERS: [(f32, f32); 8] = [(1.0, 0.025), (0.88, 0.03), (0.76, 0.04), (0.64, 0.05), (0.52, 0.06), (0.40, 0.07), (0.28, 0.09), (0.16, 0.11)];

/// Build the caret paint quads for the active style at a given opacity and
/// prismatic clock. Returns outer halo layers first and the core bar last.
pub(super) fn caret_quads(
    origin: Point<Pixels>,
    line_height: Pixels,
    style: &CaretStyle,
    theme_caret: kgx::Hsla,
    light_appearance: bool,
    opacity: f32,
    prismatic_elapsed_ms: f64,
) -> Vec<PaintQuad> {
    let opacity = opacity.clamp(0.0, 1.0);
    if opacity <= 0.001 {
        return Vec::new();
    }
    let bounds = Bounds::new(origin, size(px(style.width), line_height));
    let radius = px(style.resolved_radius());
    let mut quads = Vec::new();
    match style.variant {
        CaretVariant::Plain => {
            let color = style.resolved_color(theme_caret).opacity(opacity);
            quads.push(fill(bounds, color).corner_radii(radius));
        }
        CaretVariant::Glow => {
            let color = style.resolved_color(theme_caret);
            let glow = style.resolved_glow_color(theme_caret);
            push_glow_quads(&mut quads, bounds, radius, glow, None, style, opacity);
            quads.push(fill(bounds, color.opacity(opacity)).corner_radii(radius));
        }
        CaretVariant::Prismatic => {
            let (top, bottom) = style.prismatic_colors(light_appearance, prismatic_elapsed_ms);
            push_glow_quads(&mut quads, bounds, radius, top, Some(bottom), style, opacity);
            push_prismatic_details(&mut quads, bounds, radius, top, bottom, style, opacity);
            quads.push(fill(bounds, style.resolved_color(theme_caret).opacity(opacity)).corner_radii(radius));
        }
    }
    quads
}

fn push_prismatic_details(
  quads: &mut Vec<PaintQuad>,
  bounds: Bounds<Pixels>,
  radius: Pixels,
  top: kgx::Hsla,
  bottom: kgx::Hsla,
  style: &CaretStyle,
  opacity: f32,
  ) {
    if style.glow_radius <= 0.0 || style.glow_intensity <= 0.0 || opacity <= 0.0 { return; }
    for (direction, color) in [(-1.0, top), (1.0, bottom)] {
        let expand = px(style.glow_radius * 0.55);
        let shift = px(style.glow_radius * direction * 0.24);
        let lobe = Bounds::new(point(bounds.origin.x + shift - expand, bounds.origin.y - expand), size(bounds.size.width + expand * 2.0, bounds.size.height + expand * 2.0));
        let alpha = (style.glow_intensity * opacity * 0.035).clamp(0.0, 1.0);
        quads.push(fill(lobe, color.opacity(alpha)).corner_radii(radius + expand));

    }
    let spread = style.glow_radius * 0.65;
    for i in 0..20 {
      let x = ((i * 37 % 101) as f32 / 100.0 - 0.5) * 2.0;
      let y = (i * 61 % 101) as f32 / 100.0;
      let fade = (1.0 - x.abs()).max(0.0);
      let dot = Bounds::new(point(bounds.origin.x + bounds.size.width * 0.5 + px(x * spread), bounds.origin.y + bounds.size.height * y), size(px(0.65), px(0.65)));
      let color = if y < 0.5 { top } else { bottom };
      let alpha = (style.glow_intensity * opacity * fade * 0.045).clamp(0.0, 1.0);
      quads.push(fill(dot, color.opacity(alpha)).corner_radii(px(0.32)));

  }
}

fn push_glow_quads(
    quads: &mut Vec<PaintQuad>,
    bounds: Bounds<Pixels>,
    radius: Pixels,
    glow: kgx::Hsla,
    glow_bottom: Option<kgx::Hsla>,
    style: &CaretStyle,
    opacity: f32,
) {
    if style.glow_radius <= 0.0 || style.glow_intensity <= 0.0 || opacity <= 0.0 {
        return;
    }
    let radius_f = f32::from(radius);
    for (spread, weight) in GLOW_LAYERS {
        let expand_f = style.glow_radius * spread;
        let strength = (style.glow_intensity * weight * opacity).clamp(0.0, 1.0);
        if strength <= 0.0005 {
            continue;
        }
        let expand = px(expand_f);
        let expanded = Bounds::new(
            point(bounds.origin.x - expand, bounds.origin.y - expand),
            size(
                bounds.size.width + expand * 2.0,
                bounds.size.height + expand * 2.0,
            ),
        );
        let quad = match glow_bottom {
          Some(bottom) => fill(
              expanded,
              kgx::linear_gradient(
                  style.angle,
                  kgx::linear_color_stop(glow.opacity(strength), 0.0),
                  kgx::linear_color_stop(bottom.opacity(strength), 1.0),
              ).color_space(kgx::ColorSpace::Oklab),
          ),
          None => fill(expanded, glow.opacity(strength)),
        };
        quads.push(quad.corner_radii(px(radius_f + expand_f)));
    }
}

pub struct CaretFactory;

impl CustomElementFactory for CaretFactory {
    fn element_type(&self) -> &str {
        "caret"
    }

    fn create(&self, _id: u64) -> Box<dyn CustomElement> {
        Box::new(CaretElement::default())
    }
}

struct CaretElement {
    look: CaretLook,
    beat: f64,
    /// The beat the picture has followed.
    followed: f64,
    view: Option<Entity<CaretView>>,
}

#[derive(Clone, PartialEq)]
struct CaretLook {
    style: CaretStyle,
    color: kgx::Hsla,
    light: bool,
    font_size: f32,
    line_height: f32,
}

impl Default for CaretElement {
    fn default() -> Self {
        let theme = Theme::default();
        Self {
            look: CaretLook {
                color: theme.caret,
                light: theme.is_light(),
                style: theme.caret_style,
                font_size: 14.0,
                line_height: 20.0,
            },
            beat: 0.0,
            followed: 0.0,
            view: None,
        }
    }
}

/// An entity of its own, so that a breath of the caret repaints nothing else.
struct CaretView {
    look: CaretLook,
    since: Instant,
    born: Instant,
    /// The next change; a new one takes the place of the one before.
    wake: Option<Task<()>>,
}

/// Paints the entity of a caret again after a while. It holds nothing alive.
pub(super) fn wake_in<T: 'static>(wait: Duration, cx: &mut kgx::Context<T>) -> Task<()> {
    cx.spawn(async move |entity, cx| {
        cx.background_executor().timer(wait).await;
        entity.update(cx, |_, cx| cx.notify()).ok();
    })
}

impl kgx::Render for CaretView {
    fn render(&mut self, _: &mut Window, cx: &mut kgx::Context<Self>) -> impl IntoElement {
        let view = cx.entity();
        canvas(
            |_, _, _| (),
            move |bounds, (), window, cx| {
                let reduce_motion = cx.reduce_motion();
                let CaretView { look, since, born, .. } = view.read(cx);
                let (style, rise, height) = look.style.fitted(look.font_size, look.line_height);
                let quads = caret_quads(
                    point(
                        bounds.origin.x - px(style.width * 0.5),
                        bounds.origin.y + px(rise),
                    ),
                    px(height),
                    &style,
                    look.color,
                    look.light,
                    style.opacity_at(since.elapsed().as_secs_f64() * 1000.0, reduce_motion),
                    born.elapsed().as_secs_f64() * 1000.0,
                );
                for quad in quads {
                    window.paint_quad(quad);
                }
                let wait = style.next_change(since.elapsed().as_secs_f64() * 1000.0, reduce_motion);
                view.update(cx, |view, cx| view.wake = wait.map(|wait| wake_in(wait, cx)));
            },
        )
        .size_full()
    }
}

fn length(value: &serde_json::Value, or: f32) -> f32 {
    value
        .as_f64()
        .map(|value| value as f32)
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(or)
}

impl CustomElement for CaretElement {
    fn render(
        &mut self,
        ctx: CustomRenderContext,
        _window: &mut Window,
        cx: &mut kgx::Context<crate::renderer::KazumiGXView>,
    ) -> kgx::AnyElement {
        let look = &self.look;
        let view = self
            .view
            .get_or_insert_with(|| {
                let now = cx.background_executor().now();
                let look = look.clone();
                cx.new(|_| CaretView {
                    look,
                    since: now,
                    born: now,
                    wake: None,
                })
            })
            .clone();
        let moved = self.followed != self.beat;
        self.followed = self.beat;
        view.update(cx, |view, cx| {
            if moved {
                view.since = cx.background_executor().now();
            }
            if moved || view.look != *look {
                view.look = look.clone();
                cx.notify();
            }
        });
        let id = kgx::SharedString::from(format!("__kazumigx_caret_{}", ctx.id));
        custom_surface(div().id(id), &ctx)
            .w(px(0.0))
            .h(px(look.line_height))
            .flex_none()
            .child(view)
            .into_any_element()
    }

    fn set_prop(&mut self, key: &str, value: serde_json::Value) {
        match key {
            "fontSize" => self.look.font_size = length(&value, 14.0),
            "lineHeight" => self.look.line_height = length(&value, 20.0),
            "beat" => self.beat = value.as_f64().unwrap_or(0.0),
            "theme" => {
                let theme = Theme::from_prop(Some(&value));
                self.look.color = theme.caret;
                self.look.light = theme.is_light();
                self.look.style = theme.caret_style;
            }
            _ => {}
        }
    }

    fn supported_props(&self) -> &'static [&'static str] {
        &["fontSize", "lineHeight", "beat", "theme"]
    }

    fn supported_events(&self) -> &'static [&'static str] {
        &[]
    }

    fn destroy(&mut self) {
        self.view = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caret_quads_plain_glow_and_prismatic() {
        let origin = point(px(10.0), px(4.0));
        let line_height = px(20.0);
        let theme_caret: kgx::Hsla = kgx::rgba(0x22c55eff).into();

        let plain = CaretStyle {
            variant: CaretVariant::Plain,
            ..CaretStyle::default()
        };
        let quads = caret_quads(origin, line_height, &plain, theme_caret, false, 0.5, 0.0);
        assert_eq!(quads.len(), 1);
        assert_eq!(quads[0].bounds.origin, origin);
        assert_eq!(quads[0].bounds.size, size(px(2.0), line_height));
        assert_eq!(
            quads[0].background.as_solid(),
            Some(theme_caret.opacity(0.5))
        );
        assert_eq!(quads[0].corner_radii, kgx::Corners::all(px(1.0)));

        let glow = CaretStyle {
            variant: CaretVariant::Glow,
            ..CaretStyle::default()
        };
        let quads = caret_quads(origin, line_height, &glow, theme_caret, false, 1.0, 0.0);
        assert!(quads.len() > 1);
        let core = quads.last().unwrap();
        assert_eq!(core.background.as_solid(), Some(theme_caret));
        let halo = &quads[0];
        assert!(halo.bounds.size.width > core.bounds.size.width);
        assert!(halo.background.as_solid().unwrap().a < theme_caret.a);

        let prismatic = CaretStyle {
            variant: CaretVariant::Prismatic,
            animation: crate::caret::CaretAnimation::Steady,
            ..CaretStyle::default()
        };
        let quads = caret_quads(
            origin,
            line_height,
            &prismatic,
            theme_caret,
            false,
            1.0,
            0.0,
        );
        assert!(quads.len() > 1);
        assert!(quads[..quads.len() - 1].iter().any(|quad| quad.background.as_solid().is_none()));
        assert_eq!(quads.iter().filter(|quad| quad.bounds.size == size(px(0.65), px(0.65))).count(), 20);
        assert_eq!(quads.last().unwrap().bounds.size.width, px(2.0));
        assert_eq!(quads.last().unwrap().background.as_solid(), Some(theme_caret));

        let blink_off = CaretStyle {
            variant: CaretVariant::Plain,
            animation: crate::caret::CaretAnimation::Blink,
            period_ms: 1000.0,
            ..CaretStyle::default()
        };
        assert!(caret_quads(
            origin,
            line_height,
            &blink_off,
            theme_caret,
            false,
            0.0,
            0.0
        )
        .is_empty());
    }

    #[test]
    fn the_caret_element_reads_its_letters_and_the_theme_of_inputs() {
        let mut caret = CaretElement::default();
        caret.set_prop("fontSize", serde_json::json!(28));
        caret.set_prop("lineHeight", serde_json::json!(-4));
        caret.set_prop(
            "theme",
            serde_json::json!({ "caret": "#22c55e", "caretStyle": { "variant": "glow", "width": 3 } }),
        );
        assert_eq!(caret.look.font_size, 28.0);
        assert_eq!(caret.look.line_height, 20.0);
        assert_eq!(caret.look.color, kgx::rgba(0x22c55eff).into());
        assert_eq!(caret.look.style.variant, CaretVariant::Glow);
        assert_eq!(caret.look.style.width, 3.0);
    }
}
