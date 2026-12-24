// SPDX-License-Identifier: Apache-2.0

//! The places of what is in a scroll container but was not drawn there by itself.

use std::collections::HashMap;

use kgx::{px, Along as _, Axis, Bounds, IsZero, Pixels, Point, ScrollHandle};
use rustc_hash::FxHashMap;

use super::record::LeftOut;
use super::{ActiveScrollClip, PaintedRecord, ViewportCache, ViewportEpoch};
use crate::retained_tree::{RetainedElement, RetainedTree};
use crate::sticky::StickyInsets;

/// What the box of an element in a scroll container is valid for, see [`CachedBox`].
#[derive(Clone, Copy)]
pub(crate) struct ViewportPlace {
    pub scroll_root_id: u64,
    pub epoch: ViewportEpoch,
    pub parent_own_revision: u64,
    pub ancestor_own_hash: u64,
}

impl ViewportCache {
    fn shift(&mut self, id: u64, moved: Point<Pixels>, tree: &RetainedTree) {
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

    /// What a spacer needs to tell where the `children` it stands for are.
    pub(super) fn left_out(
        &self,
        clip: &ActiveScrollClip,
        parent_id: Option<u64>,
        children: &[u64],
        main: Option<Axis>,
        start: Point<Pixels>,
    ) -> LeftOut {
        LeftOut {
            collector: self.collector.clone(),
            scroll_handles: clip.scroll_handles.clone(),
            parent_id,
            first: children[0],
            count: children.len(),
            main,
            start,
            root_origin: clip.scroll_handles[0].bounds().origin,
        }
    }

    /// Moves the boxes of what was left out of the last frame to where its spacers were.
    pub(super) fn follow_left_out(&mut self, tree: &RetainedTree) {
        let records = std::mem::take(&mut self.collector.borrow_mut().left_out);
        let mut painted: Option<FxHashMap<u64, Point<Pixels>>> = None;
        for record in records {
            let mut moved = record.moved;
            if let (Some(main), Some(parent)) = (record.main, record.parent_id) {
                // A run is only as wide as its widest child, so its other side says nothing.
                let painted = painted.get_or_insert_with(|| {
                    let entries = &self.collector.borrow().entries;
                    entries.iter().map(|entry| (entry.element_id, entry.content_origin)).collect()
                });
                let across = match (painted.get(&parent), self.boxes.get(&parent)) {
                    (Some(now), Some(before)) => *now - before.content_origin,
                    _ => record.root_moved.unwrap_or_default(),
                };
                moved = across.apply_along(main, |_| record.moved.along(main));
            }
            // Less than this is a rounding error.
            if moved.x.abs() < px(0.01) && moved.y.abs() < px(0.01) {
                continue;
            }
            if record.count == 1 {
                self.shift(record.first, moved, tree);
                continue;
            }
            let parent = record.parent_id.and_then(|parent| tree.elements.get(&parent));
            let children = parent.map_or(&[][..], |parent| &parent.children[..]);
            let run = children.iter().skip_while(|child| **child != record.first);
            for child in run.take(record.count) {
                self.shift(*child, moved, tree);
            }
        }
    }

    /// Where an element of a scroll container is in the window though it may not have been drawn,
    /// because it is too far from what is in view. Nothing when it has no such place: it is hidden,
    /// changed since the last frame, or was never laid out.
    pub(crate) fn place(
        &mut self,
        id: u64,
        tree: &RetainedTree,
        scroll_handles: &HashMap<u64, ScrollHandle>,
    ) -> Option<Bounds<Pixels>> {
        self.follow_left_out(tree);
        let element = tree.elements.get(&id)?;
        let cached = self.boxes.get(&id)?;
        let parent = element.parent.and_then(|parent| tree.elements.get(&parent));
        if is_hidden(element)
            || cached.subtree_revision != element.subtree_revision
            || cached.parent_own_revision != parent.map_or(0, |parent| parent.own_revision)
        {
            return None;
        }
        let mut origin = cached.content_origin;
        // A sticky element does not follow the scroll containers it is in.
        let mut follows = true;
        let mut next = parent;
        while let Some(parent) = next {
            // Other elements than a div place their children in their own way.
            if is_hidden(parent) || parent.element_type != "div" {
                return None;
            }
            if follows {
                match scroll_handles.get(&parent.id) {
                    Some(handle) => origin += handle.visual_offset(),
                    None => {
                        let insets = parent.style.as_deref().and_then(StickyInsets::from_style);
                        follows = insets.is_none();
                    }
                }
            }
            next = parent.parent.and_then(|parent| tree.elements.get(&parent));
        }
        Some(Bounds { origin, size: cached.size })
    }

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
            self.shift(id, moved, tree);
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

fn is_hidden(element: &RetainedElement) -> bool {
    let style = element.style.as_deref();
    style.is_some_and(|style| style.display.as_deref() == Some("none"))
}
