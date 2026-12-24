// SPDX-License-Identifier: Apache-2.0

//! Layout nodes that are held for an element which is not built again.

use super::*;

/// What a [`HeldRows`] left on the last frame, and what it saw on this one.
#[derive(Default)]
struct HeldState {
    layout: Option<crate::HeldLayout>,
    /// Whether the rows are held and not built, as a caller that replays them asks.
    hold: bool,
    /// Whether the rows were held on the last frame.
    held: bool,
    /// The bounds of the rows, and whether the layout in them is as it was when they were held.
    seen: Option<(Bounds<Pixels>, bool)>,
}

/// Rows that share the width they are given, held instead of built when they are asked to be.
struct HeldRows(Rc<std::cell::RefCell<HeldState>>, u64);

impl IntoElement for HeldRows {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

impl Element for HeldRows {
    type RequestLayoutState = (LayoutId, Option<u64>);
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn layout_key(&self) -> Option<u64> {
        Some(self.1)
    }

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        let mut state = self.0.borrow_mut();
        if state.hold
            && let Some(layout) = state.layout
            && let Some(digest) = window.hold_layout(layout)
        {
            return (layout.layout_id(), (layout.layout_id(), Some(digest)));
        }
        let mut rows = div()
            .id("rows")
            .flex()
            .flex_1()
            .children((0..3).map(|_| div().flex_1().h(px(10.)).child(MeasuredLeaf(size(px(5.), px(4.))))))
            .into_any_element();
        let id = rows.request_layout(window, cx);
        state.layout = Some(window.held_layout(id));
        (id, (id, None))
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        (id, held): &mut Self::RequestLayoutState,
        window: &mut Window,
        _: &mut App,
    ) {
        let same = held.is_none_or(|digest| window.layout_digest(*id) == digest);
        let mut state = self.0.borrow_mut();
        state.held = held.is_some();
        state.layout = Some(window.held_layout(*id));
        state.seen = Some((bounds, same));
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut Self::RequestLayoutState,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }
}

#[crate::test]
fn held_nodes_are_laid_out_as_built_ones(cx: &mut TestAppContext) {
    // Side and top change what is around the rows: the first moves and squeezes them, the
    // second only moves them.
    let steps = [(100., 0.), (100., 0.), (100., 20.), (300., 20.), (300., 20.), (100., 0.)];
    let draw = |hold: bool, cx: &mut TestAppContext| {
        let step = Rc::new(Cell::new(0));
        let state = Rc::new(std::cell::RefCell::new(HeldState::default()));
        let frames = Rc::new(vec![{
            let (step, state) = (step.clone(), state.clone());
            frame(move |_| {
                let (side, top): (f32, f32) = steps[step.get()];
                div()
                    .flex()
                    .items_start()
                    .size_full()
                    .pt(px(top))
                    .child(div().w(px(side)).flex_none())
                    .child(HeldRows(state.clone(), 0))
                    .into_any_element()
            })
        }]);
        let window = cx.open_window(size(px(800.), px(600.)), move |_, _| FrameView {
            frame: Rc::default(),
            frames,
        });
        let mut seen = Vec::new();
        for index in 0..steps.len() {
            step.set(index);
            state.borrow_mut().hold = hold && index > 0;
            let nodes = cx
                .update_window(window.into(), |_, window, cx| {
                    window.refresh();
                    window.draw(cx).clear(cx);
                    window.layout_node_count()
                })
                .expect("the window stays open");
            let (bounds, same) = state.borrow().seen.expect("the rows are in the window");
            seen.push((bounds, nodes, same));
        }
        seen
    };
    let built = draw(false, cx);
    let held = draw(true, cx);
    for (index, (held, built)) in held.iter().zip(&built).enumerate() {
        assert_eq!((held.0, held.1), (built.0, built.1), "frame {index}");
    }
    let same: Vec<bool> = held.iter().map(|frame| frame.2).collect();
    assert_eq!(same, [true, true, true, false, true, false]);
}

#[crate::test]
fn held_nodes_are_not_taken_by_what_comes_before_them(cx: &mut TestAppContext) {
    let held = Rc::new(std::cell::RefCell::new(HeldState::default()));
    let built = Rc::new(std::cell::RefCell::new(HeldState::default()));
    let added = Rc::new(Cell::new(false));
    let frames = Rc::new(vec![{
        let (held, built, added) = (held.clone(), built.clone(), added.clone());
        frame(move |_| {
            div()
                .flex()
                .items_start()
                .w(px(600.))
                .children(added.get().then(|| HeldRows(built.clone(), 1)))
                .child(HeldRows(held.clone(), 2))
                .into_any_element()
        })
    }]);
    let window = cx.open_window(size(px(800.), px(600.)), move |_, _| FrameView {
        frame: Rc::default(),
        frames,
    });
    let mut left = Vec::new();
    for (add, hold) in [(false, false), (true, true), (true, true), (false, true)] {
        added.set(add);
        held.borrow_mut().hold = hold;
        cx.update_window(window.into(), |_, window, cx| {
            window.refresh();
            window.draw(cx).clear(cx);
        })
        .expect("the window stays open");
        let held = held.borrow();
        assert_eq!(held.held, hold);
        if add {
            let (held, built) = (held.layout.unwrap(), built.borrow().layout.unwrap());
            assert_ne!(held.layout_id(), built.layout_id());
        }
        left.push(held.seen.unwrap().0.origin.x);
    }
    assert_eq!(left, [px(0.), px(300.), px(300.), px(0.)]);
}

#[crate::test]
fn nodes_cannot_be_held_once_the_layout_is_reset(cx: &mut TestAppContext) {
    let state = Rc::new(std::cell::RefCell::new(HeldState {
        hold: true,
        ..Default::default()
    }));
    let frames = Rc::new(vec![{
        let state = state.clone();
        frame(move |_| HeldRows(state.clone(), 0).into_any_element())
    }]);
    let window = cx.open_window(size(px(800.), px(600.)), move |_, _| FrameView {
        frame: Rc::default(),
        frames,
    });
    let held: Vec<bool> = [false, false, true, false]
        .into_iter()
        .map(|reset| {
            cx.update_window(window.into(), |_, window, cx| {
                if reset {
                    window.invalidate_layout_cache();
                }
                window.refresh();
                window.draw(cx).clear(cx);
            })
            .expect("the window stays open");
            state.borrow().held
        })
        .collect();
    // The window drew its first frame when it opened.
    assert_eq!(held, [true, true, false, true]);
}
