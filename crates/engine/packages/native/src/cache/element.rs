//! `CachedSubtreeElement`: KGX `Element` wrapper that records and replays
//! `prepaint` / `paint` ranges and synchronized KazumiGX side tables in `O(1)`.

use kgx::{
    AnyElement, App, Bounds, ContentMask, Element, ElementId, EntityId, GlobalElementId,
    InspectorElementId, IntoElement, IsZero, LayoutId, LayoutPlace, PaintIndex, Pixels, Point,
    Size, Style, WeakEntity, Window,
};
use rustc_hash::FxHashSet;
use std::sync::Arc;

use super::nested::PaintCopy;
use super::subtree::{
    can_translate_geometry, SharedSubtreeCache, SubtreeCacheKey, SubtreeFallbackSpec,
    SubtreeRecord,
};
use crate::automation::{bounds_log_len, replay_bounds_range_translated};
use crate::renderer::KazumiGXView;
use crate::style::StyleDesc;
use crate::viewport::ViewportPlace;
use crate::text::paint::{
    replay_text_paint_range_translated, text_paint_checkpoint, TextPaintCheckpoint,
};

enum SubtreeMode {
    Record {
        inner: Option<AnyElement>,
        base_outer_style: Style,
        blocked: bool,
        settled: bool,
        element_count: u64,
    },
    Replay {
        outer_style: Style,
        raw_device_size: Size<f32>,
        /// Whether no layout changed since the subtree was recorded, so that its size still holds.
        layout_clean: bool,
        weak_view: WeakEntity<KazumiGXView>,
        fallback: SubtreeFallbackSpec,
    },
}

pub(crate) struct CachedSubtreeElement {
    cache_id: u64,
    key: SubtreeCacheKey,
    parent_style: Option<Arc<StyleDesc>>,
    scroll_offset: Point<Pixels>,
    cache: SharedSubtreeCache,
    kazumigx_view_id: EntityId,
    mode: SubtreeMode,
}

impl CachedSubtreeElement {
    #[allow(clippy::too_many_arguments)]
    pub fn recording(
        cache_id: u64,
        key: SubtreeCacheKey,
        parent_style: Option<Arc<StyleDesc>>,
        scroll_offset: Point<Pixels>,
        cache: SharedSubtreeCache,
        kazumigx_view_id: EntityId,
        inner: AnyElement,
        base_outer_style: Style,
        blocked: bool,
        settled: bool,
        element_count: u64,
    ) -> Self {
        Self {
            cache_id,
            key,
            parent_style,
            scroll_offset,
            cache,
            kazumigx_view_id,
            mode: SubtreeMode::Record {
                inner: Some(inner),
                base_outer_style,
                blocked,
                settled,
                element_count,
            },
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn replaying(
        cache_id: u64,
        key: SubtreeCacheKey,
        parent_style: Option<Arc<StyleDesc>>,
        scroll_offset: Point<Pixels>,
        cache: SharedSubtreeCache,
        kazumigx_view_id: EntityId,
        outer_style: Style,
        raw_device_size: Size<f32>,
        layout_clean: bool,
        weak_view: WeakEntity<KazumiGXView>,
        fallback: SubtreeFallbackSpec,
    ) -> Self {
        Self {
            cache_id,
            key,
            parent_style,
            scroll_offset,
            cache,
            kazumigx_view_id,
            mode: SubtreeMode::Replay {
                outer_style,
                raw_device_size,
                layout_clean,
                weak_view,
                fallback,
            },
        }
    }

    /// Asks for the layout of a subtree that is built in this frame.
    fn request_built(
        mut inner: AnyElement,
        base_outer_style: Style,
        blocked: bool,
        settled: bool,
        element_count: u64,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, SubtreeLayoutState) {
        let place = window.layout_place();
        let (layout_id, layout_entities) =
            cx.detect_accessed_entities(|cx| inner.request_layout(window, cx));
        (
            layout_id,
            SubtreeLayoutState::Recorded {
                layout_id,
                place,
                inner,
                layout_entities,
                base_outer_style,
                blocked,
                settled,
                element_count,
            },
        )
    }

    /// Holds the layout nodes of the recorded subtree, if what it inherits is still the same.
    fn hold(&self, window: &mut Window) -> Held {
        let text_style = window.text_style();
        let (layout, place) = match self.cache.borrow().records.get(&self.cache_id) {
            Some(record) if record.text_style == text_style => {
                (record.layout, record.layout_place)
            }
            _ => return Held::Outdated,
        };
        match window.hold_layout(layout) {
            Some(digest) => Held::Kept {
                layout_id: layout.layout_id(),
                digest,
                place,
            },
            None => Held::Gone,
        }
    }

    /// Prepaints a subtree that was built in this frame, and records it for the next one.
    fn prepaint_built(
        &mut self,
        bounds: Bounds<Pixels>,
        built: SubtreeLayoutState,
        window: &mut Window,
        cx: &mut App,
    ) -> SubtreePrepaintState {
        let SubtreeLayoutState::Recorded {
            layout_id,
            place,
            mut inner,
            layout_entities,
            base_outer_style,
            blocked,
            settled,
            element_count,
        } = built
        else {
            unreachable!("a replayed subtree is not built")
        };
        let content_mask = window.content_mask();
        let (raw_origin, raw_device_size) = window.raw_layout_geometry(layout_id);
        let spacers = self.cache.borrow().spacers.clone();
        let spacers_before = (spacers.prepainted.get(), spacers.in_view.get());
        let prepaint_start = window.prepaint_checkpoint();
        let (_, prepaint_entities) =
            cx.detect_accessed_entities(|cx| inner.prepaint(window, cx));
        let prepaint_end = window.prepaint_checkpoint();

        let mut accessed = layout_entities;
        accessed.extend(prepaint_entities);
        accessed.remove(&self.kazumigx_view_id);

        let has_deferred = prepaint_start.has_deferred_draws(&prepaint_end);
        // One in view stands where something should be seen: the next frame builds that.
        let replayable = !blocked && !has_deferred && spacers.in_view.get() == spacers_before.1;
        let range = prepaint_start..prepaint_end;
        let prepaint_translatable = if replayable && !window.has_active_element_transform() {
            window.prepaint_range_translatable_axes(&range, content_mask.bounds)
        } else {
            (false, false)
        };

        self.cache.borrow_mut().records.insert(
            self.cache_id,
            SubtreeRecord {
                key: self.key,
                recorded_frame: window.drawn_frames(),
                painted_frame: None,
                bounds,
                raw_origin,
                raw_device_size,
                layout: window.held_layout(layout_id),
                layout_place: place,
                parent_style: self.parent_style.clone(),
                recorded_scroll_offset: self.scroll_offset,
                content_mask,
                text_style: window.text_style(),
                rem_size: window.rem_size(),
                scale_bits: window.scale_factor().to_bits(),
                opacity: window.element_opacity(),
                outer_style: base_outer_style,
                accessed_entities: accessed,
                prepaint_range: range,
                paint_range: PaintIndex::default()..PaintIndex::default(),
                bounds_log_range: 0..0,
                text_paint_range: (
                    TextPaintCheckpoint::default(),
                    TextPaintCheckpoint::default(),
                ),
                element_count,
                replayable,
                settled,
                spacers: spacers.prepainted.get() != spacers_before.0,
                prepaint_translatable,
                translatable_x: false,
                translatable_y: false,
            },
        );
        SubtreePrepaintState::Painted(inner)
    }

    /// Builds the subtree where its layout is held, when it cannot be replayed there after all:
    /// it finds the nodes it left, already laid out in the tree. Nothing when it asks for another
    /// layout than the one that was held.
    fn rebuild_held(
        &self,
        place: LayoutPlace,
        weak_view: &WeakEntity<KazumiGXView>,
        fallback: &SubtreeFallbackSpec,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<SubtreeLayoutState> {
        let (inner, style, blocked, count) = weak_view
            .update(cx, |view, cx| {
                view.build_fallback_subtree(fallback, None, window, cx)
            })
            .ok()?;
        let ((_, built), changed) = window.with_layout_place(place, |window| {
            Self::request_built(inner, style, blocked, false, count, window, cx)
        });
        (!changed).then_some(built)
    }
}

/// What became of the layout nodes of a recorded subtree.
enum Held {
    Kept {
        layout_id: LayoutId,
        digest: u64,
        place: LayoutPlace,
    },
    /// The nodes are gone, or were never kept.
    Gone,
    /// The subtree inherits another text style, and would be laid out otherwise.
    Outdated,
}

pub(crate) enum SubtreeLayoutState {
    Recorded {
        layout_id: LayoutId,
        place: LayoutPlace,
        inner: AnyElement,
        layout_entities: FxHashSet<EntityId>,
        base_outer_style: Style,
        blocked: bool,
        settled: bool,
        element_count: u64,
    },
    Replaying {
        layout_id: LayoutId,
        /// How the nodes were laid out when they were held, and where to ask for them.
        held: Option<(u64, LayoutPlace)>,
        weak_view: WeakEntity<KazumiGXView>,
        fallback: SubtreeFallbackSpec,
    },
    Prepainted,
}

pub(crate) enum SubtreePrepaintState {
    Painted(AnyElement),
    Replayed {
        delta: Point<Pixels>,
        old_mask: ContentMask<Pixels>,
        /// The layers in it whose records are kept.
        nested: Vec<u64>,
        /// In a scroll container: the view, the element, and how far its layout moved.
        scrolled: Option<(WeakEntity<KazumiGXView>, u64, Point<Pixels>, ViewportPlace)>,
    },
}

impl IntoElement for CachedSubtreeElement {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

impl Element for CachedSubtreeElement {
    type RequestLayoutState = SubtreeLayoutState;
    type PrepaintState = SubtreePrepaintState;

    /// None, so that what is inside has the same ids and layout nodes whether it is built or not.
    fn id(&self) -> Option<ElementId> {
        None
    }

    fn layout_key(&self) -> Option<u64> {
        Some(self.cache_id)
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        let mode = std::mem::replace(
            &mut self.mode,
            SubtreeMode::Record {
                inner: None,
                base_outer_style: Style::default(),
                blocked: true,
                settled: false,
                element_count: 0,
            },
        );
        match mode {
            SubtreeMode::Record {
                mut inner,
                base_outer_style,
                blocked,
                settled,
                element_count,
            } => {
                let inner = inner.take().expect("recording subtree has inner element");
                Self::request_built(
                    inner,
                    base_outer_style,
                    blocked,
                    settled,
                    element_count,
                    window,
                    cx,
                )
            }
            SubtreeMode::Replay {
                outer_style,
                raw_device_size,
                layout_clean,
                weak_view,
                fallback,
            } => {
                let (layout_id, held) = match self.hold(window) {
                    Held::Kept {
                        layout_id,
                        digest,
                        place,
                    } => (layout_id, Some((digest, place))),
                    Held::Gone if layout_clean => (
                        window.request_replayed_layout(outer_style, raw_device_size),
                        None,
                    ),
                    Held::Gone | Held::Outdated => {
                        let built = weak_view.update(cx, |view, cx| {
                            if fallback.in_viewport.is_some() {
                                // As in `prepaint`: the scroll container will not hear of its place.
                                view.viewport_forget(fallback.element_id);
                            }
                            view.build_fallback_subtree(&fallback, None, window, cx)
                        });
                        let (inner, style, blocked, count) = built.unwrap_or_else(|_| {
                            (kgx::Empty.into_any_element(), Style::default(), true, 0)
                        });
                        return Self::request_built(inner, style, blocked, false, count, window, cx);
                    }
                };
                (
                    layout_id,
                    SubtreeLayoutState::Replaying {
                        layout_id,
                        held,
                        weak_view,
                        fallback,
                    },
                )
            }
        }
    }

    fn prepaint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        request_layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        cx: &mut App,
    ) -> Self::PrepaintState {
        let content_mask = window.content_mask();
        let text_style = window.text_style();
        let rem_size = window.rem_size();
        let scale_factor = window.scale_factor();
        let scale_bits = scale_factor.to_bits();

        match std::mem::replace(request_layout, SubtreeLayoutState::Prepainted) {
            SubtreeLayoutState::Prepainted => unreachable!("an element is prepainted once"),
            built @ SubtreeLayoutState::Recorded { .. } => {
                self.prepaint_built(bounds, built, window, cx)
            }
            SubtreeLayoutState::Replaying {
                layout_id,
                held,
                weak_view,
                fallback,
            } => {
                let same_layout = held
                    .is_none_or(|(digest, _)| window.layout_digest(layout_id) == digest);
                let (raw_origin, raw_device_size) = window.raw_layout_geometry(layout_id);
                let replay_check = {
                    let cache = self.cache.borrow();
                    cache.records.get(&self.cache_id).and_then(|record| {
                        let base_valid = same_layout
                            && record.replayable
                            && record.key == self.key
                            && record.painted_frame == Some(record.recorded_frame)
                            && window.can_replay_subtree(record.recorded_frame)
                            && record.text_style == text_style
                            && record.rem_size == rem_size
                            && record.scale_bits == scale_bits
                            // Recorded glyph colors include the inherited alpha. A replay
                            // cannot recover their original coverage after an ancestor fades.
                            && (record.opacity - window.element_opacity()).abs() <= 1e-5
                            && !window.has_any_dirty_view(&record.accessed_entities);
                        if !base_valid {
                            return None;
                        }
                        let delta = can_translate_geometry(
                            record,
                            bounds,
                            raw_origin,
                            scale_factor,
                            window,
                        )?;
                        let exact = delta.is_zero() && record.content_mask == content_mask;
                        if record.spacers && !exact {
                            return None;
                        }
                        // What moved, but not because it was scrolled there.
                        let moved = delta - (self.scroll_offset - record.recorded_scroll_offset);
                        // A scroll container inside knows where it was laid out.
                        if !moved.is_zero() && self.key.scroll_hash != 0 {
                            return None;
                        }
                        Some((
                            moved,
                            record.prepaint_range.clone(),
                            record.accessed_entities.clone(),
                            record.element_count,
                            delta,
                            record.content_mask,
                        ))
                    })
                };

                if let Some((
                    moved,
                    prepaint_range,
                    accessed_entities,
                    element_count,
                    delta,
                    old_mask,
                )) = replay_check
                {
                    let old_range = prepaint_range.clone();
                    let new_range = window.replay_prepaint_translated(
                        prepaint_range,
                        delta,
                        old_mask,
                        &accessed_entities,
                        cx,
                    );
                    let prepaint_ok = if !window.has_active_element_transform() {
                        window.prepaint_range_translatable_axes(&new_range, content_mask.bounds)
                    } else {
                        (false, false)
                    };
                    let mut cache = self.cache.borrow_mut();
                    // Only a layer that holds a scroll container is replayed and then built in parts.
                    let exact = delta.is_zero() && old_mask == content_mask;
                    let frame = cache.records.get(&self.cache_id).map(|r| r.recorded_frame);
                    let nested = match frame {
                        Some(frame) if exact && self.key.scroll_hash != 0 => cache
                            .follow_prepaint(self.cache_id, frame, &old_range, &new_range, window),
                        _ => Vec::new(),
                    };
                    if let Some(record) = cache.records.get_mut(&self.cache_id) {
                        record.prepaint_range = new_range;
                        record.recorded_frame = window.drawn_frames();
                        record.bounds = bounds;
                        record.raw_origin = raw_origin;
                        record.layout = window.held_layout(layout_id);
                        record.recorded_scroll_offset = self.scroll_offset;
                        record.content_mask = content_mask;
                        record.prepaint_translatable = prepaint_ok;
                        let spacers = u64::from(record.spacers);
                        let counted = &cache.spacers.prepainted;
                        counted.set(counted.get() + spacers);
                    }
                    cache.replayed_subtrees_this_frame =
                        cache.replayed_subtrees_this_frame.saturating_add(1);
                    cache.replayed_elements_this_frame = cache
                        .replayed_elements_this_frame
                        .saturating_add(element_count);
                    crate::perf::add_frame_replayed_stats(1, element_count);
                    let scrolled = fallback
                        .in_viewport
                        .map(|place| (weak_view, fallback.element_id, moved, place));
                    return SubtreePrepaintState::Replayed {
                        delta,
                        old_mask,
                        nested,
                        scrolled,
                    };
                }

                if fallback.in_viewport.is_some() {
                    // It is built outside the scroll container, which will not hear of its place.
                    weak_view
                        .update(cx, |view, _| view.viewport_forget(fallback.element_id))
                        .ok();
                }
                if let Some((_, place)) = held {
                    let built = self.rebuild_held(place, &weak_view, &fallback, window, cx);
                    if let Some(built) = built {
                        return self.prepaint_built(bounds, built, window, cx);
                    }
                }

                let fallback_spec = fallback.clone();
                let view_handle = weak_view.clone();
                let prepaint_start = window.prepaint_checkpoint();
                let (built_opt, mut accessed) = cx.detect_accessed_entities(|cx| {
                    let built = view_handle
                        .update(cx, |view, cx| {
                            view.build_fallback_subtree(&fallback_spec, Some(bounds.size), window, cx)
                        })
                        .ok();
                    built.map(|(mut element, base_style, _blocked, count)| {
                        element.layout_as_root(bounds.size.into(), window, cx);
                        element.prepaint_at(bounds.origin, window, cx);
                        (element, base_style, count)
                    })
                });
                let prepaint_end = window.prepaint_checkpoint();
                accessed.remove(&self.kazumigx_view_id);
                window.mark_faded_view(self.kazumigx_view_id);

                if let Some((element, outer_style, count)) = built_opt {
                    self.cache.borrow_mut().records.insert(
                        self.cache_id,
                        SubtreeRecord {
                            key: self.key,
                            recorded_frame: window.drawn_frames(),
                            painted_frame: None,
                            bounds,
                            raw_origin,
                            raw_device_size,
                            layout: window.held_layout(layout_id),
                            layout_place: window.layout_place(),
                            parent_style: self.parent_style.clone(),
                            recorded_scroll_offset: self.scroll_offset,
                            content_mask,
                            text_style,
                            rem_size,
                            scale_bits,
                            opacity: window.element_opacity(),
                            outer_style,
                            accessed_entities: accessed,
                            prepaint_range: prepaint_start..prepaint_end,
                            paint_range: PaintIndex::default()..PaintIndex::default(),
                            bounds_log_range: 0..0,
                            text_paint_range: (
                                TextPaintCheckpoint::default(),
                                TextPaintCheckpoint::default(),
                            ),
                        element_count: count,
                        replayable: false,
                        settled: false,
                        spacers: false,
                        prepaint_translatable: (false, false),
                        translatable_x: false,
                        translatable_y: false,
                    },
                );
                SubtreePrepaintState::Painted(element)
                } else {
                    SubtreePrepaintState::Painted(kgx::Empty.into_any_element())
                }
            }
        }
    }

    fn paint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        cx: &mut App,
    ) {
        let opacity = window.element_opacity();
        let current_mask = window.content_mask();
        match prepaint {
            SubtreePrepaintState::Painted(element) => {
                let paint_start = window.paint_checkpoint();
                let bounds_start = bounds_log_len(window);
                let text_start = text_paint_checkpoint(window);
                element.paint(window, cx);
                self.cache.borrow_mut().finish_recorded_paint(
                    self.cache_id,
                    paint_start..window.paint_checkpoint(),
                    bounds_start..bounds_log_len(window),
                    (text_start, text_paint_checkpoint(window)),
                    bounds,
                    opacity,
                    current_mask,
                    window,
                );
            }
            SubtreePrepaintState::Replayed {
                delta,
                old_mask,
                nested,
                scrolled,
            } => {
                let (delta, old_mask) = (*delta, *old_mask);
                if let Some((view, id, moved, place)) = scrolled {
                    view.update(cx, |view, _| view.viewport_replayed(*id, *moved, *place))
                        .ok();
                }
                let ranges = self.cache.borrow().records.get(&self.cache_id).map(|r| {
                    (
                        r.paint_range.clone(),
                        r.bounds_log_range.clone(),
                        r.text_paint_range,
                        r.opacity,
                    )
                });
                if let Some((paint_r, bounds_r, (t_start, t_end), prev_op)) = ranges {
                    let (dx, dy) = (f32::from(delta.x), f32::from(delta.y));
                    let old = (paint_r.clone(), bounds_r.clone(), (t_start, t_end));
                    let new_paint = window.replay_paint_translated(paint_r, delta, old_mask);
                    let new_bounds =
                        replay_bounds_range_translated(window, bounds_r, f64::from(dx), f64::from(dy));
                    let new_text = replay_text_paint_range_translated(window, &t_start, &t_end, dx, dy);
                    let faded = (prev_op - opacity).abs() > 1e-5;
                    if faded {
                        window.mark_faded_view(self.kazumigx_view_id);
                    }
                    let moved = !delta.is_zero() || old_mask != current_mask;
                    if !faded && !nested.is_empty() {
                        let copy = PaintCopy {
                            paint: (old.0, new_paint.clone()),
                            bounds: (old.1, new_bounds.clone()),
                            text: (old.2, new_text),
                        };
                        self.cache.borrow_mut().follow_paint(nested, &copy, window);
                    }
                    self.cache.borrow_mut().finish_replayed_paint(
                        self.cache_id,
                        new_paint,
                        new_bounds,
                        new_text,
                        bounds,
                        moved,
                        faded,
                        current_mask,
                        window,
                    );
                }
            }
        }
    }
}
