// SPDX-License-Identifier: Apache-2.0

//! The glass of a frame: which ground it needs, whether an earlier frame has blurred it already,
//! and how much has to be drawn around a change so that glass comes out right.

use std::sync::Arc;

use kgx::{BlurPasses, Bounds, PrimitiveBatch, ScaledPixels, Scene};

use super::SoftwareRenderer;
use super::atlas::SoftwareAtlasState;
use super::bands::{Ground, flattened};
use super::blur::{
    BlurredBackdrop, REFRACTION, Reach, backdrop_reach, blur_region, blur_support,
    capture_and_blur, shader_reach,
};
use super::clip::ClipRect;
use super::program::{BackdropCacheKey, ClassifiedShader, bounds_to_bits, canonical_f32_bits};
use super::steps::{Step, sampling_shader};

/// The glass of one batch, and the ground it needs.
pub(crate) struct Glass {
    /// The ground as it was blurred for an earlier frame.
    pub(crate) ready: Option<Arc<BlurredBackdrop>>,
    pub(crate) key: Option<BackdropCacheKey>,
    /// The ground a whole blur reads.
    pub(crate) source: ClipRect,
    /// The elements.
    pub(crate) bounds: ClipRect,
    pub(crate) sigma: f32,
    pub(crate) reach: Reach,
    /// The shader, unless it is a plain backdrop.
    pub(crate) shader: Option<ClassifiedShader>,
    /// Whether it lies in a layer that moves or blurs it.
    pub(crate) displaced: bool,
}

impl SoftwareRenderer {
    /// The glass of `scene`, in the order of its steps.
    pub(crate) fn glass(
        &mut self,
        scene: &Scene,
        steps: &[Step],
        atlas: &SoftwareAtlasState,
    ) -> Vec<Glass> {
        let mut found = Vec::new();
        let mut open: Vec<usize> = Vec::new();
        for step in steps {
            match step {
                Step::Open(layer) => open.push(layer.effect),
                Step::Merge(effect) => {
                    if let Some(last) = open.last_mut() {
                        *last = *effect;
                    }
                }
                Step::Close(_) => {
                    open.pop();
                }
                Step::Draw(batch) => {
                    found.extend(self.glass_of(scene, batch, &open, atlas));
                }
            }
        }
        found
    }

    fn glass_of(
        &mut self,
        scene: &Scene,
        batch: &PrimitiveBatch,
        open: &[usize],
        atlas: &SoftwareAtlasState,
    ) -> Option<Glass> {
        let united = |bounds: &mut dyn Iterator<Item = Bounds<ScaledPixels>>| {
            bounds.reduce(|all, bounds| all.union(&bounds))
        };
        let generation = |texture, tile| atlas.tile_generation(texture, tile);
        let clear_alpha = (self.clear_bgra[3] as f32 / 255.0).to_bits();
        let shader = sampling_shader(scene, batch);
        let (sigma, elements, clip, source, underneath, reach) = match batch {
            PrimitiveBatch::Backdrops(range) => {
                let backdrops = &scene.backdrops[range.clone()];
                let sigma = backdrops
                    .iter()
                    .fold(0_f32, |widest, glass| widest.max(glass.blur));
                let clip = united(&mut backdrops.iter().map(|glass| glass.bounds))?;
                let source = clip.dilate(BlurPasses::for_sigma(sigma).source_margin());
                let underneath = scene.backdrop_underneath_digest_for_backdrops(
                    range.start,
                    Some(source),
                    open,
                    clear_alpha,
                    generation,
                );
                (
                    sigma,
                    clip,
                    clip,
                    source,
                    underneath,
                    backdrop_reach(backdrops),
                )
            }
            PrimitiveBatch::Shaders { range, .. } => {
                let quads = &scene.shaders[range.clone()];
                let sigma = quads
                    .iter()
                    .fold(0_f32, |widest, quad| widest.max(quad.backdrop_blur_radius));
                let elements = united(&mut quads.iter().map(|quad| quad.bounds))?;
                let refraction = ScaledPixels(REFRACTION);
                let blur = match sigma > 0.0 {
                    true => BlurPasses::for_sigma(sigma).source_margin(),
                    false => ScaledPixels(0.0),
                };
                let source = elements.dilate(refraction + blur);
                let underneath = scene.backdrop_underneath_digest_for_shaders(
                    range.start,
                    Some(source),
                    open,
                    clear_alpha,
                    generation,
                );
                let reach = shader_reach(quads, shader?.kind);
                (
                    sigma,
                    elements,
                    elements.dilate(refraction),
                    source,
                    underneath,
                    reach,
                )
            }
            _ => return None,
        };
        let key = underneath.map(|underneath_digest| BackdropCacheKey {
            frame_size: (self.width, self.height),
            atlas_reset_epoch: self.atlas.reset_epoch(),
            is_shader_zero_blur: shader.is_some() && sigma <= 0.0,
            sigma_bits: canonical_f32_bits(sigma.max(0.0)),
            clip_bits: Some(bounds_to_bits(clip)),
            source_clip_bits: Some(bounds_to_bits(source)),
            underneath_digest,
        });
        Some(Glass {
            ready: key.and_then(|key| self.backdrop_cache.get(&key, self.frame_seq)),
            key,
            source: ClipRect::around(&source)
                .intersect(self.frame())
                .unwrap_or(ClipRect::frame(0, 0)),
            bounds: ClipRect::around(&elements),
            sigma,
            reach,
            shader,
            displaced: open.iter().any(|effect| {
                let filter = scene.effects[*effect].filter;
                filter.transforms() || filter.blurs()
            }),
        })
    }

    /// The blurred ground for the glass that shows in `within`, or nothing when none does.
    pub(crate) fn ground(
        &mut self,
        glass: &Glass,
        target: &[u8],
        layers: &[Vec<u8>],
        within: ClipRect,
    ) -> Option<Arc<BlurredBackdrop>> {
        let shown = glass.bounds.intersect(within)?;
        if let Some(ready) = &glass.ready {
            return Some(Arc::clone(ready));
        }
        // Refraction shows more of the ground than lies under the pixel, before any blur.
        let read = match glass.reach {
            Reach::Pixels(pixels) => shown.dilate(pixels - blur_support(glass.sigma)),
            Reach::Element(_) | Reach::Everything => glass.source,
        };
        let region = blur_region(glass.source, read, glass.sigma);
        if region.area() == 0 {
            return None;
        }
        let stride = self.width as usize * 4;
        let height = self.height as i32;
        let rows = ClipRect {
            y1: (region.y1 + 1).min(height),
            ..region
        };
        let pixels = flattened(target, layers, stride, rows);
        let ground = Ground {
            pixels: &pixels,
            stride,
            top: if layers.is_empty() { 0 } else { region.y0 },
            height,
        };
        let blurred = Arc::new(capture_and_blur(ground, region, glass.sigma));
        // A part is of no use to the next frame, which may show another one, and what lies
        // outside of `within` was not drawn.
        if let Some(key) = glass.key
            && region == glass.source
            && region
                .dilate(1)
                .intersect(self.frame())
                .is_some_and(|read| within.contains(read))
        {
            self.backdrop_cache
                .insert(key, Arc::clone(&blurred), self.frame_seq);
        }
        Some(blurred)
    }
}

/// What has to be drawn so that `dirty` comes out right: glass in it reads the ground around it,
/// which may be under more glass.
pub(crate) fn ground_of(dirty: ClipRect, glass: &[Glass], frame: ClipRect) -> ClipRect {
    let mut ground = dirty;
    for glass in glass.iter().rev().filter(|glass| glass.ready.is_none()) {
        if glass.displaced {
            return frame;
        }
        let Some(shown) = glass.bounds.intersect(ground) else {
            continue;
        };
        if let Some(read) = glass
            .reach
            .around(shown, glass.bounds, frame)
            .intersect(frame)
        {
            ground = ground.union(read);
        }
    }
    ground
}
