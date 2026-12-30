// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Projects a unified desktop [`Scene`] into an individual output's physical viewport.
//!
//! When a multi-monitor session builds one scene at `scene_scale` covering the bounding box of all
//! displays, each DRM output renders its own logical region at its own native physical resolution
//! and scale factor. For an output at `(0, 0)` whose scale equals `scene_scale`, callers can pass
//! the original scene directly without invoking projection.

use super::{
    Backdrop, LayerEffect, MonochromeSprite, PaintSurface, Path, PolychromeSprite, Quad, Scene,
    ShaderQuad, Shadow, SubpixelSprite, TransformationMatrix, Underline,
};
use crate::{Bounds, ContentMask, Corners, Edges, Point, ScaledPixels, Size, point, size};

impl Scene {
    /// Returns a scene projected into an output whose top-left corner in `self`'s scaled pixel
    /// space is `origin`, scaling coordinates by `ratio` (`output_scale / scene_scale`), and
    /// clipping content masks to `0..target_size`.
    pub fn project_viewport(
        &self,
        origin: Point<ScaledPixels>,
        ratio: f32,
        target_size: Size<ScaledPixels>,
    ) -> Scene {
        let clip = Bounds::new(Point::default(), target_size);
        let map_pt = |p: Point<ScaledPixels>| -> Point<ScaledPixels> {
            point(
                ScaledPixels((p.x.0 - origin.x.0) * ratio),
                ScaledPixels((p.y.0 - origin.y.0) * ratio),
            )
        };
        let map_bounds = |b: Bounds<ScaledPixels>| -> Bounds<ScaledPixels> {
            Bounds::new(
                map_pt(b.origin),
                size(
                    ScaledPixels(b.size.width.0 * ratio),
                    ScaledPixels(b.size.height.0 * ratio),
                ),
            )
        };
        let map_mask = |m: ContentMask<ScaledPixels>| -> ContentMask<ScaledPixels> {
            ContentMask {
                bounds: map_bounds(m.bounds).intersect(&clip),
            }
        };
        let map_corners = |c: Corners<ScaledPixels>| -> Corners<ScaledPixels> {
            c.map(|v| ScaledPixels(v.0 * ratio))
        };
        let map_edges = |e: Edges<ScaledPixels>| -> Edges<ScaledPixels> {
            Edges {
                top: ScaledPixels(e.top.0 * ratio),
                right: ScaledPixels(e.right.0 * ratio),
                bottom: ScaledPixels(e.bottom.0 * ratio),
                left: ScaledPixels(e.left.0 * ratio),
            }
        };
        let map_matrix = |mut m: TransformationMatrix| -> TransformationMatrix {
            if m == TransformationMatrix::unit() {
                return m;
            }
            // In original coordinates: p_dst = R * p_src + t.
            // With p' = (p - o) * s  =>  p = p' / s + o:
            // p'_dst = (R * (p'_src / s + o) + t - o) * s
            //        = R * p'_src + s * ((R - I) * o + t).
            let ox = origin.x.0;
            let oy = origin.y.0;
            let r = m.rotation_scale;
            let tx = (r[0][0] - 1.0) * ox + r[0][1] * oy + m.translation[0];
            let ty = r[1][0] * ox + (r[1][1] - 1.0) * oy + m.translation[1];
            m.translation = [tx * ratio, ty * ratio];
            m
        };

        let mut projected = Scene::default();
        projected.paint_operations = self.paint_operations.clone();

        projected.effects = self
            .effects
            .iter()
            .map(|e| {
                let mut filter = e.filter;
                filter.blur *= ratio;
                filter.fade_top *= ratio;
                filter.fade_bottom *= ratio;
                filter.fade_left *= ratio;
                filter.fade_right *= ratio;
                filter.translate = point(
                    ScaledPixels(filter.translate.x.0 * ratio),
                    ScaledPixels(filter.translate.y.0 * ratio),
                );
                filter.clip_radii = map_corners(filter.clip_radii);
                LayerEffect {
                    start: e.start,
                    end: e.end,
                    source_bounds: map_bounds(e.source_bounds),
                    clip_bounds: map_bounds(e.clip_bounds),
                    transform_origin: map_pt(e.transform_origin),
                    destination_bounds: map_bounds(e.destination_bounds),
                    content_mask: map_bounds(e.content_mask).intersect(&clip),
                    filter,
                    parent: e.parent,
                }
            })
            .collect();

        projected.shadows = self
            .shadows
            .iter()
            .filter_map(|s| {
                let bounds = map_bounds(s.bounds);
                let content_mask = map_mask(s.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(Shadow {
                    blur_radius: ScaledPixels(s.blur_radius.0 * ratio),
                    bounds,
                    corner_radii: map_corners(s.corner_radii),
                    content_mask,
                    element_bounds: map_bounds(s.element_bounds),
                    element_corner_radii: map_corners(s.element_corner_radii),
                    ..*s
                })
            })
            .collect();

        projected.backdrops = self
            .backdrops
            .iter()
            .filter_map(|b| {
                let bounds = map_bounds(b.bounds);
                let content_mask = map_mask(b.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(Backdrop {
                    blur: b.blur * ratio,
                    bounds,
                    content_mask,
                    corner_radii: map_corners(b.corner_radii),
                    ..*b
                })
            })
            .collect();

        projected.quads = self
            .quads
            .iter()
            .filter_map(|q| {
                let bounds = map_bounds(q.bounds);
                let content_mask = map_mask(q.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(Quad {
                    bounds,
                    content_mask,
                    corner_radii: map_corners(q.corner_radii),
                    border_widths: map_edges(q.border_widths),
                    ..*q
                })
            })
            .collect();

        projected.shaders = self
            .shaders
            .iter()
            .filter_map(|sh| {
                let bounds = map_bounds(sh.bounds);
                let content_mask = map_mask(sh.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(ShaderQuad {
                    bounds,
                    content_mask,
                    corner_radii: map_corners(sh.corner_radii),
                    scale_factor: sh.scale_factor * ratio,
                    backdrop_blur_radius: sh.backdrop_blur_radius * ratio,
                    ..*sh
                })
            })
            .collect();

        projected.paths = self
            .paths
            .iter()
            .filter_map(|p| {
                let bounds = map_bounds(p.bounds);
                let content_mask = map_mask(p.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                let mut cloned: Path<ScaledPixels> = p.clone();
                cloned.bounds = bounds;
                cloned.content_mask = content_mask;
                cloned.start = map_pt(p.start);
                cloned.current = map_pt(p.current);
                for v in &mut cloned.vertices {
                    v.xy_position = map_pt(v.xy_position);
                    v.content_mask = map_mask(v.content_mask);
                }
                Some(cloned)
            })
            .collect();

        projected.underlines = self
            .underlines
            .iter()
            .filter_map(|u| {
                let bounds = map_bounds(u.bounds);
                let content_mask = map_mask(u.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(Underline {
                    bounds,
                    content_mask,
                    thickness: ScaledPixels(u.thickness.0 * ratio),
                    ..*u
                })
            })
            .collect();

        projected.monochrome_sprites = self
            .monochrome_sprites
            .iter()
            .filter_map(|sp| {
                let bounds = map_bounds(sp.bounds);
                let content_mask = map_mask(sp.content_mask);
                if sp.transformation == TransformationMatrix::unit()
                    && bounds.intersect(&content_mask.bounds).is_empty()
                {
                    return None;
                }
                Some(MonochromeSprite {
                    bounds,
                    content_mask,
                    transformation: map_matrix(sp.transformation),
                    ..*sp
                })
            })
            .collect();

        projected.subpixel_sprites = self
            .subpixel_sprites
            .iter()
            .filter_map(|sp| {
                let bounds = map_bounds(sp.bounds);
                let content_mask = map_mask(sp.content_mask);
                if sp.transformation == TransformationMatrix::unit()
                    && bounds.intersect(&content_mask.bounds).is_empty()
                {
                    return None;
                }
                Some(SubpixelSprite {
                    bounds,
                    content_mask,
                    transformation: map_matrix(sp.transformation),
                    ..*sp
                })
            })
            .collect();

        projected.polychrome_sprites = self
            .polychrome_sprites
            .iter()
            .filter_map(|sp| {
                let bounds = map_bounds(sp.bounds);
                let content_mask = map_mask(sp.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                Some(PolychromeSprite {
                    bounds,
                    content_mask,
                    corner_radii: map_corners(sp.corner_radii),
                    ..*sp
                })
            })
            .collect();

        projected.surfaces = self
            .surfaces
            .iter()
            .filter_map(|surface| {
                let bounds = map_bounds(surface.bounds);
                let content_mask = map_mask(surface.content_mask);
                if bounds.intersect(&content_mask.bounds).is_empty() {
                    return None;
                }
                let mut cloned: PaintSurface = surface.clone();
                cloned.bounds = bounds;
                cloned.content_mask = content_mask;
                #[cfg(any(target_os = "linux", target_os = "freebsd"))]
                {
                    cloned.corner_bounds = map_bounds(surface.corner_bounds);
                    cloned.corner_radii = map_corners(surface.corner_radii);
                }
                Some(cloned)
            })
            .collect();

        projected.finish();
        projected
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f32, y: f32, w: f32, h: f32) -> Bounds<ScaledPixels> {
        Bounds::new(
            point(ScaledPixels(x), ScaledPixels(y)),
            size(ScaledPixels(w), ScaledPixels(h)),
        )
    }

    #[test]
    fn projects_secondary_output_at_different_scale_and_culls_offscreen() {
        let mut scene = Scene::default();
        let desktop = rect(0., 0., 6400., 2160.);
        // Quad on primary 2x monitor (0..2560).
        scene.insert_primitive(Quad {
            bounds: rect(100., 100., 200., 100.),
            content_mask: ContentMask { bounds: desktop },
            background: crate::red().into(),
            ..Default::default()
        });
        // Quad on secondary 1x monitor placed at logical x=1280 (scaled x=2560 at scene_scale=2.0).
        scene.insert_primitive(Quad {
            bounds: rect(2560. + 40., 200., 400., 200.),
            content_mask: ContentMask { bounds: desktop },
            background: crate::blue().into(),
            corner_radii: Corners::all(ScaledPixels(16.)),
            ..Default::default()
        });
        scene.finish();

        // Project secondary 1920x1080 @ 1.0x output from a 2.0x unified scene.
        let projected = scene.project_viewport(
            point(ScaledPixels(2560.), ScaledPixels(0.)),
            0.5,
            size(ScaledPixels(1920.), ScaledPixels(1080.)),
        );

        assert_eq!(projected.quads.len(), 1);
        assert_eq!(projected.quads[0].bounds, rect(20., 100., 200., 100.));
        assert_eq!(
            projected.quads[0].corner_radii,
            Corners::all(ScaledPixels(8.))
        );
        assert_eq!(
            projected.quads[0].content_mask.bounds,
            rect(0., 0., 1920., 1080.)
        );
    }
}
