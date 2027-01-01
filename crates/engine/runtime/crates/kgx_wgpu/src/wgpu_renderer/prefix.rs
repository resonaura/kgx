// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Keep one completely composited background below a moving window or the dock. A
//! change below the split invalidates the entire picture, including all its glass.
//! Glass above the split still samples the restored pixels in normal paint order.

use super::{
    BackdropCacheKey, Held, IDLE_RELEASE, Instant, Scratch, WgpuRenderer, damage, layers,
    occlusion::RectF,
};
use collections::FxHasher;
use kgx::Scene;
use std::hash::{Hash, Hasher};

const MAX_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) struct Key {
    pub batches: usize,
    pub backdrops: usize,
    digest: u64,
}

#[derive(Default)]
pub(super) struct Signatures {
    keys: Vec<Key>,
    digest: FxHasher,
}

impl Signatures {
    fn new(size: (u32, u32), epoch: u64, opaque: bool, bgr: bool) -> Self {
        let mut result = Self::default();
        (size, epoch, opaque, bgr).hash(&mut result.digest);
        result
    }

    /// Finish the preceding batch. Hash its partition into layers too: drawing two
    /// things into one layer differs from compositing two identical layers separately.
    pub fn boundary(
        &mut self,
        scene: &Scene,
        batches: &[layers::Batch],
        at: usize,
        backdrops: usize,
        names: impl Iterator<Item = u64>,
    ) {
        let Some(prev) = at.checked_sub(1).map(|i| &batches[i]) else {
            return;
        };
        prev.chain.hash(&mut self.digest);
        scene.batch_order(&prev.primitive).hash(&mut self.digest);
        std::mem::discriminant(&prev.primitive).hash(&mut self.digest);
        for name in names {
            self.digest.write_u64(name);
        }
        at.hash(&mut self.digest);
        if backdrops == 0 {
            return;
        }
        // A snapshot can only be made with the stack closed. A mergeable
        // sibling keeps its predecessor's scratch texture open.
        if let (Some(&a), Some(&b)) = (prev.chain.first(), batches[at].chain.first())
            && (a == b || scene.effects[a].can_merge_with(&scene.effects[b]))
        {
            return;
        }
        self.keys.push(Key {
            batches: at,
            backdrops,
            digest: self.digest.finish(),
        });
    }
}

#[derive(Default)]
pub(super) struct Cache {
    previous: Vec<(Key, u8)>,
    saved: Option<Key>,
    pending: Option<Key>,
    image: Option<Scratch>,
    #[cfg(test)]
    pub hits: usize,
}

#[derive(Default)]
pub(super) struct Plan {
    pub save: Option<Key>,
    pub skip: usize,
    pub slots: usize,
    pub restore: Option<wgpu::TextureView>,
}

impl Cache {
    fn plan(&mut self, signatures: Signatures, large: bool, now: Instant) -> Plan {
        // Windows can settle one after another. Move the split forward once
        // more glass stays still, without chasing a single repeated frame.
        let mut stable = None;
        let mut hit = None;
        for (i, key) in signatures.keys.iter().copied().enumerate() {
            let count = match self.previous.get_mut(i) {
                Some((old, count)) if *old == key => {
                    *count = count.saturating_add(1);
                    *count
                }
                _ => {
                    self.previous.truncate(i);
                    self.previous.push((key, 1));
                    1
                }
            };
            if Some(key) == self.saved {
                hit = Some(key);
            }
            if count >= 3 {
                stable = Some(key);
            }
        }
        self.previous.truncate(signatures.keys.len());
        let promote = large
            && stable
                .is_some_and(|next| hit.is_none_or(|current| next.backdrops > current.backdrops));
        if let Some(key) = hit
            && !promote
            && let Some(image) = &mut self.image
        {
            #[cfg(test)]
            {
                self.hits += 1;
            }
            return Plan {
                skip: key.batches,
                slots: key.backdrops,
                restore: Some(image.touch(now)),
                save: None,
            };
        }
        // A small partial redraw should never pay for filling a screen-sized texture.
        Plan {
            save: stable.filter(|_| large),
            ..Plan::default()
        }
    }

    pub fn submitted(&mut self) {
        if let Some(key) = self.pending.take() {
            self.saved = Some(key);
        }
    }

    pub fn release_idle_at(&mut self, now: Instant) {
        if self
            .image
            .as_ref()
            .is_some_and(|s| now.duration_since(s.used) >= IDLE_RELEASE)
        {
            *self = Self::default();
        }
    }
}

pub(super) struct FramePlan {
    pub damage: Option<RectF>,
    pub replay: Plan,
    pub keys: Vec<Option<BackdropCacheKey>>,
}

impl WgpuRenderer {
    pub(super) fn plan_frame(
        &mut self,
        scene: &Scene,
        batches: &[layers::Batch],
        has_backdrops: bool,
        opaque_frame: bool,
        surface: bool,
    ) -> FramePlan {
        let incremental = kgx::incremental_rendering_enabled();
        let mirror_history = self.resources_mut().filter_targets.painted.take();
        if surface && has_backdrops && incremental {
            self.held = Held::Tracked(mirror_history);
        }
        let (epoch, generations) =
            if incremental && (has_backdrops || matches!(self.held, Held::Tracked(_))) {
                self.atlas.snapshot_tile_generations()
            } else {
                (0, None)
            };
        let generation = |texture, tile| {
            generations
                .as_ref()
                .and_then(|all| all.get(&(texture, tile)).copied())
                .unwrap_or(0)
        };
        let (damage, replay) = self.plan_replay(
            scene,
            batches,
            has_backdrops,
            opaque_frame,
            epoch,
            generation,
        );
        // Lower glass still participates in the digests of captures above the split.
        let keys = if has_backdrops {
            self.precompute_backdrop_keys(scene, batches, epoch, generation)
        } else {
            Vec::new()
        };
        FramePlan {
            damage,
            replay,
            keys,
        }
    }

    /// Build damage and snapshot signatures from a single walk over the instances.
    fn plan_replay(
        &mut self,
        scene: &Scene,
        batches: &[layers::Batch],
        has_backdrops: bool,
        opaque: bool,
        epoch: u64,
        generation: impl Fn(kgx::AtlasTextureId, kgx::TileId) -> u64,
    ) -> (Option<RectF>, Plan) {
        // A recording that never reached the queue cannot supply a snapshot.
        self.resources_mut().prefix.pending = None;
        let Held::Tracked(old) = std::mem::take(&mut self.held) else {
            return (None, Plan::default());
        };
        let size = self.frame_size;
        let pixels = u64::from(size.0) * u64::from(size.1);
        let bytes = self
            .surface_config
            .format
            .block_copy_size(None)
            .unwrap_or(4);
        let enabled = has_backdrops && pixels <= MAX_BYTES / u64::from(bytes);
        let mut signatures = enabled.then(|| Signatures::new(size, epoch, opaque, self.is_bgr));
        let frame = damage::Frame::new(
            scene,
            batches,
            &mut self.resources_mut().backdrop_cache,
            size,
            epoch,
            generation,
            signatures.as_mut(),
        );
        let damage = frame.since(old.as_ref());
        self.held = Held::Tracked(Some(frame.into_painted()));
        let now = self.frame_time;
        let large = damage.is_none_or(|r| r.area() >= pixels as f32 * 0.2);
        let plan = signatures.map_or_else(Plan::default, |s| {
            self.resources_mut().prefix.plan(s, large, now)
        });
        (damage, plan)
    }

    pub(super) fn save_prefix(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        source: Option<&wgpu::Texture>,
        key: Key,
    ) {
        let size = self.frame_size;
        let now = self.frame_time;
        let format = self.surface_config.format;
        let res = self.resources_mut();
        let source = source
            .or_else(|| res.filter_targets.frame.as_ref().map(|s| &s.texture))
            .expect("a capture uses the direct or mirrored frame");
        let cache = &mut res.prefix;
        let image = cache.image.get_or_insert_with(|| {
            Scratch::new(
                &res.device,
                "stack_background",
                format,
                size,
                1,
                wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::TEXTURE_BINDING,
                now,
            )
        });
        image.used = now;
        encoder.copy_texture_to_texture(
            source.as_image_copy(),
            image.texture.as_image_copy(),
            source.size(),
        );
        cache.saved = None;
        cache.pending = Some(key);
    }
}
