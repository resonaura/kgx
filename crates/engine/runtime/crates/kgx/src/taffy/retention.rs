//! Kept layout nodes against fresh ones, in the cases GPUI's persistent layout nodes
//! (zed-industries/zed#67222, Apache-2.0) test. KGX keeps nodes its own way (see `taffy.rs`);
//! these check that every frame lays out as a window that keeps nothing would.

use crate::{
    AnyElement, AnyWindowHandle, App, AppContext as _, Bounds, Context, Element, ElementId,
    GlobalElementId, InspectorElementId, InteractiveElement as _, IntoElement, LayoutId,
    ParentElement as _, Pixels, Render, Size, Style, Styled as _, TestAppContext, Window, div, px,
    rems, size,
};
use std::{cell::Cell, rc::Rc};

mod held;

type Frame = Box<dyn Fn(&mut Window) -> AnyElement>;

struct FrameView {
    frame: Rc<Cell<usize>>,
    frames: Rc<Vec<Frame>>,
}

impl Render for FrameView {
    fn render(&mut self, window: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        (self.frames[self.frame.get()])(window)
    }
}

fn frame(render: impl Fn(&mut Window) -> AnyElement + 'static) -> Frame {
    Box::new(render)
}

/// Draws each frame in a window that keeps its layout nodes and in one that drops them before
/// every frame, and checks that every element with a debug selector lands in the same place.
fn assert_frames_match_fresh(cx: &mut TestAppContext, frames: Vec<Frame>) {
    let frames = Rc::new(frames);
    let frame = Rc::new(Cell::new(0));
    let windows = [false, true].map(|fresh| {
        let frames = frames.clone();
        let frame = frame.clone();
        let window = cx.open_window(size(px(800.), px(600.)), move |_, _| FrameView {
            frame,
            frames,
        });
        (AnyWindowHandle::from(window), fresh)
    });
    for index in 0..frames.len() {
        frame.set(index);
        let [kept, fresh] = windows.map(|(window, fresh)| {
            cx.update_window(window, |_, window, cx| {
                if fresh {
                    window.invalidate_layout_cache();
                }
                window.refresh();
                window.draw(cx).clear(cx);
                let mut bounds = window
                    .rendered_frame
                    .debug_bounds
                    .iter()
                    .map(|(selector, bounds)| (selector.clone(), *bounds))
                    .collect::<Vec<(String, Bounds<Pixels>)>>();
                bounds.sort_by(|a, b| a.0.cmp(&b.0));
                bounds
            })
            .expect("the window stays open")
        });
        assert!(!fresh.is_empty(), "frame {index} has no debug selectors");
        assert_eq!(kept, fresh, "frame {index}");
    }
}

/// A leaf whose size comes from the measure function it captures.
struct MeasuredLeaf(Size<Pixels>);

impl IntoElement for MeasuredLeaf {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

impl Element for MeasuredLeaf {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        _: &mut App,
    ) -> (LayoutId, ()) {
        let measured = self.0;
        let layout_id =
            window.request_measured_layout(Style::default(), move |_, _, _, _| measured);
        (layout_id, ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }
}

#[crate::test]
fn a_root_reused_as_a_child_gets_back_its_own_style(cx: &mut TestAppContext) {
    // Elements without ids are matched by request order and children request first, so the
    // second frame's child may take the first frame's stretched root.
    assert_frames_match_fresh(
        cx,
        vec![
            frame(|_| div().debug_selector(|| "root".into()).into_any_element()),
            frame(|_| {
                div()
                    .size(px(100.))
                    .child(div().debug_selector(|| "child".into()))
                    .into_any_element()
            }),
        ],
    );
}

#[crate::test]
fn a_root_leaves_a_parent_no_longer_requested(cx: &mut TestAppContext) {
    // The second frame's root may take the first frame's innermost node, whose parents had
    // padding.
    assert_frames_match_fresh(
        cx,
        vec![
            frame(|_| {
                div()
                    .p(px(10.))
                    .child(
                        div()
                            .p(px(7.))
                            .child(div().size(px(5.)).debug_selector(|| "leaf".into())),
                    )
                    .into_any_element()
            }),
            frame(|_| {
                div()
                    .size(px(50.))
                    .debug_selector(|| "root".into())
                    .into_any_element()
            }),
        ],
    );
}

#[crate::test]
fn a_hidden_element_is_laid_out_again_when_shown(cx: &mut TestAppContext) {
    let with_child_shown = |shown: bool| {
        frame(move |_| {
            let mut child = div().size(px(20.)).debug_selector(|| "child".into());
            if !shown {
                child.style().display = Some(crate::Display::None);
            }
            div()
                .flex()
                .child(div().debug_selector(|| "wrapper".into()).child(child))
                .into_any_element()
        })
    };
    assert_frames_match_fresh(
        cx,
        [false, false, true, false, true]
            .into_iter()
            .map(with_child_shown)
            .collect(),
    );
}

#[crate::test]
fn a_new_rem_size_resolves_lengths_again(cx: &mut TestAppContext) {
    let with_rem_size = |rem_size: f32| {
        frame(move |window| {
            window.set_rem_size(px(rem_size));
            div()
                .flex()
                .child(
                    div()
                        .w(rems(2.5))
                        .h(rems(1.25))
                        .debug_selector(|| "sized".into()),
                )
                .into_any_element()
        })
    };
    assert_frames_match_fresh(
        cx,
        vec![with_rem_size(16.), with_rem_size(13.), with_rem_size(13.)],
    );
}

#[crate::test]
fn an_element_id_taken_by_different_elements(cx: &mut TestAppContext) {
    // One id names a measured leaf, then nothing, then a container whose children have no
    // ids, then a measured leaf again.
    let leaf = || {
        frame(|_| {
            div()
                .flex()
                .child(
                    div()
                        .id("reused")
                        .debug_selector(|| "reused".into())
                        .child(MeasuredLeaf(size(px(12.), px(9.)))),
                )
                .into_any_element()
        })
    };
    assert_frames_match_fresh(
        cx,
        vec![
            leaf(),
            frame(|_| {
                div()
                    .flex()
                    .child(div().size(px(3.)).debug_selector(|| "other".into()))
                    .into_any_element()
            }),
            frame(|_| {
                div()
                    .flex()
                    .child(
                        div()
                            .id("reused")
                            .flex_col()
                            .p(px(4.))
                            .debug_selector(|| "reused".into())
                            .child(div().size(px(20.)))
                            .child(div().size(px(8.)).debug_selector(|| "inner".into())),
                    )
                    .into_any_element()
            }),
            leaf(),
        ],
    );
}

/// Rows whose element ids change on every frame.
struct Churn {
    frame: usize,
}

impl Render for Churn {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let base = self.frame * 100;
        div().flex().flex_col().children((0..12).map(|row| {
            div()
                .id(("row", base + row))
                .flex()
                .child(div().id(("cell", base + row)).size(px(10.)))
                .child(div().size(px(4.)))
        }))
    }
}

#[crate::test]
fn nodes_do_not_pile_up_when_ids_change_every_frame(cx: &mut TestAppContext) {
    let window = cx.open_window(size(px(800.), px(600.)), |_, _| Churn { frame: 0 });
    let root = window.root(cx).expect("the window has a root");
    let mut node_counts = Vec::new();
    for _ in 0..20 {
        root.update(cx, |churn, cx| {
            churn.frame += 1;
            cx.notify();
        });
        let count = cx
            .update_window(window.into(), |_, window, cx| {
                window.draw(cx).clear(cx);
                window.layout_node_count()
            })
            .expect("the window stays open");
        node_counts.push(count);
    }
    // Unclaimed nodes wait one frame for reuse and are then removed, so the tree stays the
    // size of a frame or two.
    assert!(
        node_counts.windows(2).all(|pair| pair[0] == pair[1]),
        "{node_counts:?}"
    );
}
