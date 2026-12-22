// SPDX-License-Identifier: Apache-2.0
//! Overscroll on real elements: how input reaches it, where the content is painted, and when the
//! window goes idle.
use std::{
    cell::{Cell, RefCell},
    rc::Rc,
    time::Duration,
};

use crate::{
    AnyElement, Context, Entity, ListAlignment, ListOffset, ListState, OverscrollBehavior, Pixels,
    Point, Render, ScrollDelta, ScrollHandle, ScrollPolicy, ScrollWheelEvent, TestAppContext,
    TouchPhase, VisualTestContext, Window, canvas, div, list, point, prelude::*, px, uniform_list,
};

const VIEW: f32 = 200.0;
const ROW: f32 = 50.0;

/// Where the first row was painted in the last frame.
type Painted = Rc<Cell<Option<Point<Pixels>>>>;

struct Surface {
    build: Rc<dyn Fn(&Painted) -> AnyElement>,
    painted: Painted,
}

impl Render for Surface {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size(px(VIEW)).child((self.build)(&self.painted))
    }
}

fn marker(painted: &Painted) -> AnyElement {
    let painted = painted.clone();
    canvas(
        move |bounds, _, _| painted.set(Some(bounds.origin)),
        |_, _, _, _| {},
    )
    .size_full()
    .into_any_element()
}

fn row(ix: usize, painted: &Painted) -> AnyElement {
    div()
        .h(px(ROW))
        .w_full()
        .flex_none()
        .when(ix == 0, |row| row.child(marker(painted)))
        .into_any_element()
}

fn open<'a>(
    cx: &'a mut TestAppContext,
    build: impl Fn(&Painted) -> AnyElement + 'static,
) -> (Entity<Surface>, Painted, &'a mut VisualTestContext) {
    let painted = Painted::default();
    let (view, cx) = cx.add_window_view(|_, _| Surface {
        build: Rc::new(build),
        painted: painted.clone(),
    });
    cx.run_until_parked();
    (view, painted, cx)
}

fn scroll(cx: &mut VisualTestContext, delta: Point<Pixels>, touch_phase: TouchPhase) {
    cx.executor().advance_clock(Duration::from_millis(8));
    cx.simulate_event(ScrollWheelEvent {
        position: point(px(20.0), px(20.0)),
        delta: ScrollDelta::Pixels(delta),
        touch_phase,
        ..ScrollWheelEvent::default()
    });
}

/// A finger pulls by `delta` in ten steps and stays down.
fn drag(cx: &mut VisualTestContext, delta: Point<Pixels>) {
    scroll(cx, Point::default(), TouchPhase::Started);
    for _ in 0..10 {
        scroll(cx, delta / 10.0, TouchPhase::Moved);
    }
}

fn lift(cx: &mut VisualTestContext) {
    scroll(cx, Point::default(), TouchPhase::Ended);
}

/// Runs frames 8 ms apart until the window asks for no more. Returns how many it took.
fn settle(cx: &mut VisualTestContext) -> usize {
    for frame in 0..400 {
        cx.executor().advance_clock(Duration::from_millis(8));
        let pending = cx.update(|window, cx| window.simulate_next_frame(cx));
        cx.run_until_parked();
        if pending == 0 {
            return frame;
        }
    }
    panic!("the window never went idle");
}

fn column(handle: &ScrollHandle, painted: &Painted, rows: usize) -> crate::Stateful<crate::Div> {
    div()
        .id("column")
        .size_full()
        .flex()
        .flex_col()
        .overflow_y_scroll()
        .track_scroll(handle)
        .children((0..rows).map(|ix| row(ix, painted)))
}

/// Painted positions snap to device pixels, half a logical pixel in tests.
fn assert_near(position: Pixels, painted: f32) {
    assert!(
        (f32::from(position) - painted).abs() <= 0.25,
        "{position:?} painted at {painted}"
    );
}

fn top(painted: &Painted) -> f32 {
    f32::from(painted.get().expect("the first row was painted").y)
}

#[kgx::test]
fn a_container_shows_the_displacement_and_keeps_its_offset(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, painted, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 20).into_any_element()
    });
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(handle.offset(), Point::default());
    let pulled = top(&painted);
    assert!(pulled > 20.0 && pulled < 44.0, "{pulled}");
    assert_near(handle.visual_offset().y, pulled);
    assert_eq!(settle(cx), 0, "a finger at rest asks for no frames");
    assert_eq!(top(&painted), pulled);

    lift(cx);
    let frames = settle(cx);
    assert!(frames > 10 && frames < 90, "{frames} frames");
    assert_eq!(top(&painted), 0.0);
    assert!(!handle.is_overscrolling());
    assert_eq!(settle(cx), 0);
}

#[kgx::test]
fn the_far_edge_pulls_the_other_way(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, painted, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 20).into_any_element()
    });
    let range = px(20.0 * ROW - VIEW);
    handle.set_offset(point(px(0.0), -range));
    drag(cx, point(px(0.0), px(-60.0)));
    assert_eq!(handle.offset().y, -range);
    assert!(handle.visual_offset().y < -range);
    lift(cx);
    settle(cx);
    assert_eq!(handle.visual_offset().y, -range);
    assert!(top(&painted) <= 0.0);
}

#[kgx::test]
fn a_pull_and_return_never_moves_the_content_twice(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, _, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 20).into_any_element()
    });
    drag(cx, point(px(0.0), px(60.0)));
    for _ in 0..10 {
        scroll(cx, point(px(0.0), px(-9.0)), TouchPhase::Moved);
    }
    // 60 out, 90 back: the content is 30 from the edge.
    assert!(
        (f32::from(handle.offset().y) + 30.0).abs() < 0.5,
        "{:?}",
        handle.offset()
    );
    assert_eq!(handle.visual_offset(), handle.offset());
    lift(cx);
    assert_eq!(settle(cx), 0);
}

#[kgx::test]
fn content_that_fits_does_not_stretch(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, painted, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 2).into_any_element()
    });
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(top(&painted), 0.0);
    lift(cx);
    assert_eq!(settle(cx), 0);
}

#[kgx::test]
fn none_and_reduced_motion_turn_it_off(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let behavior = Rc::new(Cell::new(OverscrollBehavior::None));
    let (view, painted, cx) = open(cx, {
        let (handle, behavior) = (handle.clone(), behavior.clone());
        move |painted| {
            let mut column = column(&handle, painted, 20);
            column.style().overscroll_behavior.y = Some(behavior.get());
            column.into_any_element()
        }
    });
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(top(&painted), 0.0);
    lift(cx);

    behavior.set(OverscrollBehavior::Contain);
    view.update(cx, |_, cx| cx.notify());
    drag(cx, point(px(0.0), px(80.0)));
    assert!(top(&painted) > 20.0);
    cx.update(|_, cx| cx.set_reduce_motion(true));
    cx.run_until_parked();
    assert_eq!(
        top(&painted),
        0.0,
        "turning motion down ends a stretch under way"
    );
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(top(&painted), 0.0);
}

struct Nested {
    inner: ScrollHandle,
    outer: ScrollHandle,
}

fn nested(
    cx: &mut TestAppContext,
    behavior: OverscrollBehavior,
) -> (Nested, &mut VisualTestContext) {
    let handles = Nested {
        inner: ScrollHandle::new(),
        outer: ScrollHandle::new(),
    };
    let (inner, outer) = (handles.inner.clone(), handles.outer.clone());
    let (_, _, cx) = open(cx, move |painted| {
        let mut inside = div()
            .id("inside")
            .h(px(120.0))
            .flex_none()
            .overflow_y_scroll()
            .track_scroll(&inner)
            .children((0..10).map(|ix| row(ix, painted)));
        inside.style().overscroll_behavior.y = Some(behavior);
        div()
            .id("outside")
            .size_full()
            .flex()
            .flex_col()
            .overflow_y_scroll()
            .track_scroll(&outer)
            .child(inside)
            .children((1..10).map(|ix| row(ix, painted)))
            .into_any_element()
    });
    (handles, cx)
}

#[kgx::test]
fn a_chained_scroll_bounces_where_the_chain_ends(cx: &mut TestAppContext) {
    let (handles, cx) = nested(cx, OverscrollBehavior::Auto);
    let (inner, outer) = (&handles.inner, &handles.outer);
    outer.set_offset(point(px(0.0), px(-10.0)));
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(
        outer.offset().y,
        px(0.0),
        "the outer container scrolls first"
    );
    assert!(!inner.is_overscrolling());
    assert!(outer.visual_offset().y > px(10.0));

    // Going back, the outer stretch is used up before the inner content moves.
    scroll(cx, point(px(0.0), px(-20.0)), TouchPhase::Moved);
    assert!(outer.visual_offset().y > px(0.0));
    lift(cx);
    settle(cx);
    assert!(!outer.is_overscrolling() && !inner.is_overscrolling());
}

#[kgx::test]
fn a_contained_scroll_bounces_where_it_is(cx: &mut TestAppContext) {
    let (handles, cx) = nested(cx, OverscrollBehavior::Contain);
    handles.outer.set_offset(point(px(0.0), px(-10.0)));
    drag(cx, point(px(0.0), px(80.0)));
    assert_eq!(handles.outer.visual_offset().y, px(-10.0));
    assert!(handles.inner.visual_offset().y > px(20.0));
    lift(cx);
    settle(cx);
    assert!(!handles.inner.is_overscrolling());
}

#[kgx::test]
fn both_axes_stretch_and_return_together(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, painted, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| {
            let mut plane = div()
                .id("plane")
                .size_full()
                .overflow_scroll()
                .track_scroll(&handle)
                .child(div().size(px(900.0)).flex_none().child(marker(painted)));
            plane.style().scroll_policy = Some(ScrollPolicy::Both);
            plane.into_any_element()
        }
    });
    drag(cx, point(px(70.0), px(50.0)));
    let corner = painted.get().unwrap();
    assert!(corner.x > corner.y && corner.y > px(15.0), "{corner:?}");
    lift(cx);
    settle(cx);
    assert_eq!(painted.get().unwrap(), Point::default());
}

#[kgx::test]
fn momentum_bounces_and_its_tail_does_not(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (_, painted, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 20).into_any_element()
    });
    handle.set_offset(point(px(0.0), px(-60.0)));
    drag(cx, point(px(0.0), px(40.0)));
    lift(cx);
    let mut peak = 0.0_f32;
    let mut speed = 14.0;
    for _ in 0..160 {
        scroll(cx, point(px(0.0), px(speed)), TouchPhase::Moved);
        cx.update(|window, cx| window.simulate_next_frame(cx));
        cx.run_until_parked();
        peak = peak.max(top(&painted));
        speed *= 0.97;
    }
    assert!(peak > 15.0 && peak <= VIEW * 0.5, "{peak}");
    assert_eq!(top(&painted), 0.0);
    assert_eq!(settle(cx), 0);
}

#[kgx::test]
fn a_click_lands_on_what_is_painted_under_it(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let clicked = Rc::new(RefCell::new(Vec::new()));
    let (_, _, cx) = open(cx, {
        let (handle, clicked) = (handle.clone(), clicked.clone());
        move |_| {
            div()
                .id("rows")
                .size_full()
                .flex()
                .flex_col()
                .overflow_y_scroll()
                .track_scroll(&handle)
                .children((0..20).map(|ix| {
                    let clicked = clicked.clone();
                    div()
                        .id(ix)
                        .h(px(ROW))
                        .w_full()
                        .flex_none()
                        .on_click(move |_, _, _| clicked.borrow_mut().push(ix))
                }))
                .into_any_element()
        }
    });
    let at = point(px(20.0), px(ROW + 10.0));
    cx.simulate_click(at, Default::default());
    drag(cx, point(px(0.0), px(80.0)));
    assert!(handle.visual_offset().y > px(10.0));
    cx.simulate_click(at, Default::default());
    assert_eq!(*clicked.borrow(), [1, 0]);
}

#[kgx::test]
fn content_that_shrinks_mid_bounce_still_comes_to_rest(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let rows = Rc::new(Cell::new(20));
    let (view, _, cx) = open(cx, {
        let (handle, rows) = (handle.clone(), rows.clone());
        move |painted| column(&handle, painted, rows.get()).into_any_element()
    });
    handle.set_offset(point(px(0.0), px(-(20.0 * ROW - VIEW))));
    drag(cx, point(px(0.0), px(-80.0)));
    lift(cx);
    rows.set(6);
    view.update(cx, |_, cx| cx.notify());
    cx.run_until_parked();
    let range = px(6.0 * ROW - VIEW);
    assert_eq!(handle.offset().y, -range);
    settle(cx);
    assert_eq!(handle.visual_offset().y, -range);

    drag(cx, point(px(0.0), px(-80.0)));
    lift(cx);
    rows.set(2);
    view.update(cx, |_, cx| cx.notify());
    cx.run_until_parked();
    settle(cx);
    assert_eq!(handle.visual_offset(), Point::default());
}

#[kgx::test]
fn a_programmatic_jump_ends_the_bounce(cx: &mut TestAppContext) {
    let handle = ScrollHandle::new();
    let (view, _, cx) = open(cx, {
        let handle = handle.clone();
        move |painted| column(&handle, painted, 20).into_any_element()
    });
    drag(cx, point(px(0.0), px(80.0)));
    lift(cx);
    handle.set_offset(point(px(0.0), px(-300.0)));
    view.update(cx, |_, cx| cx.notify());
    cx.run_until_parked();
    assert_eq!(handle.visual_offset().y, px(-300.0));
}

#[kgx::test]
fn a_list_stretches_without_losing_its_place(cx: &mut TestAppContext) {
    let state = ListState::new(40, ListAlignment::Top, px(100.0));
    let (view, painted, cx) = open(cx, {
        let state = state.clone();
        move |painted| {
            let painted = painted.clone();
            list(state.clone(), move |ix, _, _| row(ix, &painted))
                .size_full()
                .into_any_element()
        }
    });
    drag(cx, point(px(0.0), px(80.0)));
    assert!(top(&painted) > 20.0);
    assert_near(state.overscroll_displacement(), top(&painted));
    let position = state.logical_scroll_top();
    assert_eq!((position.item_ix, position.offset_in_item), (0, px(0.0)));
    assert_eq!(state.scroll_px_offset_for_scrollbar().y, px(0.0));
    lift(cx);
    settle(cx);
    assert_eq!(top(&painted), 0.0);

    state.scroll_to(ListOffset {
        item_ix: 40,
        offset_in_item: px(0.0),
    });
    view.update(cx, |_, cx| cx.notify());
    cx.run_until_parked();
    drag(cx, point(px(0.0), px(-80.0)));
    assert!(state.overscroll_displacement() < px(-20.0));
    lift(cx);
    settle(cx);
    assert_eq!(state.overscroll_displacement(), px(0.0));
    assert_eq!(settle(cx), 0);
}

#[kgx::test]
fn a_uniform_list_keeps_the_rows_its_position_asks_for(cx: &mut TestAppContext) {
    let asked = Rc::new(RefCell::new(0..0));
    let (_, painted, cx) = open(cx, {
        let asked = asked.clone();
        move |painted| {
            let (asked, painted) = (asked.clone(), painted.clone());
            uniform_list("rows", 10_000, move |range, _, _| {
                *asked.borrow_mut() = range.clone();
                range.map(|ix| row(ix, &painted)).collect::<Vec<_>>()
            })
            .size_full()
            .into_any_element()
        }
    });
    let at_rest = asked.borrow().clone();
    drag(cx, point(px(0.0), px(80.0)));
    assert!(top(&painted) > 20.0, "{}", top(&painted));
    assert_eq!(*asked.borrow(), at_rest);
    lift(cx);
    settle(cx);
    assert_eq!(top(&painted), 0.0);
    assert_eq!(*asked.borrow(), at_rest);
}

#[kgx::test]
fn a_list_does_not_bounce_at_rows_it_has_not_measured(cx: &mut TestAppContext) {
    let state = ListState::new(400, ListAlignment::Top, px(60.0));
    let (_, _, cx) = open(cx, {
        let state = state.clone();
        move |painted| {
            let painted = painted.clone();
            list(state.clone(), move |ix, _, _| row(ix, &painted))
                .size_full()
                .into_any_element()
        }
    });
    scroll(cx, Point::default(), TouchPhase::Started);
    for _ in 0..20 {
        // Each step is far longer than what the list has measured below.
        scroll(cx, point(px(0.0), px(-900.0)), TouchPhase::Moved);
        assert_eq!(state.overscroll_displacement(), px(0.0));
    }
    assert!(state.logical_scroll_top().item_ix > 0);
    lift(cx);
    assert_eq!(settle(cx), 0);
}
