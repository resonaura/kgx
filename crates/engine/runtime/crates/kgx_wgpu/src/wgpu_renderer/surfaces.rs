// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Pooled dynamic uniform buffer and cached texture bind groups for Wayland `PaintSurface` draws.
//!
//! Eliminates per-frame `wgpu::Buffer`, `TextureView`, and `BindGroup` allocations when drawing
//! client window surfaces, keeping CPU and Vulkan descriptor overhead flat even with dozens of
//! open windows.

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
use super::{FxHashMap, NonZeroU64, SurfaceParams};
#[cfg(any(target_os = "linux", target_os = "freebsd"))]
use std::sync::{Arc, Weak};

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
const MAX_CACHED_SURFACE_GROUPS: usize = 256;

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
pub(super) struct SurfacePool {
    buffer: Option<wgpu::Buffer>,
    capacity: usize,
    stride: u32,
    staging: Vec<u8>,
    groups: FxHashMap<usize, (Weak<wgpu::Texture>, wgpu::BindGroup, bool)>,
}

#[cfg(any(target_os = "linux", target_os = "freebsd"))]
impl SurfacePool {
    pub(super) fn new(min_uniform_alignment: u32) -> Self {
        let raw_size = std::mem::size_of::<SurfaceParams>() as u32;
        let stride = raw_size.next_multiple_of(min_uniform_alignment.max(1));
        Self {
            buffer: None,
            capacity: 0,
            stride,
            staging: Vec::new(),
            groups: FxHashMap::default(),
        }
    }

    #[inline]
    pub(super) fn dynamic_offset(&self, index: usize) -> u32 {
        (index as u32).saturating_mul(self.stride)
    }

    /// Uploads `SurfaceParams` for all `surfaces` in the frame in a single `queue.write_buffer`.
    pub(super) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        surfaces: &[kgx::PaintSurface],
    ) {
        if surfaces.is_empty() {
            return;
        }
        let needed = surfaces.len();
        if self.buffer.is_none() || self.capacity < needed {
            let cap = needed.next_power_of_two().max(16);
            let byte_len = u64::from(self.stride) * cap as u64;
            self.buffer = Some(device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("surface_uniform_pool"),
                size: byte_len,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }));
            self.capacity = cap;
            self.groups.clear();
        }
        let stride = self.stride as usize;
        let total_bytes = needed * stride;
        if self.staging.len() < total_bytes {
            self.staging.resize(total_bytes, 0);
        }
        let param_size = std::mem::size_of::<SurfaceParams>();
        for (i, surface) in surfaces.iter().enumerate() {
            let radii = surface.corner_radii;
            let corner_radii = [
                radii.top_left.0,
                radii.top_right.0,
                radii.bottom_right.0,
                radii.bottom_left.0,
            ];
            let params = SurfaceParams {
                bounds: surface.bounds.into(),
                content_mask: surface.content_mask.bounds.into(),
                alpha: surface.alpha as u32,
                opacity: surface.opacity,
                corner_smoothing: surface.corner_smoothing,
                is_rounded: corner_radii.iter().any(|radius| *radius > 0.).into(),
                corner_bounds: surface.corner_bounds.into(),
                corner_radii,
            };
            let base = i * stride;
            self.staging[base..base + param_size].copy_from_slice(bytemuck::bytes_of(&params));
        }
        if let Some(buffer) = &self.buffer {
            queue.write_buffer(buffer, 0, &self.staging[..total_bytes]);
        }
    }

    /// Returns a cached `BindGroup` for `texture_arc` backed by the pooled dynamic uniform buffer.
    pub(super) fn bind_group(
        &mut self,
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        sampler: &wgpu::Sampler,
        texture_arc: &Arc<wgpu::Texture>,
    ) -> Option<wgpu::BindGroup> {
        let buffer = self.buffer.as_ref()?;
        let key = Arc::as_ptr(texture_arc) as usize;
        if let Some((weak, group, used)) = self.groups.get_mut(&key) {
            if weak
                .upgrade()
                .is_some_and(|existing| Arc::ptr_eq(&existing, texture_arc))
            {
                *used = true;
                return Some(group.clone());
            }
            // Address was recycled after the old texture was dropped.
            self.groups.remove(&key);
        }
        let view = texture_arc.create_view(&wgpu::TextureViewDescriptor::default());
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("surface_bind_group"),
            layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                        buffer,
                        offset: 0,
                        size: NonZeroU64::new(std::mem::size_of::<SurfaceParams>() as u64),
                    }),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&view),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(sampler),
                },
            ],
        });
        if self.groups.len() < MAX_CACHED_SURFACE_GROUPS {
            self.groups
                .insert(key, (Arc::downgrade(texture_arc), group.clone(), true));
        }
        Some(group)
    }

    pub(super) fn end_frame(&mut self) {
        self.groups
            .retain(|_, (weak, _, used)| std::mem::take(used) && weak.strong_count() > 0);
    }

    pub(super) fn clear(&mut self) {
        self.buffer = None;
        self.capacity = 0;
        self.groups.clear();
    }
}
