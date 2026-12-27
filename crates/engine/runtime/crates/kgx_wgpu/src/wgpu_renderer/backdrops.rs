// SPDX-License-Identifier: Apache-2.0
use super::{
    BackdropBlurCache, BackdropCacheKey, MAX_BACKDROP_CACHE_ENTRIES, MAX_FRAMES_IN_FLIGHT,
};
use collections::FxHashSet;

impl BackdropBlurCache {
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
