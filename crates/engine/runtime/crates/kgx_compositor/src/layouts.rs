// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the Vulkan driver says about dma-bufs.

use ash::vk;

use crate::formats::{FORMATS, PixelFormat};

pub(crate) const HANDLE_TYPE: vk::ExternalMemoryHandleTypeFlags =
    vk::ExternalMemoryHandleTypeFlags::DMA_BUF_EXT;

/// A layout of pixels the driver can sample.
pub(crate) struct Layout {
    pub(crate) format: PixelFormat,
    pub(crate) modifier: u64,
    pub(crate) planes: u32,
    pub(crate) max_size: (u32, u32),
}

/// The modifiers of each format that the driver samples and imports.
pub(crate) fn layouts(instance: &ash::Instance, physical: vk::PhysicalDevice) -> Vec<Layout> {
    let allow_intel_ccs = std::env::var("KGX_DRM_ALLOW_INTEL_CCS").is_ok_and(|v| v == "1");
    let mut layouts = Vec::new();
    for format in FORMATS {
        let count = {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default();
            let mut properties = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: the driver has the extension of the chained structure.
            unsafe {
                instance.get_physical_device_format_properties2(
                    physical,
                    format.vulkan,
                    &mut properties,
                );
            }
            list.drm_format_modifier_count as usize
        };
        let mut modifiers = vec![vk::DrmFormatModifierPropertiesEXT::default(); count];
        {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default()
                .drm_format_modifier_properties(&mut modifiers);
            let mut properties = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: as above; the list has room for the count the driver gave.
            unsafe {
                instance.get_physical_device_format_properties2(
                    physical,
                    format.vulkan,
                    &mut properties,
                );
            }
        }
        for modifier in modifiers {
            // Intel multi-plane CCS modifiers (vendor 0x01, planes > 1) can produce corrupted
            // tiles when imported from OpenGL/EGL clients into Vulkan ANV; prefer single-plane
            // tiled/linear layouts instead.
            let is_intel_ccs = (modifier.drm_format_modifier >> 56) == 0x01
                && modifier.drm_format_modifier_plane_count > 1;
            if is_intel_ccs && !allow_intel_ccs {
                continue;
            }
            let samples = modifier.drm_format_modifier_tiling_features.contains(
                vk::FormatFeatureFlags::SAMPLED_IMAGE
                    | vk::FormatFeatureFlags::SAMPLED_IMAGE_FILTER_LINEAR,
            );
            if !samples {
                continue;
            }
            if let Some(max_size) = importable_size(
                instance,
                physical,
                format.vulkan,
                modifier.drm_format_modifier,
            ) {
                layouts.push(Layout {
                    format,
                    modifier: modifier.drm_format_modifier,
                    planes: modifier.drm_format_modifier_plane_count,
                    max_size,
                });
            }
        }
    }
    layouts
}

/// The largest image of this layout that can be imported, or nothing when none can.
fn importable_size(
    instance: &ash::Instance,
    physical: vk::PhysicalDevice,
    format: vk::Format,
    modifier: u64,
) -> Option<(u32, u32)> {
    let mut drm = vk::PhysicalDeviceImageDrmFormatModifierInfoEXT::default()
        .drm_format_modifier(modifier)
        .sharing_mode(vk::SharingMode::EXCLUSIVE);
    let mut external =
        vk::PhysicalDeviceExternalImageFormatInfo::default().handle_type(HANDLE_TYPE);
    let info = vk::PhysicalDeviceImageFormatInfo2::default()
        .format(format)
        .ty(vk::ImageType::TYPE_2D)
        .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
        .usage(vk::ImageUsageFlags::SAMPLED)
        .push_next(&mut drm)
        .push_next(&mut external);
    let mut external_properties = vk::ExternalImageFormatProperties::default();
    let mut properties = vk::ImageFormatProperties2::default().push_next(&mut external_properties);
    // SAFETY: the driver has the extensions of the chained structures.
    unsafe {
        instance.get_physical_device_image_format_properties2(physical, &info, &mut properties)
    }
    .ok()?;
    let max = properties.image_format_properties.max_extent;
    external_properties
        .external_memory_properties
        .external_memory_features
        .contains(vk::ExternalMemoryFeatureFlags::IMPORTABLE)
        .then_some((max.width, max.height))
}

/// The device node clients should allocate on.
pub(crate) fn render_node(
    instance: &ash::Instance,
    physical: vk::PhysicalDevice,
) -> Option<libc::dev_t> {
    let mut drm = vk::PhysicalDeviceDrmPropertiesEXT::default();
    let mut properties = vk::PhysicalDeviceProperties2::default().push_next(&mut drm);
    // SAFETY: the driver has the extension of the chained structure.
    unsafe { instance.get_physical_device_properties2(physical, &mut properties) };
    if drm.has_render != vk::TRUE {
        return None;
    }
    Some(libc::makedev(
        u32::try_from(drm.render_major).ok()?,
        u32::try_from(drm.render_minor).ok()?,
    ))
}
