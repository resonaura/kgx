// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::{Bounds, LayerEffect, Point, ScaledPixels, Scene, point};

/// Where what is drawn in a layer lies in one of the targets below it. A layer with a transform is
/// drawn as if it had none, so a backdrop read inside it has to be looked up through this.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LayerView {
    /// The row-major 2x2 matrix that takes a point of the layer to the target.
    pub matrix: [[f32; 2]; 2],
    /// What is added after the matrix, in scaled pixels.
    pub offset: Point<ScaledPixels>,
}

impl LayerView {
    /// The view of a layer that lies where it is drawn.
    pub const IDENTITY: Self = Self {
        matrix: [[1., 0.], [0., 1.]],
        offset: Point {
            x: ScaledPixels(0.),
            y: ScaledPixels(0.),
        },
    };

    /// Whether every point lies where it is drawn.
    pub fn is_identity(&self) -> bool {
        *self == Self::IDENTITY
    }

    /// Takes a point of the layer to the target.
    pub fn apply(&self, p: Point<ScaledPixels>) -> Point<ScaledPixels> {
        let [[a, b], [c, d]] = self.matrix;
        point(
            ScaledPixels(a * p.x.0 + b * p.y.0 + self.offset.x.0),
            ScaledPixels(c * p.x.0 + d * p.y.0 + self.offset.y.0),
        )
    }

    /// The box around `bounds` in the target.
    pub fn apply_bounds(&self, bounds: Bounds<ScaledPixels>) -> Bounds<ScaledPixels> {
        let corners = [
            bounds.origin,
            bounds.top_right(),
            bounds.bottom_left(),
            bounds.bottom_right(),
        ]
        .map(|corner| self.apply(corner));
        let low = corners.iter().fold(corners[0], |low, p| {
            point(low.x.min(p.x), low.y.min(p.y))
        });
        let high = corners.iter().fold(corners[0], |high, p| {
            point(high.x.max(p.x), high.y.max(p.y))
        });
        Bounds::from_corners(low, high)
    }

    /// The way back from the target to the layer; nothing when the layer has no area there.
    pub fn inverse(&self) -> Option<Self> {
        let [[a, b], [c, d]] = self.matrix;
        let det = a * d - b * c;
        if det.abs() < 1e-6 || !det.is_finite() {
            return None;
        }
        let matrix = [[d / det, -b / det], [-c / det, a / det]];
        let unmoved = Self {
            matrix,
            offset: Self::IDENTITY.offset,
        };
        let back = unmoved.apply(self.offset);
        Some(Self {
            matrix,
            offset: point(ScaledPixels(-back.x.0), ScaledPixels(-back.y.0)),
        })
    }

    /// This view with one more layer around it.
    fn within(self, layer: &LayerEffect) -> Self {
        if !layer.filter.transforms() {
            return self;
        }
        let outer = layer.filter.forward_matrix();
        let [[a, b], [c, d]] = self.matrix;
        Self {
            matrix: [
                [
                    outer[0][0] * a + outer[0][1] * c,
                    outer[0][0] * b + outer[0][1] * d,
                ],
                [
                    outer[1][0] * a + outer[1][1] * c,
                    outer[1][0] * b + outer[1][1] * d,
                ],
            ],
            offset: layer
                .filter
                .transform_point(layer.transform_origin, self.offset),
        }
    }
}

impl Scene {
    /// How the innermost of the `open` layers sees each target below it: the frame first, then the
    /// target of every open layer, of which the last is its own.
    pub fn layer_views(&self, open: &[usize]) -> Vec<LayerView> {
        let mut views = vec![LayerView::IDENTITY];
        for layer in open.iter().rev().filter_map(|index| self.effects.get(*index)) {
            let inner = views[views.len() - 1];
            views.push(inner.within(layer));
        }
        views.reverse();
        views
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Filter, size};

    fn at(x: f32, y: f32) -> Point<ScaledPixels> {
        point(ScaledPixels(x), ScaledPixels(y))
    }

    fn scene_with(filters: &[Filter]) -> Scene {
        let bounds = Bounds::new(at(0., 0.), size(ScaledPixels(100.), ScaledPixels(100.)));
        let mut scene = Scene::default();
        for filter in filters {
            scene.push_filter(bounds, bounds, at(50., 50.), bounds, *filter);
        }
        scene
    }

    #[test]
    fn a_view_goes_through_every_layer_around_it() {
        let outer = Filter {
            translate: at(10., 0.),
            ..Default::default()
        };
        let inner = Filter {
            scale_x: 0.5,
            scale_y: 0.5,
            ..Default::default()
        };
        let scene = scene_with(&[outer, inner]);
        let views = scene.layer_views(&[0, 1]);

        assert_eq!(views.len(), 3);
        assert_eq!(views[0].apply(at(0., 0.)), at(35., 25.));
        assert_eq!(views[1].apply(at(0., 0.)), at(25., 25.));
        assert!(views[2].is_identity());

        let back = views[0].inverse().expect("the layer has an area");
        assert_eq!(back.apply(at(35., 25.)), at(0., 0.));
        assert_eq!(
            views[0].apply_bounds(Bounds::from_corners(at(0., 0.), at(100., 100.))),
            Bounds::from_corners(at(35., 25.), at(85., 75.))
        );
    }

    #[test]
    fn a_layer_without_an_area_has_no_way_back() {
        let flat = Filter {
            scale_x: 0.,
            ..Default::default()
        };
        assert!(scene_with(&[flat]).layer_views(&[0])[0].inverse().is_none());
    }
}
