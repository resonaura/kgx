//! Pages from right to left.

use crate::{
    AppContext as _, Bounds, Context, IntoElement, ParentElement as _, Pixels, Render, Styled as _,
    TestAppContext, TextAlign, Window, WritingDirection, canvas, div, point, px, size,
};
use crate::{InteractiveElement as _, StatefulInteractiveElement as _};
use std::{cell::RefCell, rc::Rc};

#[derive(Default)]
struct Seen {
    first: Bounds<Pixels>,
    second: Bounds<Pixels>,
    scrolled: Bounds<Pixels>,
    aligned: Vec<TextAlign>,
}

struct Page {
    direction: WritingDirection,
    seen: Rc<RefCell<Seen>>,
}

impl Render for Page {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let mark = |place: fn(&mut Seen) -> &mut Bounds<Pixels>| {
            let seen = self.seen.clone();
            canvas(
                move |bounds, window, _| {
                    let mut seen = seen.borrow_mut();
                    *place(&mut seen) = bounds;
                    seen.aligned.push(window.text_style().text_align);
                },
                |_, _, _, _| {},
            )
            .size_full()
        };
        div()
            .size_full()
            .writing_direction(self.direction)
            .child(
                div()
                    .flex()
                    .w(px(200.))
                    .h(px(20.))
                    .child(div().w(px(50.)).h_full().child(mark(|seen| &mut seen.first)))
                    .child(
                        div()
                            .w(px(30.))
                            .h_full()
                            .text_center()
                            .child(mark(|seen| &mut seen.second)),
                    ),
            )
            .child(
                div()
                    .id("sideways")
                    .flex()
                    .w(px(100.))
                    .h(px(20.))
                    .overflow_x_scroll()
                    .child(
                        div()
                            .w(px(300.))
                            .h_full()
                            .flex_shrink_0()
                            .child(mark(|seen| &mut seen.scrolled)),
                    ),
            )
    }
}

fn laid_out(direction: WritingDirection, cx: &mut TestAppContext) -> Seen {
    let seen = Rc::new(RefCell::new(Seen::default()));
    let page = seen.clone();
    let window = cx.open_window(size(px(400.), px(300.)), move |_, _| Page {
        direction,
        seen: page,
    });
    seen.take();
    cx.update_window(window.into(), |_, window, cx| {
        window.refresh();
        window.draw(cx).clear(cx);
    })
    .expect("the window is open");
    seen.take()
}

#[crate::test]
fn a_row_begins_on_the_right_of_a_page_that_does(cx: &mut TestAppContext) {
    let page = laid_out(WritingDirection::Rtl, cx);
    // The page is 400 wide, the row 200, and both begin on the right.
    assert_eq!(page.first.origin, point(px(350.), px(0.)));
    assert_eq!(page.second.origin, point(px(320.), px(0.)));
    // What scrolls sideways has its own place on the right and its content from the left.
    assert_eq!(page.scrolled.origin, point(px(300.), px(20.)));
    // Text without an alignment begins on the right, and one that is centered stays so.
    assert_eq!(
        page.aligned,
        [TextAlign::Right, TextAlign::Center, TextAlign::Right]
    );
}

#[crate::test]
fn a_row_begins_on_the_left_otherwise(cx: &mut TestAppContext) {
    let page = laid_out(WritingDirection::Ltr, cx);
    assert_eq!(page.first.origin, point(px(0.), px(0.)));
    assert_eq!(page.second.origin, point(px(50.), px(0.)));
    assert_eq!(
        page.aligned,
        [TextAlign::Left, TextAlign::Center, TextAlign::Left]
    );
}
