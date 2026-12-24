// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The pixel formats of clients that KGX draws.

use ash::vk;
use kgx::SurfaceAlpha;
use smithay::backend::allocator::Fourcc;

/// How the pixels of a client map to the GPU. All of them have four bytes per pixel.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct PixelFormat {
    pub(crate) fourcc: Fourcc,
    pub(crate) wgpu: wgpu::TextureFormat,
    pub(crate) vulkan: vk::Format,
    pub(crate) alpha: SurfaceAlpha,
}

pub(crate) const BYTES_PER_PIXEL: usize = 4;

/// DRM names the channels from the highest bit of a little-endian word, so `ARGB` is `BGRA` in
/// memory.
pub(crate) const FORMATS: [PixelFormat; 4] = [
    PixelFormat {
        fourcc: Fourcc::Argb8888,
        wgpu: wgpu::TextureFormat::Bgra8Unorm,
        vulkan: vk::Format::B8G8R8A8_UNORM,
        alpha: SurfaceAlpha::Premultiplied,
    },
    PixelFormat {
        fourcc: Fourcc::Xrgb8888,
        wgpu: wgpu::TextureFormat::Bgra8Unorm,
        vulkan: vk::Format::B8G8R8A8_UNORM,
        alpha: SurfaceAlpha::Opaque,
    },
    PixelFormat {
        fourcc: Fourcc::Abgr8888,
        wgpu: wgpu::TextureFormat::Rgba8Unorm,
        vulkan: vk::Format::R8G8B8A8_UNORM,
        alpha: SurfaceAlpha::Premultiplied,
    },
    PixelFormat {
        fourcc: Fourcc::Xbgr8888,
        wgpu: wgpu::TextureFormat::Rgba8Unorm,
        vulkan: vk::Format::R8G8B8A8_UNORM,
        alpha: SurfaceAlpha::Opaque,
    },
];

pub(crate) fn pixel_format(fourcc: Fourcc) -> Option<PixelFormat> {
    FORMATS.into_iter().find(|format| format.fourcc == fourcc)
}
