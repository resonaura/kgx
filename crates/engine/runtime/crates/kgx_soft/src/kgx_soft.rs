/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Draws KGX scenes with the CPU, for machines without a GPU that is worth using.
//!
//! A frame costs what changed in it: [`tiles`] finds the part that differs from the frame before,
//! and only this part is drawn, with as much around it as glass needs to blur.

pub mod atlas;
mod bands;
mod blur;
mod cache;
mod clip;
pub mod color;
mod fingerprint;
mod flush;
mod glass;
mod layers;
pub mod pal8;
mod plan;
mod primitives;
pub mod program;
mod sdf;
mod shaders;
mod shadow;
mod sprites;
mod steps;
mod tiles;

use std::sync::Arc;

use kgx::{DevicePixels, PlatformAtlas, PrimitiveBatch, Scene, Size};

use self::atlas::{SoftwareAtlas, SoftwareAtlasState};
use self::cache::SoftBackdropCache;
use self::clip::ClipRect;
use self::flush::{SceneSlices, clear, flush_pending};
use self::glass::rasterize_backdrop;
use self::layers::{LayerPool, composite_layer, content_clip};
use self::plan::{Glass, ground_of};
use self::shaders::rasterize_shader_quad;
use self::shadow::ShadowMasks;
use self::steps::{Layer, Step, steps};
use self::tiles::TileMap;

/// A part of a frame, in pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DirtyRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

impl From<ClipRect> for DirtyRect {
    fn from(clip: ClipRect) -> Self {
        Self {
            x: clip.x0 as u32,
            y: clip.y0 as u32,
            width: (clip.x1 - clip.x0) as u32,
            height: (clip.y1 - clip.y0) as u32,
        }
    }
}

/// Tile/band-parallel CPU rasterizer rendering full `kgx::Scene` primitives, `LayerEffect`s,
/// `Backdrop`s, and the glass shaders into a 32-bit BGRA framebuffer.
pub struct SoftwareRenderer {
    atlas: Arc<SoftwareAtlas>,
    /// Always a whole frame, the one of `tiles`.
    framebuffer: Vec<u8>,
    /// Where a part of a frame is drawn that has glass in it. The ground around the part has to
    /// be drawn too, and is not finished there.
    scratch: Vec<u8>,
    width: u32,
    height: u32,
    clear_bgra: [u8; 4],
    backdrop_cache: SoftBackdropCache,
    layer_pool: LayerPool,
    shadow_masks: ShadowMasks,
    frame_seq: u64,
    /// What `framebuffer` shows. Nothing after a change that no scene tells of.
    tiles: Option<TileMap>,
}

impl SoftwareRenderer {
    pub fn new() -> Self {
        Self::with_atlas(SoftwareAtlas::new())
    }

    /// A renderer that draws sprites from an atlas it shares.
    pub fn with_atlas(atlas: Arc<SoftwareAtlas>) -> Self {
        Self {
            atlas,
            framebuffer: Vec::new(),
            scratch: Vec::new(),
            width: 0,
            height: 0,
            clear_bgra: [0x14, 0x12, 0x10, 0xff],
            backdrop_cache: SoftBackdropCache::new(),
            layer_pool: LayerPool::new(),
            shadow_masks: ShadowMasks::default(),
            frame_seq: 0,
            tiles: None,
        }
    }

    pub fn set_clear_color_bgra(&mut self, bgra: [u8; 4]) {
        self.clear_bgra = bgra;
    }

    pub fn sprite_atlas(&self) -> Arc<dyn PlatformAtlas> {
        self.atlas.clone()
    }

    pub fn software_atlas(&self) -> Arc<SoftwareAtlas> {
        self.atlas.clone()
    }

    pub fn backdrop_cache_hits(&self) -> u64 {
        self.backdrop_cache.hits
    }

    pub fn backdrop_cache_misses(&self) -> u64 {
        self.backdrop_cache.misses
    }

    pub fn resize(&mut self, size: Size<DevicePixels>) {
        let w = size.width.0.max(0) as u32;
        let h = size.height.0.max(0) as u32;
        if self.width == w && self.height == h {
            return;
        }
        self.width = w;
        self.height = h;
        self.tiles = None;
        self.framebuffer.resize((w as usize) * (h as usize) * 4, 0);
        self.framebuffer.shrink_to_fit();
        let clip = self.frame();
        clear(&mut self.framebuffer, w as usize * 4, clip, self.clear_bgra);
        self.backdrop_cache.sync_frame_size((w, h));
        self.release_buffers();
    }

    /// Lets go of the memory that only drawing needs, for a window at rest.
    pub fn release_buffers(&mut self) {
        self.scratch = Vec::new();
        self.layer_pool.clear();
        self.shadow_masks.clear();
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn framebuffer_bgra(&self) -> &[u8] {
        &self.framebuffer
    }

    /// Exports the rendered framebuffer as RGBA8 bytes (useful for PNG tests).
    pub fn to_rgba_bytes(&self) -> Vec<u8> {
        let mut out = self.framebuffer.clone();
        for px in out.chunks_exact_mut(4) {
            px.swap(0, 2);
        }
        out
    }

    /// Draws what differs from the frame before and returns where that was. An empty answer means
    /// that the framebuffer already shows `scene`.
    pub fn draw_changes(&mut self, scene: &Scene) -> Vec<DirtyRect> {
        self.draw(scene, false)
            .into_iter()
            .map(DirtyRect::from)
            .collect()
    }

    /// Rasterizes the whole of `scene`, whatever the framebuffer shows.
    pub fn draw_scene(&mut self, scene: &Scene) {
        self.draw(scene, true);
    }

    fn frame(&self) -> ClipRect {
        ClipRect::frame(self.width, self.height)
    }

    fn draw(&mut self, scene: &Scene, whole: bool) -> Vec<ClipRect> {
        let frame = self.frame();
        if frame.area() == 0 {
            return Vec::new();
        }
        let atlas = Arc::clone(&self.atlas);
        let atlas = atlas.read();
        let steps = steps(scene);
        let tiles = TileMap::of(
            scene,
            &steps,
            &atlas,
            (self.width, self.height),
            self.clear_bgra,
        );
        let mut damage = match &self.tiles {
            Some(before) if !whole => tiles.changed_since(before),
            _ => vec![frame],
        };
        self.tiles = Some(tiles);
        if damage.is_empty() {
            return damage;
        }

        self.frame_seq = self.frame_seq.wrapping_add(1);
        self.backdrop_cache
            .sync_frame_size((self.width, self.height));
        let glass = self.glass(scene, &steps, &atlas);
        let mut grounds: Vec<ClipRect> = damage
            .iter()
            .map(|dirty| ground_of(*dirty, &glass, frame))
            .collect();
        // Many parts with wide grounds can cost more than the frame they are of.
        if grounds.iter().map(|ground| ground.area()).sum::<usize>() >= frame.area() {
            damage = vec![frame];
            grounds = vec![frame];
        }

        for (dirty, ground) in damage.iter().zip(grounds) {
            if *dirty == ground {
                let mut target = std::mem::take(&mut self.framebuffer);
                self.rasterize(scene, &steps, &glass, &atlas, &mut target, ground);
                self.framebuffer = target;
                continue;
            }
            let mut target = std::mem::take(&mut self.scratch);
            target.resize(self.framebuffer.len(), 0);
            self.rasterize(scene, &steps, &glass, &atlas, &mut target, ground);
            let stride = self.width as usize * 4;
            for y in dirty.y0 as usize..dirty.y1 as usize {
                let row = y * stride + dirty.x0 as usize * 4..y * stride + dirty.x1 as usize * 4;
                self.framebuffer[row.clone()].copy_from_slice(&target[row]);
            }
            self.scratch = target;
        }
        damage
    }

    /// Draws `clip` of `scene` into `target`, a whole frame.
    fn rasterize(
        &mut self,
        scene: &Scene,
        steps: &[Step],
        glass: &[Glass],
        atlas: &SoftwareAtlasState,
        target: &mut [u8],
        clip: ClipRect,
    ) {
        let stride = self.width as usize * 4;
        let frame = self.frame();
        let masks = self.shadow_masks.for_shadows(&scene.shadows, clip);
        let slices = SceneSlices::new(scene, masks);
        let mut glass = glass.iter();
        let mut pending: Vec<&PrimitiveBatch> = Vec::new();
        // The open layers: where each is drawn, and what it is drawn into.
        let mut clips = vec![clip];
        let mut layers: Vec<Vec<u8>> = Vec::new();
        clear(target, stride, clip, self.clear_bgra);

        for step in steps {
            let within = clips.last().copied().unwrap_or(clip);
            let is_plain = matches!(
                step,
                Step::Draw(batch) if !matches!(
                    batch,
                    PrimitiveBatch::Backdrops(_) | PrimitiveBatch::Shaders { .. }
                )
            );
            if !is_plain && !matches!(step, Step::Merge(_)) {
                let onto = layers.last_mut().map_or(&mut *target, Vec::as_mut_slice);
                flush_pending(onto, stride, within, &slices, &mut pending, atlas);
            }
            match step {
                Step::Open(layer) => {
                    clips.push(self.layer_clip(scene, layer, within, frame));
                    layers.push(self.layer_pool.acquire(stride * self.height as usize));
                }
                Step::Merge(_) => {}
                Step::Close(layer) => {
                    let (Some(mut finished), Some(drawn)) = (layers.pop(), clips.pop()) else {
                        continue;
                    };
                    composite_layer(
                        scene.effects[layer.effect],
                        layer.clip,
                        &mut finished,
                        layers.last_mut().map_or(&mut *target, Vec::as_mut_slice),
                        clips.last().copied().unwrap_or(clip),
                        self.width,
                        self.height,
                    );
                    self.layer_pool.release(finished, stride, drawn);
                }
                Step::Draw(PrimitiveBatch::Backdrops(range)) => {
                    let Some(glass) = glass.next() else { continue };
                    let Some(ground) = self.ground(glass, target, &layers, within) else {
                        continue;
                    };
                    let onto = layers.last_mut().map_or(&mut *target, Vec::as_mut_slice);
                    for backdrop in &scene.backdrops[range.clone()] {
                        rasterize_backdrop(backdrop, &ground, onto, stride, within);
                    }
                }
                Step::Draw(PrimitiveBatch::Shaders { shader, range }) => {
                    let quads = &scene.shaders[range.clone()];
                    let Some(first) = quads.first() else { continue };
                    let mut classified = program::classify_shader(*shader, first.flags);
                    let ground = if classified.samples_backdrop {
                        let Some(glass) = glass.next() else { continue };
                        classified = glass.shader.unwrap_or(classified);
                        let Some(ground) = self.ground(glass, target, &layers, within) else {
                            continue;
                        };
                        Some(ground)
                    } else {
                        None
                    };
                    let onto = layers.last_mut().map_or(&mut *target, Vec::as_mut_slice);
                    for quad in quads {
                        rasterize_shader_quad(
                            quad,
                            classified,
                            ground.as_deref(),
                            onto,
                            stride,
                            within,
                        );
                    }
                }
                Step::Draw(PrimitiveBatch::Surfaces(_)) => {}
                Step::Draw(batch) => pending.push(batch),
            }
        }
        flush_pending(target, stride, clip, &slices, &mut pending, atlas);
    }

    fn layer_clip(
        &self,
        scene: &Scene,
        layer: &Layer,
        within: ClipRect,
        frame: ClipRect,
    ) -> ClipRect {
        let effect = &scene.effects[layer.effect];
        if layer.reads_backdrop {
            // Glass in the layer reads it beyond the part that comes back into the frame.
            return match effect.filter.transforms() || effect.filter.blurs() {
                true => frame,
                false => within,
            };
        }
        content_clip(effect, layer.clip, within, frame)
    }
}

impl Default for SoftwareRenderer {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod liquid_glass_tests;
#[cfg(test)]
mod pal8_tests;
#[cfg(test)]
mod tests;
