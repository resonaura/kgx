// SPDX-License-Identifier: Apache-2.0.
use super::{DispatchActionListener, DispatchTree};
use crate::{App, DispatchPhase, Window};
use std::{
    any::{Any, TypeId},
    rc::Rc,
};

impl DispatchTree {
    pub fn on_action(
        &mut self,
        action_type: TypeId,
        listener: Rc<dyn Fn(&dyn Any, DispatchPhase, &mut Window, &mut App)>,
    ) {
        self.active_node()
            .action_listeners
            .push(DispatchActionListener {
                action_type,
                listener,
            });
    }

    pub(crate) fn on_window_action(
        &mut self,
        action_type: TypeId,
        listener: Rc<dyn Fn(&dyn Any, DispatchPhase, &mut Window, &mut App)>,
    ) {
        let root = self.root_node_id();
        self.nodes[root.0]
            .action_listeners
            .push(DispatchActionListener {
                action_type,
                listener,
            });
    }
}
