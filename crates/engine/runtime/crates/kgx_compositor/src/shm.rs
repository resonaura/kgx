// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Shared-memory buffers: copied to the GPU, only where the client damaged them.

use std::sync::Arc;

use anyhow::Context as _;
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::wayland::shm::{shm_format_to_fourcc, with_buffer_contents};

use crate::buffers::PixelRect;
use crate::formats::{BYTES_PER_PIXEL, PixelFormat, pixel_format};

/// Pixels on their way to the GPU: a part of a buffer, its rows packed tightly.
struct Upload {
    format: PixelFormat,
    size: (u32, u32),
    part: PixelRect,
    pixels: Vec<u8>,
}

/// Copies `buffer` into a texture. `previous` is written again when it fits, and then only
/// `damage` of it.
pub(crate) fn upload(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    buffer: &WlBuffer,
    previous: Option<&Arc<wgpu::Texture>>,
    damage: Option<PixelRect>,
) -> anyhow::Result<(Arc<wgpu::Texture>, PixelFormat)> {
    let max_size = device.limits().max_texture_dimension_2d;
    let upload = with_buffer_contents(buffer, |pool, pool_size, data| {
        let format = shm_format_to_fourcc(data.format)
            .and_then(pixel_format)
            .with_context(|| format!("unsupported format {:?}", data.format))?;
        let size = (u32::try_from(data.width)?, u32::try_from(data.height)?);
        anyhow::ensure!(
            size.0 > 0 && size.1 > 0 && size.0 <= max_size && size.1 <= max_size,
            "a buffer of {}x{} does not fit a texture",
            size.0,
            size.1
        );
        let whole = PixelRect::of_size(size);
        let reused = previous.is_some_and(|texture| {
            texture_size(texture) == size && texture.format() == format.wgpu
        });
        let part = if reused {
            damage.unwrap_or_default().clamped(size)
        } else {
            whole
        };

        let offset = usize::try_from(data.offset)?;
        let stride = usize::try_from(data.stride)?;
        let row = part.width as usize * BYTES_PER_PIXEL;
        let mut pixels: Vec<u8> = Vec::with_capacity(row * part.height as usize);
        for y in part.y..part.y + part.height {
            let start = offset + y as usize * stride + part.x as usize * BYTES_PER_PIXEL;
            anyhow::ensure!(start + row <= pool_size, "the buffer leaves its pool");
            let filled = pixels.len();
            // SAFETY: the source is inside the pool, which stays mapped during this call; the
            // target is spare capacity, reserved above. The client may write to the pool at the
            // same time, so no reference to it is made. A pool that shrank raises SIGBUS, which
            // Smithay turns into an error.
            unsafe {
                std::ptr::copy_nonoverlapping(
                    pool.add(start),
                    pixels.as_mut_ptr().add(filled),
                    row,
                );
                pixels.set_len(filled + row);
            }
        }
        anyhow::Ok(Upload {
            format,
            size,
            part,
            pixels,
        })
    })
    .context("reading a shared-memory buffer")??;

    let texture = match previous {
        Some(texture)
            if texture_size(texture) == upload.size && texture.format() == upload.format.wgpu =>
        {
            Arc::clone(texture)
        }
        _ => Arc::new(device.create_texture(&wgpu::TextureDescriptor {
            label: Some("client shared memory"),
            size: extent(upload.size),
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: upload.format.wgpu,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        })),
    };
    if !upload.pixels.is_empty() {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &texture,
                mip_level: 0,
                origin: wgpu::Origin3d {
                    x: upload.part.x,
                    y: upload.part.y,
                    z: 0,
                },
                aspect: wgpu::TextureAspect::All,
            },
            &upload.pixels,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(upload.part.width * BYTES_PER_PIXEL as u32),
                rows_per_image: None,
            },
            extent((upload.part.width, upload.part.height)),
        );
    }
    Ok((texture, upload.format))
}

fn texture_size(texture: &wgpu::Texture) -> (u32, u32) {
    (texture.width(), texture.height())
}

fn extent((width, height): (u32, u32)) -> wgpu::Extent3d {
    wgpu::Extent3d {
        width,
        height,
        depth_or_array_layers: 1,
    }
}
