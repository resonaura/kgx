/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::fmt::Write as _;

use crate::scene::{ChartScene, DrawCommand, Paint, TextAlign};
use crate::theme::ThemeColor;

fn escape_xml(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn svg_color(color: &ThemeColor) -> String {
    format!("#{:02x}{:02x}{:02x}", color.r_u8(), color.g_u8(), color.b_u8())
}

fn fmt_f(v: f64) -> String {
    if (v - v.round()).abs() < 1e-4 {
        format!("{}", v.round() as i64)
    } else {
        format!("{v:.2}")
    }
}

fn paint_attrs(paint: &Option<Paint>) -> String {
    match paint {
        None => r#" fill="none""#.to_string(),
        Some(Paint::Solid(c)) => {
            if c.alpha() >= 0.999 {
                format!(r#" fill="{}""#, svg_color(c))
            } else {
                format!(r#" fill="{}" fill-opacity="{:.3}""#, svg_color(c), c.alpha())
            }
        }
        Some(Paint::Gradient(id)) => format!(r#" fill="url(#{id})""#),
    }
}

fn stroke_attrs(stroke: &Option<ThemeColor>, width: f64, dash: &[f64]) -> String {
    let Some(c) = stroke else {
        return String::new();
    };
    let mut out = format!(r#" stroke="{}" stroke-width="{}""#, svg_color(c), fmt_f(width));
    if c.alpha() < 0.999 {
        let _ = write!(out, r#" stroke-opacity="{:.3}""#, c.alpha());
    }
    if !dash.is_empty() {
        let joined: Vec<String> = dash.iter().map(|d| fmt_f(*d)).collect();
        let _ = write!(out, r#" stroke-dasharray="{}""#, joined.join(" "));
    }
    out
}

/// Renders a `ChartScene` to standalone SVG 1.1 markup.
pub fn render_svg(scene: &ChartScene) -> String {
    let mut out = String::with_capacity(scene.commands.len() * 96 + 512);
    let _ = writeln!(
        out,
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">"#,
        w = fmt_f(scene.width),
        h = fmt_f(scene.height),
    );

    let has_clips = scene
        .commands
        .iter()
        .any(|c| matches!(c, DrawCommand::ClipRect { .. }));
    if !scene.gradients.is_empty() || has_clips {
        out.push_str("<defs>\n");
        for g in &scene.gradients {
            let _ = writeln!(
                out,
                r#"<linearGradient id="{}" gradientUnits="userSpaceOnUse" x1="{}" y1="{}" x2="{}" y2="{}">"#,
                escape_xml(&g.id),
                fmt_f(g.x1),
                fmt_f(g.y1),
                fmt_f(g.x2),
                fmt_f(g.y2),
            );
            for s in &g.stops {
                let _ = writeln!(
                    out,
                    r#"<stop offset="{:.1}%" stop-color="{}" stop-opacity="{:.3}"/>"#,
                    s.offset * 100.0,
                    svg_color(&s.color),
                    s.color.alpha(),
                );
            }
            out.push_str("</linearGradient>\n");
        }
        for cmd in &scene.commands {
            if let DrawCommand::ClipRect {
                id,
                x,
                y,
                width,
                height,
                radius,
            } = cmd
            {
                let _ = writeln!(
                    out,
                    r#"<clipPath id="{}"><rect x="{}" y="{}" width="{}" height="{}" rx="{}"/></clipPath>"#,
                    escape_xml(id),
                    fmt_f(*x),
                    fmt_f(*y),
                    fmt_f(*width),
                    fmt_f(*height),
                    fmt_f(*radius),
                );
            }
        }
        out.push_str("</defs>\n");
    }

    let sans = escape_xml(&scene.font_sans);
    let mono = escape_xml(&scene.font_mono);

    for cmd in &scene.commands {
        match cmd {
            DrawCommand::Rect {
                x,
                y,
                width,
                height,
                radius,
                fill,
                stroke,
                stroke_width,
            } => {
                let rx = if *radius > 0.01 {
                    format!(r#" rx="{}""#, fmt_f(*radius))
                } else {
                    String::new()
                };
                let _ = writeln!(
                    out,
                    r#"<rect x="{}" y="{}" width="{}" height="{}"{}{}{}/>"#,
                    fmt_f(*x),
                    fmt_f(*y),
                    fmt_f(*width),
                    fmt_f(*height),
                    rx,
                    paint_attrs(fill),
                    stroke_attrs(stroke, *stroke_width, &[]),
                );
            }
            DrawCommand::Line {
                x1,
                y1,
                x2,
                y2,
                stroke,
                stroke_width,
                dash,
            } => {
                let _ = writeln!(
                    out,
                    r#"<line x1="{}" y1="{}" x2="{}" y2="{}"{}/>"#,
                    fmt_f(*x1),
                    fmt_f(*y1),
                    fmt_f(*x2),
                    fmt_f(*y2),
                    stroke_attrs(&Some(stroke.clone()), *stroke_width, dash),
                );
            }
            DrawCommand::Polyline {
                points,
                fill,
                stroke,
                stroke_width,
                dash,
                closed,
            } => {
                if points.is_empty() {
                    continue;
                }
                let mut d = String::with_capacity(points.len() * 14);
                for (i, &(x, y)) in points.iter().enumerate() {
                    if i == 0 {
                        let _ = write!(d, "M{} {}", fmt_f(x), fmt_f(y));
                    } else {
                        let _ = write!(d, " L{} {}", fmt_f(x), fmt_f(y));
                    }
                }
                if *closed {
                    d.push('Z');
                }
                let _ = writeln!(
                    out,
                    r#"<path d="{}" stroke-linecap="round" stroke-linejoin="round"{}{}/>"#,
                    d,
                    paint_attrs(fill),
                    stroke_attrs(stroke, *stroke_width, dash),
                );
            }
            DrawCommand::Circle {
                cx,
                cy,
                r,
                fill,
                stroke,
                stroke_width,
            } => {
                let fill_paint = fill.clone().map(Paint::Solid);
                let _ = writeln!(
                    out,
                    r#"<circle cx="{}" cy="{}" r="{}"{}{}/>"#,
                    fmt_f(*cx),
                    fmt_f(*cy),
                    fmt_f(*r),
                    paint_attrs(&fill_paint),
                    stroke_attrs(stroke, *stroke_width, &[]),
                );
            }
            DrawCommand::Text {
                x,
                y,
                text,
                fill,
                size,
                weight,
                mono: is_mono,
                align,
                rotate_deg,
            } => {
                let anchor = match align {
                    TextAlign::Left => "start",
                    TextAlign::Center => "middle",
                    TextAlign::Right => "end",
                };
                let transform = rotate_deg
                    .map(|deg| format!(r#" transform="rotate({} {} {})""#, fmt_f(deg), fmt_f(*x), fmt_f(*y)))
                    .unwrap_or_default();
                let opacity = if fill.alpha() < 0.999 {
                    format!(r#" fill-opacity="{:.3}""#, fill.alpha())
                } else {
                    String::new()
                };
                let _ = writeln!(
                    out,
                    r#"<text x="{}" y="{}" font-family="{}" font-size="{}" font-weight="{}" text-anchor="{}" fill="{}"{}{}>{}</text>"#,
                    fmt_f(*x),
                    fmt_f(*y),
                    if *is_mono { &mono } else { &sans },
                    fmt_f(*size),
                    weight,
                    anchor,
                    svg_color(fill),
                    opacity,
                    transform,
                    escape_xml(text),
                );
            }
            DrawCommand::ClipRect { id, .. } => {
                let _ = writeln!(out, r#"<g clip-path="url(#{})">"#, escape_xml(id));
            }
            DrawCommand::ClipPop => {
                out.push_str("</g>\n");
            }
        }
    }

    out.push_str("</svg>\n");
    out
}
