// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Vulkan dma-buf allocation and fd export for smoke tests and virtual capture targets.

use std::os::fd::{FromRawFd as _, OwnedFd};
use std::sync::Arc;

use anyhow::Context as _;
use ash::{ext, khr, vk};
use wgpu::hal::vulkan::Api as Vulkan;

use super::vk_helpers::to_vk_format;
use super::{
    DRM_FORMAT_MOD_LINEAR, DmabufPlaneLayout, DmabufRenderTarget, HANDLE_TYPE,
    initialize_color_target, wrap_vk_image,
};

/// A Vulkan-allocated dma-buf render target paired with its exported dma-buf descriptor and
/// plane layout.
pub struct ExportedDmabuf {
    pub fd: OwnedFd,
    pub modifier: u64,
    pub plane: DmabufPlaneLayout,
    pub target: DmabufRenderTarget,
}

/// Allocates a linear `EXPORTABLE` dma-buf `VkImage` on `device` and exports its file descriptor.
pub fn export_dmabuf_target(
    device: &Arc<wgpu::Device>,
    queue: &Arc<wgpu::Queue>,
    width: u32,
    height: u32,
    format: wgpu::TextureFormat,
) -> anyhow::Result<ExportedDmabuf> {
    anyhow::ensure!(width > 0 && height > 0, "invalid size {width}x{height}");
    let vk_format = to_vk_format(format)?;

    // SAFETY: `device` outlives `hal`.
    let hal = unsafe { device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
    let enabled = hal.enabled_device_extensions();
    anyhow::ensure!(
        enabled.contains(&khr::external_memory_fd::NAME)
            && enabled.contains(&ext::external_memory_dma_buf::NAME),
        "Vulkan device lacks external dma-buf memory extensions"
    );
    let has_modifier_ext = enabled.contains(&ext::image_drm_format_modifier::NAME);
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

    let linear_mods = [DRM_FORMAT_MOD_LINEAR];
    let mut mod_list =
        vk::ImageDrmFormatModifierListCreateInfoEXT::default().drm_format_modifiers(&linear_mods);
    let mut external = vk::ExternalMemoryImageCreateInfo::default().handle_types(HANDLE_TYPE);
    let mut info = vk::ImageCreateInfo::default()
        .image_type(vk::ImageType::TYPE_2D)
        .format(vk_format)
        .extent(vk::Extent3D {
            width,
            height,
            depth: 1,
        })
        .mip_levels(1)
        .array_layers(1)
        .samples(vk::SampleCountFlags::TYPE_1)
        .usage(
            vk::ImageUsageFlags::COLOR_ATTACHMENT
                | vk::ImageUsageFlags::TRANSFER_SRC
                | vk::ImageUsageFlags::SAMPLED,
        )
        .sharing_mode(vk::SharingMode::EXCLUSIVE)
        .initial_layout(vk::ImageLayout::UNDEFINED)
        .push_next(&mut external);
    if has_modifier_ext {
        info = info
            .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
            .push_next(&mut mod_list);
    } else {
        info = info.tiling(vk::ImageTiling::LINEAR);
    }

    // SAFETY: `info` is valid for this device.
    let image = unsafe { raw.create_image(&info, None) }.context("creating exportable VkImage")?;
    // SAFETY: `image` was just created on `raw`.
    let reqs = unsafe { raw.get_image_memory_requirements(image) };
    let memory_type = (0..memory_props.memory_type_count)
        .find(|idx| {
            (reqs.memory_type_bits & (1 << idx)) != 0
                && memory_props.memory_types[*idx as usize]
                    .property_flags
                    .contains(vk::MemoryPropertyFlags::DEVICE_LOCAL)
        })
        .or_else(|| {
            (0..memory_props.memory_type_count)
                .find(|idx| (reqs.memory_type_bits & (1 << idx)) != 0)
        })
        .context("no compatible memory type for exportable dma-buf image")?;

    let mut export_info = vk::ExportMemoryAllocateInfo::default().handle_types(HANDLE_TYPE);
    let mut dedicated = vk::MemoryDedicatedAllocateInfo::default().image(image);
    let alloc_info = vk::MemoryAllocateInfo::default()
        .allocation_size(reqs.size)
        .memory_type_index(memory_type)
        .push_next(&mut export_info)
        .push_next(&mut dedicated);

    // SAFETY: allocates and binds memory; cleaned up on error.
    let memory = unsafe {
        match raw.allocate_memory(&alloc_info, None) {
            Ok(mem) => {
                if let Err(err) = raw.bind_image_memory(image, mem, 0) {
                    raw.free_memory(mem, None);
                    raw.destroy_image(image, None);
                    return Err(err).context("binding exportable dma-buf memory");
                }
                mem
            }
            Err(err) => {
                raw.destroy_image(image, None);
                return Err(err).context("allocating exportable dma-buf memory");
            }
        }
    };

    let get_fd_info = vk::MemoryGetFdInfoKHR::default()
        .memory(memory)
        .handle_type(HANDLE_TYPE);
    // SAFETY: `memory` was allocated with `DMA_BUF_EXT` export capability.
    let fd = match unsafe { memory_fd.get_memory_fd(&get_fd_info) } {
        Ok(raw_fd) => {
            // SAFETY: `vkGetMemoryFdKHR` returns a freshly owned fd.
            unsafe { OwnedFd::from_raw_fd(raw_fd) }
        }
        Err(err) => {
            // SAFETY: cleanup on error before handing ownership to wgpu.
            unsafe {
                raw.free_memory(memory, None);
                raw.destroy_image(image, None);
            }
            return Err(err).context("exporting dma-buf fd from Vulkan memory");
        }
    };

    let aspect = if has_modifier_ext {
        vk::ImageAspectFlags::MEMORY_PLANE_0_EXT
    } else {
        vk::ImageAspectFlags::COLOR
    };
    let subresource = vk::ImageSubresource {
        aspect_mask: aspect,
        mip_level: 0,
        array_layer: 0,
    };
    // SAFETY: `image` is linear or modifier plane 0 and bound.
    let layout = unsafe { raw.get_image_subresource_layout(image, subresource) };
    let plane = DmabufPlaneLayout {
        offset: u32::try_from(layout.offset).context("plane offset overflow")?,
        stride: u32::try_from(layout.row_pitch).context("plane stride overflow")?,
    };

    drop(hal);
    let texture = wrap_vk_image(
        device,
        image,
        memory,
        width,
        height,
        format,
        true,
        "exported dma-buf render target",
    )?;
    initialize_color_target(device, queue, &texture);

    let target = DmabufRenderTarget {
        device: Arc::clone(device),
        queue: Arc::clone(queue),
        texture: Arc::new(texture),
        width,
        height,
        format,
        modifier: DRM_FORMAT_MOD_LINEAR,
        queue_family,
        foreign_family,
        sampleable: true,
        painted: Default::default(),
    };
    target.release_to_foreign()?;
    Ok(ExportedDmabuf {
        fd,
        modifier: DRM_FORMAT_MOD_LINEAR,
        plane,
        target,
    })
}
