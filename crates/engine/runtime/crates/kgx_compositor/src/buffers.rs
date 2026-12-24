// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The buffers of clients as textures, and when a client gets a buffer back.

use std::collections::HashMap;
use std::num::NonZeroU64;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use anyhow::Context as _;
use kgx::{DevicePixels, SurfaceAlpha, SurfaceTexture, size};
use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::backend::ObjectId;
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::wayland::compositor::Damage;
use smithay::wayland::dmabuf::get_dmabuf;

use crate::dmabuf::DmabufImporter;
use crate::formats::pixel_format;
use crate::gpu::Gpu;
use crate::shm;

/// A rectangle of whole pixels in a buffer.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct PixelRect {
    pub(crate) x: u32,
    pub(crate) y: u32,
    pub(crate) width: u32,
    pub(crate) height: u32,
}

impl PixelRect {
    pub(crate) fn of_size((width, height): (u32, u32)) -> Self {
        Self {
            x: 0,
            y: 0,
            width,
            height,
        }
    }

    pub(crate) fn clamped(self, (width, height): (u32, u32)) -> Self {
        let (x, y) = (self.x.min(width), self.y.min(height));
        Self {
            x,
            y,
            width: self.width.min(width - x),
            height: self.height.min(height - y),
        }
    }

    /// The smallest rectangle around all damage of a commit. One rectangle, because a client may
    /// send any number of them. Clients damage "everything" with sizes up to `i32::MAX`. Without
    /// a scale, damage of the surface may be anywhere in the buffer.
    pub(crate) fn around(damage: &[Damage], scale: Option<i32>) -> Option<Self> {
        let edges = damage.iter().map(|damage| {
            let (x, y, width, height, scale) = match (damage, scale) {
                (Damage::Surface(rect), Some(scale)) => {
                    (rect.loc.x, rect.loc.y, rect.size.w, rect.size.h, scale)
                }
                (Damage::Surface(_), None) => (0, 0, i32::MAX, i32::MAX, 1),
                (Damage::Buffer(rect), _) => (rect.loc.x, rect.loc.y, rect.size.w, rect.size.h, 1),
            };
            let scale = i64::from(scale);
            let (x, y) = (i64::from(x), i64::from(y));
            let edge = |value: i64| (value * scale).clamp(0, i64::from(i32::MAX)) as u32;
            (
                edge(x),
                edge(y),
                edge(x + i64::from(width.max(0))),
                edge(y + i64::from(height.max(0))),
            )
        });
        edges
            .reduce(|a, b| (a.0.min(b.0), a.1.min(b.1), a.2.max(b.2), a.3.max(b.3)))
            .map(|(left, top, right, bottom)| Self {
                x: left,
                y: top,
                width: right - left,
                height: bottom - top,
            })
    }
}

/// What a surface shows.
pub(crate) struct Content {
    pub(crate) texture: Arc<wgpu::Texture>,
    pub(crate) alpha: SurfaceAlpha,
    /// Another one for every commit of a buffer, of any surface.
    version: NonZeroU64,
    /// The dma-buf the texture lives in. The client may not touch it until it is released.
    held: Option<WlBuffer>,
}

impl Content {
    /// For a scene.
    pub(crate) fn texture(&self) -> SurfaceTexture {
        SurfaceTexture {
            texture: self.texture.clone(),
            size: size(
                DevicePixels(self.texture.width() as i32),
                DevicePixels(self.texture.height() as i32),
            ),
            alpha: self.alpha,
            version: Some(self.version),
        }
    }
}

fn next_version() -> NonZeroU64 {
    static LAST: AtomicU64 = AtomicU64::new(0);
    NonZeroU64::MIN.saturating_add(LAST.fetch_add(1, Ordering::Relaxed))
}

struct Imported {
    texture: Arc<wgpu::Texture>,
    alpha: SurfaceAlpha,
    /// How many surfaces show it, or did in a frame that is not finished.
    holds: usize,
}

pub(crate) struct Buffers {
    device: Arc<wgpu::Device>,
    queue: Arc<wgpu::Queue>,
    importer: Option<DmabufImporter>,
    imported: HashMap<ObjectId, Imported>,
    /// dma-bufs no surface shows any more, waiting for the end of the frame.
    retired: Vec<WlBuffer>,
}

impl Buffers {
    pub(crate) fn new(gpu: &Gpu, importer: Option<DmabufImporter>) -> Self {
        Self {
            device: Arc::clone(&gpu.device),
            queue: Arc::clone(&gpu.queue),
            importer,
            imported: HashMap::new(),
            retired: Vec::new(),
        }
    }

    pub(crate) fn import(&self, dmabuf: &Dmabuf) -> anyhow::Result<Arc<wgpu::Texture>> {
        self.importer
            .as_ref()
            .context("the driver cannot import dma-bufs")?
            .import(dmabuf)
    }

    /// Remembers the texture of a dma-buf under the `wl_buffer` that names it.
    pub(crate) fn add(&mut self, buffer: &WlBuffer, dmabuf: &Dmabuf, texture: Arc<wgpu::Texture>) {
        use smithay::backend::allocator::Buffer as _;

        let alpha =
            pixel_format(dmabuf.format().code).map_or(SurfaceAlpha::Premultiplied, |f| f.alpha);
        self.imported.insert(
            buffer.id(),
            Imported {
                texture,
                alpha,
                holds: 0,
            },
        );
    }

    /// The client destroyed the buffer. A surface that shows it keeps the texture.
    pub(crate) fn remove(&mut self, buffer: &WlBuffer) {
        self.imported.remove(&buffer.id());
    }

    /// Takes the buffer of a commit. `previous` is what the surface showed before it.
    pub(crate) fn load(
        &mut self,
        buffer: WlBuffer,
        previous: Option<Content>,
        damage: Option<PixelRect>,
    ) -> anyhow::Result<Content> {
        if get_dmabuf(&buffer).is_ok() {
            let content = self.hold(buffer);
            if let Some(previous) = previous {
                self.retire(previous);
            }
            return content;
        }

        // Only a texture of shared memory may be written again; a dma-buf belongs to the client.
        let reusable = previous
            .as_ref()
            .filter(|content| content.held.is_none())
            .map(|content| &content.texture);
        let uploaded = shm::upload(&self.device, &self.queue, &buffer, reusable, damage);
        // The pixels are copied, or are of no use.
        buffer.release();
        if let Some(previous) = previous {
            self.retire(previous);
        }
        let (texture, format) = uploaded?;
        Ok(Content {
            texture,
            alpha: format.alpha,
            version: next_version(),
            held: None,
        })
    }

    fn hold(&mut self, buffer: WlBuffer) -> anyhow::Result<Content> {
        let imported = self
            .imported
            .get_mut(&buffer.id())
            .context("a dma-buf that was not imported")?;
        if imported.holds == 0
            && let Some(importer) = &self.importer
        {
            importer.acquire(&imported.texture)?;
        }
        imported.holds += 1;
        Ok(Content {
            texture: Arc::clone(&imported.texture),
            alpha: imported.alpha,
            version: next_version(),
            held: Some(buffer),
        })
    }

    /// A surface stops showing `content`.
    pub(crate) fn retire(&mut self, content: Content) {
        self.retired.extend(content.held);
    }

    /// Gives the retired dma-bufs back to their clients. Called when the GPU has finished the last
    /// frame that shows them.
    pub(crate) fn release_retired(&mut self) -> anyhow::Result<()> {
        let mut free = Vec::new();
        for buffer in self.retired.drain(..) {
            // A destroyed buffer has nobody to give it back to.
            let Some(imported) = self.imported.get_mut(&buffer.id()) else {
                continue;
            };
            imported.holds = imported.holds.saturating_sub(1);
            if imported.holds == 0 {
                if let Some(importer) = &self.importer {
                    importer.release(&imported.texture)?;
                }
                free.push(buffer);
            }
        }
        if !free.is_empty() {
            // The buffers carry no fence of ours, so the client may only write after this.
            self.device
                .poll(wgpu::PollType::wait_indefinitely())
                .context("waiting for the GPU to let go of client buffers")?;
        }
        for buffer in free {
            buffer.release();
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use smithay::utils::Rectangle;

    use super::*;

    #[test]
    fn damage_is_scaled_joined_and_survives_huge_sizes() {
        let small = Damage::Surface(Rectangle::new((2, 3).into(), (4, 5).into()));
        let buffer = Damage::Buffer(Rectangle::new((1, 1).into(), (2, 2).into()));
        assert_eq!(
            PixelRect::around(&[small, buffer], Some(2)),
            Some(PixelRect {
                x: 1,
                y: 1,
                width: 11,
                height: 15,
            })
        );
        let everything =
            Damage::Surface(Rectangle::new((-5, 0).into(), (i32::MAX, i32::MAX).into()));
        assert_eq!(
            PixelRect::around(&[everything], Some(3)).map(|rect| rect.clamped((10, 20))),
            Some(PixelRect::of_size((10, 20)))
        );
        assert_eq!(PixelRect::around(&[], Some(1)), None);
        let outside = Damage::Buffer(Rectangle::new((50, 50).into(), (5, 5).into()));
        let clamped = PixelRect::around(&[outside], Some(1)).map(|rect| rect.clamped((10, 10)));
        assert_eq!(clamped.map(|rect| (rect.width, rect.height)), Some((0, 0)));
    }
}
