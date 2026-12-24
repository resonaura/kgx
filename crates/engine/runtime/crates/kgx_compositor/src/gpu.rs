// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The GPU device the buffers of clients go to.

use std::ffi::CStr;
use std::sync::Arc;

use kgx_wgpu::{WgpuContext, dmabuf_extensions};

/// The device that draws the windows of clients. Their pixels have to be on the same one.
#[derive(Clone)]
pub struct Gpu {
    pub(crate) device: Arc<wgpu::Device>,
    pub(crate) queue: Arc<wgpu::Queue>,
    /// Those that were turned on for the import of dma-bufs, when it can be done. Without them
    /// clients draw into shared memory.
    pub(crate) dmabuf_extensions: Option<Vec<&'static CStr>>,
}

impl Gpu {
    /// The device a window of KGX draws with. Nothing when the window has no such device.
    pub fn of(window: &kgx::Window) -> Option<Self> {
        let context = window.gpu_context()?;
        let context = context.downcast::<(Arc<wgpu::Device>, Arc<wgpu::Queue>)>();
        let (device, queue) = *context.ok()?;
        Some(Self::new(device, queue))
    }

    fn new(device: Arc<wgpu::Device>, queue: Arc<wgpu::Queue>) -> Self {
        let dmabuf_extensions = dmabuf_extensions(&device);
        Self {
            device,
            queue,
            dmabuf_extensions,
        }
    }
}

/// Opens a device for drawing without a window.
pub(crate) fn open_gpu() -> anyhow::Result<(WgpuContext, Gpu)> {
    let context = WgpuContext::new_offscreen()?;
    let gpu = Gpu::new(context.device.clone(), context.queue.clone());
    Ok((context, gpu))
}
