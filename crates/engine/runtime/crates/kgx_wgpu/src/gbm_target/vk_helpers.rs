// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Low-level Vulkan helpers for DRM format modifier queries and dma-buf image import.

use std::os::fd::{AsFd as _, AsRawFd as _, BorrowedFd, IntoRawFd as _};

use anyhow::Context as _;
use ash::{ext, khr, vk};
use wgpu::hal::vulkan::Api as Vulkan;

use super::{DRM_FORMAT_MOD_LINEAR, DmabufPlane, HANDLE_TYPE};

/// Returns the DRM format modifiers that `device` can import as a `RENDER_ATTACHMENT` dma-buf
/// for `format`, ordered with hardware-optimal modifiers first and `DRM_FORMAT_MOD_LINEAR` last
/// as a clean fallback.
pub fn renderable_drm_modifiers(device: &wgpu::Device, format: wgpu::TextureFormat) -> Vec<u64> {
    let Ok(vk_format) = to_vk_format(format) else {
        return Vec::new();
    };
    // SAFETY: `device` stays alive for the lifetime of `hal`.
    let Some(hal) = (unsafe { device.as_hal::<Vulkan>() }) else {
        return Vec::new();
    };
    let enabled = hal.enabled_device_extensions();
    if !enabled.contains(&khr::external_memory_fd::NAME)
        || !enabled.contains(&ext::external_memory_dma_buf::NAME)
    {
        return Vec::new();
    }
    if !enabled.contains(&ext::image_drm_format_modifier::NAME) {
        return vec![DRM_FORMAT_MOD_LINEAR];
    }

    let instance = hal.shared_instance().raw_instance();
    let physical = hal.raw_physical_device();
    let count = {
        let mut list = vk::DrmFormatModifierPropertiesListEXT::default();
        let mut props = vk::FormatProperties2::default().push_next(&mut list);
        // SAFETY: `VK_EXT_image_drm_format_modifier` is enabled.
        unsafe { instance.get_physical_device_format_properties2(physical, vk_format, &mut props) };
        list.drm_format_modifier_count as usize
    };
    if count == 0 {
        return vec![DRM_FORMAT_MOD_LINEAR];
    }
    let mut modifiers = vec![vk::DrmFormatModifierPropertiesEXT::default(); count];
    {
        let mut list = vk::DrmFormatModifierPropertiesListEXT::default()
            .drm_format_modifier_properties(&mut modifiers);
        let mut props = vk::FormatProperties2::default().push_next(&mut list);
        // SAFETY: `modifiers` has room for `count` items.
        unsafe { instance.get_physical_device_format_properties2(physical, vk_format, &mut props) };
    }

    let needed_features =
        vk::FormatFeatureFlags::COLOR_ATTACHMENT | vk::FormatFeatureFlags::COLOR_ATTACHMENT_BLEND;
    let mut optimal = Vec::new();
    let mut has_linear = false;
    for entry in modifiers {
        if !entry
            .drm_format_modifier_tiling_features
            .contains(needed_features)
        {
            continue;
        }
        if !is_importable_render_modifier(
            instance,
            physical,
            vk_format,
            entry.drm_format_modifier,
        ) {
            continue;
        }
        if entry.drm_format_modifier == DRM_FORMAT_MOD_LINEAR {
            has_linear = true;
        } else {
            optimal.push(entry.drm_format_modifier);
        }
    }
    if has_linear {
        optimal.push(DRM_FORMAT_MOD_LINEAR);
    }
    optimal
}

fn is_importable_render_modifier(
    instance: &ash::Instance,
    physical: vk::PhysicalDevice,
    format: vk::Format,
    modifier: u64,
) -> bool {
    let mut drm = vk::PhysicalDeviceImageDrmFormatModifierInfoEXT::default()
        .drm_format_modifier(modifier)
        .sharing_mode(vk::SharingMode::EXCLUSIVE);
    let mut external =
        vk::PhysicalDeviceExternalImageFormatInfo::default().handle_type(HANDLE_TYPE);
    let info = vk::PhysicalDeviceImageFormatInfo2::default()
        .format(format)
        .ty(vk::ImageType::TYPE_2D)
        .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
        .usage(
            vk::ImageUsageFlags::COLOR_ATTACHMENT
                | vk::ImageUsageFlags::TRANSFER_SRC
                | vk::ImageUsageFlags::TRANSFER_DST,
        )
        .push_next(&mut drm)
        .push_next(&mut external);
    let mut ext_props = vk::ExternalImageFormatProperties::default();
    let mut props = vk::ImageFormatProperties2::default().push_next(&mut ext_props);
    // SAFETY: extensions are enabled on this device.
    let ok = unsafe {
        instance.get_physical_device_image_format_properties2(physical, &info, &mut props)
    };
    ok.is_ok()
        && ext_props
            .external_memory_properties
            .external_memory_features
            .contains(vk::ExternalMemoryFeatureFlags::IMPORTABLE)
}

pub(crate) fn to_vk_format(format: wgpu::TextureFormat) -> anyhow::Result<vk::Format> {
    match format {
        wgpu::TextureFormat::Bgra8Unorm => Ok(vk::Format::B8G8R8A8_UNORM),
        wgpu::TextureFormat::Rgba8Unorm => Ok(vk::Format::R8G8B8A8_UNORM),
        other => anyhow::bail!("unsupported dma-buf render target format {other:?}"),
    }
}

pub(crate) fn is_sampleable_render_target(
    instance: &ash::Instance,
    physical: vk::PhysicalDevice,
    format: vk::Format,
    modifier: u64,
    use_explicit_modifier: bool,
) -> bool {
    let required_features = vk::FormatFeatureFlags::SAMPLED_IMAGE
        | vk::FormatFeatureFlags::SAMPLED_IMAGE_FILTER_LINEAR
        | vk::FormatFeatureFlags::COLOR_ATTACHMENT;
    if use_explicit_modifier {
        let count = {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default();
            let mut props = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: `VK_EXT_image_drm_format_modifier` is enabled.
            unsafe { instance.get_physical_device_format_properties2(physical, format, &mut props) };
            list.drm_format_modifier_count as usize
        };
        if count == 0 {
            return false;
        }
        let mut modifiers = vec![vk::DrmFormatModifierPropertiesEXT::default(); count];
        {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default()
                .drm_format_modifier_properties(&mut modifiers);
            let mut props = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: `modifiers` has room for `count` items.
            unsafe { instance.get_physical_device_format_properties2(physical, format, &mut props) };
        }
        let has_features = modifiers.iter().any(|entry| {
            entry.drm_format_modifier == modifier
                && entry
                    .drm_format_modifier_tiling_features
                    .contains(required_features)
        });
        if !has_features {
            return false;
        }
        let mut drm = vk::PhysicalDeviceImageDrmFormatModifierInfoEXT::default()
            .drm_format_modifier(modifier)
            .sharing_mode(vk::SharingMode::EXCLUSIVE);
        let mut external =
            vk::PhysicalDeviceExternalImageFormatInfo::default().handle_type(HANDLE_TYPE);
        let info = vk::PhysicalDeviceImageFormatInfo2::default()
            .format(format)
            .ty(vk::ImageType::TYPE_2D)
            .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
            .usage(
                vk::ImageUsageFlags::COLOR_ATTACHMENT
                    | vk::ImageUsageFlags::TRANSFER_SRC
                    | vk::ImageUsageFlags::TRANSFER_DST
                    | vk::ImageUsageFlags::SAMPLED,
            )
            .push_next(&mut drm)
            .push_next(&mut external);
        let mut ext_props = vk::ExternalImageFormatProperties::default();
        let mut props = vk::ImageFormatProperties2::default().push_next(&mut ext_props);
        // SAFETY: extensions are enabled on this device.
        unsafe { instance.get_physical_device_image_format_properties2(physical, &info, &mut props) }
            .is_ok()
            && ext_props
                .external_memory_properties
                .external_memory_features
                .contains(vk::ExternalMemoryFeatureFlags::IMPORTABLE)
    } else {
        // SAFETY: `physical` belongs to `instance`.
        let props = unsafe { instance.get_physical_device_format_properties(physical, format) };
        props.linear_tiling_features.contains(required_features)
    }
}

pub(crate) fn create_render_image(
    raw: &ash::Device,
    vk_format: vk::Format,
    width: u32,
    height: u32,
    modifier: u64,
    planes: &[DmabufPlane<'_>],
    use_explicit_modifier: bool,
    sampleable: bool,
) -> anyhow::Result<vk::Image> {
    let layouts: Vec<_> = planes
        .iter()
        .map(|plane| vk::SubresourceLayout {
            offset: u64::from(plane.offset),
            row_pitch: u64::from(plane.stride),
            ..Default::default()
        })
        .collect();
    let mut explicit = vk::ImageDrmFormatModifierExplicitCreateInfoEXT::default()
        .drm_format_modifier(modifier)
        .plane_layouts(&layouts);
    let mut external = vk::ExternalMemoryImageCreateInfo::default().handle_types(HANDLE_TYPE);
    let mut usage = vk::ImageUsageFlags::COLOR_ATTACHMENT
        | vk::ImageUsageFlags::TRANSFER_SRC
        | vk::ImageUsageFlags::TRANSFER_DST;
    if sampleable {
        usage |= vk::ImageUsageFlags::SAMPLED;
    }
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
        .usage(usage)
        .sharing_mode(vk::SharingMode::EXCLUSIVE)
        .initial_layout(vk::ImageLayout::UNDEFINED)
        .push_next(&mut external);
    if use_explicit_modifier {
        info = info
            .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
            .push_next(&mut explicit);
    } else {
        info = info.tiling(vk::ImageTiling::LINEAR);
    }
    // SAFETY: parameters were validated for this device.
    unsafe { raw.create_image(&info, None) }.context("creating Vulkan dma-buf render target image")
}

pub(crate) fn bind_imported_memory(
    raw: &ash::Device,
    memory_fd: &khr::external_memory_fd::Device,
    memory_props: &vk::PhysicalDeviceMemoryProperties,
    image: vk::Image,
    fd: BorrowedFd<'_>,
) -> anyhow::Result<vk::DeviceMemory> {
    let mut fd_props = vk::MemoryFdPropertiesKHR::default();
    // SAFETY: `fd` is an open dma-buf and `image` belongs to `raw`.
    let reqs = unsafe {
        memory_fd
            .get_memory_fd_properties(HANDLE_TYPE, fd.as_raw_fd(), &mut fd_props)
            .context("querying dma-buf fd memory properties")?;
        raw.get_image_memory_requirements(image)
    };
    let available = fd_size(fd)?;
    anyhow::ensure!(
        reqs.size <= available,
        "render image requires {} bytes, dma-buf provides {available}",
        reqs.size
    );
    let types = reqs.memory_type_bits & fd_props.memory_type_bits;
    let memory_type = (0..memory_props.memory_type_count)
        .find(|idx| (types & (1 << idx)) != 0)
        .context("no Vulkan memory type compatible with dma-buf render target")?;

    let dup_fd = fd.try_clone_to_owned()?;
    let mut import = vk::ImportMemoryFdInfoKHR::default()
        .handle_type(HANDLE_TYPE)
        .fd(dup_fd.as_raw_fd());
    let mut dedicated = vk::MemoryDedicatedAllocateInfo::default().image(image);
    let alloc = vk::MemoryAllocateInfo::default()
        .allocation_size(reqs.size)
        .memory_type_index(memory_type)
        .push_next(&mut import)
        .push_next(&mut dedicated);
    // SAFETY: transfers `dup_fd` ownership to Vulkan only on allocation success.
    unsafe {
        let memory = raw
            .allocate_memory(&alloc, None)
            .context("importing dma-buf memory for render target")?;
        let _ = dup_fd.into_raw_fd();
        if let Err(err) = raw.bind_image_memory(image, memory, 0) {
            raw.free_memory(memory, None);
            return Err(err).context("binding dma-buf render target memory");
        }
        Ok(memory)
    }
}

pub(crate) fn single_plane_fd<'a>(planes: &'a [DmabufPlane<'a>]) -> anyhow::Result<BorrowedFd<'a>> {
    let first = planes[0].fd;
    let first_id = fd_inode(first)?;
    for plane in &planes[1..] {
        anyhow::ensure!(
            fd_inode(plane.fd)? == first_id,
            "disjoint multi-fd dma-buf render targets are not supported"
        );
    }
    Ok(first)
}

fn fd_inode(fd: BorrowedFd<'_>) -> anyhow::Result<(u64, u64)> {
    use std::os::unix::fs::MetadataExt as _;
    let metadata = std::fs::File::from(fd.try_clone_to_owned()?).metadata()?;
    Ok((metadata.dev(), metadata.ino()))
}

fn fd_size(fd: BorrowedFd<'_>) -> anyhow::Result<u64> {
    use std::io::Seek as _;
    let mut file = std::fs::File::from(fd.as_fd().try_clone_to_owned()?);
    file.seek(std::io::SeekFrom::End(0))
        .context("seeking dma-buf size")
}
