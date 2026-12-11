/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Pure-Rust vector PDF 1.4 writer for `ChartScene`.
//! Emits crisp vector shapes, Bezier rounded corners, transparency graphics states,
//! and standard PDF Type1 fonts (Helvetica / Helvetica-Bold / Courier) with exact xref offsets.

use std::collections::BTreeMap;
use std::fmt::Write as _;

use crate::scene::{ChartScene, DrawCommand, Paint, TextAlign};
use crate::theme::ThemeColor;

fn pdf_rgb(c: &ThemeColor) -> String {
    format!(
        "{:.4} {:.4} {:.4}",
        f64::from(c.r_u8()) / 255.0,
        f64::from(c.g_u8()) / 255.0,
        f64::from(c.b_u8()) / 255.0
    )
}

fn escape_pdf_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\\' => out.push_str("\\\\"),
            '—' | '–' => out.push('-'),
            '²' => out.push_str("^2"),
            c if c.is_ascii() && (c as u32) >= 0x20 => out.push(c),
            _ => out.push(' '),
        }
    }
    out
}

fn approx_text_width(text: &str, size: f64, mono: bool) -> f64 {
    let factor = if mono { 0.6 } else { 0.52 };
    text.chars().count() as f64 * size * factor
}

struct AlphaStates {
    by_bucket: BTreeMap<u8, String>,
}

impl AlphaStates {
    fn new() -> Self {
        Self {
            by_bucket: BTreeMap::new(),
        }
    }

    fn name_for(&mut self, alpha: f64) -> String {
        let bucket = (alpha.clamp(0.0, 1.0) * 100.0).round() as u8;
        self.by_bucket
            .entry(bucket)
            .or_insert_with(|| format!("GS{bucket}"))
            .clone()
    }
}

fn resolve_paint_color(scene: &ChartScene, paint: &Paint) -> Option<ThemeColor> {
    match paint {
        Paint::Solid(c) => Some(c.clone()),
        Paint::Gradient(id) => scene
            .gradients
            .iter()
            .find(|g| &g.id == id)
            .and_then(|g| g.stops.first().map(|s| s.color.with_alpha(s.color.alpha() * 0.7))),
    }
}

fn push_rounded_rect(stream: &mut String, x: f64, y: f64, w: f64, h: f64, r: f64, page_h: f64) {
    let r = r.min(w * 0.5).min(h * 0.5).max(0.0);
    let y_bot = page_h - (y + h);
    if r <= 0.1 {
        let _ = writeln!(stream, "{x:.2} {y_bot:.2} {w:.2} {h:.2} re");
        return;
    }
    let k = 0.5522847498 * r;
    let x0 = x;
    let x1 = x + w;
    let y0 = y_bot;
    let y1 = y_bot + h;

    let _ = writeln!(stream, "{:.2} {:.2} m", x0 + r, y0);
    let _ = writeln!(stream, "{:.2} {:.2} l", x1 - r, y0);
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        x1 - r + k,
        y0,
        x1,
        y0 + r - k,
        x1,
        y0 + r
    );
    let _ = writeln!(stream, "{:.2} {:.2} l", x1, y1 - r);
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        x1,
        y1 - r + k,
        x1 - r + k,
        y1,
        x1 - r,
        y1
    );
    let _ = writeln!(stream, "{:.2} {:.2} l", x0 + r, y1);
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        x0 + r - k,
        y1,
        x0,
        y1 - r + k,
        x0,
        y1 - r
    );
    let _ = writeln!(stream, "{:.2} {:.2} l", x0, y0 + r);
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        x0,
        y0 + r - k,
        x0 + r - k,
        y0,
        x0 + r,
        y0
    );
    stream.push_str("h\n");
}

fn push_circle(stream: &mut String, cx: f64, cy: f64, r: f64, page_h: f64) {
    let py = page_h - cy;
    let k = 0.5522847498 * r;
    let _ = writeln!(stream, "{:.2} {:.2} m", cx + r, py);
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        cx + r,
        py + k,
        cx + k,
        py + r,
        cx,
        py + r
    );
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        cx - k,
        py + r,
        cx - r,
        py + k,
        cx - r,
        py
    );
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        cx - r,
        py - k,
        cx - k,
        py - r,
        cx,
        py - r
    );
    let _ = writeln!(
        stream,
        "{:.2} {:.2} {:.2} {:.2} {:.2} {:.2} c",
        cx + k,
        py - r,
        cx + r,
        py - k,
        cx + r,
        py
    );
    stream.push_str("h\n");
}

/// Renders a `ChartScene` to standalone vector PDF 1.4 bytes.
pub fn render_pdf(scene: &ChartScene) -> Vec<u8> {
    let w = scene.width;
    let h = scene.height;
    let mut stream = String::with_capacity(scene.commands.len() * 80 + 256);
    let mut alphas = AlphaStates::new();
    let opaque_gs = alphas.name_for(1.0);
    let _ = writeln!(stream, "/{opaque_gs} gs");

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
                let fill_col = fill.as_ref().and_then(|p| resolve_paint_color(scene, p));
                if let Some(c) = &fill_col {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(stream, "/{gs} gs {} rg", pdf_rgb(c));
                    push_rounded_rect(&mut stream, *x, *y, *width, *height, *radius, h);
                    stream.push_str("f\nQ\n");
                }
                if let Some(c) = stroke {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(
                        stream,
                        "/{gs} gs {} RG {:.2} w",
                        pdf_rgb(c),
                        stroke_width
                    );
                    push_rounded_rect(&mut stream, *x, *y, *width, *height, *radius, h);
                    stream.push_str("S\nQ\n");
                }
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
                stream.push_str("q\n");
                let gs = alphas.name_for(stroke.alpha());
                let _ = writeln!(stream, "/{gs} gs {} RG {:.2} w 1 J", pdf_rgb(stroke), stroke_width);
                if !dash.is_empty() {
                    let ds: Vec<String> = dash.iter().map(|d| format!("{d:.2}")).collect();
                    let _ = writeln!(stream, "[{}] 0 d", ds.join(" "));
                }
                let _ = writeln!(
                    stream,
                    "{:.2} {:.2} m {:.2} {:.2} l S",
                    x1,
                    h - y1,
                    x2,
                    h - y2
                );
                stream.push_str("Q\n");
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
                let emit_path = |s: &mut String| {
                    for (i, &(px, py)) in points.iter().enumerate() {
                        if i == 0 {
                            let _ = writeln!(s, "{:.2} {:.2} m", px, h - py);
                        } else {
                            let _ = writeln!(s, "{:.2} {:.2} l", px, h - py);
                        }
                    }
                    if *closed {
                        s.push_str("h\n");
                    }
                };
                if let Some(c) = fill.as_ref().and_then(|p| resolve_paint_color(scene, p)) {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(stream, "/{gs} gs {} rg", pdf_rgb(&c));
                    emit_path(&mut stream);
                    stream.push_str("f\nQ\n");
                }
                if let Some(c) = stroke {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(
                        stream,
                        "/{gs} gs {} RG {:.2} w 1 J 1 j",
                        pdf_rgb(c),
                        stroke_width
                    );
                    if !dash.is_empty() {
                        let ds: Vec<String> = dash.iter().map(|d| format!("{d:.2}")).collect();
                        let _ = writeln!(stream, "[{}] 0 d", ds.join(" "));
                    }
                    emit_path(&mut stream);
                    stream.push_str("S\nQ\n");
                }
            }
            DrawCommand::Circle {
                cx,
                cy,
                r,
                fill,
                stroke,
                stroke_width,
            } => {
                if let Some(c) = fill {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(stream, "/{gs} gs {} rg", pdf_rgb(c));
                    push_circle(&mut stream, *cx, *cy, *r, h);
                    stream.push_str("f\nQ\n");
                }
                if let Some(c) = stroke {
                    stream.push_str("q\n");
                    let gs = alphas.name_for(c.alpha());
                    let _ = writeln!(stream, "/{gs} gs {} RG {:.2} w", pdf_rgb(c), stroke_width);
                    push_circle(&mut stream, *cx, *cy, *r, h);
                    stream.push_str("S\nQ\n");
                }
            }
            DrawCommand::Text {
                x,
                y,
                text,
                fill,
                size,
                weight,
                mono,
                align,
                rotate_deg,
            } => {
                stream.push_str("q\n");
                let gs = alphas.name_for(fill.alpha());
                let font = if *mono {
                    "F3"
                } else if *weight >= 600 {
                    "F2"
                } else {
                    "F1"
                };
                let tw = approx_text_width(text, *size, *mono);
                let dx = match align {
                    TextAlign::Left => 0.0,
                    TextAlign::Center => -tw * 0.5,
                    TextAlign::Right => -tw,
                };
                let py = h - y;
                let _ = writeln!(stream, "/{gs} gs {} rg BT /{font} {:.2} Tf", pdf_rgb(fill), size);
                if let Some(deg) = rotate_deg {
                    let rad = (-deg).to_radians();
                    let cos = rad.cos();
                    let sin = rad.sin();
                    let tx = x + dx * cos;
                    let ty = py + dx * sin;
                    let _ = writeln!(
                        stream,
                        "{cos:.4} {sin:.4} {:.4} {cos:.4} {tx:.2} {ty:.2} Tm",
                        -sin
                    );
                } else {
                    let _ = writeln!(stream, "1 0 0 1 {:.2} {:.2} Tm", x + dx, py);
                }
                let _ = writeln!(stream, "({}) Tj ET\nQ", escape_pdf_text(text));
            }
            DrawCommand::ClipRect {
                x,
                y,
                width,
                height,
                radius,
                ..
            } => {
                stream.push_str("q\n");
                push_rounded_rect(&mut stream, *x, *y, *width, *height, *radius, h);
                stream.push_str("W n\n");
            }
            DrawCommand::ClipPop => {
                stream.push_str("Q\n");
            }
        }
    }

    assemble_pdf(w, h, stream.as_bytes(), &alphas)
}

fn assemble_pdf(w: f64, h: f64, content: &[u8], alphas: &AlphaStates) -> Vec<u8> {
    let mut pdf = Vec::with_capacity(content.len() + 2048);
    pdf.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    let mut offsets: Vec<usize> = vec![0]; // 1-indexed object table

    let mut push_obj = |body: &[u8]| -> usize {
        let id = offsets.len();
        offsets.push(pdf.len());
        pdf.extend_from_slice(format!("{id} 0 obj\n").as_bytes());
        pdf.extend_from_slice(body);
        pdf.extend_from_slice(b"\nendobj\n");
        id
    };

    // Reserve fixed IDs:
    // 1 = Catalog, 2 = Pages, 3 = Page, 4 = F1 Helvetica, 5 = F2 Helvetica-Bold, 6 = F3 Courier,
    // 7 = Content stream, 8.. = ExtGState objects
    let mut gs_entries = String::new();
    let mut gs_bodies: Vec<String> = Vec::new();
    for (&bucket, name) in &alphas.by_bucket {
        let obj_id = 8 + gs_bodies.len();
        let a = f64::from(bucket) / 100.0;
        let _ = write!(gs_entries, "/{name} {obj_id} 0 R ");
        gs_bodies.push(format!("<< /Type /ExtGState /ca {a:.3} /CA {a:.3} >>"));
    }

    push_obj(b"<< /Type /Catalog /Pages 2 0 R >>");
    push_obj(b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    let page_dict = format!(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w:.2} {h:.2}] \
         /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> /ExtGState << {gs_entries}>> >> \
         /Contents 7 0 R >>"
    );
    push_obj(page_dict.as_bytes());
    push_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    push_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    push_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");

    let mut content_obj = Vec::with_capacity(content.len() + 64);
    content_obj.extend_from_slice(format!("<< /Length {} >>\nstream\n", content.len()).as_bytes());
    content_obj.extend_from_slice(content);
    content_obj.extend_from_slice(b"\nendstream");
    push_obj(&content_obj);

    for body in &gs_bodies {
        push_obj(body.as_bytes());
    }

    let xref_offset = pdf.len();
    pdf.extend_from_slice(format!("xref\n0 {}\n", offsets.len()).as_bytes());
    pdf.extend_from_slice(b"0000000000 65535 f \n");
    for &off in &offsets[1..] {
        pdf.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n",
            offsets.len()
        )
        .as_bytes(),
    );
    pdf
}
