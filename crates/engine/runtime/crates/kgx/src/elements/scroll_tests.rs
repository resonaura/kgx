// SPDX-License-Identifier: Apache-2.0
//! Scrolling of lists and boxes between two paints, and what a position is worked out from. The
//! cases follow the fixes of GPUI (zed-industries/gpui#384, #403, #592, #755, #756, #811, #845 and
//! zed-industries/zed#64056).

use crate::{
    AnyElement, Context, FollowMode, ListAlignment, ListOffset, ListState, Pixels, Point, Render,
    ScrollAnchor, ScrollDelta, ScrollHandle, ScrollWheelEvent, TestAppContext,
    UniformListScrollHandle, VisualTestContext, Window, div, list, point, prelude::*, px, relative,
    size, uniform_list,
};
use std::rc::Rc;

struct Scene(Rc<dyn Fn() -> AnyElement>);

impl Render for Scene {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        (self.0)()
    }
}

fn draw(
    cx: &mut VisualTestContext,
    width: f32,
    height: f32,
    build: impl Fn() -> AnyElement + 'static,
) {
    let build: Rc<dyn Fn() -> AnyElement> = Rc::new(build);
    cx.draw(
        Point::default(),
        size(px(width), px(height)),
        move |_, cx| cx.new(|_| Scene(build)).into_any_element(),
    );
}

/// A list of rows of `row` in a viewport of 100 × `height`.
fn draw_list(cx: &mut VisualTestContext, state: &ListState, width: f32, height: f32, row: f32) {
    let state = state.clone();
    draw(cx, width, height, move || {
        list(state.clone(), move |_, _, _| {
            div().h(px(row)).w_full().into_any()
        })
        .size_full()
        .into_any_element()
    });
}

fn wheel(cx: &mut VisualTestContext, delta: ScrollDelta) {
    cx.simulate_event(ScrollWheelEvent {
        position: point(px(1.), px(1.)),
        delta,
        ..Default::default()
    });
}

fn pixels(x: f32, y: f32) -> ScrollDelta {
    ScrollDelta::Pixels(point(px(x), px(y)))
}

fn top(state: &ListState) -> Pixels {
    -state.scroll_px_offset_for_scrollbar().y
}

#[kgx::test]
fn a_list_applies_every_event_between_two_paints(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(10, ListAlignment::Top, px(200.));
    // A line of the wheel is a line of the window's text.
    let line = f32::from(cx.update(|window, _| window.line_height()));
    for frame in [
        [
            (pixels(0., -30.), 30.),
            (pixels(0., -20.), 50.),
            (pixels(0., 0.), 50.),
            (pixels(0., -10.), 60.),
        ],
        [
            (pixels(0., -10.), 70.),
            (ScrollDelta::Lines(point(0., -1.)), 70. + line),
            (pixels(0., 10.), 60. + line),
            (pixels(0., 20.), 40. + line),
        ],
    ] {
        draw_list(cx, &state, 100., 100., 20.);
        for (delta, expected) in frame {
            wheel(cx, delta);
            assert_eq!(top(&state), px(expected), "after {delta:?}");
        }
    }
}

#[kgx::test]
fn turning_back_at_the_end_before_a_paint_stops_following(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(10, ListAlignment::Bottom, px(200.));
    state.set_follow_mode(FollowMode::Tail);
    draw_list(cx, &state, 100., 100., 20.);
    assert!(state.is_following_tail());
    for delta in [-30., 10.] {
        wheel(cx, pixels(0., delta));
    }
    assert!(!state.is_following_tail());
    let offset = state.logical_scroll_top();
    assert_eq!((offset.item_ix, offset.offset_in_item), (4, px(10.)));
}

#[kgx::test]
fn rows_spliced_in_take_the_uniform_height(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(20, ListAlignment::Top, px(0.)).with_uniform_item_height(px(50.));
    draw_list(cx, &state, 100., 200., 50.);
    assert_eq!(state.max_offset_for_scrollbar().y, px(800.));
    state.splice(20..20, 20);
    draw_list(cx, &state, 100., 200., 50.);
    assert_eq!(state.max_offset_for_scrollbar().y, px(1800.));

    // A reset without a height forgets it.
    state.reset(10);
    state.splice(10..10, 10);
    draw_list(cx, &state, 100., 200., 50.);
    assert_eq!(state.max_offset_for_scrollbar().y, px(0.));
}

#[kgx::test]
fn a_uniform_height_leaves_measured_rows_alone(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(20, ListAlignment::Top, px(0.));
    draw_list(cx, &state, 100., 200., 50.);
    let bounds = state.bounds_for_item(0).expect("the row was measured");
    let state = state.with_uniform_item_height(px(40.));
    assert_eq!(state.bounds_for_item(0), Some(bounds));
}

#[kgx::test]
fn the_bounds_of_a_row_leave_out_the_padding(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(3, ListAlignment::Top, px(0.));
    let rows = state.clone();
    draw(cx, 100., 100., move || {
        list(rows.clone(), |_, _, _| div().h(px(20.)).into_any())
            .size_full()
            .pl(px(10.))
            .pr(px(30.))
            .into_any_element()
    });
    let bounds = state.bounds_for_item(0).expect("the row was measured");
    assert_eq!((bounds.left(), bounds.right()), (px(10.), px(70.)));
}

#[kgx::test]
fn a_row_past_unmeasured_ones_is_revealed(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let state = ListState::new(100, ListAlignment::Top, px(0.));
    draw_list(cx, &state, 100., 100., 20.);
    state.scroll_to_reveal_item(60);
    draw_list(cx, &state, 100., 100., 20.);
    let bounds = state.bounds_for_item(60).expect("the row is on screen");
    assert!(bounds.top() >= px(0.) && bounds.bottom() <= px(100.));

    // A row in full view stays where it is, also when the first one is cut.
    state.scroll_to(ListOffset {
        item_ix: 60,
        offset_in_item: px(10.),
    });
    draw_list(cx, &state, 100., 100., 20.);
    state.scroll_to_reveal_item(62);
    let offset = state.logical_scroll_top();
    assert_eq!((offset.item_ix, offset.offset_in_item), (60, px(10.)));
}

#[kgx::test]
fn an_axis_that_stays_keeps_an_offset_set_for_later(cx: &mut TestAppContext) {
    for (pending, delta, expected) in [
        ((0., -250.), (-30., 0.), (-30., -250.)),
        ((-250., 0.), (0., -30.), (-250., -30.)),
        ((-250., -250.), (0., 0.), (-250., -250.)),
    ] {
        let cx = cx.add_empty_window();
        let handle = ScrollHandle::new();
        let scene = |content: f32| {
            let handle = handle.clone();
            move || {
                div()
                    .id("viewport")
                    .size(px(100.))
                    .overflow_scroll()
                    .track_scroll(&handle)
                    .child(div().flex_none().size(px(content)))
                    .into_any_element()
            }
        };
        draw(cx, 100., 100., scene(200.));
        handle.set_offset(point(px(pending.0), px(pending.1)));
        wheel(cx, pixels(delta.0, delta.1));
        draw(cx, 100., 100., scene(400.));
        assert_eq!(handle.offset(), point(px(expected.0), px(expected.1)));
    }
}

#[kgx::test]
fn the_scroll_range_takes_percent_padding_of_the_width_around(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let handle = ScrollHandle::new();
    let tracked = handle.clone();
    draw(cx, 400., 100., move || {
        let container = div()
            .id("container")
            .w(px(200.))
            .h(px(100.))
            .py(relative(0.1))
            .overflow_y_scroll()
            .track_scroll(&tracked)
            .child(div().w_full().h(px(60.)));
        div().size_full().child(container).into_any_element()
    });
    assert_eq!(
        handle.bounds_for_item(0).map(|bounds| bounds.top()),
        Some(px(40.))
    );
    assert_eq!(handle.max_offset().y, px(40.));

    let state = ListState::new(3, ListAlignment::Top, px(0.)).measure_all();
    let uniform = UniformListScrollHandle::new();
    let (rows, tracked) = (state.clone(), uniform.clone());
    draw(cx, 400., 100., move || {
        let rows = list(rows.clone(), |_, _, _| div().h(px(20.)).into_any())
            .size_full()
            .py(relative(0.1));
        let same = uniform_list("rows", 3, |range, _, _| {
            range.map(|_| div().h(px(20.))).collect()
        })
        .track_scroll(&tracked)
        .size_full()
        .py(relative(0.1));
        div()
            .size_full()
            .flex()
            .child(rows)
            .child(same)
            .into_any_element()
    });
    wheel(cx, pixels(0., -500.));
    assert_eq!(top(&state), px(40.));
    assert_eq!(uniform.0.borrow().base_handle.max_offset().y, px(40.));
}

#[kgx::test]
fn the_rows_on_screen_are_those_that_overlap_it(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let handle = ScrollHandle::new();
    let scene = || {
        let handle = handle.clone();
        move || {
            div()
                .id("rows")
                .size_full()
                .overflow_y_scroll()
                .track_scroll(&handle)
                .children(
                    [20., 0., 20., 20., 20., 20., 20.]
                        .map(|height| div().flex_none().h(px(height)).w_full()),
                )
                .into_any_element()
        }
    };
    draw(cx, 100., 40., scene());
    // The row that starts right at the lower edge is not on screen yet.
    assert_eq!((handle.top_item(), handle.bottom_item()), (0, 2));
    // Nor is the one that ends at the upper edge, and an empty one never is.
    handle.set_offset(point(px(0.), px(-20.)));
    draw(cx, 100., 40., scene());
    assert_eq!((handle.top_item(), handle.bottom_item()), (2, 3));
    handle.set_offset(point(px(0.), px(-30.)));
    draw(cx, 100., 40., scene());
    assert_eq!((handle.top_item(), handle.bottom_item()), (2, 4));
}

#[kgx::test]
fn an_anchor_leaves_the_scrolling_around_it_alone(cx: &mut TestAppContext) {
    let cx = cx.add_empty_window();
    let (outer, inner) = (ScrollHandle::new(), ScrollHandle::new());
    let anchor = ScrollAnchor::for_handle(inner.clone());
    let scene = || {
        let (outer, inner, anchor) = (outer.clone(), inner.clone(), anchor.clone());
        move || {
            let target = div()
                .id("target")
                .anchor_scroll(Some(anchor.clone()))
                .flex_none()
                .h(px(20.));
            let column = div()
                .id("inner")
                .flex_none()
                .h(px(50.))
                .overflow_y_scroll()
                .track_scroll(&inner)
                .child(div().flex_none().h(px(95.)))
                .child(target)
                .child(div().flex_none().h(px(200.)));
            div()
                .id("outer")
                .size_full()
                .overflow_y_scroll()
                .track_scroll(&outer)
                .child(div().flex_none().h(px(40.)))
                .child(column)
                .child(div().flex_none().h(px(300.)))
                .into_any_element()
        }
    };
    draw(cx, 100., 100., scene());
    outer.set_offset(point(px(0.), px(-25.)));
    draw(cx, 100., 100., scene());
    for _ in 0..2 {
        cx.update(|window, cx| anchor.scroll_to(window, cx));
        cx.update(|window, cx| {
            for callback in window.next_frame_callbacks.take() {
                callback(window, cx);
            }
        });
        draw(cx, 100., 100., scene());
        assert_eq!(inner.offset().y, px(-95.));
    }
}
