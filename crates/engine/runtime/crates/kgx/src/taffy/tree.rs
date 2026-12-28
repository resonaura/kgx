// SPDX-License-Identifier: Apache-2.0

//! The tree of layout nodes. It has the interface of [`taffy::TaffyTree`] as far as KGX uses it,
//! and lays out with the same algorithms, but it remembers more of what a node was asked.
//!
//! Taffy keeps nine sizes for each node, one for each kind of question. A flex container asks its
//! items several questions of a kind, with other space each time, so the answers push each other
//! out and are worked out again, each of them with all that is under the node. Where such
//! containers stand in each other the work doubles every two levels: sixteen of them, with text
//! that wraps at the bottom, measured it 3,600 times instead of 140.
//!
//! The dispatch between the algorithms follows Taffy's `taffy_tree.rs` (MIT).

use slotmap::{DefaultKey, SlotMap};
use taffy::{
    AvailableSpace, BlockContext, Cache, CacheTree, ClearState, DetailedGridInfo,
    DetailedLayoutInfo, Display, Layout, LayoutBlockContainer, LayoutContainingBlock,
    LayoutFlexboxContainer, LayoutGridContainer, LayoutInput, LayoutOutput, LayoutPartialTree,
    NodeId, Position, RunMode, Size, Style, TaffyResult, TraversePartialTree, TraverseTree,
    compute_block_layout, compute_cached_layout, compute_flexbox_layout, compute_grid_layout,
    compute_hidden_layout, compute_leaf_layout, compute_oof_layout, compute_root_layout,
};

/// How many sizes a node works out before it starts to keep the further ones: most are never
/// asked that much, and allocate nothing.
const FEW_SIZES: u8 = 3;
/// How many further sizes a node keeps. The oldest makes room for the next.
const MAX_SIZES: usize = 32;

/// The sizes [`Cache`] has no room for. A question is answered only when every part of it is the
/// same, so the answer is the one that would be worked out again.
#[derive(Default)]
struct Sizes {
    asked: u8,
    next: usize,
    kept: Vec<(LayoutInput, LayoutOutput)>,
}

impl Sizes {
    fn get(&self, input: &LayoutInput) -> Option<LayoutOutput> {
        self.kept
            .iter()
            .find(|(kept, _)| kept == input)
            .map(|(_, output)| output.clone())
    }

    fn store(&mut self, input: &LayoutInput, output: LayoutOutput) {
        if self.asked < FEW_SIZES {
            self.asked += 1;
        } else if self.kept.len() < MAX_SIZES {
            self.kept.push((*input, output));
        } else {
            self.kept[self.next] = (*input, output);
            self.next = (self.next + 1) % MAX_SIZES;
        }
    }

    fn clear(&mut self) {
        self.asked = 0;
        self.next = 0;
        self.kept.clear();
    }
}

#[inline]
fn pair_bits(a: f32, b: f32) -> u64 {
    u64::from((a + 0.).to_bits()) << 32 | u64::from((b + 0.).to_bits())
}

#[inline]
fn same_rect_bits(a: &taffy::Rect<f32>, b: &taffy::Rect<f32>) -> bool {
    pair_bits(a.left, a.right) == pair_bits(b.left, b.right)
        && pair_bits(a.top, a.bottom) == pair_bits(b.top, b.bottom)
}

struct Node<C> {
    style: Style,
    layout: Layout,
    cache: Cache,
    sizes: Sizes,
    /// The tracks of a grid, while they place an absolute child.
    grid: DetailedLayoutInfo,
    context: Option<C>,
    parent: Option<NodeId>,
    children: Vec<NodeId>,
    /// `frame + 1` when [`super::TaffyLayoutEngine::hold`] last kept this node; `0` means never held.
    held_frame: u64,
    /// Bumped whenever this node's own box, any descendant's layout, or its child list changes.
    subtree_layout_epoch: u64,
    /// Cached `(subtree_layout_epoch, layout_digest)` for O(1) unchanged replay checks.
    cached_digest: Option<(u64, u64)>,
}

pub(super) struct LayoutTree<C> {
    nodes: SlotMap<DefaultKey, Node<C>>,
    layout_epoch: u64,
}

impl<C> LayoutTree<C> {
    pub(super) fn new() -> Self {
        Self {
            nodes: SlotMap::new(),
            layout_epoch: 1,
        }
    }

    fn node(&self, id: NodeId) -> &Node<C> {
        &self.nodes[id.into()]
    }

    fn node_mut(&mut self, id: NodeId) -> &mut Node<C> {
        &mut self.nodes[id.into()]
    }

    pub(super) fn clear(&mut self) {
        self.nodes.clear();
        self.layout_epoch = self.layout_epoch.wrapping_add(1).max(1);
    }

    fn bump_subtree_epoch(&mut self, start: Option<NodeId>) {
        self.layout_epoch = self.layout_epoch.wrapping_add(1).max(1);
        let epoch = self.layout_epoch;
        let mut next = start;
        while let Some(id) = next {
            let Some(node) = self.nodes.get_mut(id.into()) else {
                break;
            };
            node.subtree_layout_epoch = epoch;
            next = node.parent;
        }
    }

    pub(super) fn contains(&self, id: NodeId) -> bool {
        self.nodes.contains_key(id.into())
    }

    pub(super) fn new_leaf(&mut self, style: Style) -> TaffyResult<NodeId> {
        let node = Node {
            style,
            layout: Layout::new(),
            cache: Cache::new(),
            sizes: Sizes::default(),
            grid: DetailedLayoutInfo::None,
            context: None,
            parent: None,
            children: Vec::new(),
            held_frame: 0,
            subtree_layout_epoch: self.layout_epoch,
            cached_digest: None,
        };
        Ok(self.nodes.insert(node).into())
    }

    pub(super) fn new_leaf_with_context(
        &mut self,
        style: Style,
        context: C,
    ) -> TaffyResult<NodeId> {
        let id = self.new_leaf(style)?;
        self.node_mut(id).context = Some(context);
        Ok(id)
    }

    pub(super) fn new_with_children(
        &mut self,
        style: Style,
        children: &[NodeId],
    ) -> TaffyResult<NodeId> {
        let id = self.new_leaf(style)?;
        self.set_children(id, children)?;
        Ok(id)
    }

    /// Removes a node. Its children stay in the tree without a parent.
    pub(super) fn remove(&mut self, id: NodeId) -> TaffyResult<()> {
        let Some(node) = self.nodes.remove(id.into()) else {
            return Ok(());
        };
        if let Some(parent_id) = node.parent {
            if let Some(parent) = self.nodes.get_mut(parent_id.into()) {
                parent.children.retain(|child| *child != id);
            }
            self.bump_subtree_epoch(Some(parent_id));
        }
        for child in node.children {
            self.node_mut(child).parent = None;
        }
        Ok(())
    }

    pub(super) fn set_node_context(&mut self, id: NodeId, context: Option<C>) -> TaffyResult<()> {
        self.node_mut(id).context = context;
        self.mark_dirty(id)
    }

    /// What a leaf is measured by. A change that measures otherwise has to mark the node dirty.
    pub(super) fn get_node_context_mut(&mut self, id: NodeId) -> Option<&mut C> {
        self.node_mut(id).context.as_mut()
    }

    pub(super) fn parent(&self, id: NodeId) -> Option<NodeId> {
        self.node(id).parent
    }

    pub(super) fn children(&self, id: NodeId) -> TaffyResult<Vec<NodeId>> {
        Ok(self.node(id).children.clone())
    }

    /// Gives a node other children, which leave the parents they had.
    pub(super) fn set_children(&mut self, id: NodeId, children: &[NodeId]) -> TaffyResult<()> {
        let mut own = std::mem::take(&mut self.node_mut(id).children);
        for child in own.drain(..) {
            self.node_mut(child).parent = None;
        }
        for &child in children {
            if let Some(parent) = self.node(child).parent {
                self.remove_child(parent, child)?;
            }
            self.node_mut(child).parent = Some(id);
        }
        own.extend_from_slice(children);
        self.node_mut(id).children = own;
        self.bump_subtree_epoch(Some(id));
        self.mark_dirty(id)
    }

    pub(super) fn remove_child(&mut self, parent: NodeId, child: NodeId) -> TaffyResult<()> {
        self.node_mut(parent).children.retain(|id| *id != child);
        self.node_mut(child).parent = None;
        self.bump_subtree_epoch(Some(parent));
        self.mark_dirty(parent)
    }

    pub(super) fn style(&self, id: NodeId) -> TaffyResult<&Style> {
        Ok(&self.node(id).style)
    }

    pub(super) fn set_style(&mut self, id: NodeId, style: Style) -> TaffyResult<()> {
        self.node_mut(id).style = style;
        self.mark_dirty(id)
    }

    /// The layout of a node in its parent. It is not rounded.
    pub(super) fn layout(&self, id: NodeId) -> TaffyResult<&Layout> {
        Ok(&self.node(id).layout)
    }

    /// Reads a node's layout and children slice in one lookup, optionally stamping it held.
    #[inline]
    pub(super) fn read_layout_and_children(
        &mut self,
        id: NodeId,
        hold_mark: u64,
    ) -> (&Layout, &[NodeId]) {
        let node = &mut self.nodes[id.into()];
        if hold_mark != 0 {
            node.held_frame = hold_mark;
        }
        (&node.layout, &node.children)
    }

    #[inline]
    pub(super) fn mark_held(&mut self, id: NodeId, hold_mark: u64) {
        self.nodes[id.into()].held_frame = hold_mark;
    }

    #[inline]
    pub(super) fn cached_digest(&self, id: NodeId) -> Option<u64> {
        let node = self.nodes.get(id.into())?;
        let (epoch, digest) = node.cached_digest?;
        (epoch == node.subtree_layout_epoch).then_some(digest)
    }

    #[inline]
    pub(super) fn store_digest(&mut self, id: NodeId, digest: u64) {
        let node = &mut self.nodes[id.into()];
        node.cached_digest = Some((node.subtree_layout_epoch, digest));
    }

    #[inline]
    pub(super) fn is_held_or_ancestor(&mut self, id: NodeId, hold_mark: u64) -> bool {
        let mut cur = Some(id);
        let mut found = false;
        while let Some(nid) = cur {
            let Some(node) = self.nodes.get(nid.into()) else {
                break;
            };
            if node.held_frame == hold_mark {
                found = true;
                break;
            }
            cur = node.parent;
        }
        if found {
            let mut stamp = Some(id);
            while let Some(nid) = stamp {
                let Some(node) = self.nodes.get_mut(nid.into()) else {
                    break;
                };
                if node.held_frame == hold_mark {
                    break;
                }
                node.held_frame = hold_mark;
                stamp = node.parent;
            }
        }
        found
    }

    #[cfg(test)]
    pub(super) fn total_node_count(&self) -> usize {
        self.nodes.len()
    }

    /// Forgets the layout of a node and of all above it. An ancestor that has nothing to forget
    /// has none above it that does.
    pub(super) fn mark_dirty(&mut self, id: NodeId) -> TaffyResult<()> {
        let mut next = Some(id);
        while let Some(node) = next.and_then(|id| self.nodes.get_mut(id.into())) {
            node.sizes.clear();
            next = match node.cache.clear() {
                ClearState::AlreadyEmpty => None,
                ClearState::Cleared => node.parent,
            };
        }
        Ok(())
    }

    pub(super) fn compute_layout_with_measure<F>(
        &mut self,
        root: NodeId,
        available_space: Size<AvailableSpace>,
        measure: F,
    ) -> TaffyResult<()>
    where
        F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
    {
        let mut run = Run {
            tree: self,
            measure,
        };
        compute_root_layout(&mut run, root, available_space);
        Ok(())
    }
}

impl<C> TraversePartialTree for LayoutTree<C> {
    type ChildIter<'a>
        = std::iter::Copied<std::slice::Iter<'a, NodeId>>
    where
        Self: 'a;

    fn child_ids(&self, id: NodeId) -> Self::ChildIter<'_> {
        self.node(id).children.iter().copied()
    }

    fn child_count(&self, id: NodeId) -> usize {
        self.node(id).children.len()
    }

    fn get_child_id(&self, id: NodeId, index: usize) -> NodeId {
        self.node(id).children[index]
    }
}

/// The tree while it is laid out, with what measures the leaves.
struct Run<'t, C, F> {
    tree: &'t mut LayoutTree<C>,
    measure: F,
}

impl<C, F> Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    fn child_layout(
        &mut self,
        id: NodeId,
        input: LayoutInput,
        block: Option<&mut BlockContext<'_>>,
    ) -> LayoutOutput {
        // Something above is not displayed, whatever this node says of itself.
        if input.run_mode == RunMode::PerformHiddenLayout {
            return compute_hidden_layout(self, id);
        }
        let node = self.tree.node_mut(id);
        if input.run_mode == RunMode::ComputeSize
            && node.cache.get(&input).is_none()
            && let Some(output) = node.sizes.get(&input)
        {
            // Taffy's cache goes on as if the size had been worked out again.
            node.cache.store(&input, output.clone());
            return output;
        }
        compute_cached_layout(self, id, input, |run, id, input| {
            let node = run.tree.node_mut(id);
            let mut output = match (node.style.display, node.children.is_empty()) {
                (Display::None, _) => compute_hidden_layout(run, id),
                (_, true) => {
                    let (measure, context) = (&mut run.measure, &mut node.context);
                    compute_leaf_layout(
                        input,
                        &node.style,
                        |_, _| 0.0,
                        |known, available| measure(known, available, context.as_mut()),
                    )
                }
                (Display::Block, false) => compute_block_layout(run, id, input, block),
                (Display::FlowRoot, false) => compute_block_layout(run, id, input, None),
                (Display::Flex, false) => compute_flexbox_layout(run, id, input),
                (Display::Grid, false) => compute_grid_layout(run, id, input),
            };
            // Places the absolute children, for which every node is the containing block.
            if input.run_mode == RunMode::PerformLayout {
                compute_oof_layout(run, id, &mut output);
            }
            output
        })
    }
}

impl<C, F> TraversePartialTree for Run<'_, C, F> {
    type ChildIter<'a>
        = std::iter::Copied<std::slice::Iter<'a, NodeId>>
    where
        Self: 'a;

    fn child_ids(&self, id: NodeId) -> Self::ChildIter<'_> {
        self.tree.child_ids(id)
    }

    fn child_count(&self, id: NodeId) -> usize {
        self.tree.child_count(id)
    }

    fn get_child_id(&self, id: NodeId, index: usize) -> NodeId {
        self.tree.get_child_id(id, index)
    }
}

impl<C, F> TraverseTree for Run<'_, C, F> {}

impl<C, F> CacheTree for Run<'_, C, F> {
    fn cache_get(&self, id: NodeId, input: &LayoutInput) -> Option<LayoutOutput> {
        self.tree.node(id).cache.get(input)
    }

    fn cache_store(&mut self, id: NodeId, input: &LayoutInput, output: LayoutOutput) {
        let node = self.tree.node_mut(id);
        node.cache.store(input, output.clone());
        // A layout that is performed also places what is in the node, so only the last one holds.
        if input.run_mode == RunMode::ComputeSize {
            node.sizes.store(input, output);
        }
    }

    fn cache_clear(&mut self, id: NodeId) {
        let node = self.tree.node_mut(id);
        node.cache.clear();
        node.sizes.clear();
    }
}

impl<C, F> LayoutPartialTree for Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    type CoreContainerStyle<'a>
        = &'a Style
    where
        Self: 'a;
    type CustomIdent = String;

    fn get_core_container_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn set_unrounded_layout(&mut self, id: NodeId, layout: &Layout) {
        let node = self.tree.node_mut(id);
        let old = node.layout;
        let own_changed = pair_bits(old.size.width, old.size.height)
            != pair_bits(layout.size.width, layout.size.height)
            || !same_rect_bits(&old.padding, &layout.padding)
            || !same_rect_bits(&old.border, &layout.border);
        let loc_changed = pair_bits(old.location.x, old.location.y)
            != pair_bits(layout.location.x, layout.location.y);
        node.layout = *layout;
        if own_changed {
            self.tree.bump_subtree_epoch(Some(id));
        } else if loc_changed {
            let parent = node.parent;
            self.tree.bump_subtree_epoch(parent);
        }
    }

    fn resolve_calc_value(&self, _: taffy::style::CalcHandle, _: f32) -> f32 {
        0.0
    }

    fn compute_child_layout(&mut self, id: NodeId, input: LayoutInput) -> LayoutOutput {
        self.child_layout(id, input, None)
    }
}

impl<C, F> LayoutContainingBlock for Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    type OofItemStyle<'a>
        = &'a Style
    where
        Self: 'a;

    fn get_oof_item_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    // Every node is positioned, so its absolute children are placed in it and never further up.
    fn clear_hoisted_children(&mut self, _: NodeId) {}

    fn add_hoisted_children(&mut self, id: NodeId, hoisted: &[NodeId]) {
        debug_assert!(
            hoisted
                .iter()
                .all(|child| self.tree.node(*child).parent == Some(id)),
            "an absolute node is placed in its parent"
        );
    }

    fn get_detailed_layout_info(&self, id: NodeId) -> &DetailedLayoutInfo {
        &self.tree.node(id).grid
    }
}

impl<C, F> LayoutBlockContainer for Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    type BlockContainerStyle<'a>
        = &'a Style
    where
        Self: 'a;
    type BlockItemStyle<'a>
        = &'a Style
    where
        Self: 'a;

    fn get_block_container_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn get_block_child_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn compute_block_child_layout(
        &mut self,
        id: NodeId,
        input: LayoutInput,
        block: Option<&mut BlockContext<'_>>,
    ) -> LayoutOutput {
        self.child_layout(id, input, block)
    }
}

impl<C, F> LayoutFlexboxContainer for Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    type FlexboxContainerStyle<'a>
        = &'a Style
    where
        Self: 'a;
    type FlexboxItemStyle<'a>
        = &'a Style
    where
        Self: 'a;

    fn get_flexbox_container_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn get_flexbox_child_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }
}

impl<C, F> LayoutGridContainer for Run<'_, C, F>
where
    F: FnMut(Size<Option<f32>>, Size<AvailableSpace>, Option<&mut C>) -> Size<f32>,
{
    type GridContainerStyle<'a>
        = &'a Style
    where
        Self: 'a;
    type GridItemStyle<'a>
        = &'a Style
    where
        Self: 'a;

    fn get_grid_container_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn get_grid_child_style(&self, id: NodeId) -> &Style {
        &self.tree.node(id).style
    }

    fn set_detailed_grid_info(&mut self, id: NodeId, info: DetailedGridInfo) {
        let children = &self.tree.node(id).children;
        let places_absolute = children
            .iter()
            .any(|child| self.tree.node(*child).style.position == Position::Absolute);
        self.tree.node_mut(id).grid = match places_absolute {
            true => DetailedLayoutInfo::Grid(Box::new(info)),
            false => DetailedLayoutInfo::None,
        };
    }
}

#[cfg(test)]
#[path = "tree_tests.rs"]
mod tests;
