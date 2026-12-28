// SPDX-License-Identifier: Apache-2.0.
//! Completed-frame bounds and text snapshots, owned by the window that painted them.
use kgx::{canvas, px, App, Bounds, IntoElement, Pixels, Styled, Window};
use rustc_hash::FxHashMap;
use std::{
    cell::RefCell,
    collections::HashMap,
    rc::Rc,
    sync::{Arc, Mutex},
};

#[derive(Clone, Copy, Debug)]
pub struct ElementBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl ElementBounds {
    pub(crate) fn from_kgx(bounds: Bounds<Pixels>) -> Self {
        Self {
            x: f64::from(f32::from(bounds.origin.x)),
            y: f64::from(f32::from(bounds.origin.y)),
            width: f64::from(f32::from(bounds.size.width)),
            height: f64::from(f32::from(bounds.size.height)),
        }
    }
}

#[derive(Default)]
struct BoundsFrame {
    bounds: RefCell<FxHashMap<u64, ElementBounds>>,
    log: RefCell<Vec<(u64, ElementBounds)>>,
    previous: RefCell<Vec<(u64, ElementBounds)>>,
}
use crate::renderer::local::WindowField;
const BOUNDS: WindowField<BoundsFrame, FxHashMap<u64, ElementBounds>> =
    WindowField::new(|s| &s.bounds);
const BOUNDS_LOG: WindowField<BoundsFrame, Vec<(u64, ElementBounds)>> =
    WindowField::new(|s| &s.log);
const PREV_BOUNDS_LOG: WindowField<BoundsFrame, Vec<(u64, ElementBounds)>> =
    WindowField::new(|s| &s.previous);

/// Zero-size canvas. Keep it ahead of the app subtree under the root.
///
/// Everything here is recorded during **paint**, never prepaint: kgx's
/// `List::prepaint` speculatively prepaints a row range and can roll the window
/// back and prepaint a different one, so a prepaint-recorded box can belong to a
/// row that never reached the screen.
pub fn bounds_frame_reset() -> impl IntoElement {
    canvas(
        |_, _, _| (),
        move |_, _, window, _| {
            BOUNDS.with(window, |cell| cell.borrow_mut().clear());
            BOUNDS_LOG.with(window, |curr| {
                PREV_BOUNDS_LOG.with(window, |prev| {
                    let mut curr = curr.borrow_mut();
                    let mut prev = prev.borrow_mut();
                    std::mem::swap(&mut *curr, &mut *prev);
                    curr.clear();
                });
            });
        },
    )
    .absolute()
    .w(px(0.0))
    .h(px(0.0))
}

/// Record this element's own painted box, with no extra element in the tree.
///
/// `bounds_tracker` needs a positioned parent and one canvas child, which a leaf
/// such as `kgx::img` cannot have. Wrapping the leaf in a div instead would
/// move the layout box: the wrapper would become the flex item and the image
/// would lose intrinsic sizing and corner clipping.
pub fn track_own_bounds<E: kgx::InteractiveElement>(el: E, id: u64) -> E {
    el.on_painted(move |bounds, window, _| record_bounds(window, id, bounds))
}

/// Record a host element's painted box, and its selection-start region, for
/// automation and text selection.
///
/// The element reports its own box through `on_painted`, so tracking it adds
/// nothing to the tree. The previous `bounds_tracker` child doubled the number
/// of nodes kgx laid out, prepainted and painted for every `<div>` and
/// `<text>`.
///
/// kgx paints nothing for `visibility: hidden`, not the element and not its
/// children, so a hidden element reports no box and fires no `onLayout`. A
/// canvas child cannot work around that: it is never painted either.
///
/// The box is the border box, which is what a DOM `getBoundingClientRect`
/// reports. `bounds_tracker` fills the padding box instead.
///
/// `report` sees the painted box right after it is recorded. `on_painted`
/// takes one listener, so the paint-driven events share this one.
pub fn track_host_bounds<E>(
    el: E,
    id: u64,
    selection_start: Option<bool>,
    report: Option<PaintReporter>,
    viewport: Option<crate::viewport::ViewportRecordTarget>,
) -> E
where
    E: kgx::InteractiveElement,
{
    el.on_painted(move |bounds, window, cx| {
        record_bounds(window, id, bounds);
        if let Some(selectable) = selection_start {
            crate::text::record_start_region(window, bounds, selectable);
        }
        if let Some(report) = &report {
            report(bounds, cx);
        }
        if let Some(viewport) = &viewport {
            viewport.record(bounds);
        }
    })
}

/// Called with an element's painted box on every paint, from inside paint. It
/// is how `onLayout` and `onScrollChange` see what the frame produced.
pub type PaintReporter = Rc<dyn Fn(Bounds<Pixels>, &mut App)>;

pub fn record_bounds(window: &Window, id: u64, bounds: Bounds<Pixels>) {
    let eb = ElementBounds::from_kgx(bounds);
    BOUNDS.with(window, |cell| {
        cell.borrow_mut().insert(id, eb);
    });
    BOUNDS_LOG.with(window, |log| {
        log.borrow_mut().push((id, eb));
    });
}

#[inline]
pub fn bounds_log_len(window: &Window) -> usize {
    BOUNDS_LOG.with(window, |log| log.borrow().len())
}

pub fn replay_bounds_range_translated(
    window: &Window,
    range: std::ops::Range<usize>,
    dx: f64,
    dy: f64,
) -> std::ops::Range<usize> {
    let start = bounds_log_len(window);
    let translated = dx != 0.0 || dy != 0.0;
    PREV_BOUNDS_LOG.with(window, |prev| {
        let prev = prev.borrow();
        if range.start <= range.end && range.end <= prev.len() {
            let slice = &prev[range];
            if !translated {
                BOUNDS.with(window, |map| {
                    let mut map = map.borrow_mut();
                    for &(id, eb) in slice {
                        map.insert(id, eb);
                    }
                });
                BOUNDS_LOG.with(window, |curr| {
                    curr.borrow_mut().extend_from_slice(slice);
                });
            } else {
                BOUNDS.with(window, |map| {
                    BOUNDS_LOG.with(window, |curr| {
                        let mut map = map.borrow_mut();
                        let mut curr = curr.borrow_mut();
                        curr.reserve(slice.len());
                        for &(id, mut eb) in slice {
                            eb.x += dx;
                            eb.y += dy;
                            map.insert(id, eb);
                            curr.push((id, eb));
                        }
                    });
                });
            }
        }
    });
    let end = bounds_log_len(window);
    start..end
}

/// Checks per-axis (`(ok_x, ok_y)`) whether `root_bounds` and every recorded box in
/// `BOUNDS_LOG[range]` fit unclipped inside `mask_bounds`.
pub fn bounds_range_translatable_axes(
    window: &Window,
    range: std::ops::Range<usize>,
    root_bounds: Bounds<Pixels>,
    mask_bounds: Bounds<Pixels>,
) -> (bool, bool) {
    let m_left = f64::from(f32::from(mask_bounds.left()));
    let m_top = f64::from(f32::from(mask_bounds.top()));
    let m_right = f64::from(f32::from(mask_bounds.right()));
    let m_bottom = f64::from(f32::from(mask_bounds.bottom()));
    if m_right <= m_left || m_bottom <= m_top {
        return (false, false);
    }

    let min_x = f64::from(f32::from(root_bounds.left()));
    let min_y = f64::from(f32::from(root_bounds.top()));
    let max_x = f64::from(f32::from(root_bounds.right()));
    let max_y = f64::from(f32::from(root_bounds.bottom()));
    let mut ok_x = min_x >= m_left && max_x <= m_right;
    let mut ok_y = min_y >= m_top && max_y <= m_bottom;
    if !ok_x && !ok_y {
        return (false, false);
    }

    BOUNDS_LOG.with(window, |log| {
        let log = log.borrow();
        if range.start > range.end || range.end > log.len() {
            return (false, false);
        }
        for &(_, eb) in &log[range] {
            if eb.width <= 0.0 || eb.height <= 0.0 {
                continue;
            }
            let r = eb.x + eb.width;
            let b = eb.y + eb.height;
            if eb.x < m_left || r > m_right {
                ok_x = false;
            }
            if eb.y < m_top || b > m_bottom {
                ok_y = false;
            }
            if !ok_x && !ok_y {
                return (false, false);
            }
        }
        (ok_x, ok_y)
    })
}

pub fn get_bounds(window: &Window, id: u64) -> Option<ElementBounds> {
    BOUNDS.with(window, |cell| cell.borrow().get(&id).copied())
}

pub(crate) fn with_bounds<R>(
    window: &Window,
    f: impl FnOnce(&FxHashMap<u64, ElementBounds>) -> R,
) -> R {
    BOUNDS.with(window, |cell| f(&cell.borrow()))
}

pub fn all_bounds(window: &Window) -> HashMap<u64, ElementBounds> {
    BOUNDS.with(window, |cell| {
        cell.borrow().iter().map(|(&k, &v)| (k, v)).collect()
    })
}

/// What the last completed paint produced, readable from any thread.
///
/// `BOUNDS` is thread-local to the thread that paints. On Windows and Linux
/// that is the UI thread, so the JS thread used to ask it for a bounds read
/// through a UI command and wait a frame for the answer. If the UI thread was
/// blocked, for example by a native file dialog, the read timed out. The UI
/// thread publishes the finished frame here instead, so reads never wait on it.
#[derive(Default)]
struct PaintedFrame {
    bounds: HashMap<u64, ElementBounds>,
    viewport: Option<(f64, f64)>,
    text: Vec<String>,
    highlights: Vec<crate::text::PaintedHighlight>,
}

#[derive(Clone, Default)]
pub struct SharedPaintedFrame(Arc<Mutex<PaintedFrame>>);

// Each renderer owns its snapshot, including when windows share the painting thread.
#[cfg_attr(target_os = "macos", allow(dead_code))]
impl SharedPaintedFrame {
    fn publish(&self, bounds: HashMap<u64, ElementBounds>, window: &Window) {
        let mut frame = self.0.lock().unwrap();
        frame.bounds = bounds;
        frame.text = crate::text::painted_text(window);
        frame.highlights = crate::text::painted_highlights(window);
        let viewport = window.viewport_size();
        frame.viewport = Some((
            f64::from(f32::from(viewport.width)),
            f64::from(f32::from(viewport.height)),
        ));
    }

    pub fn text(&self) -> Vec<String> {
        self.0.lock().unwrap().text.clone()
    }

    pub fn highlights(&self) -> Vec<crate::text::PaintedHighlight> {
        self.0.lock().unwrap().highlights.clone()
    }

    pub fn bounds(&self, id: u64) -> Option<ElementBounds> {
        self.0.lock().unwrap().bounds.get(&id).copied()
    }

    pub fn all_bounds(&self) -> HashMap<u64, ElementBounds> {
        self.0.lock().unwrap().bounds.clone()
    }

    /// `None` until the first frame has painted.
    pub fn viewport(&self) -> Option<(f64, f64)> {
        self.0.lock().unwrap().viewport
    }
}

/// Publishes the finished frame to `frame`. Keep it as a child of the root.
///
/// It is deferred with the highest priority so it paints after every other
/// deferred draw, such as `<anchored>`, which records bounds during its own
/// paint. Publishing from an ordinary trailing child would miss those.
pub fn bounds_frame_publish(frame: SharedPaintedFrame) -> impl IntoElement {
    kgx::deferred(
        canvas(
            |_, _, _| (),
            move |_, _, window, _| frame.publish(all_bounds(window), window),
        )
        .absolute()
        .w(px(0.0))
        .h(px(0.0)),
    )
    .with_priority(usize::MAX)
}

pub fn bounds_tracker(id: u64, selection_start: Option<bool>) -> impl IntoElement {
    canvas(
        |bounds, _, _| bounds,
        move |bounds, _, window, _| {
            record_bounds(window, id, bounds);
            if let Some(selectable) = selection_start {
                crate::text::record_start_region(window, bounds, selectable);
            }
        },
    )
    // Inset 0, or Taffy places an absolute child at the content box and the
    // box, click target and selection region all shift by the padding.
    .absolute()
    .top_0()
    .left_0()
    .size_full()
}
