// SPDX-License-Identifier: Apache-2.0

//! Blurred grounds of glass, kept while nothing under the glass changes.

use std::sync::Arc;

use collections::FxHashMap;

use super::blur::BlurredBackdrop;
use super::program::BackdropCacheKey;

const MAX_CACHE_ENTRIES: usize = 32;
const MAX_CACHE_BYTES: usize = 32 * 1024 * 1024;

struct CacheEntry {
    backdrop: Arc<BlurredBackdrop>,
    last_used_seq: u64,
    bytes: usize,
}

/// Content-addressed LRU cache of blurred backdrop regions for `kgx_soft`.
pub(crate) struct SoftBackdropCache {
    frame_size: (u32, u32),
    entries: FxHashMap<BackdropCacheKey, CacheEntry>,
    total_bytes: usize,
    pub(crate) hits: u64,
    pub(crate) misses: u64,
}

impl SoftBackdropCache {
    pub(crate) fn new() -> Self {
        Self {
            frame_size: (0, 0),
            entries: FxHashMap::default(),
            total_bytes: 0,
            hits: 0,
            misses: 0,
        }
    }

    pub(crate) fn sync_frame_size(&mut self, frame_size: (u32, u32)) {
        if self.frame_size != frame_size {
            self.frame_size = frame_size;
            self.entries.clear();
            self.total_bytes = 0;
        }
    }

    pub(crate) fn get(
        &mut self,
        key: &BackdropCacheKey,
        frame_seq: u64,
    ) -> Option<Arc<BlurredBackdrop>> {
        if let Some(entry) = self.entries.get_mut(key) {
            entry.last_used_seq = frame_seq;
            self.hits = self.hits.wrapping_add(1);
            kgx::record_backdrop_cache_hit();
            return Some(Arc::clone(&entry.backdrop));
        }
        None
    }

    pub(crate) fn insert(
        &mut self,
        key: BackdropCacheKey,
        backdrop: Arc<BlurredBackdrop>,
        frame_seq: u64,
    ) {
        self.misses = self.misses.wrapping_add(1);
        let bytes = backdrop.pixels.len();
        if bytes > MAX_CACHE_BYTES {
            return;
        }
        if let Some(old) = self.entries.remove(&key) {
            self.total_bytes = self.total_bytes.saturating_sub(old.bytes);
        }
        while (self.entries.len() >= MAX_CACHE_ENTRIES
            || self.total_bytes + bytes > MAX_CACHE_BYTES)
            && !self.entries.is_empty()
        {
            if let Some(oldest_key) = self
                .entries
                .iter()
                .min_by_key(|(_, e)| e.last_used_seq)
                .map(|(k, _)| *k)
            {
                if let Some(removed) = self.entries.remove(&oldest_key) {
                    self.total_bytes = self.total_bytes.saturating_sub(removed.bytes);
                }
            } else {
                break;
            }
        }
        self.total_bytes += bytes;
        self.entries.insert(
            key,
            CacheEntry {
                backdrop,
                last_used_seq: frame_seq,
                bytes,
            },
        );
    }
}
