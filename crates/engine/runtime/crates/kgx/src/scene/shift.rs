// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use super::{DrawOrder, Primitive, Scene};
use crate::{Bounds, Point, ScaledPixels, point, size};

/// Wider than any mask, so that a mask that moves is cut by nothing.
const FAR: f32 = 1e7;

impl Scene {
    /// Moves what a layer draws into its offscreen target, which is as large as the frame. A window
    /// that lies past the edge of a screen is seen whole once a view has made it smaller, and what
    /// lies out of the target would be missing. The way back through the transform is changed by as
    /// much, so that nothing moves on the frame. The recorded operations stay where they are.
    pub(crate) fn bring_into(&mut self, target: Bounds<ScaledPixels>) {
        // A layer comes before those in it, and moves them along.
        for index in 0..self.effects.len() {
            let effect = self.effects[index];
            if !effect.filter.transforms() || effect.end <= effect.start {
                continue;
            }
            let source = effect.source_bounds;
            let delta = point(
                shift(source.left(), source.right(), target.left(), target.right()),
                shift(source.top(), source.bottom(), target.top(), target.bottom()),
            );
            if delta != Point::default() {
                self.shift_layer(index, delta);
            }
        }
    }

    fn shift_layer(&mut self, index: usize, delta: Point<ScaledPixels>) {
        let effect = &mut self.effects[index];
        effect.source_bounds.origin += delta;
        effect.clip_bounds.origin += delta;
        effect.transform_origin += delta;
        effect.filter.translate -= delta;
        let (start, end) = (effect.start, effect.end);

        let mut inside = vec![false; self.effects.len()];
        inside[index] = true;
        for child in index + 1..self.effects.len() {
            let effect = &mut self.effects[child];
            if effect.parent.is_some_and(|parent| inside[parent]) {
                inside[child] = true;
                effect.source_bounds.origin += delta;
                effect.clip_bounds.origin += delta;
                effect.transform_origin += delta;
                effect.destination_bounds.origin += delta;
                effect.content_mask.origin += delta;
            }
        }

        let far = Bounds::new(
            point(ScaledPixels(-FAR), ScaledPixels(-FAR)),
            size(ScaledPixels(2. * FAR), ScaledPixels(2. * FAR)),
        );
        let drawn = |order: DrawOrder| start <= order && order < end;
        macro_rules! shift_all {
            ($($list:ident: $kind:ident),+) => {$(
                for primitive in self.$list.iter_mut().filter(|it| drawn(it.order)) {
                    let moved = Primitive::$kind(primitive.clone()).translated(delta, far, far);
                    if let Primitive::$kind(moved) = moved {
                        *primitive = moved;
                    }
                }
            )+};
        }
        shift_all!(
            shadows: Shadow,
            backdrops: Backdrop,
            quads: Quad,
            shaders: Shader,
            paths: Path,
            underlines: Underline,
            monochrome_sprites: MonochromeSprite,
            subpixel_sprites: SubpixelSprite,
            polychrome_sprites: PolychromeSprite,
            surfaces: Surface
        );
    }
}

/// How far a span goes to lie between two edges, in whole pixels. One that is too long loses as
/// much at both ends, which are shadows first.
fn shift(
    low: ScaledPixels,
    high: ScaledPixels,
    from: ScaledPixels,
    to: ScaledPixels,
) -> ScaledPixels {
    let (before, after) = (from.0 - low.0, high.0 - to.0);
    if before <= 0. && after <= 0. {
        return ScaledPixels(0.);
    }
    ScaledPixels(if before + after > 0. {
        ((before - after) / 2.).round()
    } else if before > 0. {
        before.ceil()
    } else {
        -after.ceil()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{ContentMask, Filter, Quad};

    fn area(x: f32, y: f32, width: f32, height: f32) -> Bounds<ScaledPixels> {
        Bounds::new(
            point(ScaledPixels(x), ScaledPixels(y)),
            size(ScaledPixels(width), ScaledPixels(height)),
        )
    }

    /// A box in two halved layers, one in the other.
    fn drawn(bounds: Bounds<ScaledPixels>) -> Scene {
        let mut scene = Scene::default();
        let frame = area(0., 0., 400., 300.);
        let filter = Filter {
            scale_x: 0.5,
            scale_y: 0.5,
            ..Default::default()
        };
        let nothing = Bounds::default();
        let wide = area(-1000., -1000., 3000., 3000.);
        scene.push_filter(nothing, nothing, frame.origin, frame, filter);
        scene.push_filter(nothing, nothing, frame.origin, wide, filter);
        scene.insert_primitive(Quad {
            bounds,
            content_mask: ContentMask { bounds: wide },
            background: crate::red().into(),
            ..Default::default()
        });
        scene.pop_filter();
        scene.pop_filter();
        scene
    }

    /// Where the box is seen on the frame.
    fn seen(scene: &Scene) -> Bounds<ScaledPixels> {
        scene
            .effects
            .iter()
            .rev()
            .fold(scene.quads[0].bounds, |bounds, effect| {
                effect
                    .filter
                    .transform_bounds(bounds, effect.transform_origin)
            })
    }

    #[test]
    fn a_box_past_each_edge_is_drawn_in_the_target_and_seen_where_it_was() {
        let target = area(0., 0., 400., 300.);
        for at in [
            area(-80.5, 40., 200., 100.),
            area(350.5, 40., 200., 100.),
            area(40., -60., 200., 100.),
            area(40., 280., 200., 100.),
        ] {
            let mut scene = drawn(at);
            let (before, recorded) = (seen(&scene), scene.paint_operations.len());
            scene.bring_into(target);

            let quad = scene.quads[0];
            assert_eq!(quad.bounds.intersect(&target), quad.bounds);
            assert_eq!(
                quad.bounds.intersect(&quad.content_mask.bounds),
                quad.bounds
            );
            assert_eq!(seen(&scene), before);
            for effect in &scene.effects {
                let source = effect.source_bounds;
                assert_eq!(source.intersect(&target), source);
                let destination = effect
                    .filter
                    .transform_bounds(source, effect.transform_origin);
                assert_eq!(destination, effect.destination_bounds);
            }
            assert_eq!(scene.paint_operations.len(), recorded);
        }
    }

    #[test]
    fn a_box_in_the_target_stays_and_one_too_large_is_centred() {
        let target = area(0., 0., 400., 300.);
        let mut scene = drawn(area(40., 40., 200., 100.));
        scene.bring_into(target);
        assert_eq!(scene.quads[0].bounds, area(40., 40., 200., 100.));

        let mut scene = drawn(area(100., 40., 500., 100.));
        scene.bring_into(target);
        assert_eq!(scene.quads[0].bounds, area(-50., 40., 500., 100.));
    }
}
