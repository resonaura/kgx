//! The tree against a plain list of everything inserted.

use super::page::PAGE_CAPACITY;
use super::*;
use crate::{Point, Size};
use rand::{Rng, SeedableRng, rngs::StdRng};

const ITEM_COUNT: usize = 2_500;
const INVARIANT_CHECK_INTERVAL: usize = 97;

type Item = Bounds<ScaledPixels>;

fn bounds(x: f32, y: f32, width: f32, height: f32) -> Item {
    Bounds {
        origin: Point {
            x: ScaledPixels(x),
            y: ScaledPixels(y),
        },
        size: Size {
            width: ScaledPixels(width),
            height: ScaledPixels(height),
        },
    }
}

/// Inserts every item into `tree` and a plain list, asserting that they agree on every ordering
/// and that the tree stays well-formed. Now and then a barrier is raised between the items.
fn assert_matches_list(tree: &mut BoundsTree, items: &[Item], barriers: bool, label: &str) {
    let mut inserted: Vec<(Item, u32)> = Vec::with_capacity(items.len());
    let mut floor = 0;
    let mut highest = 0;
    for (at, item) in items.iter().enumerate() {
        if barriers && at % 400 == 399 {
            highest += 1;
            floor = highest;
            assert_eq!(tree.barrier(), floor, "{label}: barrier before {at}");
        }
        let below = inserted
            .iter()
            .filter(|(bounds, _)| bounds.intersects(item))
            .map(|(_, ordering)| *ordering)
            .max()
            .unwrap_or(0);
        let expected = below.max(floor) + 1;
        assert_eq!(tree.insert(*item), expected, "{label}: item {at} {item:?}");
        inserted.push((*item, expected));
        highest = highest.max(expected);
        assert_eq!(tree.highest(), highest, "{label}: item {at}");
        if at % INVARIANT_CHECK_INTERVAL == 0 {
            assert_invariants(tree, inserted.len(), label);
        }
    }
    assert_invariants(tree, inserted.len(), label);
}

fn check(label: &str, items: &[Item]) {
    for barriers in [false, true] {
        assert_matches_list(&mut BoundsTree::default(), items, barriers, label);
    }
}

fn assert_invariants(tree: &BoundsTree, inserted: usize, label: &str) {
    let mut stored = 0;
    let mut max_key = 0;
    for tier in &tree.tiers {
        let Some(root) = tier.root else {
            assert!(tier.leaf_pages.is_empty() && tier.internal_pages.is_empty());
            continue;
        };
        let mut leaf_depth = None;
        let mut pages = 0;
        let mut stack = vec![(root, 0usize)];
        while let Some((node, depth)) = stack.pop() {
            pages += 1;
            let (page_bounds, page_key) = summary(tier, node);
            match node.page_index() {
                PageIndex::Leaf(at) => {
                    assert_eq!(*leaf_depth.get_or_insert(depth), depth, "{label}");
                    let page = &tier.leaf_pages[at];
                    assert!((1..=PAGE_CAPACITY).contains(&page.len()), "{label}");
                    assert!(page.keys[..page.len()].is_sorted(), "{label}");
                    stored += page.len();
                }
                PageIndex::Internal(at) => {
                    let page = &tier.internal_pages[at];
                    assert!(page.keys[..page.len()].is_sorted(), "{label}");
                    for slot in 0..page.len() {
                        let (bounds, key) = summary(tier, page.children[slot]);
                        assert_eq!(page.keys[slot], key, "{label}: stale key");
                        assert!(page.lanes.slot_contains(slot, &bounds), "{label}");
                        stack.push((page.children[slot], depth + 1));
                    }
                }
            }
            if node == root {
                assert_eq!(tier.root_max_key, page_key, "{label}");
                assert_eq!(tier.root_bounds.union(&page_bounds), tier.root_bounds);
            }
        }
        assert_eq!(pages, tier.leaf_pages.len() + tier.internal_pages.len());
        max_key = max_key.max(tier.root_max_key);
    }
    assert!(stored <= inserted, "{label}");
    assert_eq!(tree.max_leaf.map_or(0, |(_, key)| key), max_key, "{label}");
}

fn summary(tier: &PageTree, node: NodeId) -> (NodeBounds, u32) {
    match node.page_index() {
        PageIndex::Leaf(at) => (tier.leaf_pages[at].bounds(), tier.leaf_pages[at].max_key()),
        PageIndex::Internal(at) => {
            let page = &tier.internal_pages[at];
            (page.bounds(), page.max_key())
        }
    }
}

fn stored(tree: &BoundsTree) -> usize {
    let pages = tree.tiers.iter().flat_map(|tier| &tier.leaf_pages);
    pages.map(|page| page.len()).sum()
}

fn random(seed: u64, count: usize, item: impl Fn(&mut StdRng, usize) -> Item) -> Vec<Item> {
    let mut rng = StdRng::seed_from_u64(seed);
    (0..count).map(|at| item(&mut rng, at)).collect()
}

fn shrinking() -> Vec<Item> {
    (0..ITEM_COUNT)
        .map(|at| {
            let inset = at as f32 * 0.2;
            bounds(inset, inset, 1_200. - inset * 2., 1_000. - inset * 2.)
        })
        .collect()
}

#[test]
fn orders_reuse_numbers_where_nothing_overlaps() {
    let mut tree = BoundsTree::default();
    assert_eq!(tree.insert(bounds(0., 0., 10., 10.)), 1);
    assert_eq!(tree.insert(bounds(5., 5., 10., 10.)), 2);
    assert_eq!(tree.insert(bounds(10., 10., 10., 10.)), 3);
    assert_eq!(tree.insert(bounds(20., 20., 10., 10.)), 1);
    assert_eq!(tree.insert(bounds(40., 40., 10., 10.)), 1);
    assert_eq!(tree.insert(bounds(25., 25., 10., 10.)), 2);
}

#[test]
fn a_barrier_and_a_floor_hold_later_inserts_above() {
    let mut tree = BoundsTree::default();
    tree.insert(bounds(0., 0., 10., 10.));
    assert_eq!(tree.barrier(), 2);
    assert_eq!(tree.insert(bounds(50., 50., 10., 10.)), 3);
    tree.raise_floor(7);
    tree.raise_floor(5);
    assert_eq!(tree.highest(), 7);
    assert_eq!(tree.insert(bounds(90., 90., 10., 10.)), 8);
    tree.clear();
    assert_eq!(tree.insert(bounds(0., 0., 10., 10.)), 1);
}

#[test]
fn small_random_scenes_match_the_list() {
    for seed in 1..=300 {
        let items = random(seed, 100, |rng, _| {
            bounds(
                rng.random_range(-100.0..100.0),
                rng.random_range(-100.0..100.0),
                rng.random_range(0.0..50.0),
                rng.random_range(0.0..50.0),
            )
        });
        check("small", &items);
    }
}

#[test]
fn grids_with_overlays_match_the_list() {
    let items = random(5, ITEM_COUNT, |rng, at| {
        let (column, row) = ((at % 50) as f32, (at / 50) as f32);
        if at % 250 == 249 {
            bounds(0., 0., rng.random_range(800.0..1_200.0), 700.)
        } else if rng.random_ratio(1, 10) {
            let (width, height) = (rng.random_range(20.0..90.0), rng.random_range(20.0..90.0));
            bounds(column * 20. - 5., row * 20. - 5., width, height)
        } else {
            bounds(column * 20., row * 20., 20., 20.)
        }
    });
    check("grid", &items);
}

#[test]
fn stripes_and_edges_that_touch_match_the_list() {
    let stripes = random(6, ITEM_COUNT, |rng, at| {
        let offset = (at % 200) as f32 * 18.;
        match at % 2 {
            0 => bounds(0., offset, 3_600., rng.random_range(4.0..24.0)),
            _ => bounds(offset, 0., rng.random_range(4.0..24.0), 3_600.),
        }
    });
    check("stripes", &stripes);
    let touching = random(11, ITEM_COUNT, |rng, _| {
        bounds(
            rng.random_range(0..40) as f32 * 5.,
            rng.random_range(0..40) as f32 * 5.,
            rng.random_range(0..6) as f32 * 5.,
            rng.random_range(0..6) as f32 * 5.,
        )
    });
    check("touching", &touching);
}

#[test]
fn sizes_of_every_scale_and_sign_match_the_list() {
    let scales = random(8, ITEM_COUNT, |rng, _| {
        let mut size = || rng.random_range(0.5_f32.ln()..2_000_f32.ln()).exp();
        let (width, height) = (size(), size());
        let (x, y) = (
            rng.random_range(-500.0..3_000.0),
            rng.random_range(-500.0..2_000.0),
        );
        bounds(x, y, width, height)
    });
    check("scales", &scales);
    let signs = random(12, ITEM_COUNT, |rng, _| {
        bounds(
            rng.random_range(-300.0..300.0),
            rng.random_range(-300.0..300.0),
            rng.random_range(-80.0..80.0),
            rng.random_range(-80.0..80.0),
        )
    });
    check("signs", &signs);
}

#[test]
fn numbers_that_are_not_ordinary_match_the_list() {
    let edges = [
        -0.0,
        0.0,
        f32::INFINITY,
        f32::NEG_INFINITY,
        f32::MAX,
        f32::MIN,
        f32::NAN,
        -f32::NAN,
    ];
    let items = random(20, ITEM_COUNT, |rng, _| {
        let mut value = |min: f32, max: f32| match rng.random_ratio(1, 6) {
            true => edges[rng.random_range(0..edges.len())],
            false => rng.random_range(min..max),
        };
        bounds(
            value(-200., 200.),
            value(-200., 200.),
            value(-20., 100.),
            value(-20., 100.),
        )
    });
    check("edges", &items);
}

#[test]
fn what_is_covered_is_forgotten_and_the_tree_is_balanced() {
    let mut items = shrinking();
    check("shrinking", &items);
    items.reverse();
    check("growing", &items);
    let mut tree = BoundsTree::default();
    for item in items {
        tree.insert(item);
    }
    assert_eq!(stored(&tree), 1);

    let mut apart = BoundsTree::default();
    for at in 0..ITEM_COUNT {
        assert_eq!(apart.insert(bounds(at as f32 * 10., 0., 5., 5.)), 1);
    }
    assert_eq!(stored(&apart), ITEM_COUNT);
    assert_invariants(&apart, ITEM_COUNT, "apart");
}

#[test]
fn a_cleared_tree_starts_over() {
    let mut tree = BoundsTree::default();
    for seed in 15..18 {
        let items = random(seed, 600, |rng, _| {
            let (x, y) = (rng.random_range(0.0..900.0), rng.random_range(0.0..900.0));
            bounds(x, y, rng.random_range(1.0..300.0), 40.)
        });
        tree.clear();
        assert_invariants(&tree, 0, "cleared");
        assert_matches_list(&mut tree, &items, true, "reused");
    }
}
