// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Root-level occluded batch drawing for `PolychromeSprites`, `Quads`, and `Shadows`.

use super::occlusion::{OcclusionMap, Visibility};
use super::{InstanceBindings, WgpuRenderer, instance_range};
use kgx::{PrimitiveBatch, Scene};
use std::ops::Range;

impl WgpuRenderer {
    /// Draws a root-level simple primitive batch with opaque occlusion culling and scissor-splitting.
    pub(super) fn draw_simple_occluded(
        &self,
        scene: &Scene,
        batch: &PrimitiveBatch,
        instance_bindings: &mut InstanceBindings,
        occlusion: &OcclusionMap,
        pass: &mut wgpu::RenderPass<'_>,
    ) {
        if !occlusion.has_occluders() {
            self.draw_simple(batch, instance_bindings, false, pass);
            return;
        }
        let part = occlusion.drawn_part();
        match batch {
            PrimitiveBatch::PolychromeSprites { texture_id, range } => {
                let pipeline = &self.resources().pipelines.poly_sprites;
                draw_occluded_range(
                    range.clone(),
                    part,
                    pass,
                    |idx| {
                        let sp = &scene.polychrome_sprites[idx];
                        let clipped = sp.bounds.intersect(&sp.content_mask.bounds);
                        if occlusion.should_split(clipped) {
                            occlusion.visibility(sp.order, clipped)
                        } else {
                            Visibility::Full
                        }
                    },
                    |sub, pass| {
                        self.draw_sprites(
                            &mut instance_bindings.atlas,
                            &instance_bindings.polychrome_sprites,
                            *texture_id,
                            pipeline,
                            instance_range(sub),
                            pass,
                        );
                    },
                );
            }
            PrimitiveBatch::Quads(range) => {
                let pipeline = &self.resources().pipelines.quads;
                draw_occluded_range(
                    range.clone(),
                    part,
                    pass,
                    |idx| {
                        let q = &scene.quads[idx];
                        let clipped = q.bounds.intersect(&q.content_mask.bounds);
                        if occlusion.should_split(clipped) {
                            occlusion.visibility(q.order, clipped)
                        } else {
                            Visibility::Full
                        }
                    },
                    |sub, pass| {
                        self.draw_instances(
                            &instance_bindings.quads,
                            pipeline,
                            4,
                            instance_range(sub),
                            pass,
                        );
                    },
                );
            }
            PrimitiveBatch::Shadows(range) => {
                let pipeline = &self.resources().pipelines.shadows;
                draw_occluded_range(
                    range.clone(),
                    part,
                    pass,
                    |idx| {
                        let sh = &scene.shadows[idx];
                        let expanded = sh
                            .bounds
                            .dilate(sh.blur_radius * 3.0)
                            .intersect(&sh.content_mask.bounds);
                        if occlusion.is_culled(sh.order, expanded) {
                            Visibility::Culled
                        } else {
                            Visibility::Full
                        }
                    },
                    |sub, pass| {
                        self.draw_instances(
                            &instance_bindings.shadows,
                            pipeline,
                            10,
                            instance_range(sub),
                            pass,
                        );
                    },
                );
            }
            other => self.draw_simple(other, instance_bindings, false, pass),
        }
    }

    /// Draws a root-level non-backdrop custom shader batch with opaque occlusion culling and
    /// scissor-splitting (e.g. skipping hidden procedural wallpaper or background shaders).
    pub(super) fn draw_shaders_occluded(
        &self,
        scene: &Scene,
        range: Range<usize>,
        pipeline: &wgpu::RenderPipeline,
        instance_bindings: &InstanceBindings,
        occlusion: &OcclusionMap,
        pass: &mut wgpu::RenderPass<'_>,
    ) {
        if !occlusion.has_occluders() {
            self.draw_instances(
                &instance_bindings.shaders,
                pipeline,
                4,
                instance_range(range),
                pass,
            );
            return;
        }
        draw_occluded_range(
            range,
            occlusion.drawn_part(),
            pass,
            |idx| {
                let sh = &scene.shaders[idx];
                let clipped = sh.bounds.intersect(&sh.content_mask.bounds);
                if occlusion.should_split(clipped) {
                    occlusion.visibility(sh.order, clipped)
                } else {
                    Visibility::Full
                }
            },
            |sub, pass| {
                self.draw_instances(
                    &instance_bindings.shaders,
                    pipeline,
                    4,
                    instance_range(sub),
                    pass,
                );
            },
        );
    }

    pub(super) fn draw_simple(
        &self,
        batch: &PrimitiveBatch,
        instance_bindings: &mut InstanceBindings,
        layered: bool,
        pass: &mut wgpu::RenderPass<'_>,
    ) {
        match batch {
            PrimitiveBatch::Quads(range) => self.draw_instances(
                &instance_bindings.quads,
                &self.resources().pipelines.quads,
                4,
                instance_range(range.clone()),
                pass,
            ),
            PrimitiveBatch::Shadows(range) => self.draw_instances(
                &instance_bindings.shadows,
                &self.resources().pipelines.shadows,
                10,
                instance_range(range.clone()),
                pass,
            ),
            PrimitiveBatch::Underlines(range) => self.draw_instances(
                &instance_bindings.underlines,
                &self.resources().pipelines.underlines,
                4,
                instance_range(range.clone()),
                pass,
            ),
            PrimitiveBatch::MonochromeSprites { texture_id, range } => self.draw_sprites(
                &mut instance_bindings.atlas,
                &instance_bindings.monochrome_sprites,
                *texture_id,
                &self.resources().pipelines.mono_sprites,
                instance_range(range.clone()),
                pass,
            ),
            PrimitiveBatch::SubpixelSprites { texture_id, range } => {
                let resources = self.resources();
                let pipeline = match layered {
                    false => resources.pipelines.subpixel_sprites.as_ref(),
                    true => resources.pipelines.subpixel_sprites_layered.as_ref(),
                };
                self.draw_sprites(
                    &mut instance_bindings.atlas,
                    &instance_bindings.subpixel_sprites,
                    *texture_id,
                    pipeline.unwrap_or(&resources.pipelines.mono_sprites),
                    instance_range(range.clone()),
                    pass,
                );
            }
            PrimitiveBatch::PolychromeSprites { texture_id, range } => self.draw_sprites(
                &mut instance_bindings.atlas,
                &instance_bindings.polychrome_sprites,
                *texture_id,
                &self.resources().pipelines.poly_sprites,
                instance_range(range.clone()),
                pass,
            ),
            _ => unreachable!("special primitives require their own render path"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::occlusion::{OcclusionMap, Visibility};
    use super::super::{BackdropBlurCache, layers};
    use kgx::{
        Backdrop, BorderStyle, Bounds, ContentMask, Corners, Edges, Filter, Quad, ScaledPixels,
        Scene, point, red, size, transparent_black,
    };

    fn bounds(x: f32, y: f32, w: f32, h: f32) -> Bounds<ScaledPixels> {
        Bounds::new(
            point(ScaledPixels(x), ScaledPixels(y)),
            size(ScaledPixels(w), ScaledPixels(h)),
        )
    }

    fn opaque_quad(b: Bounds<ScaledPixels>, radius: f32) -> Quad {
        Quad {
            order: 0,
            border_style: BorderStyle::Solid,
            bounds: b,
            content_mask: ContentMask { bounds: b },
            background: red().into(),
            border_color: transparent_black(),
            corner_radii: Corners::all(ScaledPixels(radius)),
            border_widths: Edges::default(),
            corner_smoothing: 0.0,
            pad: 0,
        }
    }

    #[test]
    fn higher_opaque_quad_culls_lower_and_splits_wallpaper() {
        let mut scene = Scene::default();
        scene.insert_primitive(opaque_quad(bounds(0., 0., 1000., 800.), 0.));
        scene.insert_primitive(opaque_quad(bounds(200., 100., 400., 400.), 0.));
        scene.insert_primitive(opaque_quad(bounds(150., 50., 500., 500.), 0.));
        scene.finish();
        let batches = layers::batches(&scene, false);
        let mut cache = BackdropBlurCache::default();
        let map = OcclusionMap::build(&scene, &batches, &[], &mut cache, (1000, 800), false, None);
        assert_eq!(map.visibility(scene.quads[1].order, scene.quads[1].bounds), Visibility::Culled);
        match map.visibility(scene.quads[0].order, scene.quads[0].bounds) {
            Visibility::Strips(strips) => assert_eq!(strips.len(), 4),
            other => panic!("expected 4 exposed wallpaper strips, got {other:?}"),
        }
    }

    #[test]
    fn live_uncached_backdrop_preserves_underlying_pixels_even_under_higher_opaque_window() {
        let mut scene = Scene::default();
        scene.insert_primitive(opaque_quad(bounds(0., 0., 1000., 800.), 0.));
        scene.insert_primitive(Backdrop {
            order: 0,
            bounds: bounds(100., 100., 200., 200.),
            content_mask: ContentMask { bounds: bounds(0., 0., 1000., 800.) },
            corner_radii: Corners::default(),
            corner_smoothing: 0.0,
            blur: 0.0,
            tone: Default::default(),
            opacity: 1.0,
        });
        scene.insert_primitive(opaque_quad(bounds(50., 50., 600., 600.), 0.));
        scene.finish();
        let batches = layers::batches(&scene, true);
        let mut cache = BackdropBlurCache::default();
        let map = OcclusionMap::build(&scene, &batches, &[None], &mut cache, (1000, 800), true, None);
        assert_eq!(
            map.visibility(scene.quads[0].order, bounds(120., 120., 160., 160.)),
            Visibility::Full
        );
        assert_eq!(
            map.visibility(scene.quads[0].order, bounds(400., 400., 150., 150.)),
            Visibility::Culled
        );
    }

    #[test]
    fn transformed_layer_live_backdrop_only_protects_its_projected_region_and_buried_layer_culls() {
        let mut scene = Scene::default();
        let full = bounds(0., 0., 1000., 800.);
        // Bottom background quad
        scene.insert_primitive(opaque_quad(full, 0.));
        // Buried transformed layer at (300, 200, 200, 200) -> covered by top window!
        let buried = bounds(300., 200., 200., 200.);
        scene.push_filter(
            buried,
            buried,
            buried.center(),
            full,
            Filter { translate: point(ScaledPixels(10.), ScaledPixels(0.)), ..Default::default() },
        );
        scene.insert_primitive(opaque_quad(buried, 0.));
        scene.pop_filter();
        // Top opaque window covering (100..900, 50..650)
        scene.insert_primitive(opaque_quad(bounds(100., 50., 800., 600.), 0.));
        // Dock-like translated layer at bottom (y=700..780) containing an uncached backdrop
        let dock = bounds(200., 700., 600., 80.);
        scene.push_filter(
            dock,
            dock,
            dock.center(),
            full,
            Filter { translate: point(ScaledPixels(20.), ScaledPixels(0.)), ..Default::default() },
        );
        scene.insert_primitive(Backdrop {
            order: 0,
            bounds: dock,
            content_mask: ContentMask { bounds: full },
            corner_radii: Corners::default(),
            corner_smoothing: 0.0,
            blur: 0.0,
            tone: Default::default(),
            opacity: 1.0,
        });
        scene.pop_filter();
        scene.finish();
        let batches = layers::batches(&scene, true);
        let mut cache = BackdropBlurCache::default();
        let map = OcclusionMap::build(&scene, &batches, &[None], &mut cache, (1000, 800), true, None);
        // Buried layer 0 is strictly inside top opaque window (100..900, 50..650) and above-only dock.
        assert!(map.is_root_layer_culled(0), "buried root layer must be culled");
        assert!(!map.is_root_layer_culled(1), "visible dock layer must remain active");
        // Bottom quad region inside top window (200..800, 100..500) is culled despite dock backdrop!
        assert_eq!(
            map.visibility(scene.quads[0].order, bounds(200., 100., 600., 400.)),
            Visibility::Culled
        );
    }
}

fn draw_occluded_range(
    range: Range<usize>,
    [x, y, width, height]: [u32; 4],
    pass: &mut wgpu::RenderPass<'_>,
    mut classify: impl FnMut(usize) -> Visibility,
    mut draw: impl FnMut(Range<usize>, &mut wgpu::RenderPass<'_>),
) {
    let mut run_start = range.start;
    for idx in range.clone() {
        match classify(idx) {
            Visibility::Full => {}
            Visibility::Culled => {
                if run_start < idx {
                    draw(run_start..idx, pass);
                }
                run_start = idx + 1;
            }
            Visibility::Strips(strips) => {
                if run_start < idx {
                    draw(run_start..idx, pass);
                }
                for [left, top, w, h] in strips {
                    pass.set_scissor_rect(left, top, w, h);
                    draw(idx..idx + 1, pass);
                }
                pass.set_scissor_rect(x, y, width, height);
                run_start = idx + 1;
            }
        }
    }
    if run_start < range.end {
        draw(run_start..range.end, pass);
    }
}
