// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The GPU device the buffers of clients go to.

use std::ffi::CStr;
use std::sync::Arc;

use anyhow::Context as _;
use ash::{ext, khr, vk};
use kgx_wgpu::WgpuContext;
use wgpu::hal::vulkan::Api as Vulkan;

/// What the import of tiled dma-bufs needs of the device. wgpu asks for the first two itself.
const DMABUF_EXTENSIONS: [&CStr; 3] = [
    khr::external_memory_fd::NAME,
    ext::external_memory_dma_buf::NAME,
    ext::image_drm_format_modifier::NAME,
];

/// The device that draws the windows of clients. Their pixels have to be on the same one.
#[derive(Clone)]
pub struct Gpu {
    pub(crate) device: Arc<wgpu::Device>,
    pub(crate) queue: Arc<wgpu::Queue>,
    /// Those that were turned on for the import of dma-bufs, when it can be done.
    pub(crate) dmabuf_extensions: Option<Vec<&'static CStr>>,
}

impl Gpu {
    /// The device a window of KGX draws with. Clients draw into shared memory there, because the
    /// device was not opened with what dma-bufs need. Nothing when the window has no such device.
    pub fn of(window: &kgx::Window) -> Option<Self> {
        let context = window.gpu_context()?;
        let context = context.downcast::<(Arc<wgpu::Device>, Arc<wgpu::Queue>)>();
        let (device, queue) = *context.ok()?;
        Some(Self {
            device,
            queue,
            dmabuf_extensions: None,
        })
    }
}

/// Opens a device for drawing without a window, one that imports dma-bufs if the driver can.
pub fn open_gpu() -> anyhow::Result<(WgpuContext, Gpu)> {
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
        backends: wgpu::Backends::VULKAN | wgpu::Backends::GL,
        flags: wgpu::InstanceFlags::default(),
        backend_options: wgpu::BackendOptions::default(),
        memory_budget_thresholds: wgpu::MemoryBudgetThresholds::default(),
        display: None,
    });
    let adapter = kgx::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
        power_preference: wgpu::PowerPreference::HighPerformance,
        compatible_surface: None,
        force_fallback_adapter: false,
    }))
    .context("no GPU adapter for the compositor")?;

    let extensions = dmabuf_extensions(&adapter);
    let context =
        WgpuContext::with_device(instance, adapter, |adapter, descriptor| {
            match extensions.as_deref() {
                Some(extensions) => open_vulkan(adapter, descriptor, extensions),
                None => kgx::block_on(adapter.request_device(descriptor))
                    .context("creating the GPU device"),
            }
        })?;
    let gpu = Gpu {
        device: Arc::clone(&context.device),
        queue: Arc::clone(&context.queue),
        dmabuf_extensions: extensions,
    };
    Ok((context, gpu))
}

/// The extensions to turn on for the import of dma-bufs, or nothing when the driver lacks one.
fn dmabuf_extensions(adapter: &wgpu::Adapter) -> Option<Vec<&'static CStr>> {
    // SAFETY: the adapter is only read, and outlives the guard.
    let hal = unsafe { adapter.as_hal::<Vulkan>() }?;
    let capabilities = hal.physical_device_capabilities();
    if capabilities.properties().api_version < vk::API_VERSION_1_2 {
        // Before 1.2, format modifiers need more extensions. No driver with them is that old.
        return None;
    }
    if let Some(missing) = DMABUF_EXTENSIONS
        .into_iter()
        .find(|name| !capabilities.supports_extension(name))
    {
        log::warn!("no dma-buf import: the Vulkan driver lacks {missing:?}");
        return None;
    }
    let optional = [
        ext::queue_family_foreign::NAME,
        ext::physical_device_drm::NAME,
    ];
    Some(
        DMABUF_EXTENSIONS
            .into_iter()
            .chain(
                optional
                    .into_iter()
                    .filter(|name| capabilities.supports_extension(name)),
            )
            .collect(),
    )
}

/// Opens the device wgpu would open, with more extensions.
fn open_vulkan(
    adapter: &wgpu::Adapter,
    descriptor: &wgpu::DeviceDescriptor<'static>,
    extensions: &[&'static CStr],
) -> anyhow::Result<(wgpu::Device, wgpu::Queue)> {
    let open = {
        // SAFETY: the adapter is only read, and outlives the guard.
        let hal = unsafe { adapter.as_hal::<Vulkan>() }.context("not a Vulkan adapter")?;
        // SAFETY: the callback only adds extensions, and `dmabuf_extensions` has checked that the
        // driver has them.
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
