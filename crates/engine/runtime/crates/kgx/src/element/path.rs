// SPDX-License-Identifier: Apache-2.0

//! The path of ids that leads to an element. Its hash is computed once, as upstream does
//! (zed-industries/zed#64209, Apache-2.0).

use crate::ElementId;
use smallvec::SmallVec;
use std::{
    fmt::{self, Display},
    hash::{DefaultHasher, Hash, Hasher},
    ops::Deref,
    sync::{Arc, LazyLock},
};

static EMPTY_IDS: LazyLock<Arc<[ElementId]>> = LazyLock::new(|| Arc::from([]));

/// The hash of a path without ids. The hash of any other is made of the one of its prefix and
/// its last id, so that no path is ever walked to hash it.
const EMPTY_PATH_HASH: u64 = 0xcbf2_9ce4_8422_2325;

/// The hash of the path `prefix` + `id`, given the hash of `prefix`.
fn extend_path_hash(prefix: u64, id: &ElementId) -> u64 {
    let mut hasher = collections::FxHasher::default();
    hasher.write_u64(prefix);
    id.hash(&mut hasher);
    hasher.finish()
}

/// A globally unique identifier for an element, used to track state across frames.
///
/// It is looked up in the element states of two frames each time its element is drawn, so it
/// carries the hash of its path.
#[derive(Clone, Debug)]
pub struct GlobalElementId {
    ids: Arc<[ElementId]>,
    hash: u64,
}

impl GlobalElementId {
    pub(crate) fn accesskit_node_id(&self) -> accesskit::NodeId {
        let mut hasher = DefaultHasher::default();
        self.ids.hash(&mut hasher);
        accesskit::NodeId(hasher.finish())
    }
}

impl Default for GlobalElementId {
    fn default() -> Self {
        Self {
            ids: EMPTY_IDS.clone(),
            hash: EMPTY_PATH_HASH,
        }
    }
}

impl Deref for GlobalElementId {
    type Target = [ElementId];

    fn deref(&self) -> &Self::Target {
        &self.ids
    }
}

impl PartialEq for GlobalElementId {
    fn eq(&self, other: &Self) -> bool {
        self.hash == other.hash && (Arc::ptr_eq(&self.ids, &other.ids) || self.ids == other.ids)
    }
}

impl Eq for GlobalElementId {}

impl Hash for GlobalElementId {
    fn hash<H: Hasher>(&self, state: &mut H) {
        state.write_u64(self.hash);
    }
}

impl Display for GlobalElementId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, element_id) in self.ids.iter().enumerate() {
            if i > 0 {
                write!(f, ".")?;
            }
            write!(f, "{}", element_id)?;
        }
        Ok(())
    }
}

/// The ids of the elements being drawn, the outermost first, with the hash of every prefix.
#[derive(Clone, Default)]
pub(crate) struct ElementIdStack {
    ids: SmallVec<[ElementId; 32]>,
    hashes: SmallVec<[u64; 32]>,
    cached: Option<GlobalElementId>,
}

impl ElementIdStack {
    pub(crate) fn push(&mut self, id: ElementId) {
        self.hashes.push(extend_path_hash(self.hash(), &id));
        self.ids.push(id);
        self.cached = None;
    }

    pub(crate) fn push_cached(&mut self, id: ElementId, cached: Option<&GlobalElementId>) {
        self.hashes.push(extend_path_hash(self.hash(), &id));
        self.ids.push(id);
        self.cached = cached.cloned();
    }

    pub(crate) fn pop(&mut self) -> Option<ElementId> {
        self.cached = None;
        self.hashes.pop();
        self.ids.pop()
    }

    pub(crate) fn clear(&mut self) {
        self.cached = None;
        self.ids.clear();
        self.hashes.clear();
    }

    /// The hash of the whole path on the stack.
    pub(crate) fn hash(&self) -> u64 {
        self.hashes.last().copied().unwrap_or(EMPTY_PATH_HASH)
    }

    /// The id of the element whose id is on top.
    pub(crate) fn global_id(&mut self) -> GlobalElementId {
        if let Some(cached) = &self.cached {
            return cached.clone();
        }
        let built = if self.ids.is_empty() {
            GlobalElementId::default()
        } else {
            GlobalElementId {
                ids: Arc::from(self.ids.as_slice()),
                hash: self.hash(),
            }
        };
        self.cached = Some(built.clone());
        built
    }
}

impl Deref for ElementIdStack {
    type Target = [ElementId];

    fn deref(&self) -> &Self::Target {
        &self.ids
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn path(depth: u64, leaf: u64) -> ElementIdStack {
        let mut stack = ElementIdStack::default();
        for level in 0..depth {
            stack.push(ElementId::NamedInteger("container".into(), level));
        }
        stack.push(ElementId::NamedInteger("leaf".into(), leaf));
        stack
    }

    fn hash(value: &impl Hash) -> u64 {
        let mut hasher = collections::FxHasher::default();
        value.hash(&mut hasher);
        hasher.finish()
    }

    #[test]
    fn equal_paths_are_equal_and_hash_alike() {
        let (a, b) = (path(8, 1).global_id(), path(8, 1).global_id());
        assert_eq!(a, b);
        assert_eq!(hash(&a), hash(&b));
        assert_eq!(a.accesskit_node_id(), b.accesskit_node_id());
        assert_eq!(a.to_string(), b.to_string());
        assert_eq!(&*a, &*path(8, 1));
        for other in [path(8, 2).global_id(), path(7, 1).global_id()] {
            assert_ne!(a, other);
            assert_ne!(hash(&a), hash(&other));
        }
        assert_eq!(GlobalElementId::default().len(), 0);
    }

    #[test]
    fn a_stack_that_was_popped_hashes_as_if_it_was_never_longer() {
        let mut stack = path(3, 1);
        stack.push(ElementId::Integer(5));
        stack.pop();
        assert_eq!(stack.global_id(), path(3, 1).global_id());
        stack.clear();
        assert_eq!(stack.global_id(), GlobalElementId::default());
    }
}
