// SPDX-License-Identifier: Apache-2.0

//! The places of what is in a scroll container but was not drawn there by itself.

use kgx::{IsZero, Point};

use super::{PaintedRecord, ViewportCache, ViewportEpoch};
use crate::retained_tree::RetainedTree;

/// What the box of an element in a scroll container is valid for, see [`CachedBox`].
#[derive(Clone, Copy)]
pub(crate) struct ViewportPlace {
    pub scroll_root_id: u64,
    pub epoch: ViewportEpoch,
    pub parent_own_revision: u64,
    pub ancestor_own_hash: u64,
}

impl ViewportCache {
    /// Tells the cache of a subtree that was replayed, so nothing in it recorded its place:
    /// `moved` is how far it is from where it was. It is laid out as before at `place`, so its box
    /// holds there too.
    pub(crate) fn replayed(
        &mut self,
        id: u64,
        moved: Point<kgx::Pixels>,
        place: ViewportPlace,
        tree: &RetainedTree,
    ) {
        if !moved.is_zero() {
            let mut rest = vec![id];
            while let Some(id) = rest.pop() {
                if let Some(cached) = self.boxes.get_mut(&id) {
                    cached.content_origin += moved;
                    cached.visual_bounds.origin += moved;
                }
                if let Some(element) = tree.elements.get(&id) {
                    rest.extend(&element.children);
                }
            }
        }
        // What the subtree reaches is a part of what its ancestors do.
        let parent_id = tree.elements.get(&id).and_then(|element| element.parent);
        if let Some(cached) = self.boxes.get_mut(&id) {
            cached.scroll_root_id = place.scroll_root_id;
            cached.epoch = place.epoch;
            cached.parent_own_revision = place.parent_own_revision;
            cached.ancestor_own_hash = place.ancestor_own_hash;
            self.collector.borrow_mut().push(PaintedRecord {
                element_id: id,
                parent_id,
                scroll_root_id: cached.scroll_root_id,
                epoch: cached.epoch,
                subtree_revision: cached.subtree_revision,
                parent_own_revision: cached.parent_own_revision,
                ancestor_own_hash: cached.ancestor_own_hash,
                content_origin: cached.content_origin,
                size: cached.size,
                visual_bounds: cached.visual_bounds,
                clips_children: false,
            });
        }
    }

    /// Forgets where a subtree is, so that nothing in it is left out of a build.
    pub(crate) fn forget(&mut self, id: u64, tree: &RetainedTree) {
        let mut rest = vec![id];
        while let Some(id) = rest.pop() {
            self.boxes.remove(&id);
            if let Some(element) = tree.elements.get(&id) {
                rest.extend(&element.children);
            }
        }
    }
}
