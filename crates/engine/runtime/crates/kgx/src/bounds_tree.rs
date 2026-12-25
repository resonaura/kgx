// The paged tree is GPUI's (zed-industries/zed#67446 and zed-industries/gpui#513, Apache-2.0).

use crate::{Bounds, ScaledPixels};
use std::cmp;

mod page;
#[cfg(test)]
mod tests;

use page::{Entry, InternalPage, LeafPage, NodeBounds, NodeId, PageIndex, PathStep, highest_slot};

/// Bounds are stored in separate trees by size relative to everything inserted
/// so far, so that large bounds don't inflate the pages holding small ones.
const TIER_COUNT: usize = 3;
const LARGE_TIER_MIN_FRACTION: f32 = 0.25;
const MEDIUM_TIER_MIN_FRACTION: f32 = 0.0625;

/// A spatial tree optimized for finding the maximum key among intersecting bounds.
///
/// This is a paged R-tree specifically designed for assigning z-order to
/// overlapping UI elements. The key of a bounds is its ordering.
///
/// Every page stores its entries' bounds in structure-of-arrays lanes along with
/// their keys sorted ascending, so searches can scan from the highest key down and
/// stop as soon as no remaining entry can improve on the best match. Within each
/// size tier, all leaf pages are at the same depth.
///
/// Bounds that can never affect a future query result are not kept: a stored bounds
/// contained in a new bounds with an equal or greater key is overwritten by it.
///
/// Tiers, split axes and subtree choice only affect speed, never orderings.
/// Search pruning requires each internal slot's key to equal its child's
/// maximum key exactly, though its bounds may be looser.
#[derive(Debug, Default)]
pub(crate) struct BoundsTree {
    /// From largest to smallest bounds.
    tiers: [PageTree; TIER_COUNT],
    /// The union of every stored bounds.
    scene_bounds: Option<NodeBounds>,
    /// The bounds and key of a stored bounds with the greatest key, which answers
    /// any query that intersects it without searching.
    max_leaf: Option<(NodeBounds, u32)>,
    /// An ordering every insert has to stay above, raised by [`BoundsTree::barrier`].
    floor: u32,
    /// Reusable stack of the internal pages and slots visited while inserting.
    insert_path: Vec<PathStep>,
    /// Internal pages with intersecting children still to visit.
    search_stack: Vec<(usize, u8)>,
}

#[derive(Debug, Default)]
struct PageTree {
    leaf_pages: Vec<LeafPage>,
    internal_pages: Vec<InternalPage>,
    root: Option<NodeId>,
    /// The union of every bounds in this tree, valid when `root` is set.
    root_bounds: NodeBounds,
    /// The greatest key in this tree, valid when `root` is set.
    root_max_key: u32,
}

/// A page that split while inserting, described for its parent.
struct Split {
    left: Entry<NodeId>,
    right: Entry<NodeId>,
}

impl PageTree {
    fn clear(&mut self) {
        self.leaf_pages.clear();
        self.internal_pages.clear();
        self.root = None;
    }

    fn search(&self, query: &NodeBounds, best: &mut u32, search_stack: &mut Vec<(usize, u8)>) {
        let Some(root) = self.root else {
            return;
        };
        if self.root_max_key <= *best || !self.root_bounds.intersects(query) {
            return;
        }
        let mut page_index = match root.page_index() {
            PageIndex::Leaf(page_index) => {
                self.leaf_pages[page_index].scan(query, best);
                return;
            }
            PageIndex::Internal(index) => index,
        };
        let mut mask = self.internal_pages[page_index].intersection_mask(query);
        'search: loop {
            let page = &self.internal_pages[page_index];
            while mask != 0 {
                let slot = highest_slot(mask);
                // A child's result may rule out all remaining siblings.
                if page.keys[slot] <= *best {
                    break;
                }
                mask &= !(1 << slot);
                match page.children[slot].page_index() {
                    PageIndex::Leaf(index) => self.leaf_pages[index].scan(query, best),
                    PageIndex::Internal(index) => {
                        // Save one mask per branch, not one entry per child.
                        // A single matching child needs no stack traffic.
                        if mask != 0 {
                            search_stack.push((page_index, mask));
                        }
                        page_index = index;
                        mask = self.internal_pages[index].intersection_mask(query);
                        continue 'search;
                    }
                }
            }
            if *best == self.root_max_key {
                search_stack.clear();
                return;
            }
            let Some(parent) = search_stack.pop() else {
                return;
            };
            (page_index, mask) = parent;
        }
    }

    fn insert(&mut self, bounds: NodeBounds, key: u32, insert_path: &mut Vec<PathStep>) {
        let Some(root) = self.root else {
            let mut page = LeafPage::new();
            page.push(Entry {
                bounds,
                key,
                child: (),
            });
            self.root = Some(NodeId::leaf_page(self.leaf_pages.len()));
            self.root_bounds = bounds;
            self.root_max_key = key;
            self.leaf_pages.push(page);
            return;
        };
        self.root_bounds = self.root_bounds.union(&bounds);
        self.root_max_key = cmp::max(self.root_max_key, key);

        insert_path.clear();
        let mut node = root;
        let leaf_index = loop {
            match node.page_index() {
                PageIndex::Leaf(page_index) => break page_index,
                PageIndex::Internal(page_index) => {
                    let page = &self.internal_pages[page_index];
                    let slot = page.choose_subtree(&bounds);
                    insert_path.push(PathStep { page_index, slot });
                    node = page.children[slot];
                }
            }
        };

        let mut split = None;
        let leaf_page = &mut self.leaf_pages[leaf_index];
        // The overwritten bounds is contained in the new one, whose key is at
        // least as great, so it can never decide a future query.
        if let Some(slot) = leaf_page.subsumed_slot(&bounds, key) {
            leaf_page.update_slot(slot, bounds, key);
        } else if !leaf_page.is_full() {
            leaf_page.push(Entry {
                bounds,
                key,
                child: (),
            });
        } else {
            let sibling = leaf_page.split(Entry {
                bounds,
                key,
                child: (),
            });
            let left = Entry {
                bounds: leaf_page.bounds(),
                key: leaf_page.max_key(),
                child: NodeId::leaf_page(leaf_index),
            };
            let right = Entry {
                bounds: sibling.bounds(),
                key: sibling.max_key(),
                child: NodeId::leaf_page(self.leaf_pages.len()),
            };
            self.leaf_pages.push(sibling);
            split = Some(Split { left, right });
        }

        for step in insert_path.iter().rev() {
            let page = &mut self.internal_pages[step.page_index];
            let Some(Split { left, right }) = split.take() else {
                // Neither this child's bounds nor its max key change, so no
                // ancestor's does either.
                if key <= page.keys[step.slot] && page.lanes.slot_contains(step.slot, &bounds) {
                    break;
                }
                // Pages below only redistributed their contents, so this page
                // gains exactly the new bounds.
                let merged_bounds = page.lanes.get(step.slot).union(&bounds);
                let merged_key = cmp::max(page.keys[step.slot], key);
                page.update_slot(step.slot, merged_bounds, merged_key);
                continue;
            };

            page.update_slot(step.slot, left.bounds, left.key);
            if !page.is_full() {
                page.push(right);
                continue;
            }
            let sibling = page.split(right);
            let left = Entry {
                bounds: page.bounds(),
                key: page.max_key(),
                child: NodeId::internal_page(step.page_index),
            };
            let right = Entry {
                bounds: sibling.bounds(),
                key: sibling.max_key(),
                child: NodeId::internal_page(self.internal_pages.len()),
            };
            self.internal_pages.push(sibling);
            split = Some(Split { left, right });
        }

        if let Some(Split { left, right }) = split {
            let mut new_root = InternalPage::new();
            new_root.push(left);
            new_root.push(right);
            self.root = Some(NodeId::internal_page(self.internal_pages.len()));
            self.internal_pages.push(new_root);
        }
    }
}

impl BoundsTree {
    /// Clears all bounds from the tree.
    pub(crate) fn clear(&mut self) {
        for tier in &mut self.tiers {
            tier.clear();
        }
        self.scene_bounds = None;
        self.max_leaf = None;
        self.floor = 0;
        self.insert_path.clear();
        self.search_stack.clear();
    }

    /// Reserves an ordering above everything inserted so far, and holds every later insert above
    /// it.
    ///
    /// A layer that has to be drawn as a whole needs a slot nothing else can share. Inserting a
    /// screen-sized rectangle would do it, but it would also make every later query intersect that
    /// rectangle and walk the tree for nothing.
    pub(crate) fn barrier(&mut self) -> u32 {
        self.floor = self.highest() + 1;
        self.floor
    }

    pub(crate) fn highest(&self) -> u32 {
        self.max_leaf
            .map_or(0, |(_, ordering)| ordering)
            .max(self.floor)
    }

    pub(crate) fn raise_floor(&mut self, floor: u32) {
        self.floor = self.floor.max(floor);
    }

    /// Inserts bounds into the tree and returns its assigned ordering.
    ///
    /// The ordering is one greater than the maximum ordering of any existing
    /// bounds that intersect with the new bounds.
    pub(crate) fn insert(&mut self, new_bounds: Bounds<ScaledPixels>) -> u32 {
        let new_bounds = NodeBounds::from_bounds(&new_bounds);
        let ordering = self.find_max_ordering(&new_bounds).max(self.floor) + 1;
        if self
            .max_leaf
            .is_none_or(|(_, max_ordering)| ordering >= max_ordering)
        {
            self.max_leaf = Some((new_bounds, ordering));
        }
        let scene_bounds = match &self.scene_bounds {
            None => new_bounds,
            Some(scene_bounds) => scene_bounds.union(&new_bounds),
        };
        self.scene_bounds = Some(scene_bounds);
        let tier = Self::tier_for(&new_bounds, &scene_bounds);
        self.tiers[tier].insert(new_bounds, ordering, &mut self.insert_path);
        ordering
    }

    fn tier_for(bounds: &NodeBounds, scene_bounds: &NodeBounds) -> usize {
        let half_perimeter = bounds.heuristic_half_perimeter();
        let scene_half_perimeter = scene_bounds.heuristic_half_perimeter();
        if half_perimeter > scene_half_perimeter * LARGE_TIER_MIN_FRACTION {
            0
        } else if half_perimeter > scene_half_perimeter * MEDIUM_TIER_MIN_FRACTION {
            1
        } else {
            2
        }
    }

    /// Finds the maximum ordering among all bounds that intersect with the query.
    fn find_max_ordering(&mut self, query: &NodeBounds) -> u32 {
        let Some((max_bounds, max_ordering)) = self.max_leaf else {
            return 0;
        };
        if max_bounds.intersects(query) {
            return max_ordering;
        }
        let mut best = 0;
        for tier in &self.tiers {
            tier.search(query, &mut best, &mut self.search_stack);
            if best == max_ordering {
                break;
            }
        }
        best
    }
}
