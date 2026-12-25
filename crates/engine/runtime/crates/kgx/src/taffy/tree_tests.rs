// SPDX-License-Identifier: Apache-2.0

//! The tree against [`taffy::TaffyTree`], which has the same algorithms and forgets more.

use super::*;
use taffy::{
    FlexDirection, FlexWrap, Rect, TaffyTree,
    prelude::{auto, fr, length, percent, zero},
};

/// What a node of a random tree is, for both trees.
struct Plan {
    style: Style,
    text: Option<f32>,
    children: Vec<Plan>,
}

/// Text of a width, which wraps by the letter where it has less room.
fn text(width: f32, known: Size<Option<f32>>, available: Size<AvailableSpace>) -> Size<f32> {
    let room = known.width.or(match available.width {
        AvailableSpace::Definite(room) => Some(room),
        AvailableSpace::MinContent => Some(12.),
        AvailableSpace::MaxContent => None,
    });
    let line = room.map_or(width, |room| room.max(6.).min(width));
    Size {
        width: known.width.unwrap_or(line),
        height: known.height.unwrap_or((width / line).ceil() * 11.),
    }
}

/// A small generator of numbers, the same on every run.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % sides
    }
}

fn plan(dice: &mut Dice, depth: u32) -> Plan {
    let mut style = Style {
        display: match dice.roll(8) {
            0 => Display::Block,
            1 => Display::Grid,
            _ => Display::Flex,
        },
        flex_direction: match dice.roll(2) {
            0 => FlexDirection::Row,
            _ => FlexDirection::Column,
        },
        position: Position::Relative,
        ..Style::default()
    };
    if dice.roll(2) == 0 {
        style.min_size.width = zero();
    }
    if dice.roll(4) == 0 {
        style.flex_wrap = FlexWrap::Wrap;
    }
    if dice.roll(3) == 0 {
        style.flex_grow = 1.;
    }
    style.size.width = match dice.roll(6) {
        0 => percent(0.5),
        1 => length(40. + dice.roll(90) as f32),
        _ => auto(),
    };
    if dice.roll(9) == 0 {
        style.aspect_ratio = Some(1.5);
    }
    style.gap = Size {
        width: length(dice.roll(4) as f32),
        height: length(dice.roll(3) as f32),
    };
    style.padding = Rect {
        left: length(dice.roll(5) as f32),
        top: length(dice.roll(2) as f32),
        ..Rect::zero()
    };
    if style.display == Display::Grid {
        style.grid_template_columns = vec![fr(1.), auto()];
    }
    if dice.roll(8) == 0 {
        style.position = Position::Absolute;
        style.inset.left = length(dice.roll(20) as f32);
        style.inset.bottom = match dice.roll(2) {
            0 => percent(0.25),
            _ => auto(),
        };
        if dice.roll(2) == 0 {
            style.grid_column = taffy::prelude::line(2);
        }
    }
    if depth == 0 {
        return Plan {
            style,
            text: Some(5. + dice.roll(180) as f32),
            children: Vec::new(),
        };
    }
    let children = (0..1 + dice.roll(3))
        .map(|at| {
            let depth = if at == 0 { depth - 1 } else { depth.min(2) - 1 };
            plan(dice, depth)
        })
        .collect();
    Plan {
        style,
        text: None,
        children,
    }
}

fn build(plan: &Plan, ours: &mut LayoutTree<f32>, theirs: &mut TaffyTree<f32>) -> Pair {
    let children: Vec<Pair> = plan
        .children
        .iter()
        .map(|child| build(child, ours, theirs))
        .collect();
    let id = ours.new_leaf(plan.style.clone()).unwrap();
    let other = theirs.new_leaf(plan.style.clone()).unwrap();
    ours.set_node_context(id, plan.text).unwrap();
    theirs.set_node_context(other, plan.text).unwrap();
    let ids: Vec<NodeId> = children.iter().map(|pair| pair.0).collect();
    let others: Vec<NodeId> = children.iter().map(|pair| pair.1).collect();
    ours.set_children(id, &ids).unwrap();
    theirs.set_children(other, &others).unwrap();
    Pair(id, other, children)
}

/// The same node in both trees, and what is under it.
struct Pair(NodeId, NodeId, Vec<Pair>);

impl Pair {
    fn all(&self) -> Vec<(NodeId, NodeId)> {
        let below = self.2.iter().flat_map(Pair::all);
        std::iter::once((self.0, self.1)).chain(below).collect()
    }
}

fn solve(pair: &Pair, room: f32, ours: &mut LayoutTree<f32>, theirs: &mut TaffyTree<f32>) {
    let space = Size {
        width: AvailableSpace::Definite(room),
        height: AvailableSpace::Definite(300.),
    };
    let measure = |known, available, context: Option<&mut f32>| {
        context.map_or(Size::ZERO, |width| text(*width, known, available))
    };
    ours.compute_layout_with_measure(pair.0, space, measure)
        .unwrap();
    theirs
        .compute_layout_with_measure(pair.1, space, |input, _, context, style| {
            compute_leaf_layout(
                input,
                style,
                |_, _| 0.,
                |known, available| measure(known, available, context),
            )
        })
        .unwrap();
}

#[test]
fn trees_are_laid_out_as_taffy_does() {
    for seed in 1..=300_u64 {
        let mut dice = Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15));
        let plan = plan(&mut dice, 7);
        let (mut ours, mut theirs) = (LayoutTree::new(), TaffyTree::new());
        theirs.disable_rounding();
        let pair = build(&plan, &mut ours, &mut theirs);
        let nodes = pair.all();
        for step in 0..4 {
            solve(&pair, 260. - step as f32 * 60., &mut ours, &mut theirs);
            for (at, (id, other)) in nodes.iter().enumerate() {
                assert_eq!(
                    ours.layout(*id).unwrap(),
                    theirs.layout(*other).unwrap(),
                    "seed {seed}, step {step}, node {at}"
                );
            }
            // One node changes, and all others keep what they know.
            let (id, other) = nodes[dice.roll(nodes.len() as u64) as usize];
            let mut style = ours.style(id).unwrap().clone();
            style.padding.left = length(dice.roll(9) as f32);
            ours.set_style(id, style.clone()).unwrap();
            theirs.set_style(other, style).unwrap();
        }
    }
}

#[test]
fn work_grows_with_the_depth_and_not_with_its_power() {
    let count = |depth: u32| {
        let mut tree = LayoutTree::new();
        let leaf = |tree: &mut LayoutTree<f32>, width: f32| {
            let text = tree.new_leaf(Style::default()).unwrap();
            tree.set_node_context(text, Some(width)).unwrap();
            let block = Style {
                display: Display::Block,
                ..Style::default()
            };
            let id = tree.new_leaf(block).unwrap();
            tree.set_children(id, &[text]).unwrap();
            id
        };
        let mut node = leaf(&mut tree, 20.);
        for level in 0..depth {
            let label = leaf(&mut tree, 10.);
            let mut style = Style {
                flex_direction: match level % 2 {
                    0 => FlexDirection::Row,
                    _ => FlexDirection::Column,
                },
                ..Style::default()
            };
            style.min_size.width = zero();
            style.padding.left = length(1.);
            style.gap.width = length(1.);
            let id = tree.new_leaf(style).unwrap();
            tree.set_children(id, &[label, node]).unwrap();
            node = id;
        }
        let space = Size {
            width: AvailableSpace::Definite(141.),
            height: AvailableSpace::MaxContent,
        };
        let mut measured = 0;
        tree.compute_layout_with_measure(node, space, |known, available, context| {
            measured += 1;
            context.map_or(Size::ZERO, |width| text(*width, known, available))
        })
        .unwrap();
        measured
    };
    let (half, whole) = (count(20), count(40));
    assert!(whole < half * 5, "{half} measures at 20, {whole} at 40");
}

#[test]
fn children_leave_the_parent_they_had() {
    let mut tree = LayoutTree::<()>::new();
    let [a, b, one, two] = std::array::from_fn(|_| tree.new_leaf(Style::default()).unwrap());
    tree.set_children(a, &[one, two]).unwrap();
    tree.set_children(b, &[two]).unwrap();
    assert_eq!(tree.children(a).unwrap(), [one]);
    assert_eq!(tree.parent(two), Some(b));
    tree.remove(b).unwrap();
    assert_eq!(tree.parent(two), None);
    tree.remove(one).unwrap();
    assert_eq!(tree.child_count(a), 0);
    assert_eq!(tree.total_node_count(), 2);
}
