//! Per-window caches in front of the shared [`TextSystem`] and the window's sprite atlas.
//!
//! Adapted from GPUI's per-window glyph and font caches (zed-industries/zed#67917,
//! Apache-2.0). Painting a glyph asks the shared text system for its raster bounds and the
//! atlas for its tile, and painting a line asks for font metrics; all of these sit behind locks
//! shared by every window. A window paints the same glyphs frame after frame, so it keeps the
//! answers. KGX differs from GPUI in three ways: the atlas reports a generation instead of a
//! one-shot flag, so an atlas may serve several windows; a glyph's raster bounds and its tile
//! are looked up separately, so glyphs outside the content mask are never rasterized; and the
//! font cache sits behind a mutex, so [`WindowTextSystem`] stays `Send` and `Sync`.

use super::{Font, FontId, FontMetrics, RenderGlyphParams, TextSystem, WindowTextSystem};
use crate::{AtlasTile, Bounds, DevicePixels, Pixels, PlatformAtlas, Result};
use anyhow::Context as _;
use collections::FxHashMap;
use std::borrow::Cow;

/// Glyphs a window keeps before it starts over. Text in a handful of fonts and sizes uses a
/// few thousand; the bound keeps a window that shows ever new text from growing without end.
pub(crate) const MAX_GLYPH_CACHE_ENTRIES: usize = 16_384;

/// Font ids below this keep their metrics in a dense table; higher ids use the shared map.
pub(crate) const MAX_DENSE_FONT_METRICS: usize = 256;

/// Font ids and metrics one window has looked up.
pub(crate) struct WindowFontCache {
    font_generation: usize,
    font_ids_by_font: FxHashMap<Font, FontId>,
    font_metrics: Vec<Option<FontMetrics>>,
}

impl WindowFontCache {
    pub(crate) fn new(font_generation: usize) -> Self {
        Self {
            font_generation,
            font_ids_by_font: FxHashMap::default(),
            font_metrics: Vec::new(),
        }
    }
}

impl WindowTextSystem {
    /// See [`TextSystem::resolve_font`]. The window keeps the answer until fonts are added.
    pub fn resolve_font(&self, font: &Font) -> FontId {
        let generation = self.text_system.font_generation();
        {
            let mut cache = self.font_cache.lock();
            if cache.font_generation != generation {
                cache.font_ids_by_font.clear();
                cache.font_generation = generation;
            }
            if let Some(&font_id) = cache.font_ids_by_font.get(font) {
                return font_id;
            }
        }

        let font_id = self.text_system.resolve_font(font);
        let mut cache = self.font_cache.lock();
        // Fonts added while resolving may change the answer; keep it only if none were.
        if cache.font_generation == generation && generation == self.text_system.font_generation() {
            cache.font_ids_by_font.insert(font.clone(), font_id);
        }
        font_id
    }

    fn font_metrics(&self, font_id: FontId) -> FontMetrics {
        let cached = self
            .font_cache
            .lock()
            .font_metrics
            .get(font_id.0)
            .copied()
            .flatten();
        if let Some(metrics) = cached {
            return metrics;
        }
        let metrics = self.text_system.read_metrics(font_id, |metrics| *metrics);
        if font_id.0 < MAX_DENSE_FONT_METRICS {
            let mut cache = self.font_cache.lock();
            if cache.font_metrics.len() <= font_id.0 {
                cache.font_metrics.resize(font_id.0 + 1, None);
            }
            cache.font_metrics[font_id.0] = Some(metrics);
        }
        metrics
    }

    /// See [`TextSystem::bounding_box`].
    pub fn bounding_box(&self, font_id: FontId, font_size: Pixels) -> Bounds<Pixels> {
        self.font_metrics(font_id).bounding_box(font_size)
    }

    /// See [`TextSystem::units_per_em`].
    pub fn units_per_em(&self, font_id: FontId) -> u32 {
        self.font_metrics(font_id).units_per_em
    }

    /// See [`TextSystem::cap_height`].
    pub fn cap_height(&self, font_id: FontId, font_size: Pixels) -> Pixels {
        self.font_metrics(font_id).cap_height(font_size)
    }

    /// See [`TextSystem::x_height`].
    pub fn x_height(&self, font_id: FontId, font_size: Pixels) -> Pixels {
        self.font_metrics(font_id).x_height(font_size)
    }

    /// See [`TextSystem::ascent`].
    pub fn ascent(&self, font_id: FontId, font_size: Pixels) -> Pixels {
        self.font_metrics(font_id).ascent(font_size)
    }

    /// See [`TextSystem::descent`].
    pub fn descent(&self, font_id: FontId, font_size: Pixels) -> Pixels {
        self.font_metrics(font_id).descent(font_size)
    }

    /// See [`TextSystem::baseline_offset`].
    pub fn baseline_offset(
        &self,
        font_id: FontId,
        font_size: Pixels,
        line_height: Pixels,
    ) -> Pixels {
        self.font_metrics(font_id)
            .baseline_offset(font_size, line_height)
    }
}

/// What a window knows about one glyph.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct CachedGlyph {
    pub(crate) raster_bounds: Bounds<DevicePixels>,
    /// Set once the glyph has been painted; never set for a glyph with empty bounds.
    pub(crate) tile: Option<AtlasTile>,
}

/// Glyph raster bounds and atlas tiles one window has used, owned by that window.
///
/// Every entry is valid: the window calls [`Self::begin_frame`] before painting, which empties
/// the cache when the atlas may have dropped glyph tiles or the scale factor changed.
pub(crate) struct WindowGlyphCache {
    entries: FxHashMap<RenderGlyphParams, CachedGlyph>,
    scale_factor: f32,
    atlas_generation: Option<u64>,
}

impl WindowGlyphCache {
    pub(crate) fn new() -> Self {
        Self {
            entries: FxHashMap::default(),
            scale_factor: 0.,
            atlas_generation: None,
        }
    }

    /// Empties the cache if the atlas freed glyph tiles, cannot tell whether it did, or the
    /// window's scale factor changed (glyphs at the old scale would only take up room).
    pub(crate) fn begin_frame(&mut self, scale_factor: f32, atlas: &dyn PlatformAtlas) {
        let generation = atlas.glyph_generation();
        if generation.is_none()
            || generation != self.atlas_generation
            || scale_factor != self.scale_factor
        {
            self.entries.clear();
        }
        self.atlas_generation = generation;
        self.scale_factor = scale_factor;
    }

    /// The glyph's raster bounds, and its tile if the window painted it before.
    pub(crate) fn glyph(
        &mut self,
        params: &RenderGlyphParams,
        text_system: &TextSystem,
    ) -> Result<CachedGlyph> {
        if let Some(&glyph) = self.entries.get(params) {
            return Ok(glyph);
        }
        let glyph = CachedGlyph {
            raster_bounds: text_system.raster_bounds(params)?,
            tile: None,
        };
        self.insert(params.clone(), glyph);
        Ok(glyph)
    }

    /// The glyph's atlas tile, rasterized into the atlas the first time.
    pub(crate) fn tile(
        &mut self,
        params: &RenderGlyphParams,
        raster_bounds: Bounds<DevicePixels>,
        text_system: &TextSystem,
        atlas: &dyn PlatformAtlas,
    ) -> Result<AtlasTile> {
        let tile = atlas
            .get_or_insert_with(&params.clone().into(), &mut || {
                let (size, bytes) =
                    text_system.rasterize_glyph_with_bounds(params, raster_bounds)?;
                Ok(Some((size, Cow::Owned(bytes))))
            })?
            .context("the atlas kept no tile for a rasterized glyph")?;
        match self.entries.get_mut(params) {
            Some(glyph) => glyph.tile = Some(tile),
            None => self.insert(
                params.clone(),
                CachedGlyph {
                    raster_bounds,
                    tile: Some(tile),
                },
            ),
        }
        Ok(tile)
    }

    fn insert(&mut self, params: RenderGlyphParams, glyph: CachedGlyph) {
        if self.entries.len() >= MAX_GLYPH_CACHE_ENTRIES {
            self.entries.clear();
        }
        self.entries.insert(params, glyph);
    }

    #[cfg(test)]
    pub(crate) fn len(&self) -> usize {
        self.entries.len()
    }
}

#[cfg(test)]
mod tests;
