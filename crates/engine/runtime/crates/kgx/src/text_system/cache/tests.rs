use super::{MAX_DENSE_FONT_METRICS, MAX_GLYPH_CACHE_ENTRIES, WindowGlyphCache};
use crate::{
    AtlasKey, AtlasTile, Bounds, DevicePixels, Font, FontId, FontMetrics, FontRun, GlyphId,
    LineLayout, NoopTextSystem, Pixels, PlatformAtlas, PlatformTextSystem, Point,
    RenderGlyphParams, Result, Size, TestAtlas, TextRenderingMode, TextSystem, WindowTextSystem,
    font, point, px, size,
};
use std::{
    borrow::Cow,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

/// A text system that counts the calls the caches are meant to save.
struct CountingTextSystem {
    font_id_calls: AtomicUsize,
    font_metrics_calls: AtomicUsize,
    raster_bounds_calls: AtomicUsize,
    rasterize_calls: AtomicUsize,
    returned_font_id: AtomicUsize,
    after_font_id: parking_lot::Mutex<Option<Box<dyn FnOnce() + Send>>>,
}

impl CountingTextSystem {
    fn new(initial_font_id: usize) -> Self {
        Self {
            font_id_calls: AtomicUsize::new(0),
            font_metrics_calls: AtomicUsize::new(0),
            raster_bounds_calls: AtomicUsize::new(0),
            rasterize_calls: AtomicUsize::new(0),
            returned_font_id: AtomicUsize::new(initial_font_id),
            after_font_id: parking_lot::Mutex::new(None),
        }
    }

    fn count(counter: &AtomicUsize) -> usize {
        counter.load(Ordering::SeqCst)
    }
}

impl PlatformTextSystem for CountingTextSystem {
    fn add_fonts(&self, _fonts: Vec<Cow<'static, [u8]>>) -> Result<()> {
        // A newly added font changes what a family resolves to.
        self.returned_font_id.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }
    fn all_font_names(&self) -> Vec<String> {
        Vec::new()
    }
    fn font_id(&self, _descriptor: &Font) -> Result<FontId> {
        self.font_id_calls.fetch_add(1, Ordering::SeqCst);
        let font_id = FontId(self.returned_font_id.load(Ordering::SeqCst));
        let after_font_id = self.after_font_id.lock().take();
        if let Some(after_font_id) = after_font_id {
            after_font_id();
        }
        Ok(font_id)
    }
    fn font_metrics(&self, font_id: FontId) -> FontMetrics {
        self.font_metrics_calls.fetch_add(1, Ordering::SeqCst);
        let mut metrics = NoopTextSystem::new().font_metrics(font_id);
        metrics.units_per_em = 1000 + font_id.0 as u32;
        metrics
    }
    fn typographic_bounds(&self, font_id: FontId, glyph_id: GlyphId) -> Result<Bounds<f32>> {
        NoopTextSystem::new().typographic_bounds(font_id, glyph_id)
    }
    fn advance(&self, font_id: FontId, glyph_id: GlyphId) -> Result<Size<f32>> {
        NoopTextSystem::new().advance(font_id, glyph_id)
    }
    fn glyph_for_char(&self, font_id: FontId, ch: char) -> Option<GlyphId> {
        NoopTextSystem::new().glyph_for_char(font_id, ch)
    }
    fn glyph_raster_bounds(&self, params: &RenderGlyphParams) -> Result<Bounds<DevicePixels>> {
        self.raster_bounds_calls.fetch_add(1, Ordering::SeqCst);
        if params.glyph_id == GlyphId(0) {
            Ok(Bounds::default())
        } else {
            Ok(Bounds {
                origin: point(DevicePixels(1), DevicePixels(2)),
                size: size(DevicePixels(8), DevicePixels(10)),
            })
        }
    }
    fn rasterize_glyph(
        &self,
        _params: &RenderGlyphParams,
        raster_bounds: Bounds<DevicePixels>,
    ) -> Result<(Size<DevicePixels>, Vec<u8>)> {
        self.rasterize_calls.fetch_add(1, Ordering::SeqCst);
        let len = (raster_bounds.size.width.0 * raster_bounds.size.height.0) as usize;
        Ok((raster_bounds.size, vec![0xff; len]))
    }
    fn layout_line(&self, text: &str, font_size: Pixels, runs: &[FontRun]) -> LineLayout {
        NoopTextSystem::new().layout_line(text, font_size, runs)
    }
    fn recommended_rendering_mode(&self, font_id: FontId, font_size: Pixels) -> TextRenderingMode {
        NoopTextSystem::new().recommended_rendering_mode(font_id, font_size)
    }
}

/// A test atlas that counts lookups.
struct CountingAtlas {
    inner: TestAtlas,
    lookups: AtomicUsize,
}

impl CountingAtlas {
    fn new() -> Self {
        Self {
            inner: TestAtlas::new(),
            lookups: AtomicUsize::new(0),
        }
    }
}

impl PlatformAtlas for CountingAtlas {
    fn get_or_insert_with<'a>(
        &self,
        key: &AtlasKey,
        build: &mut dyn FnMut() -> Result<Option<(Size<DevicePixels>, Cow<'a, [u8]>)>>,
    ) -> Result<Option<AtlasTile>> {
        self.lookups.fetch_add(1, Ordering::SeqCst);
        self.inner.get_or_insert_with(key, build)
    }
    fn remove(&self, key: &AtlasKey) {
        self.inner.remove(key);
    }
    fn glyph_generation(&self) -> Option<u64> {
        self.inner.glyph_generation()
    }
}

/// An atlas that cannot report removals, like one that keeps the trait's default.
struct UntrackedAtlas(TestAtlas);

impl PlatformAtlas for UntrackedAtlas {
    fn get_or_insert_with<'a>(
        &self,
        key: &AtlasKey,
        build: &mut dyn FnMut() -> Result<Option<(Size<DevicePixels>, Cow<'a, [u8]>)>>,
    ) -> Result<Option<AtlasTile>> {
        self.0.get_or_insert_with(key, build)
    }
    fn remove(&self, key: &AtlasKey) {
        self.0.remove(key);
    }
}

fn glyph(glyph_id: u32) -> RenderGlyphParams {
    RenderGlyphParams {
        font_id: FontId(1),
        glyph_id: GlyphId(glyph_id),
        font_size: px(14.),
        subpixel_variant: Point::default(),
        scale_factor: 2.0,
        is_emoji: false,
        subpixel_rendering: false,
        dilation: 0,
    }
}

/// Paints `params` the way `Window::paint_glyph` does: bounds first, then a tile when visible.
fn paint(
    cache: &mut WindowGlyphCache,
    params: &RenderGlyphParams,
    text_system: &TextSystem,
    atlas: &dyn PlatformAtlas,
) -> Option<AtlasTile> {
    let cached = cache.glyph(params, text_system).unwrap();
    if cached.raster_bounds.size.width.0 == 0 {
        return None;
    }
    Some(match cached.tile {
        Some(tile) => tile,
        None => cache
            .tile(params, cached.raster_bounds, text_system, atlas)
            .unwrap(),
    })
}

#[test]
fn window_text_system_caches_font_resolution_and_metrics() {
    let platform = Arc::new(CountingTextSystem::new(3));
    let text_system = Arc::new(TextSystem::new(platform.clone()));
    let window_text_system = WindowTextSystem::new(text_system.clone());
    let requested = font("Test Mono");

    assert_eq!(window_text_system.resolve_font(&requested), FontId(3));
    text_system.font_ids_by_font.write().clear();
    assert_eq!(window_text_system.resolve_font(&requested), FontId(3));
    assert_eq!(CountingTextSystem::count(&platform.font_id_calls), 1);

    // Adding fonts may change what a family resolves to, so the window asks again.
    text_system.add_fonts(Vec::new()).unwrap();
    assert_eq!(window_text_system.resolve_font(&requested), FontId(4));
    assert_eq!(CountingTextSystem::count(&platform.font_id_calls), 2);

    let dense = FontId(2);
    let overflow = FontId(MAX_DENSE_FONT_METRICS + 7);
    assert_eq!(window_text_system.units_per_em(dense), 1002);
    assert_eq!(
        window_text_system.bounding_box(dense, px(16.)),
        text_system.bounding_box(dense, px(16.))
    );
    assert_eq!(
        window_text_system.baseline_offset(dense, px(16.), px(24.)),
        text_system.baseline_offset(dense, px(16.), px(24.))
    );
    assert_eq!(
        window_text_system.units_per_em(overflow),
        1000 + overflow.0 as u32
    );
    assert_eq!(CountingTextSystem::count(&platform.font_metrics_calls), 2);

    // Dense ids stay with the window; others fall through to the shared map.
    text_system.font_metrics.write().clear();
    assert_eq!(window_text_system.units_per_em(dense), 1002);
    assert_eq!(CountingTextSystem::count(&platform.font_metrics_calls), 2);
    assert_eq!(
        window_text_system.units_per_em(overflow),
        1000 + overflow.0 as u32
    );
    assert_eq!(CountingTextSystem::count(&platform.font_metrics_calls), 3);
}

#[test]
fn font_registration_during_resolution_does_not_cache_the_old_answer() {
    let platform = Arc::new(CountingTextSystem::new(3));
    let shared = Arc::new(TextSystem::new(platform.clone()));
    let window = Arc::new(WindowTextSystem::new(shared.clone()));
    let resolving_window = window.clone();
    let registering_system = shared.clone();
    *platform.after_font_id.lock() = Some(Box::new(move || {
        // Reproduce an interleaving: registration and another resolution advance the
        // window cache while the first resolution is still returning its old answer.
        registering_system.add_fonts(Vec::new()).unwrap();
        assert_eq!(resolving_window.resolve_font(&font("Other")), FontId(4));
    }));

    assert_eq!(window.resolve_font(&font("Requested")), FontId(3));
    // The shared resolver keeps successful answers; isolate what the window retained.
    shared.font_ids_by_font.write().clear();
    assert_eq!(window.resolve_font(&font("Requested")), FontId(4));
}

#[test]
fn window_text_system_stays_shareable_across_threads() {
    fn shareable<T: Send + Sync>() {}
    shareable::<WindowTextSystem>();
}

#[test]
fn glyph_cache_reuses_bounds_and_tiles_while_the_atlas_keeps_them() {
    let platform = Arc::new(CountingTextSystem::new(1));
    let text_system = TextSystem::new(platform.clone());
    let atlas = CountingAtlas::new();
    let mut cache = WindowGlyphCache::new();
    cache.begin_frame(2.0, &atlas);

    let visible = glyph(42);
    let tile = paint(&mut cache, &visible, &text_system, &atlas);
    assert!(tile.is_some());
    for _ in 0..4 {
        cache.begin_frame(2.0, &atlas);
        assert_eq!(paint(&mut cache, &visible, &text_system, &atlas), tile);
    }
    assert_eq!(CountingTextSystem::count(&platform.raster_bounds_calls), 1);
    assert_eq!(CountingTextSystem::count(&platform.rasterize_calls), 1);
    assert_eq!(atlas.lookups.load(Ordering::SeqCst), 1);

    // A glyph with no pixels is looked up once and never reaches the atlas.
    let empty = glyph(0);
    for _ in 0..3 {
        assert_eq!(paint(&mut cache, &empty, &text_system, &atlas), None);
    }
    assert_eq!(CountingTextSystem::count(&platform.raster_bounds_calls), 2);
    assert_eq!(atlas.lookups.load(Ordering::SeqCst), 1);
}

#[test]
fn glyph_cache_rasterizes_only_glyphs_it_paints() {
    let platform = Arc::new(CountingTextSystem::new(1));
    let text_system = TextSystem::new(platform.clone());
    let atlas = CountingAtlas::new();
    let mut cache = WindowGlyphCache::new();
    cache.begin_frame(2.0, &atlas);

    // A culled glyph asks for its bounds only; painting it later rasterizes it once.
    let culled = glyph(7);
    let bounds = cache.glyph(&culled, &text_system).unwrap();
    assert_eq!(bounds.tile, None);
    assert_eq!(atlas.lookups.load(Ordering::SeqCst), 0);
    let tile = paint(&mut cache, &culled, &text_system, &atlas);
    assert!(tile.is_some());
    assert_eq!(cache.glyph(&culled, &text_system).unwrap().tile, tile);
    assert_eq!(CountingTextSystem::count(&platform.raster_bounds_calls), 1);
    assert_eq!(CountingTextSystem::count(&platform.rasterize_calls), 1);
}

#[test]
fn glyph_cache_starts_over_when_the_atlas_drops_glyphs_or_the_scale_changes() {
    let platform = Arc::new(CountingTextSystem::new(1));
    let text_system = TextSystem::new(platform.clone());
    let atlas = CountingAtlas::new();
    let mut cache = WindowGlyphCache::new();
    let visible = glyph(42);
    cache.begin_frame(2.0, &atlas);
    paint(&mut cache, &visible, &text_system, &atlas);

    // Removing an image leaves glyph tiles alone.
    atlas.remove(&AtlasKey::Image(crate::RenderImageParams {
        image_id: crate::ImageId(1),
        frame_index: 0,
    }));
    cache.begin_frame(2.0, &atlas);
    assert_eq!(cache.len(), 1);

    // Removing a glyph frees its tile: the window must look again.
    atlas.remove(&AtlasKey::Glyph(visible.clone()));
    cache.begin_frame(2.0, &atlas);
    assert_eq!(cache.len(), 0);
    assert!(paint(&mut cache, &visible, &text_system, &atlas).is_some());
    assert_eq!(atlas.lookups.load(Ordering::SeqCst), 2);
    assert_eq!(CountingTextSystem::count(&platform.rasterize_calls), 2);

    // A new scale factor makes the old glyphs useless.
    cache.begin_frame(1.0, &atlas);
    assert_eq!(cache.len(), 0);
}

#[test]
fn glyph_cache_sees_removals_made_for_another_window() {
    let platform = Arc::new(CountingTextSystem::new(1));
    let text_system = TextSystem::new(platform);
    let atlas = CountingAtlas::new();
    let (mut first, mut second) = (WindowGlyphCache::new(), WindowGlyphCache::new());
    let visible = glyph(42);
    for cache in [&mut first, &mut second] {
        cache.begin_frame(2.0, &atlas);
        paint(cache, &visible, &text_system, &atlas);
    }

    atlas.remove(&AtlasKey::Glyph(visible));
    first.begin_frame(2.0, &atlas);
    second.begin_frame(2.0, &atlas);
    assert_eq!((first.len(), second.len()), (0, 0));
}

#[test]
fn glyph_cache_keeps_nothing_across_frames_when_the_atlas_cannot_tell() {
    let text_system = TextSystem::new(Arc::new(CountingTextSystem::new(1)));
    let atlas = UntrackedAtlas(TestAtlas::new());
    let mut cache = WindowGlyphCache::new();
    cache.begin_frame(2.0, &atlas);
    let tile = paint(&mut cache, &glyph(42), &text_system, &atlas);
    assert_eq!(paint(&mut cache, &glyph(42), &text_system, &atlas), tile);
    assert_eq!(cache.len(), 1);
    cache.begin_frame(2.0, &atlas);
    assert_eq!(cache.len(), 0);
}

#[test]
fn glyph_cache_stays_bounded() {
    let text_system = TextSystem::new(Arc::new(CountingTextSystem::new(1)));
    let atlas = CountingAtlas::new();
    let mut cache = WindowGlyphCache::new();
    cache.begin_frame(2.0, &atlas);
    for glyph_id in 1..=(MAX_GLYPH_CACHE_ENTRIES as u32 + 16) {
        cache.glyph(&glyph(glyph_id), &text_system).unwrap();
        assert!(cache.len() <= MAX_GLYPH_CACHE_ENTRIES);
    }
}
