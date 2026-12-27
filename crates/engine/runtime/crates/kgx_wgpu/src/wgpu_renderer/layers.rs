// SPDX-License-Identifier: Apache-2.0

//! Draw independent leaf layers into disjoint regions of spare scratch targets.
//! The main pass still composites each layer in scene order, including inside other layers.
use super::*;

mod packing;

pub(super) struct Batch {
    pub(super) primitive: PrimitiveBatch,
    pub(super) chain: Vec<usize>,
}

pub(super) fn batches(scene: &Scene, filtered: bool) -> Vec<Batch> {
    scene
        .batches()
        .map(|primitive| {
            let chain = filtered
                .then(|| scene.filtered(scene.batch_order(&primitive)))
                .flatten()
                .map(|index| scene.filter_chain(index))
                .unwrap_or_default();
            Batch { primitive, chain }
        })
        .collect()
}

pub(super) struct Prepared {
    textures: Vec<wgpu::BindGroup>,
    masks: InstanceBinding,
    slots: Vec<Option<Slot>>,
}

struct Slot {
    page: usize,
    first: usize,
    offset: u32,
}

pub(super) struct Packed<'a> {
    pub(super) first: usize,
    index: usize,
    page: usize,
    offset: u32,
    group: &'a Prepared,
}

impl Packed<'_> {
    pub(super) fn composite(
        &self,
        renderer: &WgpuRenderer,
        scene: &Scene,
        pass: &mut wgpu::RenderPass<'_>,
    ) {
        let layer = scene.effects[self.index];
        renderer.composite_bound_layer(
            &self.group.textures[self.page],
            layer.destination_scissor_bounds(layer.destination_clip()),
            Composite::of(layer),
            &self.group.masks,
            self.offset,
            pass,
        );
    }
}

impl Prepared {
    pub(super) fn lookup(&self, chain: &[usize]) -> Option<Packed<'_>> {
        let index = *chain.last()?;
        let slot = self.slots[index].as_ref()?;
        Some(Packed {
            first: slot.first,
            page: slot.page,
            index,
            offset: slot.offset,
            group: self,
        })
    }
}

fn independent(scene: &Scene, batch: &PrimitiveBatch) -> bool {
    match batch {
        PrimitiveBatch::Quads(_)
        | PrimitiveBatch::Shadows(_)
        | PrimitiveBatch::Underlines(_)
        | PrimitiveBatch::MonochromeSprites { .. }
        | PrimitiveBatch::SubpixelSprites { .. }
        | PrimitiveBatch::PolychromeSprites { .. } => true,
        PrimitiveBatch::Shaders { shader, range } => {
            kgx::shader_program(*shader).is_some_and(|program| !program.samples_backdrop)
                && scene.shaders[range.clone()]
                    .iter()
                    .all(|s| s.flags & kgx::SHADER_FLAG_SAMPLES_BACKDROP == 0)
        }
        PrimitiveBatch::Backdrops(_) | PrimitiveBatch::Paths(_) | PrimitiveBatch::Surfaces(_) => {
            false
        }
    }
}

struct Leaf {
    index: usize,
    batches: Range<usize>,
    rect: [u32; 4],
}

fn candidates(
    scene: &Scene,
    batches: &[Batch],
    scissor: impl Fn(Bounds<ScaledPixels>) -> [u32; 4],
) -> Vec<Leaf> {
    // Siblings that can merge must keep the normal stack's span and compositing rules.
    let mut eligible: Vec<_> = scene
        .effects
        .iter()
        .map(|layer| {
            let f = layer.filter;
            !f.blurs() && (f.transforms() || f.fades() || f.clips_corners())
        })
        .collect();
    let mut ranges = vec![0..0; scene.effects.len()];
    for (position, batch) in batches.iter().enumerate() {
        let Some((&index, ancestors)) = batch.chain.split_last() else {
            continue;
        };
        for &ancestor in ancestors {
            eligible[ancestor] = false;
        }
        let range = &mut ranges[index];
        if range.start == range.end {
            range.start = position;
        } else if range.end != position {
            eligible[index] = false;
        }
        range.end = position + 1;
        eligible[index] = eligible[index] && independent(scene, &batch.primitive);
    }
    let mut leaves = Vec::new();
    for (index, batches) in ranges.into_iter().enumerate() {
        if !eligible[index] || batches.is_empty() {
            continue;
        }
        let layer = scene.effects[index];
        // Match mask_params and mask_texel: a transformed layer reads its *source* box.
        // Leave a texel for linear filtering at fractional coordinates.
        let source = layer.blur_bounds(layer.destination_clip());
        let [_, _, width, height] = scissor(source);
        if width == 0 || height == 0 {
            continue;
        }
        let rect = scissor(source.dilate(ScaledPixels(1.0)));
        leaves.push(Leaf {
            index,
            batches,
            rect,
        });
    }
    leaves.sort_unstable_by_key(|leaf| u64::from(leaf.rect[2]) * u64::from(leaf.rect[3]));
    leaves
}

impl WgpuRenderer {
    pub(super) fn prepare_layers(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        scene: &Scene,
        batches: &[Batch],
        bindings: &mut InstanceBindings,
        instance_offset: &mut u64,
    ) -> Result<Option<Prepared>> {
        if scene.effects.len() < 2 || !kgx::incremental_rendering_enabled() {
            return Ok(None);
        }
        let depth = batches
            .iter()
            .map(|batch| batch.chain.len())
            .max()
            .unwrap_or(0);
        if depth >= LAYER_DEPTH {
            return Ok(None);
        }
        let leaves = candidates(scene, batches, |bounds| self.scissor(bounds, 1));
        let pages = packing::pages(leaves, LAYER_DEPTH - depth);
        let total = pages.iter().map(Vec::len).sum::<usize>();
        if total < 2 {
            return Ok(None);
        }

        // Slots below depth belong to the ordinary layer stack.
        let mut textures = Vec::with_capacity(pages.len());
        let mut slots = Vec::with_capacity(scene.effects.len());
        slots.resize_with(scene.effects.len(), || None);
        let mut masks = Vec::with_capacity(total);
        for (page, leaves) in pages.into_iter().enumerate() {
            let view = self.filter_view(FilterTarget::Layer(depth + page));
            let mut pass = Self::resume_pass(
                encoder,
                "independent_layers",
                &view,
                wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
            );
            for leaf in leaves {
                slots[leaf.index] = Some(Slot {
                    first: leaf.batches.start,
                    page,
                    offset: masks.len() as u32,
                });
                let layer = scene.effects[leaf.index];
                masks.push(mask_params(layer, layer.destination_clip()));
                let [x, y, w, h] = leaf.rect;
                pass.set_scissor_rect(x, y, w, h);
                for batch in &batches[leaf.batches] {
                    match &batch.primitive {
                        PrimitiveBatch::Shaders { shader, range } => {
                            if let Some((pipeline, _)) = self.custom_pipeline(*shader) {
                                self.draw_instances(
                                    &bindings.shaders,
                                    &pipeline,
                                    4,
                                    instance_range(range.clone()),
                                    &mut pass,
                                );
                            }
                        }
                        primitive => self.draw_simple(primitive, bindings, true, &mut pass),
                    }
                }
            }
            drop(pass);
            textures.push(self.create_filter_texture_bind_group("layer_bind_group", &view));
        }
        let masks =
            self.write_instance_binding("layer_composite_bind_group", instance_offset, &masks)?;
        Ok(Some(Prepared {
            textures,
            masks,
            slots,
        }))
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
    use super::*;
    use kgx::{
        BorderStyle, ContentMask, Corners, Edges, Filter, Quad, blue, red, transparent_black,
    };

    fn area(x: f32, y: f32, w: f32, h: f32) -> Bounds<ScaledPixels> {
        Bounds::new(
            point(ScaledPixels(x), ScaledPixels(y)),
            size(ScaledPixels(w), ScaledPixels(h)),
        )
    }

    fn rounded() -> Filter {
        Filter {
            clip_radii: Corners::all(ScaledPixels(7.0)),
            ..Default::default()
        }
    }

    fn translated(dx: f32) -> Filter {
        Filter {
            translate: point(ScaledPixels(dx), ScaledPixels(0.)),
            ..Default::default()
        }
    }

    fn add(scene: &mut Scene, x: f32, filter: Filter) {
        let full = area(0., 0., 64., 64.);
        let bounds = area(x, 12., 20., 40.);
        scene.push_filter(bounds, bounds, bounds.center(), full, filter);
        scene.insert_primitive(Quad {
            order: 0,
            border_style: BorderStyle::Solid,
            bounds,
            content_mask: ContentMask { bounds: full },
            background: if x < 32. { red() } else { blue() }.into(),
            border_color: transparent_black(),
            corner_radii: Corners::default(),
            border_widths: Edges::default(),
            corner_smoothing: 0.,
            pad: 0,
        });
        scene.pop_filter();
    }

    fn plan(
        scene: &Scene,
        groups: &[Batch],
        scissor: impl Fn(Bounds<ScaledPixels>) -> [u32; 4],
    ) -> Vec<Leaf> {
        packing::pages(candidates(scene, groups, scissor), 1)
            .pop()
            .unwrap_or_default()
    }

    fn selected(scene: &Scene) -> Vec<usize> {
        let mut ids: Vec<_> = plan(scene, &batches(scene, true), |bounds| {
            [
                bounds.origin.x.0 as u32,
                bounds.origin.y.0 as u32,
                bounds.size.width.0 as u32,
                bounds.size.height.0 as u32,
            ]
        })
        .into_iter()
        .map(|leaf| leaf.index)
        .collect();
        ids.sort_unstable();
        ids
    }

    #[test]
    fn disjoint_sources_may_overlap_at_their_destination() {
        let mut scene = Scene::default();
        add(&mut scene, 4., rounded());
        add(&mut scene, 40., translated(-36.));
        scene.finish();
        assert_eq!(selected(&scene), [0, 1]);

        let mut conflict = Scene::default();
        add(&mut conflict, 4., rounded());
        add(&mut conflict, 4., translated(36.));
        conflict.finish();
        assert_eq!(selected(&conflict).len(), 1);
    }

    #[test]
    fn a_leaf_requires_a_contiguous_run_of_independent_batches() {
        let mut scene = Scene::default();
        add(&mut scene, 4., rounded());
        scene.finish();
        let mut groups = batches(&scene, true);
        let second = || Batch {
            primitive: PrimitiveBatch::Shadows(0..1),
            chain: vec![0],
        };
        groups.push(second());
        let select = |groups: &[Batch]| plan(&scene, groups, |_| [0, 0, 64, 64]);
        assert_eq!(select(&groups)[0].batches, 0..2);
        groups[1].primitive = PrimitiveBatch::Paths(0..1);
        assert!(select(&groups).is_empty());
        groups[1].chain.clear();
        groups.push(second());
        assert!(select(&groups).is_empty());
    }

    #[test]
    fn ancestors_blurs_and_backdrop_reads_stay_in_order() {
        let mut scene = Scene::default();
        let full = area(0., 0., 64., 64.);
        scene.push_filter(full, full, full.center(), full, translated(1.));
        add(&mut scene, 4., rounded());
        scene.pop_filter();
        add(
            &mut scene,
            40.,
            Filter {
                blur: 2.,
                ..rounded()
            },
        );
        scene.finish();
        assert_eq!(selected(&scene), [1]);
        let mut groups = batches(&scene, true);
        groups[0].primitive = PrimitiveBatch::Backdrops(0..1);
        assert!(plan(&scene, &groups, |_| [0, 0, 64, 64]).is_empty());
    }

    #[cfg(not(target_family = "wasm"))]
    #[test]
    fn packed_pixels_match_separate_passes() {
        let viewport = size(DevicePixels(64), DevicePixels(64));
        let context = WgpuContext::new_offscreen().expect("offscreen WGPU context");
        let mut renderer = WgpuRenderer::new_offscreen(&context, viewport).expect("WGPU renderer");
        let mut render = |layers: &[(f32, Filter)]| {
            let mut scene = Scene::default();
            for &(x, filter) in layers {
                add(&mut scene, x, filter);
            }
            scene.finish();
            assert_eq!(selected(&scene).len(), layers.len());
            let mut pixels = vec![0; 64 * 64 * 4];
            renderer
                .render_to_pixels(&scene, viewport, &mut pixels)
                .expect("read layer pixels");
            // These scenes have no nested layers. Only the batched pass uses slot one.
            assert_eq!(
                renderer.resources().filter_targets.layers[1].is_some(),
                layers.len() > 1 && kgx::incremental_rendering_enabled(),
            );
            pixels
        };
        let left = (4., rounded());
        let right = (
            40.,
            Filter {
                rotate_rad: 0.12,
                fade_top: 5.,
                ..translated(-0.5)
            },
        );
        // Rendering only one layer forces the separate-pass path, without changing any
        // process-wide renderer settings. The two destinations stay on opposite halves.
        let a = render(&[left]);
        let b = render(&[right]);
        let combined = render(&[left, right]);
        for (i, pixel) in combined.chunks_exact(4).enumerate() {
            let (x, y) = (i % 64, i / 64);
            let expected = if x < 32 { &a } else { &b };
            assert_eq!(pixel, &expected[i * 4..i * 4 + 4], "pixel ({x},{y})");
        }
        let at = |x: usize| (32 * 64 + x) * 4;
        assert_eq!(combined[at(14)], 255);
        assert_eq!(combined[at(50) + 2], 255);

        let front = (40., translated(-36.));
        let overlap = render(&[left, front]);
        let reversed = render(&[front, left]);
        assert_eq!(&overlap[at(14)..at(14) + 4], &[0, 0, 255, 255]);
        assert_eq!(&reversed[at(14)..at(14) + 4], &[255, 0, 0, 255]);
    }
}
