// SPDX-License-Identifier: Apache-2.0.
use crate::{App, DispatchNodeId, DispatchPhase, FocusId, Window};
use std::{
    any::{Any, TypeId},
    rc::Rc,
};

impl Window {
    pub(super) fn focus_node_id_in_rendered_frame(
        &self,
        focus_id: Option<FocusId>,
    ) -> DispatchNodeId {
        focus_id
            .and_then(|focus_id| {
                self.rendered_frame
                    .dispatch_tree
                    .focusable_node_id(focus_id)
            })
            .unwrap_or_else(|| self.rendered_frame.dispatch_tree.root_node_id())
    }

    /// Register a listener on this window's root dispatch node for the next frame.
    /// Unlike an element action listener, it also receives actions with no focused element.
    /// Descendant handlers may consume the action before its bubble phase reaches the root.
    /// Call from root paint code each frame, outside independently cached subtrees.
    /// The listener is cleared or replayed with the root's dispatch tree.
    pub fn on_window_action(
        &mut self,
        action_type: TypeId,
        listener: impl Fn(&dyn Any, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        self.invalidator.debug_assert_paint();
        self.next_frame
            .dispatch_tree
            .on_window_action(action_type, Rc::new(listener));
    }
}

#[cfg(test)]
mod tests {
    use crate::{self as kgx, prelude::*, Context, FocusHandle, KeyBinding, TestAppContext};
    use std::{
        cell::{Cell, RefCell},
        rc::Rc,
    };

    kgx::actions!(window_dispatch_test, [WindowCommand]);

    struct Fixture {
        focus: FocusHandle,
        events: Rc<RefCell<Vec<&'static str>>>,
        propagate: Rc<Cell<bool>>,
    }

    impl kgx::Render for Fixture {
        fn render(&mut self, _: &mut kgx::Window, _: &mut Context<Self>) -> impl IntoElement {
            let root_events = self.events.clone();
            let child_events = self.events.clone();
            let propagate = self.propagate.clone();
            kgx::div()
                .child(kgx::canvas(
                    |_, _, _| (),
                    move |_, _, window, _| {
                        window.on_window_action(std::any::TypeId::of::<WindowCommand>(), {
                            let events = root_events.clone();
                            move |_, phase, _, cx| {
                                if phase == kgx::DispatchPhase::Bubble {
                                    events.borrow_mut().push("window");
                                    cx.stop_propagation();
                                }
                            }
                        });
                    },
                ))
                .child(kgx::div().track_focus(&self.focus).on_action(
                    move |_: &WindowCommand, _, cx| {
                        child_events.borrow_mut().push("child");
                        if propagate.get() {
                            cx.propagate();
                        }
                    },
                ))
        }
    }

    #[kgx::test]
    fn window_action_respects_focus_and_child_propagation(cx: &mut TestAppContext) {
        let events = Rc::new(RefCell::new(Vec::new()));
        let propagate = Rc::new(Cell::new(false));
        cx.update(|cx| cx.bind_keys([KeyBinding::new("ctrl-r", WindowCommand, None)]));
        let (view, cx) = cx.add_window_view(|_, cx| Fixture {
            focus: cx.focus_handle(),
            events: events.clone(),
            propagate: propagate.clone(),
        });
        cx.update(|window, cx| assert!(window.focused(cx).is_none()));
        cx.simulate_keystrokes("ctrl-r");
        assert_eq!(*events.borrow(), ["window"]);
        events.borrow_mut().clear();

        let focus = view.update(cx, |view, _| view.focus.clone());
        cx.update(|window, cx| window.focus(&focus, cx));
        cx.simulate_keystrokes("ctrl-r");
        assert_eq!(*events.borrow(), ["child"]);
        events.borrow_mut().clear();

        propagate.set(true);
        cx.simulate_keystrokes("ctrl-r");
        assert_eq!(*events.borrow(), ["child", "window"]);
        events.borrow_mut().clear();

        cx.update(|window, _| window.blur());
        cx.simulate_keystrokes("ctrl-r");
        assert_eq!(*events.borrow(), ["window"]);
    }
}
