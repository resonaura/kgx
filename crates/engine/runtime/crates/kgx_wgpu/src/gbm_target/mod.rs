// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Zero-copy GBM / dma-buf render targets on Vulkan for bare-metal DRM/KMS scanout.

mod export;
mod vk_helpers;

use std::os::fd::{BorrowedFd, FromRawFd as _, OwnedFd};
use std::sync::Arc;

use anyhow::Context as _;
use ash::{ext, khr, vk};
use wgpu::hal::vulkan::{Api as Vulkan, TextureMemory};

pub use export::{ExportedDmabuf, export_dmabuf_target};
pub use vk_helpers::renderable_drm_modifiers;

use vk_helpers::{
    bind_imported_memory, create_render_image, is_sampleable_render_target, single_plane_fd,
    to_vk_format,
};

/// `DRM_FORMAT_MOD_LINEAR` (no hardware tiling).
pub const DRM_FORMAT_MOD_LINEAR: u64 = 0;
/// `DRM_FORMAT_MOD_INVALID` (implicit / unspecified modifier).
pub const DRM_FORMAT_MOD_INVALID: u64 = 0x00ff_ffff_ffff_ffff;

pub(crate) const HANDLE_TYPE: vk::ExternalMemoryHandleTypeFlags =
    vk::ExternalMemoryHandleTypeFlags::DMA_BUF_EXT;

/// One memory plane of a dma-buf scanout buffer.
#[derive(Clone, Copy, Debug)]
pub struct DmabufPlane<'a> {
    pub fd: BorrowedFd<'a>,
    pub offset: u32,
    pub stride: u32,
}

/// Owned plane layout metadata returned when exporting a Vulkan-allocated dma-buf.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct DmabufPlaneLayout {
    pub offset: u32,
    pub stride: u32,
}

/// Description of a GBM-allocated dma-buf to import as a Vulkan render target.
#[derive(Clone, Copy, Debug)]
pub struct DmabufTargetDesc<'a> {
    pub width: u32,
    pub height: u32,
    pub format: wgpu::TextureFormat,
    pub modifier: u64,
    pub planes: &'a [DmabufPlane<'a>],
}

/// A `wgpu::Texture` backed by an externally-owned dma-buf `VkImage` suitable for direct
/// `WgpuRenderer::render_to_texture` rendering and DRM/KMS atomic scanout.
pub struct DmabufRenderTarget {
    pub(crate) device: Arc<wgpu::Device>,
    pub(crate) queue: Arc<wgpu::Queue>,
    pub(crate) texture: Arc<wgpu::Texture>,
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) format: wgpu::TextureFormat,
    pub(crate) modifier: u64,
    pub(crate) queue_family: u32,
    pub(crate) foreign_family: u32,
    pub(crate) sampleable: bool,
    /// What the last frame left in the texture, while nothing else has drawn on it.
    pub(crate) painted: std::sync::Mutex<Option<crate::wgpu_renderer::damage::Painted>>,
}

impl DmabufRenderTarget {
    pub(crate) fn take_painted(&self) -> Option<crate::wgpu_renderer::damage::Painted> {
        self.painted.lock().ok()?.take()
    }

    pub(crate) fn keep_painted(&self, painted: crate::wgpu_renderer::damage::Painted) {
        if let Ok(mut held) = self.painted.lock() {
            *held = Some(painted);
        }
    }

    /// Imports a GBM/dma-buf allocation into `device` as a zero-copy render attachment.
    ///
    /// Uses `VK_EXT_image_drm_format_modifier` when supported and `desc.modifier` is explicit,
    /// falling back to `VK_IMAGE_TILING_LINEAR` when `desc.modifier == DRM_FORMAT_MOD_LINEAR`
    /// and the driver does not expose explicit format modifiers.
    pub fn import(
        device: &Arc<wgpu::Device>,
        queue: &Arc<wgpu::Queue>,
        desc: DmabufTargetDesc<'_>,
    ) -> anyhow::Result<Self> {
        anyhow::ensure!(
            desc.width > 0 && desc.height > 0,
            "invalid dma-buf render target size {}x{}",
            desc.width,
            desc.height
        );
        anyhow::ensure!(!desc.planes.is_empty(), "dma-buf target has no planes");
        let vk_format = to_vk_format(desc.format)?;
        let memory_fd_borrowed = single_plane_fd(desc.planes)?;

        // SAFETY: `device` stays alive for the lifetime of `hal`.
        let hal = unsafe { device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
        let enabled = hal.enabled_device_extensions();
        anyhow::ensure!(
            enabled.contains(&khr::external_memory_fd::NAME)
                && enabled.contains(&ext::external_memory_dma_buf::NAME),
            "Vulkan device lacks external dma-buf memory extensions"
        );
        let has_modifier_ext = enabled.contains(&ext::image_drm_format_modifier::NAME);
        let use_explicit_modifier = has_modifier_ext && desc.modifier != DRM_FORMAT_MOD_INVALID;
        if !use_explicit_modifier && desc.modifier != DRM_FORMAT_MOD_LINEAR {
            anyhow::bail!(
                "modifier {:#x} requires VK_EXT_image_drm_format_modifier",
                desc.modifier
            );
        }
        let instance = hal.shared_instance().raw_instance();
        let physical = hal.raw_physical_device();
        let raw = hal.raw_device();
        let queue_family = hal.queue_family_index();
        let foreign_family = if enabled.contains(&ext::queue_family_foreign::NAME) {
            vk::QUEUE_FAMILY_FOREIGN_EXT
        } else {
            vk::QUEUE_FAMILY_EXTERNAL
        };
        let memory_fd = khr::external_memory_fd::Device::new(instance, raw);
        // SAFETY: `physical` belongs to `instance`.
        let memory_props = unsafe { instance.get_physical_device_memory_properties(physical) };

        let sampleable = is_sampleable_render_target(
            instance, physical, vk_format, desc.modifier, use_explicit_modifier,
        );
        let image = create_render_image(
            raw, vk_format, desc.width, desc.height, desc.modifier, desc.planes,
            use_explicit_modifier, sampleable,
        )?;
        let memory = match bind_imported_memory(
            raw,
            &memory_fd,
            &memory_props,
            image,
            memory_fd_borrowed,
        ) {
            Ok(mem) => mem,
            Err(err) => {
                // SAFETY: `image` was created above and has no references.
                unsafe { raw.destroy_image(image, None) };
                return Err(err);
            }
        };

        drop(hal);
        let texture = wrap_vk_image(
            device, image, memory, desc.width, desc.height, desc.format,
            sampleable, "gbm dma-buf render target",
        )?;
        initialize_color_target(device, queue, &texture);
        let target = Self {
            device: Arc::clone(device), queue: Arc::clone(queue), texture: Arc::new(texture),
            width: desc.width, height: desc.height, format: desc.format, modifier: desc.modifier,
            queue_family, foreign_family, sampleable, painted: Default::default(),
        };
        target.release_to_foreign()?;
        Ok(target)
    }

    pub fn texture(&self) -> &wgpu::Texture {
        &self.texture
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn format(&self) -> wgpu::TextureFormat {
        self.format
    }

    pub fn modifier(&self) -> u64 { self.modifier }
    pub fn can_sample(&self) -> bool { self.sampleable }

    /// Acquires image ownership from KMS / foreign queue family into `COLOR_ATTACHMENT_OPTIMAL`
    /// before recording a `WgpuRenderer::render_to_texture` frame.
    pub fn acquire_from_foreign(&self) -> anyhow::Result<()> {
        // Whoever draws next does not say what.
        self.take_painted();
        let cmd = self.encode_acquire_barrier()?;
        let keep_alive = Arc::clone(&self.texture);
        self.queue.submit([cmd]);
        self.queue.on_submitted_work_done(move || drop(keep_alive));
        Ok(())
    }

    /// Releases image ownership back to KMS / foreign queue family in `GENERAL` layout so DRM
    /// atomic scanout sees all flushed writes and DCC/CCS resolves.
    pub fn release_to_foreign(&self) -> anyhow::Result<wgpu::SubmissionIndex> {
        self.release_to_foreign_with_fence(true)
            .map(|(index, _)| index)
    }

    /// Releases image ownership back to KMS / foreign queue family and, when the Vulkan device
    /// supports `VK_KHR_external_semaphore_fd`, exports a Linux `SYNC_FD` kernel fence signaled
    /// when the GPU finishes rendering and transitioning this target.
    pub fn release_to_foreign_with_fence(
        &self,
        transition_color_target: bool,
    ) -> anyhow::Result<(wgpu::SubmissionIndex, Option<OwnedFd>)> {
        let mut buffers = Vec::with_capacity(2);
        if transition_color_target {
            let mut transition = self.device.create_command_encoder(&Default::default());
            transition.transition_resources(
                std::iter::empty(),
                std::iter::once(wgpu::TextureTransition {
                    texture: self.texture.as_ref(),
                    selector: None,
                    state: wgpu::TextureUses::COLOR_TARGET,
                }),
            );
            buffers.push(transition.finish());
        }
        buffers.push(self.encode_release_barrier()?);
        self.submit_with_sync_fd(buffers, None)
    }

    /// Encodes a foreign-queue -> graphics-queue acquire barrier (`GENERAL` ->
    /// `COLOR_ATTACHMENT_OPTIMAL`) on its own raw Vulkan command buffer so acquire + render +
    /// release can execute in a single `vkQueueSubmit` without mixing wgpu and raw APIs on one
    /// `CommandEncoder`.
    pub fn encode_acquire_barrier(&self) -> anyhow::Result<wgpu::CommandBuffer> {
        self.encode_barrier(true, false)
    }

    /// Encodes a graphics-queue -> foreign-queue release barrier (`COLOR_ATTACHMENT_OPTIMAL` ->
    /// `GENERAL`) on its own raw Vulkan command buffer.
    pub fn encode_release_barrier(&self) -> anyhow::Result<wgpu::CommandBuffer> {
        self.encode_barrier(false, false)
    }

    /// Encodes a release barrier matching whether the last write on `self` was a transfer copy
    /// (`TRANSFER_DST_OPTIMAL`) rather than a color render pass (`COLOR_ATTACHMENT_OPTIMAL`).
    pub fn encode_release_barrier_from(&self, from_transfer_dst: bool) -> anyhow::Result<wgpu::CommandBuffer> {
        self.encode_barrier(false, from_transfer_dst)
    }

    fn encode_barrier(&self, acquire: bool, from_transfer_dst: bool) -> anyhow::Result<wgpu::CommandBuffer> {
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some(if acquire {
                "dmabuf_acquire_barrier"
            } else {
                "dmabuf_release_barrier"
            }),
        });
        // SAFETY: `self.texture` stays alive for the duration of the submission.
        let image = unsafe {
            self.texture
                .as_hal::<Vulkan>()
                .context("not a Vulkan texture")?
                .raw_handle()
        };
        let barrier = vk::ImageMemoryBarrier::default()
            .image(image)
            .subresource_range(vk::ImageSubresourceRange {
                aspect_mask: vk::ImageAspectFlags::COLOR,
                base_mip_level: 0,
                level_count: 1,
                base_array_layer: 0,
                layer_count: 1,
            });
        let (barrier, src_stage, dst_stage) = if acquire {
            (
                barrier
                    .old_layout(vk::ImageLayout::GENERAL)
                    .new_layout(vk::ImageLayout::COLOR_ATTACHMENT_OPTIMAL)
                    .src_queue_family_index(self.foreign_family)
                    .dst_queue_family_index(self.queue_family)
                    .dst_access_mask(
                        vk::AccessFlags::COLOR_ATTACHMENT_READ
                            | vk::AccessFlags::COLOR_ATTACHMENT_WRITE,
                    ),
                vk::PipelineStageFlags::TOP_OF_PIPE,
                vk::PipelineStageFlags::COLOR_ATTACHMENT_OUTPUT,
            )
        } else if from_transfer_dst {
            (
                barrier
                    .old_layout(vk::ImageLayout::TRANSFER_DST_OPTIMAL)
                    .new_layout(vk::ImageLayout::GENERAL)
                    .src_queue_family_index(self.queue_family)
                    .dst_queue_family_index(self.foreign_family)
                    .src_access_mask(vk::AccessFlags::TRANSFER_WRITE),
                vk::PipelineStageFlags::TRANSFER,
                vk::PipelineStageFlags::BOTTOM_OF_PIPE,
            )
        } else {
            (
                barrier
                    .old_layout(vk::ImageLayout::COLOR_ATTACHMENT_OPTIMAL)
                    .new_layout(vk::ImageLayout::GENERAL)
                    .src_queue_family_index(self.queue_family)
                    .dst_queue_family_index(self.foreign_family)
                    .src_access_mask(vk::AccessFlags::COLOR_ATTACHMENT_WRITE),
                vk::PipelineStageFlags::COLOR_ATTACHMENT_OUTPUT,
                vk::PipelineStageFlags::BOTTOM_OF_PIPE,
            )
        };
        // SAFETY: `self.device` stays alive while `hal` is borrowed.
        let raw = unsafe { self.device.as_hal::<Vulkan>() }
            .context("not a Vulkan device")?
            .raw_device()
            .clone();
        // SAFETY: records a single layout/ownership barrier outside any render pass.
        unsafe {
            encoder.as_hal_mut::<Vulkan, _, _>(|encoder| {
                let encoder = encoder.context("not a Vulkan encoder")?;
                raw.cmd_pipeline_barrier(
                    encoder.raw_handle(),
                    src_stage,
                    dst_stage,
                    vk::DependencyFlags::empty(),
                    &[],
                    &[],
                    &[barrier],
                );
                anyhow::Ok(())
            })?;
        }
        Ok(encoder.finish())
    }

    /// Submits `command_buffers` in a single Vulkan queue submission, attaching a
    /// `VK_KHR_external_semaphore_fd` (`SYNC_FD`) signal semaphore when available so KMS can
    /// synchronize asynchronously in kernel.
    pub fn submit_with_sync_fd(
        &self,
        command_buffers: impl IntoIterator<Item = wgpu::CommandBuffer>,
        on_done: Option<Box<dyn FnOnce() + Send>>,
    ) -> anyhow::Result<(wgpu::SubmissionIndex, Option<OwnedFd>)> {
        // SAFETY: `self.device` stays alive while `hal` is borrowed.
        let (raw, sem_ext) = {
            let hal = unsafe { self.device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
            let raw = hal.raw_device().clone();
            let sem_ext = hal
                .enabled_device_extensions()
                .contains(&khr::external_semaphore_fd::NAME)
                .then(|| {
                    khr::external_semaphore_fd::Device::new(
                        hal.shared_instance().raw_instance(),
                        &raw,
                    )
                });
            (raw, sem_ext)
        };

        let export_sem = sem_ext.as_ref().and_then(|_| {
            let mut export_info = vk::ExportSemaphoreCreateInfo::default()
                .handle_types(vk::ExternalSemaphoreHandleTypeFlags::SYNC_FD);
            let sem_info = vk::SemaphoreCreateInfo::default().push_next(&mut export_info);
            // SAFETY: `raw` is live and `VK_KHR_external_semaphore_fd` is enabled.
            let sem = unsafe { raw.create_semaphore(&sem_info, None) }.ok()?;
            // SAFETY: `self.queue` is a Vulkan queue on `self.device`.
            let attached = unsafe {
                if let Some(hal_q) = self.queue.as_hal::<Vulkan>() {
                    hal_q.add_signal_semaphore(sem, None);
                    true
                } else {
                    false
                }
            };
            if attached {
                Some(sem)
            } else {
                // SAFETY: `sem` was never submitted.
                unsafe { raw.destroy_semaphore(sem, None) };
                None
            }
        });

        let keep_alive = Arc::clone(&self.texture);
        let index = self.queue.submit(command_buffers);

        let sync_fd = match (export_sem, sem_ext.as_ref()) {
            (Some(sem), Some(ext_sem)) => {
                let fd_info = vk::SemaphoreGetFdInfoKHR::default()
                    .semaphore(sem)
                    .handle_type(vk::ExternalSemaphoreHandleTypeFlags::SYNC_FD);
                // SAFETY: `sem` has a pending signal operation from `queue.submit` above.
                match unsafe { ext_sem.get_semaphore_fd(&fd_info) } {
                    Ok(fd) if fd >= 0 => {
                        // SAFETY: `vkGetSemaphoreFdKHR` transfers ownership of the new sync_file fd.
                        Some(unsafe { OwnedFd::from_raw_fd(fd) })
                    }
                    Ok(_) => None,
                    Err(err) => {
                        log::debug!("exporting DRM sync_file fd failed, falling back to poll: {err}");
                        None
                    }
                }
            }
            _ => None,
        };

        let raw_cleanup = raw;
        let device_alive = Arc::clone(&self.device);
        self.queue.on_submitted_work_done(move || {
            if let Some(on_done) = on_done {
                on_done();
            }
            if let Some(sem) = export_sem {
                // SAFETY: `device_alive` keeps `raw_cleanup` valid and the GPU finished this submit.
                unsafe { raw_cleanup.destroy_semaphore(sem, None) };
            }
            drop(keep_alive);
            drop(device_alive);
        });
        Ok((index, sync_fd))
    }
}

pub(crate) fn wrap_vk_image(
    device: &wgpu::Device, image: vk::Image, memory: vk::DeviceMemory,
    width: u32, height: u32, format: wgpu::TextureFormat, sampleable: bool, label: &'static str,
) -> anyhow::Result<wgpu::Texture> {
    let extent = wgpu::Extent3d { width, height, depth_or_array_layers: 1 };
    let mut hal_usage = wgpu::TextureUses::COLOR_TARGET
        | wgpu::TextureUses::COPY_SRC
        | wgpu::TextureUses::COPY_DST;
    let mut wgpu_usage = wgpu::TextureUsages::RENDER_ATTACHMENT
        | wgpu::TextureUsages::COPY_SRC
        | wgpu::TextureUsages::COPY_DST;
    if sampleable {
        hal_usage |= wgpu::TextureUses::RESOURCE;
        wgpu_usage |= wgpu::TextureUsages::TEXTURE_BINDING;
    }
    // SAFETY: `image` and `memory` match the descriptor and transfer ownership to wgpu.
    let hal_texture = {
        let hal = unsafe { device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
        unsafe {
            hal.texture_from_raw(
                image,
                &wgpu::hal::TextureDescriptor {
                    label: Some(label),
                    size: extent,
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format,
                    usage: hal_usage,
                    memory_flags: wgpu::hal::MemoryFlags::empty(),
                    view_formats: Vec::new(),
                },
                None,
                TextureMemory::Dedicated(memory),
            )
        }
    };
    // SAFETY: `hal_texture` belongs to `device` and matches the descriptor.
    Ok(unsafe {
        device.create_texture_from_hal::<Vulkan>(
            hal_texture,
            &wgpu::TextureDescriptor {
                label: Some(label),
                size: extent,
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format,
                usage: wgpu_usage,
                view_formats: &[],
            },
        )
    })
}

pub(crate) fn initialize_color_target(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    texture: &wgpu::Texture,
) {
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.transition_resources(
        std::iter::empty(),
        std::iter::once(wgpu::TextureTransition {
            texture,
            selector: None,
            state: wgpu::TextureUses::COLOR_TARGET,
        }),
    );
    queue.submit([encoder.finish()]);
}
