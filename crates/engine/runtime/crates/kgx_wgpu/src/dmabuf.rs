// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Devices that can take the buffers of other programs (dma-bufs), for windows that show them.

use std::ffi::CStr;

use anyhow::Context as _;
use ash::{ext, khr, vk};
use wgpu::hal::vulkan::Api as Vulkan;

/// What the import of tiled dma-bufs needs of the device. wgpu asks for the first two itself.
const NEEDED: [&CStr; 3] = [
    khr::external_memory_fd::NAME,
    ext::external_memory_dma_buf::NAME,
    ext::image_drm_format_modifier::NAME,
];
const USEFUL: [&CStr; 3] = [
    ext::queue_family_foreign::NAME,
    ext::physical_device_drm::NAME,
    khr::external_semaphore_fd::NAME,
];

/// The extensions for the import of dma-bufs that a device was opened with, or nothing when it
/// cannot import them.
pub fn dmabuf_extensions(device: &wgpu::Device) -> Option<Vec<&'static CStr>> {
    // SAFETY: the device is only read, and outlives the guard.
    let hal = unsafe { device.as_hal::<Vulkan>() }?;
    let enabled = hal.enabled_device_extensions();
    if !NEEDED.iter().all(|name| enabled.contains(name)) {
        return None;
    }
    let all = NEEDED.into_iter().chain(USEFUL);
    Some(all.filter(|name| enabled.contains(name)).collect())
}

/// Opens the device wgpu would open, one that imports dma-bufs if the driver can.
pub(crate) async fn open_device(
    adapter: &wgpu::Adapter,
    descriptor: &wgpu::DeviceDescriptor<'static>,
) -> anyhow::Result<(wgpu::Device, wgpu::Queue)> {
    if let Some(extensions) = supported(adapter) {
        match open_vulkan(adapter, descriptor, &extensions) {
            Ok(opened) => return Ok(opened),
            Err(error) => log::warn!("no dma-buf import: {error:#}"),
        }
    }
    adapter
        .request_device(descriptor)
        .await
        .map_err(|error| anyhow::anyhow!("Failed to create wgpu device: {error}"))
}

/// The extensions to turn on, or nothing when the driver lacks one.
fn supported(adapter: &wgpu::Adapter) -> Option<Vec<&'static CStr>> {
    // SAFETY: the adapter is only read, and outlives the guard.
    let hal = unsafe { adapter.as_hal::<Vulkan>() }?;
    let capabilities = hal.physical_device_capabilities();
    if capabilities.properties().api_version < vk::API_VERSION_1_2 {
        // Before 1.2, format modifiers need more extensions. No driver with them is that old.
        return None;
    }
    let missing = NEEDED
        .iter()
        .find(|name| !capabilities.supports_extension(name));
    if let Some(missing) = missing {
        log::info!("no dma-buf import: the Vulkan driver lacks {missing:?}");
        return None;
    }
    let all = NEEDED.into_iter().chain(USEFUL);
    Some(
        all.filter(|name| capabilities.supports_extension(name))
            .collect(),
    )
}

fn open_vulkan(
    adapter: &wgpu::Adapter,
    descriptor: &wgpu::DeviceDescriptor<'static>,
    extensions: &[&'static CStr],
) -> anyhow::Result<(wgpu::Device, wgpu::Queue)> {
    let open = {
        // SAFETY: the adapter is only read, and outlives the guard.
        let hal = unsafe { adapter.as_hal::<Vulkan>() }.context("not a Vulkan adapter")?;
        // SAFETY: the callback only adds extensions, and `supported` has checked that the driver
        // has them.
        unsafe {
            hal.open_with_callback(
                descriptor.required_features,
                &descriptor.required_limits,
                &descriptor.memory_hints,
                Some(Box::new(|arguments| {
                    for &extension in extensions {
                        if !arguments.extensions.contains(&extension) {
                            arguments.extensions.push(extension);
                        }
                    }
                })),
            )
        }
        .context("opening the Vulkan device")?
    };
    // SAFETY: the device was opened from this adapter with the features of this descriptor.
    unsafe { adapter.create_device_from_hal::<Vulkan>(open, descriptor) }
        .context("handing the Vulkan device to wgpu")
}

/// Returns `true` if `adapter` is a Vulkan device whose DRM primary or render node matches
/// `(major, minor)`.
pub(crate) fn adapter_matches_drm_node(
    adapter: &wgpu::Adapter,
    major: i64,
    minor: i64,
) -> bool {
    // SAFETY: `adapter` stays alive for the lifetime of `hal`.
    let Some(hal) = (unsafe { adapter.as_hal::<Vulkan>() }) else {
        return false;
    };
    if !hal
        .physical_device_capabilities()
        .supports_extension(ext::physical_device_drm::NAME)
    {
        return false;
    }
    let instance = hal.shared_instance().raw_instance();
    let physical = hal.raw_physical_device();
    let mut drm = vk::PhysicalDeviceDrmPropertiesEXT::default();
    let mut props = vk::PhysicalDeviceProperties2::default().push_next(&mut drm);
    // SAFETY: `VK_EXT_physical_device_drm` support was verified above.
    unsafe { instance.get_physical_device_properties2(physical, &mut props) };
    let primary_match = drm.has_primary == vk::TRUE
        && drm.primary_major == major
        && drm.primary_minor == minor;
    let render_match = drm.has_render == vk::TRUE
        && drm.render_major == major
        && drm.render_minor == minor;
    primary_match || render_match
}

/// Returns the `(major, minor)` of the DRM render (or primary) node backing `device`, when
/// `VK_EXT_physical_device_drm` is enabled.
pub fn drm_device_node(device: &wgpu::Device) -> Option<(i64, i64)> {
    // SAFETY: `device` stays alive for the lifetime of `hal`.
    let hal = unsafe { device.as_hal::<Vulkan>() }?;
    if !hal
        .enabled_device_extensions()
        .contains(&ext::physical_device_drm::NAME)
    {
        return None;
    }
    let instance = hal.shared_instance().raw_instance();
    let physical = hal.raw_physical_device();
    let mut drm = vk::PhysicalDeviceDrmPropertiesEXT::default();
    let mut props = vk::PhysicalDeviceProperties2::default().push_next(&mut drm);
    // SAFETY: `VK_EXT_physical_device_drm` is enabled on this device.
    unsafe { instance.get_physical_device_properties2(physical, &mut props) };
    if drm.has_primary == vk::TRUE {
        Some((drm.primary_major, drm.primary_minor))
    } else if drm.has_render == vk::TRUE {
        Some((drm.render_major, drm.render_minor))
    } else {
        None
    }
}
