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
const USEFUL: [&CStr; 2] = [
    ext::queue_family_foreign::NAME,
    ext::physical_device_drm::NAME,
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
