// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use super::{PaintOperation, Primitive, Scene, bounds_hits_corner_zones};
use crate::{Bounds, ScaledPixels, window::BLUR_REACH};

impl Scene {
    /// Makes room for a primitive in every layer it lies in. A layer opens with the box of its
    /// element, and what the element lets stick out of that box is drawn as well. A layer that
    /// fades or clips its corners ends where its box does.
    pub(super) fn grow_effects(&mut self, primitive: &Primitive) {
        let Some(&innermost) = self.effect_stack.last() else {
            return;
        };
        let drawn = match primitive {
            Primitive::Shadow(shadow) if shadow.inset != 0 => shadow.element_bounds,
            Primitive::Shadow(shadow) => {
                let reach = ScaledPixels(shadow.blur_radius.0 * BLUR_REACH);
                shadow.bounds.dilate(reach)
            }
            _ => *primitive.bounds(),
        };
        let mut painted = drawn.intersect(&primitive.content_mask().bounds);
        let mut next = Some(innermost);
        while let Some(index) = next {
            if painted.is_empty() {
                return;
            }
            let effect = self.effects[index];
            let filter = effect.filter;
            next = effect.parent;
            if filter.fades() || filter.clips_corners() {
                painted = painted.intersect(&effect.source_bounds);
            } else {
                painted = painted.dilate(ScaledPixels(filter.blur * BLUR_REACH));
                self.make_room(index, painted);
            }
            painted = filter
                .transform_bounds(painted, effect.transform_origin)
                .intersect(&effect.content_mask);
        }
    }

    fn make_room(&mut self, index: usize, painted: Bounds<ScaledPixels>) {
        let effect = self.effects[index];
        let source = match effect.source_bounds.is_empty() {
            true => painted,
            false => effect.source_bounds.union(&painted),
        };
        if source == effect.source_bounds {
            return;
        }
        let destination = effect
            .filter
            .transform_bounds(source, effect.transform_origin);
        self.effects[index].source_bounds = source;
        self.effects[index].destination_bounds = destination;
        // A replay that moves the layer leaves it out by the room it is recorded with.
        let operation = self.effect_operations[index];
        if let Some(PaintOperation::StartFilter(bounds, ..)) =
            self.paint_operations.get_mut(operation)
        {
            *bounds = source;
        }
        // The layers around were asked about their corners when this one was smaller.
        let seen = destination.intersect(&effect.content_mask);
        let mut around = effect.parent;
        while let Some(index) = around {
            let layer = self.effects[index];
            if !self.effect_corner_hits[index]
                && bounds_hits_corner_zones(seen, layer.clip_bounds, layer.filter.clip_radii)
            {
                self.activate_corner_effect(index);
            }
            around = layer.parent;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{ContentMask, Corners, Filter, Quad, ScaledPixels, point, size};

    fn area(x: f32, y: f32, width: f32, height: f32) -> Bounds<ScaledPixels> {
        Bounds::new(
            point(ScaledPixels(x), ScaledPixels(y)),
            size(ScaledPixels(width), ScaledPixels(height)),
        )
    }

    fn halved() -> Filter {
        Filter {
            scale_x: 0.5,
            scale_y: 0.5,
            ..Default::default()
        }
    }

    fn open(scene: &mut Scene, bounds: Bounds<ScaledPixels>, filter: Filter) {
        let frame = area(0., 0., 400., 400.);
        scene.push_filter(bounds, bounds, bounds.origin, frame, filter);
    }

    fn paint(scene: &mut Scene, bounds: Bounds<ScaledPixels>) {
        scene.insert_primitive(Quad {
            bounds,
            content_mask: ContentMask {
                bounds: area(0., 0., 400., 400.),
            },
            background: crate::red().into(),
            ..Default::default()
        });
    }

    #[test]
    fn a_layer_without_a_size_shows_what_sticks_out_of_it() {
        let mut scene = Scene::default();
        open(&mut scene, area(0., 0., 0., 0.), halved());
        paint(&mut scene, area(100., 40., 200., 100.));
        scene.pop_filter();

        assert_eq!(scene.effects[0].source_bounds, area(100., 40., 200., 100.));
        assert_eq!(
            scene.effects[0].destination_clip(),
            area(50., 20., 100., 50.)
        );
    }

    #[test]
    fn the_layers_around_make_room_as_well() {
        let mut scene = Scene::default();
        open(&mut scene, area(0., 0., 10., 10.), halved());
        open(&mut scene, area(0., 0., 10., 10.), halved());
        paint(&mut scene, area(0., 0., 200., 200.));
        scene.pop_filter();
        scene.pop_filter();

        assert_eq!(scene.effects[1].source_bounds, area(0., 0., 200., 200.));
        assert_eq!(scene.effects[0].source_bounds, area(0., 0., 100., 100.));
        assert_eq!(scene.effects[0].destination_bounds, area(0., 0., 50., 50.));
    }

    #[test]
    fn a_layer_with_clipped_corners_keeps_its_box() {
        let mut scene = Scene::default();
        let filter = Filter {
            clip_radii: Corners::all(ScaledPixels(4.)),
            ..halved()
        };
        open(&mut scene, area(0., 0., 20., 20.), filter);
        paint(&mut scene, area(0., 0., 200., 200.));
        scene.pop_filter();

        assert_eq!(scene.effects[0].source_bounds, area(0., 0., 20., 20.));
    }

    #[test]
    fn a_replay_that_moves_a_layer_knows_its_room() {
        let mut scene = Scene::default();
        open(&mut scene, area(0., 0., 0., 0.), halved());
        paint(&mut scene, area(100., 40., 200., 100.));
        scene.pop_filter();

        let mut moved = Scene::default();
        let frame = area(0., 0., 400., 400.);
        moved.replay_translated(
            0..scene.paint_operations.len(),
            &scene,
            point(crate::px(10.), crate::px(0.)),
            point(ScaledPixels(10.), ScaledPixels(0.)),
            frame,
            frame,
        );
        assert_eq!(moved.effects.len(), 1);
        assert_eq!(moved.effects[0].source_bounds, area(110., 40., 200., 100.));
    }
}
