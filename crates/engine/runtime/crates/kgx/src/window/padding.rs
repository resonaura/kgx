// SPDX-License-Identifier: Apache-2.0

use super::Window;
use crate::{Edges, Pixels};

impl Window {
    /// The padding the layout gave to the element that is being prepainted.
    pub(crate) fn element_padding(&mut self) -> Edges<Pixels> {
        let id = self
            .prepaint_layout_id
            .expect("the padding of an element is only known while it is prepainted");
        let scale_factor = self.scale_factor();
        self.layout_engine
            .as_mut()
            .expect("a window has its layout engine while it prepaints")
            .snapped_padding(id, scale_factor)
    }
}
