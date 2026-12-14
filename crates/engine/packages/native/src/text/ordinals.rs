// SPDX-License-Identifier: Apache-2.0.
use super::search::MatchId;
use std::collections::HashMap;

/// Per-frame match numbering, shared by retained and native runs.
#[derive(Default)]
pub(crate) struct Ordinals {
    /// Next ordinal per `(declaration, spec)`.
    pub(super) cursor: HashMap<(u64, usize), usize>,
    /// Ordinals already handed out, so a match painted by two runs, or a row
    /// kgx paints twice, keeps the number it got the first time.
    pub(super) assigned: HashMap<(u64, usize, MatchId), usize>,
}
