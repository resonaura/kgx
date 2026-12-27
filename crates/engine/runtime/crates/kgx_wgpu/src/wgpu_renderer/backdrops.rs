// SPDX-License-Identifier: Apache-2.0
use super::{
    BackdropBlurCache, BackdropCacheKey, MAX_BACKDROP_CACHE_ENTRIES, MAX_FRAMES_IN_FLIGHT,
};
use collections::{FxHashSet, FxHasher};
use kgx::{BlurPasses, Bounds, ScaledPixels, ShaderId, ShaderQuad};
use std::hash::{Hash, Hasher};

type Clip = Option<Bounds<ScaledPixels>>;

/// sample_backdrop clamps normalized UVs to the element. Only screen-space
/// reads and direct access to the prelude globals need the wider guard band.
fn sampling_margin(wgsl: &str) -> ScaledPixels {
    if wgsl.contains("sample_backdrop_screen") || wgsl.contains("kgx_") {
        ScaledPixels(64.)
    } else {
        // Filtering at an edge can still reach the adjacent texel.
        ScaledPixels(2.)
    }
}

/// A lens may look through a lower pane that blurs pixels outside the lens's own
/// source rectangle. Include that pane's inputs before deciding what can be reused.
#[derive(Default)]
pub(super) struct Captures(Vec<(Bounds<ScaledPixels>, Option<u64>)>);

impl Captures {
    pub(super) fn track(
        &mut self,
        scene: &kgx::Scene,
        stack: &[usize],
        clip: Clip,
        source: Clip,
        key: Option<BackdropCacheKey>,
    ) -> Option<BackdropCacheKey> {
        let (mut output, mut input) = (clip?, source?);
        for &index in stack.iter().rev() {
            let layer = scene.effects[index];
            if layer.filter.blurs() {
                output = output.dilate(BlurPasses::for_sigma(layer.filter.blur).source_margin());
            }
            if layer.filter.transforms() {
                let view = scene.layer_views(&[index])[0];
                output = view.apply_bounds(output).dilate(ScaledPixels(1.));
                input = view.apply_bounds(input).dilate(ScaledPixels(1.));
            }
        }
        let updated = key.and_then(|mut key| {
            let mut hash = FxHasher::default();
            key.underneath_digest.hash(&mut hash);
            for (area, digest) in &self.0 {
                if area.intersects(&input) {
                    (*digest)?.hash(&mut hash);
                }
            }
            key.underneath_digest = hash.finish();
            Some(key)
        });
        self.0.push((output, updated.map(|k| k.underneath_digest)));
        updated
    }
}

impl BackdropBlurCache {
    /// Keep capture and cache lookup on precisely the same region. Classify
    /// each registered program once, irrespective of the number of instances.
    pub(super) fn shader_bounds(
        &mut self,
        shader: ShaderId,
        shaders: &[ShaderQuad],
    ) -> (Clip, Clip) {
        let margin = *self.margins.entry(shader).or_insert_with(|| {
            kgx::shader_program(shader)
                .map_or(ScaledPixels(64.), |program| sampling_margin(&program.wgsl))
        });
        let Some(first) = shaders.first() else {
            return (None, None);
        };
        let bounds = shaders
            .iter()
            .skip(1)
            .fold(first.bounds, |bounds, next| bounds.union(&next.bounds));
        let sigma = first.backdrop_blur_radius;
        let blur = if sigma > 0. {
            BlurPasses::for_sigma(sigma).source_margin()
        } else {
            ScaledPixels(0.)
        };
        (
            Some(bounds.dilate(margin)),
            Some(bounds.dilate(margin + blur)),
        )
    }

    /// A moving lens can produce a new key every frame. Even a small scissor can require
    /// a full-sized cache texture. Draw every miss live, but only store recurring inputs.
    pub(super) fn select(&mut self, keys: &mut [Option<BackdropCacheKey>], frame: u64) -> bool {
        let current: FxHashSet<_> = keys.iter().flatten().copied().collect();
        // Reserve all hits before a miss can evict a texture needed later in this frame.
        let mut available = MAX_BACKDROP_CACHE_ENTRIES;
        for entry in &mut self.entries {
            if current.contains(&entry.key) {
                entry.used_frame_seq = frame;
            }
            if frame.saturating_sub(entry.used_frame_seq) <= MAX_FRAMES_IN_FLIGHT {
                available -= 1;
            }
        }
        let cached = !keys.is_empty()
            && keys
                .iter()
                .all(|k| k.as_ref().is_some_and(|k| self.contains(k)));
        if !cached {
            admit(keys, &self.previous, available, |key| self.contains(key));
        }
        self.previous = current;
        cached
    }
}

fn admit(
    keys: &mut [Option<BackdropCacheKey>],
    previous: &FxHashSet<BackdropCacheKey>,
    mut available: usize,
    cached: impl Fn(&BackdropCacheKey) -> bool,
) {
    let mut admitted = FxHashSet::default();
    for slot in keys {
        let Some(key) = *slot else { continue };
        if cached(&key) || admitted.contains(&key) {
            continue;
        }
        if available > 0 && previous.contains(&key) {
            admitted.insert(key);
            available -= 1;
        } else {
            // Keep the slot so the pass still consumes the matching key.
            *slot = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_samples_keep_a_bilinear_guard_and_screen_samples_keep_the_full_margin() {
        assert_eq!(
            sampling_margin("return sample_backdrop(input.uv);"),
            ScaledPixels(2.)
        );
        assert_eq!(
            sampling_margin("return sample_backdrop_screen(pos);"),
            ScaledPixels(64.)
        );
        assert_eq!(
            sampling_margin("textureLoad(kgx_backdrop_tex, p, 0)"),
            ScaledPixels(64.)
        );
    }

    #[test]
    fn nested_lenses_follow_the_lower_blur_beyond_their_own_clip() {
        let area = |left, width| {
            Some(Bounds::new(
                kgx::point(ScaledPixels(left), ScaledPixels(0.)),
                kgx::size(ScaledPixels(width), ScaledPixels(20.)),
            ))
        };
        let scene = kgx::Scene::default();
        let upper = |lower, x| {
            let mut captures = Captures::default();
            let _ = captures.track(&scene, &[], area(x, 30.), area(x - 8., 46.), lower);
            captures.track(&scene, &[], area(20., 5.), area(18., 9.), Some(key(3)))
        };
        assert_ne!(upper(Some(key(1)), 0.), upper(Some(key(2)), 0.));
        assert_eq!(upper(Some(key(1)), 60.), upper(Some(key(2)), 60.));
        assert!(upper(None, 0.).is_none());
        assert!(upper(None, 60.).is_some());
    }

    fn key(digest: u64) -> BackdropCacheKey {
        BackdropCacheKey {
            frame_size: (1280, 720),
            atlas_reset_epoch: 0,
            is_shader_zero_blur: false,
            sigma_bits: 2.0_f32.to_bits(),
            clip_bits: None,
            source_clip_bits: None,
            underneath_digest: digest,
        }
    }

    #[test]
    fn transient_inputs_stay_live_and_only_recurring_keys_are_stored() {
        let mut cache = BackdropBlurCache::default();
        cache.sync_frame_size((1280, 720));
        let mut first = [Some(key(1)), None, Some(key(1))];
        assert!(!cache.select(&mut first, 1));
        assert_eq!(first, [None; 3]);
        let mut second = [Some(key(2)), None, Some(key(1))];
        assert!(!cache.select(&mut second, 2));
        assert_eq!(second, [None, None, Some(key(1))]);
        cache.sync_frame_size((1920, 1080));
        cache.sync_frame_size((1280, 720));
        let mut resized = [Some(key(1))];
        assert!(!cache.select(&mut resized, 3));
        assert_eq!(resized, [None]);
    }

    #[test]
    fn repeated_keys_share_one_slot_and_hits_survive_capacity_pressure() {
        let [a, b, hit] = [key(1), key(2), key(3)];
        let mut keys = [Some(a), Some(b), Some(a), Some(hit)];
        let previous = [a, b].into_iter().collect();
        admit(&mut keys, &previous, 1, |key| *key == hit);
        assert_eq!(keys, [Some(a), None, Some(a), Some(hit)]);
    }
}
