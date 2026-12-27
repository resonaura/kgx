// SPDX-License-Identifier: Apache-2.0
//! Reuse GPU binding descriptors while their resources and layouts are unchanged.
//! Pixel contents are never cached here. Upload changed instance bytes before submission.
use super::{
    FxHashMap, GlobalParams, IDLE_RELEASE, InstanceData, Instant, NonZeroU64, WgpuRenderer,
    WgpuResources,
};
use std::{hash::Hash, ops::Range};

const MAX_GROUPS: usize = 256;
const MAX_BYTES: usize = 4 * 1024 * 1024;
// One queue call for nearby masks and blur uniforms, including their alignment gaps.
const COALESCE_GAP: usize = 1024;

#[derive(Default)]
pub(super) struct Cache {
    views: Groups<(wgpu::TextureView, bool)>,
    instances: Groups<(u64, u64)>,
    upload: Upload,
    last_frame: Option<Instant>,
}

struct Groups<K>(FxHashMap<K, (wgpu::BindGroup, bool)>);

impl<K> Default for Groups<K> {
    fn default() -> Self {
        Self(FxHashMap::default())
    }
}

impl<K: Eq + Hash> Groups<K> {
    fn get_or_create(
        &mut self,
        key: K,
        build: impl FnOnce() -> wgpu::BindGroup,
    ) -> wgpu::BindGroup {
        if let Some((group, used)) = self.0.get_mut(&key) {
            *used = true;
            return group.clone();
        }
        let group = build();
        if self.0.len() < MAX_GROUPS {
            self.0.insert(key, (group.clone(), true));
        }
        group
    }

    fn end_frame(&mut self) {
        self.0.retain(|_, (_, used)| std::mem::take(used));
    }
}

impl Cache {
    pub(super) fn reset_instances(&mut self) {
        self.instances.0.clear();
        self.upload = Upload::default();
    }

    pub(super) fn begin_frame(&mut self) {
        // An interrupted recording may have staged bytes that never reached the GPU.
        if !self.upload.dirty.is_empty() {
            self.upload = Upload::default();
        }
    }

    pub(super) fn end_frame(&mut self, now: Instant) {
        self.views.end_frame();
        self.instances.end_frame();
        self.last_frame = Some(now);
    }

    pub(super) fn release_idle_at(&mut self, now: Instant) {
        if self
            .last_frame
            .is_some_and(|last| now.duration_since(last) >= IDLE_RELEASE)
        {
            *self = Self::default();
        }
    }
}

/// The allocator assigns non-overlapping ranges in increasing order within a frame.
/// Upload new alignment gaps, too. After an idle period or interrupted frame the
/// buffer may still contain old bytes where a later allocation expects zeroes.
#[derive(Default)]
struct Upload {
    bytes: Vec<u8>,
    dirty: Vec<Range<usize>>,
}

impl Upload {
    fn stage(&mut self, offset: usize, data: &[u8]) -> bool {
        let end = offset + data.len();
        if end > MAX_BYTES {
            self.bytes.truncate(offset);
            return false;
        }
        let start = offset.min(self.bytes.len());
        if self.bytes.len() < end {
            self.bytes.resize(end, 0);
        } else if self.bytes[offset..end] == *data {
            return true;
        }
        self.bytes[offset..end].copy_from_slice(data);
        if let Some(last) = self.dirty.last_mut()
            && start <= last.end + COALESCE_GAP
        {
            last.end = end;
        } else {
            self.dirty.push(start..end);
        }
        true
    }
}

impl WgpuResources {
    pub(super) fn stage_instances(&mut self, offset: u64, data: &[u8]) {
        let InstanceData::Storage(buffer) = &self.instance_data else {
            // WebGL packs instances into texels, with row and tail handling of its own.
            return WgpuRenderer::write_instance_texture(self, offset, data);
        };
        if !self.bindings.upload.stage(offset as usize, data) {
            self.queue.write_buffer(buffer, offset, data);
        }
    }

    pub(super) fn flush_instances(&mut self) {
        if let InstanceData::Storage(buffer) = &self.instance_data {
            let upload = &mut self.bindings.upload;
            for range in upload.dirty.drain(..) {
                self.queue
                    .write_buffer(buffer, range.start as u64, &upload.bytes[range]);
            }
        }
    }

    pub(super) fn instance_group(
        &mut self,
        label: &str,
        offset: u64,
        size: u64,
    ) -> wgpu::BindGroup {
        // WebGL uses the same texture for every range. Its index is part of the draw.
        let key = match self.instance_data {
            InstanceData::Storage(_) => (offset, size),
            InstanceData::Texture { .. } => (0, 0),
        };
        self.bindings.instances.get_or_create(key, || {
            self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(label),
                layout: &self.bind_group_layouts.instances,
                entries: &[wgpu::BindGroupEntry {
                    binding: 0,
                    resource: match &self.instance_data {
                        InstanceData::Storage(buffer) => {
                            wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                                buffer,
                                offset,
                                size: NonZeroU64::new(size),
                            })
                        }
                        InstanceData::Texture { view, .. } => {
                            wgpu::BindingResource::TextureView(view)
                        }
                    },
                }],
            })
        })
    }
}

impl WgpuRenderer {
    pub(super) fn create_filter_texture_bind_group(
        &mut self,
        label: &str,
        texture_view: &wgpu::TextureView,
    ) -> wgpu::BindGroup {
        let resources = self.resources_mut();
        let key = (texture_view.clone(), false);
        resources.bindings.views.get_or_create(key, || {
            resources
                .device
                .create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some(label),
                    layout: &resources.bind_group_layouts.texture,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: wgpu::BindingResource::TextureView(texture_view),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::Sampler(&resources.filter_sampler),
                        },
                    ],
                })
        })
    }

    pub(super) fn create_custom_backdrop_globals_bind_group(
        &mut self,
        backdrop_view: &wgpu::TextureView,
    ) -> wgpu::BindGroup {
        let resources = self.resources_mut();
        let key = (backdrop_view.clone(), true);
        resources.bindings.views.get_or_create(key, || {
            let globals_size = std::mem::size_of::<GlobalParams>() as u64;
            resources
                .device
                .create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("custom_backdrop_globals_bind_group"),
                    layout: &resources.bind_group_layouts.custom_backdrop_globals,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                                buffer: &resources.globals_buffer,
                                offset: 0,
                                size: NonZeroU64::new(globals_size),
                            }),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::TextureView(backdrop_view),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Sampler(&resources.filter_sampler),
                        },
                    ],
                })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn submit(upload: &mut Upload, target: &mut [u8]) -> usize {
        let writes = upload.dirty.len();
        for range in upload.dirty.drain(..) {
            target[range.clone()].copy_from_slice(&upload.bytes[range]);
        }
        writes
    }

    #[test]
    fn changed_masks_coalesce_and_unchanged_ranges_remain_intact() {
        let mut gpu = vec![0xff; 8192];
        let mut upload = Upload::default();
        for start in [0, 256, 512, 6144] {
            assert!(upload.stage(start, &[1; 128]));
        }
        assert_eq!(submit(&mut upload, &mut gpu), 1);
        assert_eq!(gpu[128..256], [0; 128]);
        for start in [0, 256, 512, 6144] {
            assert!(upload.stage(start, &[1; 128]));
        }
        assert_eq!(submit(&mut upload, &mut gpu), 0);
        for start in [0, 512, 6144] {
            assert!(upload.stage(start, &[2; 128]));
        }
        assert_eq!(submit(&mut upload, &mut gpu), 2);
        assert_eq!(&gpu[256..384], &[1; 128]);
        assert_eq!(&gpu[512..640], &[2; 128]);
        assert_eq!(&gpu[6144..6272], &[2; 128]);
    }

    #[test]
    fn a_direct_write_invalidates_only_the_overlapping_tail() {
        let mut upload = Upload::default();
        let mut gpu = vec![0; MAX_BYTES + 16];
        assert!(upload.stage(MAX_BYTES - 16, &[7; 16]));
        submit(&mut upload, &mut gpu);
        assert!(upload.stage(0, &[2; 16]));
        assert!(!upload.stage(MAX_BYTES - 16, &[3; 32]));
        gpu[MAX_BYTES - 16..].fill(3);
        submit(&mut upload, &mut gpu);
        assert!(upload.stage(MAX_BYTES - 16, &[7; 16]));
        assert_eq!(submit(&mut upload, &mut gpu), 1);
        assert_eq!(&gpu[MAX_BYTES - 16..MAX_BYTES], &[7; 16]);
        assert_eq!(&gpu[..16], &[2; 16]);
        assert_eq!(&gpu[MAX_BYTES..], &[3; 16]);
    }

    #[test]
    fn abandoned_frames_reallocation_and_idle_release_force_fresh_uploads() {
        let mut cache = Cache::default();
        let mut gpu = vec![9; 512];
        let at = Instant::now();
        assert!(cache.upload.stage(0, &[4; 16]));
        cache.begin_frame();
        assert!(cache.upload.stage(256, &[4; 16]));
        assert_eq!(submit(&mut cache.upload, &mut gpu), 1);
        assert_eq!(&gpu[..256], &[0; 256]);
        cache.end_frame(at);
        cache.release_idle_at(at + IDLE_RELEASE);
        assert!(cache.upload.bytes.is_empty());
        assert!(cache.upload.stage(256, &[4; 16]));
        assert_eq!(submit(&mut cache.upload, &mut gpu), 1);
        cache.reset_instances();
        assert!(cache.upload.stage(256, &[4; 16]));
        assert_eq!(submit(&mut cache.upload, &mut gpu), 1);
    }
}
