// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63264.

use super::*;
use crate::{
    AnyWindowHandle, AppContext as _, FocusHandle, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, Styled as _, TestAppContext, TextInputAction, canvas, div,
};
use std::{cell::RefCell, rc::Rc};

crate::actions!(input_contract_tests, [PendingAction]);

#[crate::test]
fn blur_clears_pending_chords_and_defers_observers(cx: &mut TestAppContext) {
    cx.update(|cx| {
        cx.bind_keys([
            crate::KeyBinding::new("ctrl-b", PendingAction, None),
            crate::KeyBinding::new("ctrl-b h", PendingAction, None),
        ]);
    });
    let window = cx.add_window(|_, cx| ConfigurationTestView {
        focus_handle: cx.focus_handle(),
        configuration: TextInputConfiguration::default(),
        editable_range: None,
    });
    let root = window.root(cx).unwrap();
    let observed = Rc::new(RefCell::new(Vec::new()));
    struct Observer {
        _subscription: crate::Subscription,
    }
    let _observer = cx
        .update_window(window.into(), |_, window, cx| {
            let observed = observed.clone();
            cx.new(|cx| Observer {
                _subscription: cx.observe_pending_input(window, move |_, window, _| {
                    observed.borrow_mut().push(window.has_pending_keystrokes());
                }),
            })
        })
        .unwrap();
    cx.update_window(window.into(), |_, window, cx| {
        window.focus(&root.read(cx).focus_handle.clone(), cx);
    })
    .unwrap();
    cx.simulate_keystrokes(window.into(), "ctrl-b");
    let before = observed.borrow().len();
    cx.update_window(window.into(), |_, window, _| {
        assert!(window.has_pending_keystrokes());
        window.blur();
        assert!(!window.has_pending_keystrokes());
        assert!(window.pending_input_is_none());
        assert_eq!(
            observed.borrow().len(),
            before,
            "notification must be deferred"
        );
    })
    .unwrap();
    assert_eq!(&observed.borrow()[before..], &[false]);

    // Global bindings can be pending even when focus has been disabled.
    cx.update_window(window.into(), |_, window, _| window.disable_focus())
        .unwrap();
    cx.simulate_keystrokes(window.into(), "ctrl-b");
    let before = observed.borrow().len();
    cx.update_window(window.into(), |_, window, _| {
        assert!(window.has_pending_keystrokes());
        window.blur();
        assert!(window.pending_input_is_none());
    })
    .unwrap();
    assert_eq!(&observed.borrow()[before..], &[false]);
}

#[crate::test]
fn a_failed_configuration_invalidates_the_previous_platform_state(cx: &mut TestAppContext) {
    let window = cx.add_window(|_, cx| ConfigurationTestView {
        focus_handle: cx.focus_handle(),
        configuration: TextInputConfiguration::default(),
        editable_range: None,
    });
    let view = window.root(cx).unwrap();
    let test_window = cx.test_window(window.into());
    cx.update_window(window.into(), |_, window, cx| window.draw(cx).clear(cx))
        .unwrap();
    assert_eq!(
        test_window.text_input_configurations(),
        vec![TextInputConfiguration::default()]
    );
    cx.update_window(window.into(), |_, window, cx| {
        view.update(cx, |view, _| view.configuration.autocorrect = true);
        window.focus(&view.read(cx).focus_handle.clone(), cx);
        test_window.reject_next_text_input_configuration();
        window.draw(cx).clear(cx);
        assert_eq!(test_window.text_input_configurations().len(), 1);
        // A partially-applied update leaves platform state unknown. Returning
        // to the last successful value still needs an explicit platform update.
        view.update(cx, |view, cx| {
            view.configuration = TextInputConfiguration::default();
            cx.notify();
        });
    })
    .unwrap();
    cx.update_window(window.into(), |_, window, cx| window.draw(cx).clear(cx))
        .unwrap();
    assert_eq!(
        test_window.text_input_configurations(),
        vec![
            TextInputConfiguration::default(),
            TextInputConfiguration::default(),
        ]
    );
}

#[crate::test]
fn text_input_configuration_forwarded_only_on_change(cx: &mut TestAppContext) {
    let custom = TextInputConfiguration {
        autocorrect: true,
        input_action: TextInputAction::Send,
        ..Default::default()
    };
    let window = cx.add_window({
        let custom = custom.clone();
        move |_, cx| ConfigurationTestView {
            focus_handle: cx.focus_handle(),
            configuration: custom,
            editable_range: Some(4..12),
        }
    });
    let view = window.root(cx).unwrap();
    let test_window = cx.test_window(window.into());
    let window = AnyWindowHandle::from(window);
    let draw = |cx: &mut TestAppContext| {
        cx.update_window(window, |_, window, cx| window.draw(cx).clear(cx))
            .unwrap();
    };

    // Nothing is focused, so the platform learns the default configuration.
    draw(cx);
    assert_eq!(
        test_window.text_input_configurations(),
        vec![TextInputConfiguration::default()]
    );

    // A rejected configuration is retried rather than cached as applied.
    test_window.reject_next_text_input_configuration();
    cx.update_window(window, |_, window, cx| {
        let focus_handle = view.read(cx).focus_handle.clone();
        window.focus(&focus_handle, cx);
        window.draw(cx).clear(cx);
        assert_eq!(
            test_window.text_input_configurations(),
            vec![TextInputConfiguration::default()]
        );
    })
    .unwrap();
    draw(cx);
    assert_eq!(
        test_window.text_input_configurations(),
        vec![TextInputConfiguration::default(), custom.clone()]
    );

    // Redrawing without a change forwards nothing.
    draw(cx);
    assert_eq!(test_window.text_input_configurations().len(), 2);

    // Changing the configuration forwards the new value.
    let updated = TextInputConfiguration {
        suggestions: true,
        ..custom
    };
    view.update(cx, {
        let updated = updated.clone();
        |view, cx| {
            view.configuration = updated;
            cx.notify();
        }
    });
    draw(cx);
    assert_eq!(
        test_window.text_input_configurations().last(),
        Some(&updated)
    );
    assert_eq!(test_window.text_input_configurations().len(), 3);

    // Editable limits are queried from the current view, independently of
    // assistance attributes, so moving a region does not restart the IME.
    cx.update_window(window, |_, window, cx| {
        let mut handler = ElementInputHandler::new(Bounds::default(), view.clone());
        assert_eq!(handler.text_input_editable_range(window, cx), Some(4..12));
        view.update(cx, |view, cx| {
            view.editable_range = Some(7..9);
            cx.notify();
        });
        assert_eq!(handler.text_input_editable_range(window, cx), Some(7..9));
    })
    .unwrap();
    draw(cx);
    assert_eq!(test_window.text_input_configurations().len(), 3);

    // Losing focus reverts the platform to the default configuration.
    cx.update_window(window, |_, window, _| window.blur())
        .unwrap();
    draw(cx);
    assert_eq!(
        test_window.text_input_configurations().last(),
        Some(&TextInputConfiguration::default())
    );
    assert_eq!(test_window.text_input_configurations().len(), 4);
}

struct ConfigurationTestView {
    focus_handle: FocusHandle,
    configuration: TextInputConfiguration,
    editable_range: Option<Range<usize>>,
}

impl Render for ConfigurationTestView {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let view = cx.entity();
        let focus_handle = self.focus_handle.clone();
        div().size_full().track_focus(&self.focus_handle).child(
            canvas(
                |_, _, _| {},
                move |bounds, _, window, cx| {
                    window.handle_input(&focus_handle, ElementInputHandler::new(bounds, view), cx);
                },
            )
            .size_full(),
        )
    }
}

impl EntityInputHandler for ConfigurationTestView {
    fn text_for_range(
        &mut self,
        _range: std::ops::Range<usize>,
        _adjusted_range: &mut Option<std::ops::Range<usize>>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<String> {
        None
    }

    fn selected_text_range(
        &mut self,
        _ignore_disabled_input: bool,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<UTF16Selection> {
        None
    }

    fn marked_text_range(
        &self,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<std::ops::Range<usize>> {
        None
    }

    fn unmark_text(&mut self, _window: &mut Window, _cx: &mut Context<Self>) {}

    fn replace_text_in_range(
        &mut self,
        _range: Option<std::ops::Range<usize>>,
        _text: &str,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) {
    }

    fn replace_and_mark_text_in_range(
        &mut self,
        _range: Option<std::ops::Range<usize>>,
        _new_text: &str,
        _new_selected_range: Option<std::ops::Range<usize>>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) {
    }

    fn bounds_for_range(
        &mut self,
        _range_utf16: std::ops::Range<usize>,
        _element_bounds: Bounds<Pixels>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        None
    }

    fn character_index_for_point(
        &mut self,
        _point: crate::Point<Pixels>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<usize> {
        None
    }

    fn text_input_configuration(
        &mut self,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> TextInputConfiguration {
        self.configuration.clone()
    }

    fn text_input_editable_range(
        &mut self,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<Range<usize>> {
        self.editable_range.clone()
    }
}
