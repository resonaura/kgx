/// Image custom elements for raster images and tintable SVG icons.
///
/// Decodes `data:`, filesystem path, and `http(s):` images through a bounded,
/// ref-counted image cache (`DecodedImageCache`) instead of KGX's unbounded
/// global `loading_assets` map, and explicitly calls `window.drop_image(...)`
/// when frames leave the screen or exceed idle caps. Preserves the previous
/// decoded frame while the next source decodes (no black flash) and supports
/// native GPU cross-fading via `transitionMs`.
use super::img_cache::{
    DecodedImageCache, ImageCacheKey, ImageSourceKind, SharedImgCache,
    decode_data_url_to_render_image, new_shared_cache,
};
use super::{CustomElement, CustomElementFactory, CustomRenderContext};
use std::sync::Arc;
use web_time::Instant;

type AsyncImageOutcome =
    Arc<parking_lot::Mutex<Option<std::result::Result<Arc<kgx::RenderImage>, String>>>>;

enum LoadRequest {
    DataUrl(String),
    Path(std::path::PathBuf),
    Uri(kgx::SharedUri),
}

struct PendingLoad {
    key: ImageCacheKey,
    request: Option<LoadRequest>,
    result: AsyncImageOutcome,
    task: Option<kgx::Task<()>>,
}

struct ActiveImg {
    key: Option<ImageCacheKey>,
    image: Arc<kgx::RenderImage>,
}

struct CrossfadeImg {
    active: ActiveImg,
    started_at: Instant,
    duration_ms: u32,
}

struct FadeInImg {
    started_at: Instant,
    duration_ms: u32,
}

pub struct ImgElement {
    cache: SharedImgCache,
    src_raw_key: Option<ImageCacheKey>,
    displayed: Option<ActiveImg>,
    previous: Option<CrossfadeImg>,
    fade_in: Option<FadeInImg>,
    pending: Option<PendingLoad>,
    empty_src: bool,
    load_failed: bool,
    transition_ms: u32,
    object_fit: ImgObjectFit,
    alt: String,
    destroyed: bool,
    reported_image: Option<kgx::ImageId>,
}

impl Default for ImgElement {
    fn default() -> Self {
        Self::new(new_shared_cache())
    }
}

impl Drop for ImgElement {
    fn drop(&mut self) {
        if !self.destroyed {
            self.release_all();
        }
    }
}

impl ImgElement {
    pub fn new(cache: SharedImgCache) -> Self {
        Self {
            cache,
            src_raw_key: None,
            displayed: None,
            previous: None,
            fade_in: None,
            pending: None,
            empty_src: false,
            load_failed: false,
            transition_ms: 0,
            object_fit: ImgObjectFit::default(),
            alt: String::new(),
            destroyed: false,
            reported_image: None,
        }
    }

    fn release_active(cache: &mut DecodedImageCache, active: ActiveImg) {
        if let Some(key) = active.key {
            cache.release(&key);
        } else {
            cache.queue_drop(active.image);
        }
    }

    fn release_all(&mut self) {
        self.pending = None;
        self.fade_in = None;
        let mut cache = self.cache.borrow_mut();
        if let Some(prev) = self.previous.take() {
            Self::release_active(&mut cache, prev.active);
        }
        if let Some(curr) = self.displayed.take() {
            Self::release_active(&mut cache, curr);
        }
        self.destroyed = true;
    }

    fn apply_loaded_image(
        &mut self,
        key: Option<ImageCacheKey>,
        image: Arc<kgx::RenderImage>,
        now: Instant,
        cx: &kgx::App,
    ) {
        self.load_failed = false;
        self.empty_src = false;
        let previous_displayed = self.displayed.take();
        if let Some(old) = previous_displayed {
            self.fade_in = None;
            if self.transition_ms > 0 && !cx.reduce_motion() {
                if let Some(stale) = self.previous.take() {
                    let mut cache = self.cache.borrow_mut();
                    Self::release_active(&mut cache, stale.active);
                }
                self.previous = Some(CrossfadeImg {
                    active: old,
                    started_at: now,
                    duration_ms: self.transition_ms,
                });
            } else {
                let mut cache = self.cache.borrow_mut();
                Self::release_active(&mut cache, old);
            }
        } else if self.transition_ms > 0 && !cx.reduce_motion() {
            self.fade_in = Some(FadeInImg {
                started_at: now,
                duration_ms: self.transition_ms,
            });
        } else {
            self.fade_in = None;
        }
        self.displayed = Some(ActiveImg { key, image });
    }

    fn poll_pending(
        &mut self,
        now: Instant,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<crate::renderer::KazumiGXView>,
    ) {
        let Some(pending) = &mut self.pending else {
            return;
        };

        if let Some(request) = pending.request.take() {
            let key = pending.key;
            let cached = self.cache.borrow_mut().acquire(&key);
            if let Some(cached) = cached {
                self.pending = None;
                self.apply_loaded_image(Some(key), cached, now, cx);
                self.cache.borrow_mut().drain_drops(window);
                return;
            }

            let result_slot = pending.result.clone();
            let bg_task = match request {
                LoadRequest::DataUrl(src) => {
                    let svg_renderer = cx.svg_renderer();
                    cx.background_executor()
                        .spawn(async move { decode_data_url_to_render_image(&src, svg_renderer) })
                }
                LoadRequest::Path(path) => {
                    let resource = kgx::Resource::from(path);
                    let fut = <kgx::ImageAssetLoader as kgx::Asset>::load(resource, cx);
                    cx.background_executor()
                        .spawn(async move { fut.await.map_err(|err| err.to_string()) })
                }
                LoadRequest::Uri(uri) => {
                    let resource = kgx::Resource::Uri(uri);
                    let fut = <kgx::ImageAssetLoader as kgx::Asset>::load(resource, cx);
                    cx.background_executor()
                        .spawn(async move { fut.await.map_err(|err| err.to_string()) })
                }
            };

            pending.task = Some(cx.spawn(async move |view, cx| {
                let outcome = bg_task.await;
                *result_slot.lock() = Some(outcome);
                let _ = view.update(cx, |_, cx| cx.notify());
            }));
            return;
        }

        let maybe_outcome = pending.result.lock().take();
        if let Some(outcome) = maybe_outcome {
            let key = pending.key;
            self.pending = None;
            match outcome {
                Ok(decoded) => {
                    let cached = self.cache.borrow_mut().insert_or_acquire(key, decoded);
                    self.apply_loaded_image(Some(key), cached, now, cx);
                    self.cache.borrow_mut().drain_drops(window);
                }
                Err(error) => {
                    log::warn!("Failed to load <img> source: {error}");
                    if self.displayed.is_none() {
                        self.load_failed = true;
                    }
                }
            }
        }
    }

    fn advance_crossfade(&mut self, now: Instant, window: &mut kgx::Window) -> Option<f32> {
        let Some(prev) = &self.previous else {
            return None;
        };
        if prev.duration_ms == 0 {
            if let Some(done) = self.previous.take() {
                Self::release_active(&mut self.cache.borrow_mut(), done.active);
                self.cache.borrow_mut().drain_drops(window);
            }
            return None;
        }
        let elapsed_ms = now
            .saturating_duration_since(prev.started_at)
            .as_secs_f32() * 1000.0;
        if elapsed_ms >= prev.duration_ms as f32 {
            if let Some(done) = self.previous.take() {
                Self::release_active(&mut self.cache.borrow_mut(), done.active);
                self.cache.borrow_mut().drain_drops(window);
            }
            return None;
        }
        let progress = (elapsed_ms / prev.duration_ms as f32).clamp(0.0, 1.0);
        // Smooth ease-out cubic crossfade curve.
        Some(1.0 - (1.0 - progress).powi(3))
    }

    fn advance_fade_in(&mut self, now: Instant) -> Option<f32> {
        let fade = self.fade_in.as_ref()?;
        if fade.duration_ms == 0 {
            self.fade_in = None;
            return None;
        }
        let elapsed_ms = now
            .saturating_duration_since(fade.started_at)
            .as_secs_f32()
            * 1000.0;
        if elapsed_ms >= fade.duration_ms as f32 {
            self.fade_in = None;
            return None;
        }
        let progress = (elapsed_ms / fade.duration_ms as f32).clamp(0.0, 1.0);
        Some(1.0 - (1.0 - progress).powi(3))
    }

    fn load_src(&mut self, src: &str) {
        let src = src.trim();
        if src.is_empty() {
            self.pending = None;
            self.fade_in = None;
            self.src_raw_key = None;
            self.empty_src = true;
            self.load_failed = false;
            let mut cache = self.cache.borrow_mut();
            if let Some(prev) = self.previous.take() {
                Self::release_active(&mut cache, prev.active);
            }
            if let Some(curr) = self.displayed.take() {
                Self::release_active(&mut cache, curr);
            }
            return;
        }

        let (key, request) = if src.starts_with("data:") {
            (
                ImageCacheKey::new(ImageSourceKind::Data, src),
                LoadRequest::DataUrl(src.to_string()),
            )
        } else if let Some(uri) = http_image_uri(src) {
            (
                ImageCacheKey::new(ImageSourceKind::Uri, src),
                LoadRequest::Uri(uri),
            )
        } else {
            (
                ImageCacheKey::new(ImageSourceKind::Path, src),
                LoadRequest::Path(src.into()),
            )
        };

        if self.src_raw_key == Some(key) && (self.displayed.is_some() || self.pending.is_some()) {
            return;
        }

        self.src_raw_key = Some(key);
        self.empty_src = false;
        self.load_failed = false;
        self.pending = Some(PendingLoad {
            key,
            request: Some(request),
            result: Arc::new(parking_lot::Mutex::new(None)),
            task: None,
        });
    }
}

fn http_image_uri(src: &str) -> Option<kgx::SharedUri> {
    let scheme_end = src.find("://")?;
    let scheme = &src[..scheme_end];
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return None;
    }
    (src.len() > scheme_end + 3).then(|| kgx::SharedUri::from(src.to_string()))
}

/// Install the KGX HTTP client so `<img src="https://…">` can fetch.
pub fn init(cx: &mut kgx::App) {
    #[cfg(all(not(target_family = "wasm"), feature = "reqwest-client"))]
    match reqwest_client::ReqwestClient::user_agent("kazumigx") {
        Ok(client) => cx.set_http_client(std::sync::Arc::new(client)),
        Err(error) => log::error!(
            "KazumiGX HTTP client failed to start; <img src=\"http…\"> will not load: {error:#}"
        ),
    }
    #[cfg(not(all(not(target_family = "wasm"), feature = "reqwest-client")))]
    let _ = cx;
}

impl CustomElement for ImgElement {
    fn render(
        &mut self,
        ctx: CustomRenderContext,
        window: &mut kgx::Window,
        cx: &mut kgx::Context<crate::renderer::KazumiGXView>,
    ) -> kgx::AnyElement {
        use kgx::prelude::*;

        self.cache.borrow_mut().drain_drops(window);
        self.poll_pending(ctx.now, window, cx);
        let fade_alpha = self.advance_crossfade(ctx.now, window);
        let fade_in_alpha = if fade_alpha.is_some() {
            self.fade_in = None;
            None
        } else {
            self.advance_fade_in(ctx.now)
        };

        let Some(current) = &self.displayed else {
            if self.load_failed {
                return img_fallback(&ctx, &self.alt, "img: load failed");
            }
            if self.empty_src {
                return img_fallback(&ctx, &self.alt, "img: no src");
            }
            if self.pending.is_some() {
                return img_loading_placeholder(&ctx, &self.alt);
            }
            return img_fallback(&ctx, &self.alt, "img: no src");
        };

        if ctx.events.contains("load")
            && self.pending.is_none()
            && self.reported_image != Some(current.image.id)
        {
            self.reported_image = Some(current.image.id);
            let size = current.image.size(0);
            crate::renderer::emit_event_full(&ctx.event_callback, ctx.id, "load", |payload| {
                payload.width = Some(size.width.0 as f64);
                payload.height = Some(size.height.0 as f64);
            });
        }

        let element_id = kgx::SharedString::from(format!("__kazumigx_img_{}", ctx.id));
        if let (Some(alpha), Some(prev)) = (fade_alpha, &self.previous) {
            window.request_animation_frame();
            let underlay = apply_img_corners(
                kgx::img(prev.active.image.clone())
                    .object_fit(self.object_fit.as_kgx())
                    .absolute()
                    .top_0()
                    .left_0()
                    .size_full(),
                ctx.style,
            );
            let overlay_img = apply_img_corners(
                kgx::img(current.image.clone())
                    .object_fit(self.object_fit.as_kgx())
                    .absolute()
                    .top_0()
                    .left_0()
                    .size_full(),
                ctx.style,
            );
            let mut outer = kgx::div().id(element_id).relative().overflow_hidden();
            if let Some(style) = ctx.style {
                outer = crate::renderer::apply_interactive_styles(outer, style);
                outer = apply_pixel_aspect_ratio(outer, style);
            }
            outer = crate::accessibility::apply_accessibility(
                outer,
                ctx.props,
                Some(kgx::Role::Image),
            );
            outer = crate::accessibility::apply_image_label(outer, ctx.props, &self.alt);
            let outer = super::wire_standard_events(outer, &ctx)
                .child(underlay)
                .child(
                    kgx::div()
                        .absolute()
                        .top_0()
                        .left_0()
                        .size_full()
                        .opacity(alpha)
                        .child(overlay_img),
                );
            return crate::automation::track_own_bounds(outer, ctx.id).into_any_element();
        }

        let mut el = kgx::img(current.image.clone())
            .object_fit(self.object_fit.as_kgx())
            .id(element_id);

        if let Some(style) = ctx.style {
            el = crate::renderer::apply_interactive_styles(el, style);
            el = apply_pixel_aspect_ratio(el, style);
        }

        if let Some(alpha) = fade_in_alpha {
            window.request_animation_frame();
            let base = ctx
                .style
                .and_then(|s| s.opacity)
                .filter(|v| v.is_finite())
                .map(|v| (v as f32).clamp(0.0, 1.0))
                .unwrap_or(1.0);
            el = el.opacity(base * alpha);
        }

        let mut el =
            crate::accessibility::apply_accessibility(el, ctx.props, Some(kgx::Role::Image));
        el = crate::accessibility::apply_image_label(el, ctx.props, &self.alt);
        let el = super::wire_standard_events(el, &ctx);
        crate::automation::track_own_bounds(el, ctx.id).into_any_element()
    }

    fn set_prop(&mut self, key: &str, value: serde_json::Value) {
        match key {
            "src" => {
                if value.is_null() && self.live_image().is_some() {
                    return;
                }
                self.load_src(value.as_str().unwrap_or(""));
            }
            "objectFit" => {
                self.object_fit = value
                    .as_str()
                    .map(ImgObjectFit::from_str)
                    .unwrap_or_default()
            }
            "alt" => self.alt = value.as_str().unwrap_or_default().to_string(),
            "transitionMs" => {
                self.transition_ms = value
                    .as_f64()
                    .filter(|ms| ms.is_finite() && *ms > 0.0)
                    .map(|ms| ms.round().clamp(0.0, 2000.0) as u32)
                    .unwrap_or(0);
            }
            _ => {}
        }
    }

    fn supported_props(&self) -> &'static [&'static str] {
        &["src", "objectFit", "alt", "transitionMs"]
    }

    fn supported_events(&self) -> &'static [&'static str] {
        &["click", "mouseEnter", "mouseLeave", "fileDrop", "load"]
    }

    fn destroy(&mut self) {
        self.release_all();
    }

    fn live_image(&self) -> Option<Arc<kgx::RenderImage>> {
        self.displayed
            .as_ref()
            .filter(|active| active.key.is_none())
            .map(|active| active.image.clone())
    }

    fn has_active_transition_or_load(&self) -> bool {
        self.pending.is_some() || self.previous.is_some() || self.fade_in.is_some()
    }

    fn take_dropped_image(&mut self) -> Option<Arc<kgx::RenderImage>> {
        None
    }

    fn replace_live_image(
        &mut self,
        image: Arc<kgx::RenderImage>,
    ) -> Option<Arc<kgx::RenderImage>> {
        self.pending = None;
        self.fade_in = None;
        self.src_raw_key = None;
        self.empty_src = false;
        self.load_failed = false;
        if let Some(prev) = self.previous.take() {
            Self::release_active(&mut self.cache.borrow_mut(), prev.active);
        }
        let old = self.displayed.take();
        self.displayed = Some(ActiveImg { key: None, image });
        match old {
            Some(ActiveImg {
                key: None,
                image: previous_live,
            }) => Some(previous_live),
            Some(cached_active) => {
                Self::release_active(&mut self.cache.borrow_mut(), cached_active);
                None
            }
            None => None,
        }
    }
}

mod encoded;
mod pixels;
mod surface;
mod svg;
#[cfg(test)]
mod tests;

pub(super) use encoded::decode_image_data_url;
pub use pixels::{
    PixelFormat, copy_pixels_to_bgra, render_image_from_encoded, render_image_from_pixels,
};
use surface::{apply_img_corners, apply_pixel_aspect_ratio, img_fallback, img_loading_placeholder};
pub use svg::SvgElement;
mod fit;
use fit::ImgObjectFit;
mod factory;
pub use factory::{ImgFactory, SvgFactory};
