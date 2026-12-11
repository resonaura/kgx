/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::sync::{Arc, OnceLock, RwLock};

use resvg::usvg::{self, fontdb};
use tiny_skia::{Pixmap, Transform};

use crate::scene::ChartScene;
use crate::ChartError;

use super::svg::render_svg;

#[derive(Debug, Clone)]
pub struct RasterImage {
    pub width: u32,
    pub height: u32,
    /// Straight (non-premultiplied) RGBA8 pixels, length `width * height * 4`.
    pub rgba: Vec<u8>,
}

fn font_database() -> &'static RwLock<Arc<fontdb::Database>> {
    static DB: OnceLock<RwLock<Arc<fontdb::Database>>> = OnceLock::new();
    DB.get_or_init(|| {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();
        // Map common UI generic families cleanly across macOS, Windows, and Linux.
        db.set_sans_serif_family(first_present(
            &db,
            &[
                "SF Pro Display",
                "SF Pro Text",
                "Helvetica Neue",
                "Helvetica",
                "Segoe UI",
                "Inter",
                "DejaVu Sans",
                "Arial",
            ],
        ));
        db.set_monospace_family(first_present(
            &db,
            &[
                "SF Mono",
                "Menlo",
                "JetBrains Mono",
                "Consolas",
                "DejaVu Sans Mono",
                "Courier New",
            ],
        ));
        RwLock::new(Arc::new(db))
    })
}

fn first_present(db: &fontdb::Database, candidates: &[&str]) -> String {
    for name in candidates {
        if db
            .faces()
            .any(|face| face.families.iter().any(|(fam, _)| fam.eq_ignore_ascii_case(name)))
        {
            return (*name).to_string();
        }
    }
    db.faces()
        .next()
        .and_then(|f| f.families.first().map(|(fam, _)| fam.clone()))
        .unwrap_or_else(|| "sans-serif".to_string())
}

/// Registers an app-supplied TrueType/OpenType font for PNG/RGBA chart rasterization.
pub fn register_font_bytes(bytes: Vec<u8>) {
    let lock = font_database();
    if let Ok(mut guard) = lock.write() {
        let mut cloned = (**guard).clone();
        cloned.load_font_data(bytes);
        *guard = Arc::new(cloned);
    }
}

fn rasterize_pixmap(scene: &ChartScene, scale: f32) -> Result<Pixmap, ChartError> {
    let scale = if scale.is_finite() && scale > 0.0 {
        scale.clamp(0.25, 8.0)
    } else {
        2.0
    };
    let svg = render_svg(scene);
    let db = font_database()
        .read()
        .map_err(|_| ChartError::Render("font database lock poisoned".to_string()))?
        .clone();
    let mut opt = usvg::Options::default();
    opt.fontdb = db;
    let tree = usvg::Tree::from_str(&svg, &opt)
        .map_err(|e| ChartError::Render(format!("failed to parse chart SVG: {e}")))?;

    let width = ((scene.width as f32) * scale).ceil().max(1.0) as u32;
    let height = ((scene.height as f32) * scale).ceil().max(1.0) as u32;
    let mut pixmap = Pixmap::new(width, height)
        .ok_or_else(|| ChartError::Render(format!("invalid raster size {width}x{height}")))?;

    resvg::render(&tree, Transform::from_scale(scale, scale), &mut pixmap.as_mut());
    Ok(pixmap)
}

/// Rasterizes a `ChartScene` into straight RGBA8 pixels suitable for direct GPU upload.
pub fn render_rgba(scene: &ChartScene, scale: f32) -> Result<RasterImage, ChartError> {
    let pixmap = rasterize_pixmap(scene, scale)?;
    let width = pixmap.width();
    let height = pixmap.height();
    let src = pixmap.data();
    let mut rgba = vec![0u8; src.len()];
    for (dst, px) in rgba.chunks_exact_mut(4).zip(src.chunks_exact(4)) {
        let a = px[3];
        if a == 0 {
            dst.copy_from_slice(&[0, 0, 0, 0]);
        } else if a == 255 {
            dst.copy_from_slice(px);
        } else {
            let a16 = u16::from(a);
            let half = a16 / 2;
            dst[0] = ((u16::from(px[0]) * 255 + half) / a16).min(255) as u8;
            dst[1] = ((u16::from(px[1]) * 255 + half) / a16).min(255) as u8;
            dst[2] = ((u16::from(px[2]) * 255 + half) / a16).min(255) as u8;
            dst[3] = a;
        }
    }
    Ok(RasterImage { width, height, rgba })
}

/// Rasterizes a `ChartScene` into encoded PNG bytes (`scale = 2.0` gives crisp HiDPI output).
pub fn render_png(scene: &ChartScene, scale: f32) -> Result<Vec<u8>, ChartError> {
    let img = render_rgba(scene, scale)?;
    let mut out = Vec::with_capacity((img.width * img.height) as usize);
    {
        let mut encoder = png::Encoder::new(&mut out, img.width, img.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder
            .write_header()
            .map_err(|e| ChartError::Render(format!("PNG header error: {e}")))?;
        writer
            .write_image_data(&img.rgba)
            .map_err(|e| ChartError::Render(format!("PNG write error: {e}")))?;
    }
    Ok(out)
}
