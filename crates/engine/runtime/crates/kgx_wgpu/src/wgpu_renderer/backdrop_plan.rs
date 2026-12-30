// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Disjoint root-level backdrop coalescing and bounded scratch pool.
//!
//! When an uncached root backdrop or backdrop-sampling shader splits the main render pass, any
//! subsequent uncached root backdrop whose source rectangle is untouched by intermediate draws
//! can be blurred during the same pass split—eliminating redundant 16 MB framebuffer store/load
//! cycles with bit-identical pixels.

use super::occlusion::{OcclusionMap, RectF};
use super::{BackdropBlurCache, BackdropCacheKey, IDLE_RELEASE, Scratch, layers};
use collections::FxHashSet;
use kgx::{BlurPasses, Bounds, PrimitiveBatch, ScaledPixels, Scene};
use web_time::Instant;

const MAX_COALESCED_PER_SPLIT: usize = 4;
const MAX_DIRTY_RECTS: usize = 48;
/// Cap per-slot scratch size for uncached (non-cache-key) coalesced targets to shrunk Kawase
/// buffers (<= 2 MiB each) so VRAM stays bounded even on 2560x1600+ displays.
const MAX_POOL_SLOT_BYTES: usize = 2 * 1024 * 1024;
const MAX_POOL_SLOTS: usize = 4;

/// A later root-level uncached backdrop/shader batch safe to blur during the current pass split.
pub(super) struct CoalescedTarget {
    pub(super) batch_pos: usize,
    pub(super) cache_key: Option<BackdropCacheKey>,
    pub(super) sigma: f32,
    pub(super) clip: Option<Bounds<ScaledPixels>>,
    pub(super) source_clip: Option<Bounds<ScaledPixels>>,
}

/// Bounded, lazily-allocated scratch texture pool for coalesced blurs without a `BackdropCacheKey`.
#[derive(Default)]
pub(super) struct CoalescedPool {
    slots: Vec<Scratch>,
    next: usize,
}

impl CoalescedPool {
    pub(super) fn begin_frame(&mut self) {
        self.next = 0;
    }

    pub(super) fn remaining(&self) -> usize {
        MAX_POOL_SLOTS.saturating_sub(self.next)
    }

    pub(super) fn acquire(
        &mut self,
        device: &wgpu::Device,
        format: wgpu::TextureFormat,
        size: (u32, u32),
        now: Instant,
    ) -> Option<wgpu::TextureView> {
        let bytes = (size.0 as usize)
            .saturating_mul(size.1 as usize)
            .saturating_mul(4);
        if bytes == 0 || bytes > MAX_POOL_SLOT_BYTES || self.next >= MAX_POOL_SLOTS {
            return None;
        }
        let idx = self.next;
        self.next += 1;
        let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
        if let Some(slot) = self.slots.get_mut(idx) {
            if slot.texture.width() != size.0
                || slot.texture.height() != size.1
                || slot.texture.format() != format
            {
                *slot = Scratch::new(device, "coalesced_backdrop", format, size, 1, usage, now);
            }
            return Some(slot.touch(now));
        }
        let scratch = Scratch::new(device, "coalesced_backdrop", format, size, 1, usage, now);
        let view = scratch.view.clone();
        self.slots.push(scratch);
        Some(view)
    }

    pub(super) fn release_idle_at(&mut self, now: Instant) {
        self.slots
            .retain(|slot| now.duration_since(slot.used) < IDLE_RELEASE);
        self.next = 0;
    }

    pub(super) fn destroy_all(&mut self) {
        for slot in self.slots.drain(..) {
            slot.texture.destroy();
        }
        self.next = 0;
    }
}

/// Scans forward from an active root pass-split at `start_pos` for subsequent uncached root
/// backdrops/shaders whose `source_clip` does not intersect any intermediate primitive writes.
#[allow(clippy::too_many_arguments)]
pub(super) fn plan_coalesced(
    scene: &Scene,
    batches: &[layers::Batch],
    backdrop_keys: &[Option<BackdropCacheKey>],
    backdrop_cache: &mut BackdropBlurCache,
    occlusion: &OcclusionMap,
    start_pos: usize,
    start_cursor: usize,
    already_planned: &FxHashSet<usize>,
    pool_remaining: usize,
) -> Vec<CoalescedTarget> {
    let mut dirty: Vec<RectF> = Vec::new();
    if !push_batch_writes(scene, &batches[start_pos], occlusion, &mut dirty) {
        return Vec::new();
    }
    let mut targets = Vec::new();
    let mut cursor = start_cursor;
    let mut pool_left = pool_remaining;

    for (pos, batch) in batches.iter().enumerate().skip(start_pos + 1) {
        if batch
            .chain
            .first()
            .is_some_and(|&root| occlusion.is_root_layer_culled(root))
        {
            if batch_uses_backdrop_slot(scene, &batch.primitive) {
                cursor += 1;
            }
            continue;
        }
        if batch_uses_backdrop_slot(scene, &batch.primitive) {
            let key = backdrop_keys.get(cursor).copied().flatten();
            cursor += 1;
            if batch.chain.is_empty()
                && !already_planned.contains(&pos)
                && !key.is_some_and(|k| backdrop_cache.contains(&k))
                && targets.len() < MAX_COALESCED_PER_SPLIT
                && let Some((sigma, clip, source_clip)) =
                    backdrop_geometry(scene, &batch.primitive, backdrop_cache)
                && !super::damage::glass_bounds(scene, &batch.primitive)
                    .is_some_and(|bounds| occlusion.is_kept(bounds))
                && let Some(sr) = source_clip.and_then(RectF::from_bounds)
                && !dirty.iter().any(|d| d.intersects(sr))
            {
                let uses_pool = key.is_none();
                let pool_ok = !uses_pool
                    || (pool_left > 0
                        && sigma > 0.0
                        && matches!(BlurPasses::for_sigma(sigma), BlurPasses::Kawase(_)));
                if pool_ok {
                    if uses_pool {
                        pool_left -= 1;
                    }
                    targets.push(CoalescedTarget {
                        batch_pos: pos,
                        cache_key: key,
                        sigma,
                        clip,
                        source_clip,
                    });
                }
            }
        }
        if !push_batch_writes(scene, batch, occlusion, &mut dirty) {
            break;
        }
    }
    targets
}

pub(super) fn batch_uses_backdrop_slot(scene: &Scene, primitive: &PrimitiveBatch) -> bool {
    match primitive {
        PrimitiveBatch::Backdrops(range) => !range.is_empty(),
        PrimitiveBatch::Shaders { shader, range } => {
            !range.is_empty()
                && ((scene.shaders[range.start].flags & kgx::SHADER_FLAG_SAMPLES_BACKDROP) != 0
                    || kgx::shader_program(*shader).is_some_and(|p| p.samples_backdrop))
        }
        _ => false,
    }
}

fn backdrop_geometry(
    scene: &Scene,
    primitive: &PrimitiveBatch,
    backdrop_cache: &mut BackdropBlurCache,
) -> Option<(
    f32,
    Option<Bounds<ScaledPixels>>,
    Option<Bounds<ScaledPixels>>,
)> {
    match primitive {
        PrimitiveBatch::Backdrops(range) => {
            let backdrops = &scene.backdrops[range.clone()];
            let sigma = backdrops.iter().fold(0.0_f32, |m, b| m.max(b.blur));
            let clip = backdrops
                .iter()
                .map(|b| b.bounds)
                .reduce(|a, b| a.union(&b));
            let source_clip =
                clip.map(|c| c.dilate(BlurPasses::for_sigma(sigma).source_margin()));
            Some((sigma, clip, source_clip))
        }
        PrimitiveBatch::Shaders { shader, range } => {
            let shaders = &scene.shaders[range.clone()];
            let sigma = shaders[0].backdrop_blur_radius;
            let (clip, source_clip) = backdrop_cache.shader_bounds(*shader, shaders);
            Some((sigma, clip, source_clip))
        }
        _ => None,
    }
}

fn push_rect(dirty: &mut Vec<RectF>, bounds: Bounds<ScaledPixels>) -> bool {
    let Some(rect) = RectF::from_bounds(bounds) else {
        return true;
    };
    if dirty.len() >= MAX_DIRTY_RECTS {
        return false;
    }
    dirty.push(rect);
    true
}

fn push_batch_writes(
    scene: &Scene,
    batch: &layers::Batch,
    occlusion: &OcclusionMap,
    dirty: &mut Vec<RectF>,
) -> bool {
    if let Some(&root) = batch.chain.first() {
        if occlusion.is_root_layer_culled(root) {
            return true;
        }
        let layer = scene.effects[root];
        return push_rect(dirty, layer.destination_scissor_bounds(layer.destination_clip()));
    }
    match &batch.primitive {
        PrimitiveBatch::Quads(range) => {
            for q in &scene.quads[range.clone()] {
                if !push_rect(dirty, q.bounds.intersect(&q.content_mask.bounds)) {
                    return false;
                }
            }
            true
        }
        PrimitiveBatch::Shadows(range) => {
            for s in &scene.shadows[range.clone()] {
                let expanded = s
                    .bounds
                    .dilate(s.blur_radius * 3.0)
                    .intersect(&s.content_mask.bounds);
                if !push_rect(dirty, expanded) {
                    return false;
                }
            }
            true
        }
        PrimitiveBatch::Surfaces(range) => {
            for s in &scene.surfaces[range.clone()] {
                if !push_rect(dirty, s.bounds.intersect(&s.content_mask.bounds)) {
                    return false;
                }
            }
            true
        }
        PrimitiveBatch::Backdrops(range) => {
            for b in &scene.backdrops[range.clone()] {
                if !push_rect(dirty, b.bounds.intersect(&b.content_mask.bounds)) {
                    return false;
                }
            }
            true
        }
        PrimitiveBatch::Shaders { range, .. } => {
            for s in &scene.shaders[range.clone()] {
                if !push_rect(dirty, s.bounds.intersect(&s.content_mask.bounds)) {
                    return false;
                }
            }
            true
        }
        PrimitiveBatch::PolychromeSprites { range, .. } => {
            let union = scene.polychrome_sprites[range.clone()]
                .iter()
                .map(|s| s.bounds.intersect(&s.content_mask.bounds))
                .reduce(|a, b| a.union(&b));
            union.map_or(true, |b| push_rect(dirty, b))
        }
        PrimitiveBatch::MonochromeSprites { range, .. } => {
            let union = scene.monochrome_sprites[range.clone()]
                .iter()
                .map(|s| s.bounds.intersect(&s.content_mask.bounds))
                .reduce(|a, b| a.union(&b));
            union.map_or(true, |b| push_rect(dirty, b))
        }
        PrimitiveBatch::SubpixelSprites { range, .. } => {
            let union = scene.subpixel_sprites[range.clone()]
                .iter()
                .map(|s| s.bounds.intersect(&s.content_mask.bounds))
                .reduce(|a, b| a.union(&b));
            union.map_or(true, |b| push_rect(dirty, b))
        }
        PrimitiveBatch::Underlines(range) => {
            let union = scene.underlines[range.clone()]
                .iter()
                .map(|u| u.bounds.intersect(&u.content_mask.bounds))
                .reduce(|a, b| a.union(&b));
            union.map_or(true, |b| push_rect(dirty, b))
        }
        PrimitiveBatch::Paths(range) => {
            let union = scene.paths[range.clone()]
                .iter()
                .map(|p| p.clipped_bounds())
                .reduce(|a, b| a.union(&b));
            union.map_or(true, |b| push_rect(dirty, b))
        }
    }
}
