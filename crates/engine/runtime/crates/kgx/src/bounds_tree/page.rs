//! The pages of the tree of bounds.

use crate::{Bounds, ScaledPixels};
use std::cmp::Ordering;

/// Maximum entries per page. Eight lanes of each coordinate fit in two 16-byte
/// aligned vectors for 32-bit coordinates.
pub(super) const PAGE_CAPACITY: usize = 8;

/// When a full page receives a ninth entry, this many entries stay in the
/// original page and the rest move to a new sibling page.
const SPLIT_LEFT_LEN: usize = 4;

/// Maps between `f32` bits and integers ordered exactly like
/// [`f32::total_cmp`], which `ScaledPixels` uses for its ordering. The mapping
/// is its own inverse.
///
/// As `i32`, negative floats already sort below non-negative ones, but in
/// reverse order; flipping their low 31 bits corrects that.
///
/// If `ScaledPixels` stops ordering by `total_cmp`, this must change with it,
/// or the tree's intersections will disagree with [`Bounds::intersects`].
#[inline]
fn total_order_bits(bits: i32) -> i32 {
    bits ^ (((bits >> 31) as u32 >> 1) as i32)
}

#[inline]
fn encode_scaled_pixels(value: ScaledPixels) -> i32 {
    total_order_bits(value.0.to_bits() as i32)
}

#[inline]
fn decode_scaled_pixels(key: i32) -> f32 {
    f32::from_bits(total_order_bits(key) as u32)
}

fn clamped_extent(min: f32, max: f32) -> f32 {
    let extent = max - min;
    if extent > 0.0 { extent } else { 0.0 }
}

/// The approximate length from `min` to `max`, or zero if `max` isn't greater.
/// Only used to decide where bounds are stored.
fn heuristic_extent(min: i32, max: i32) -> f32 {
    clamped_extent(decode_scaled_pixels(min), decode_scaled_pixels(max))
}

/// The approximate midpoint of `min` and `max`. Only used to decide where
/// bounds are stored.
fn heuristic_center(min: i32, max: i32) -> f32 {
    decode_scaled_pixels(min) * 0.5 + decode_scaled_pixels(max) * 0.5
}

/// Identifies a leaf page or an internal page.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct NodeId(u32);

pub(super) enum PageIndex {
    Leaf(usize),
    Internal(usize),
}

impl NodeId {
    const LEAF_PAGE_BIT: u32 = 1 << 31;

    pub(super) fn leaf_page(index: usize) -> Self {
        debug_assert!(
            index < Self::LEAF_PAGE_BIT as usize,
            "page index {index} collides with the leaf page bit"
        );
        Self(index as u32 | Self::LEAF_PAGE_BIT)
    }

    pub(super) fn internal_page(index: usize) -> Self {
        debug_assert!(
            index < Self::LEAF_PAGE_BIT as usize,
            "page index {index} collides with the leaf page bit"
        );
        Self(index as u32)
    }

    pub(super) fn is_leaf_page(self) -> bool {
        self.0 & Self::LEAF_PAGE_BIT != 0
    }

    pub(super) fn index(self) -> usize {
        (self.0 & !Self::LEAF_PAGE_BIT) as usize
    }

    pub(super) fn page_index(self) -> PageIndex {
        if self.is_leaf_page() {
            PageIndex::Leaf(self.index())
        } else {
            PageIndex::Internal(self.index())
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct PathStep {
    pub(super) page_index: usize,
    pub(super) slot: usize,
}

/// Bounds stored as encoded corners.
///
/// Coordinates are stored as [`total_order_bits`] integers so comparisons match
/// `ScaledPixels`'s `Ord` (`f32::total_cmp`). The corners are not reordered for
/// negative sizes, so `intersects` agrees with [`Bounds::intersects`] for every
/// input.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct NodeBounds {
    pub(super) min_x: i32,
    pub(super) min_y: i32,
    pub(super) max_x: i32,
    pub(super) max_y: i32,
}

impl NodeBounds {
    pub(super) fn from_bounds(bounds: &Bounds<ScaledPixels>) -> Self {
        let max_x = bounds.origin.x + bounds.size.width;
        let max_y = bounds.origin.y + bounds.size.height;
        Self {
            min_x: encode_scaled_pixels(bounds.origin.x),
            min_y: encode_scaled_pixels(bounds.origin.y),
            max_x: encode_scaled_pixels(max_x),
            max_y: encode_scaled_pixels(max_y),
        }
    }

    pub(super) fn heuristic_half_perimeter(&self) -> f32 {
        heuristic_extent(self.min_x, self.max_x) + heuristic_extent(self.min_y, self.max_y)
    }

    #[inline]
    pub(super) fn intersects(&self, other: &Self) -> bool {
        self.min_x < other.max_x
            && self.max_x > other.min_x
            && self.min_y < other.max_y
            && self.max_y > other.min_y
    }

    #[inline]
    pub(super) fn union(&self, other: &Self) -> Self {
        Self {
            min_x: self.min_x.min(other.min_x),
            min_y: self.min_y.min(other.min_y),
            max_x: self.max_x.max(other.max_x),
            max_y: self.max_y.max(other.max_y),
        }
    }
}

#[derive(Clone, Debug)]
#[repr(C, align(16))]
pub(super) struct BoundsLanes {
    pub(super) min_x: [i32; PAGE_CAPACITY],
    pub(super) min_y: [i32; PAGE_CAPACITY],
    pub(super) max_x: [i32; PAGE_CAPACITY],
    pub(super) max_y: [i32; PAGE_CAPACITY],
}

impl BoundsLanes {
    pub(super) fn new() -> Self {
        Self {
            min_x: [0; PAGE_CAPACITY],
            min_y: [0; PAGE_CAPACITY],
            max_x: [0; PAGE_CAPACITY],
            max_y: [0; PAGE_CAPACITY],
        }
    }

    pub(super) fn get(&self, slot: usize) -> NodeBounds {
        NodeBounds {
            min_x: self.min_x[slot],
            min_y: self.min_y[slot],
            max_x: self.max_x[slot],
            max_y: self.max_y[slot],
        }
    }

    pub(super) fn set(&mut self, slot: usize, bounds: NodeBounds) {
        self.min_x[slot] = bounds.min_x;
        self.min_y[slot] = bounds.min_y;
        self.max_x[slot] = bounds.max_x;
        self.max_y[slot] = bounds.max_y;
    }

    pub(super) fn swap(&mut self, a: usize, b: usize) {
        self.min_x.swap(a, b);
        self.min_y.swap(a, b);
        self.max_x.swap(a, b);
        self.max_y.swap(a, b);
    }

    /// Returns a bit per slot, including unused slots, set when the slot
    /// intersects `query`.
    #[inline(always)]
    pub(super) fn intersection_mask(&self, query: &NodeBounds) -> u8 {
        let mut mask = 0u8;
        // Non-short-circuiting `&` keeps this loop branch-free so it can be
        // vectorized across all lanes.
        for slot in 0..PAGE_CAPACITY {
            let hit = (self.min_x[slot] < query.max_x)
                & (self.max_x[slot] > query.min_x)
                & (self.min_y[slot] < query.max_y)
                & (self.max_y[slot] > query.min_y);
            mask |= (hit as u8) << slot;
        }
        mask
    }

    #[inline(always)]
    pub(super) fn slot_contains(&self, slot: usize, inner: &NodeBounds) -> bool {
        self.min_x[slot] <= inner.min_x
            && inner.max_x <= self.max_x[slot]
            && self.min_y[slot] <= inner.min_y
            && inner.max_y <= self.max_y[slot]
    }

    #[inline(always)]
    pub(super) fn is_contained_by(&self, slot: usize, outer: &NodeBounds) -> bool {
        outer.min_x <= self.min_x[slot]
            && self.max_x[slot] <= outer.max_x
            && outer.min_y <= self.min_y[slot]
            && self.max_y[slot] <= outer.max_y
    }
}

/// An entry being moved into a page.
#[derive(Clone, Copy, Debug)]
pub(super) struct Entry<Child> {
    pub(super) bounds: NodeBounds,
    pub(super) key: u32,
    pub(super) child: Child,
}

/// Up to [`PAGE_CAPACITY`] entries, sorted ascending by key.
///
/// Never empty, since splits leave entries on both sides and nothing is removed.
///
/// In a leaf page, each entry is a stored bounds and its key. In an internal
/// page, each entry is a child page with the union of its bounds and its
/// maximum key.
#[derive(Clone, Debug)]
pub(super) struct Page<Child> {
    pub(super) lanes: BoundsLanes,
    pub(super) keys: [u32; PAGE_CAPACITY],
    pub(super) children: [Child; PAGE_CAPACITY],
    pub(super) len: u8,
}

pub(super) type LeafPage = Page<()>;
pub(super) type InternalPage = Page<NodeId>;

impl<Child: Copy + Default> Page<Child> {
    pub(super) fn new() -> Self {
        Self {
            lanes: BoundsLanes::new(),
            keys: [0; PAGE_CAPACITY],
            children: [Child::default(); PAGE_CAPACITY],
            len: 0,
        }
    }

    pub(super) fn len(&self) -> usize {
        self.len as usize
    }

    pub(super) fn is_full(&self) -> bool {
        self.len() == PAGE_CAPACITY
    }

    pub(super) fn max_key(&self) -> u32 {
        self.keys[self.len() - 1]
    }

    /// Bits of the slots that `query` intersects, excluding unused slots.
    #[inline(always)]
    pub(super) fn intersection_mask(&self, query: &NodeBounds) -> u8 {
        let used_slots = ((1u16 << self.len) - 1) as u8;
        self.lanes.intersection_mask(query) & used_slots
    }

    pub(super) fn entry(&self, slot: usize) -> Entry<Child> {
        Entry {
            bounds: self.lanes.get(slot),
            key: self.keys[slot],
            child: self.children[slot],
        }
    }

    pub(super) fn bounds(&self) -> NodeBounds {
        let mut bounds = self.lanes.get(0);
        for slot in 1..self.len() {
            bounds = bounds.union(&self.lanes.get(slot));
        }
        bounds
    }

    pub(super) fn swap_slots(&mut self, a: usize, b: usize) {
        self.lanes.swap(a, b);
        self.keys.swap(a, b);
        self.children.swap(a, b);
    }

    pub(super) fn restore_key_order(&mut self, mut slot: usize) {
        while slot > 0 && self.keys[slot - 1] > self.keys[slot] {
            self.swap_slots(slot - 1, slot);
            slot -= 1;
        }
        while slot + 1 < self.len() && self.keys[slot + 1] < self.keys[slot] {
            self.swap_slots(slot, slot + 1);
            slot += 1;
        }
    }

    pub(super) fn update_slot(&mut self, slot: usize, bounds: NodeBounds, key: u32) {
        self.lanes.set(slot, bounds);
        self.keys[slot] = key;
        self.restore_key_order(slot);
    }

    pub(super) fn push(&mut self, entry: Entry<Child>) {
        debug_assert!(!self.is_full());
        let slot = self.len();
        self.lanes.set(slot, entry.bounds);
        self.keys[slot] = entry.key;
        self.children[slot] = entry.child;
        self.len += 1;
        self.restore_key_order(slot);
    }

    /// Splits this full page and `extra` along the longer axis of their union,
    /// keeping [`SPLIT_LEFT_LEN`] entries here and returning the rest as a new page.
    pub(super) fn split(&mut self, extra: Entry<Child>) -> Self {
        debug_assert!(self.is_full());
        let mut entries: [Entry<Child>; PAGE_CAPACITY + 1] = std::array::from_fn(|slot| {
            if slot < PAGE_CAPACITY {
                self.entry(slot)
            } else {
                extra
            }
        });

        let mut union = entries[0].bounds;
        for entry in &entries[1..] {
            union = union.union(&entry.bounds);
        }
        let width = heuristic_extent(union.min_x, union.max_x);
        let height = heuristic_extent(union.min_y, union.max_y);
        let split_along_x = height.partial_cmp(&width) != Some(Ordering::Greater);
        let mut centers: [f32; PAGE_CAPACITY + 1] = std::array::from_fn(|slot| {
            let bounds = &entries[slot].bounds;
            if split_along_x {
                heuristic_center(bounds.min_x, bounds.max_x)
            } else {
                heuristic_center(bounds.min_y, bounds.max_y)
            }
        });

        // Insertion sort with `total_cmp` handles NaN centers without panicking.
        for start in 1..entries.len() {
            let mut slot = start;
            while slot > 0 && centers[slot - 1].total_cmp(&centers[slot]) == Ordering::Greater {
                centers.swap(slot - 1, slot);
                entries.swap(slot - 1, slot);
                slot -= 1;
            }
        }

        let mut entries = entries.into_iter();
        self.len = 0;
        for entry in entries.by_ref().take(SPLIT_LEFT_LEN) {
            self.push(entry);
        }
        let mut sibling = Self::new();
        for entry in entries {
            sibling.push(entry);
        }
        sibling
    }
}

impl LeafPage {
    /// Finds a stored bounds that `bounds` with `key` makes redundant.
    ///
    /// Best effort: other pages aren't checked and only the first match is
    /// replaced, so redundant bounds can remain.
    pub(super) fn subsumed_slot(&self, bounds: &NodeBounds, key: u32) -> Option<usize> {
        (0..self.len())
            .find(|&slot| self.keys[slot] <= key && self.lanes.is_contained_by(slot, bounds))
    }

    /// The greatest key of what `query` intersects here, if it is above `best`.
    #[inline(always)]
    pub(super) fn scan(&self, query: &NodeBounds, best: &mut u32) {
        debug_assert!(self.max_key() > *best);
        let mask = self.intersection_mask(query);
        if mask != 0 {
            // Keys ascend with slots, so the highest set bit has the greatest key.
            *best = (*best).max(self.keys[highest_slot(mask)]);
        }
    }
}

impl InternalPage {
    pub(super) fn choose_subtree(&self, bounds: &NodeBounds) -> usize {
        let lanes = &self.lanes;
        let len = self.len();
        let mut best_slot = 0;
        let mut best_half_perimeter =
            heuristic_extent(lanes.min_x[0], lanes.max_x[0])
                + heuristic_extent(lanes.min_y[0], lanes.max_y[0]);
        let mut best_enlargement = heuristic_extent(
            lanes.min_x[0].min(bounds.min_x),
            lanes.max_x[0].max(bounds.max_x),
        ) + heuristic_extent(
            lanes.min_y[0].min(bounds.min_y),
            lanes.max_y[0].max(bounds.max_y),
        ) - best_half_perimeter;

        for slot in 1..len {
            let half_perimeter = heuristic_extent(lanes.min_x[slot], lanes.max_x[slot])
                + heuristic_extent(lanes.min_y[slot], lanes.max_y[slot]);
            let enlargement = heuristic_extent(
                lanes.min_x[slot].min(bounds.min_x),
                lanes.max_x[slot].max(bounds.max_x),
            ) + heuristic_extent(
                lanes.min_y[slot].min(bounds.min_y),
                lanes.max_y[slot].max(bounds.max_y),
            ) - half_perimeter;

            let is_better = match enlargement.partial_cmp(&best_enlargement) {
                Some(Ordering::Less) => true,
                Some(Ordering::Equal) => half_perimeter < best_half_perimeter,
                _ => false,
            };
            if is_better {
                best_slot = slot;
                best_half_perimeter = half_perimeter;
                best_enlargement = enlargement;
            }
        }
        best_slot
    }
}

#[inline(always)]
pub(super) fn highest_slot(mask: u8) -> usize {
    debug_assert_ne!(mask, 0, "callers skip pages with no intersecting slots");
    7 - mask.leading_zeros() as usize
}
