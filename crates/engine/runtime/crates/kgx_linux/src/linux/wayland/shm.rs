// SPDX-License-Identifier: Apache-2.0

//! Frames from memory in Wayland surfaces, through buffers shared with the compositor.

use std::{
    fs::File,
    os::fd::{AsFd, AsRawFd, FromRawFd},
    ptr::NonNull,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use anyhow::Context as _;
use kgx_soft::DirtyRect;
use wayland_client::{
    Connection, Dispatch, Proxy, QueueHandle,
    protocol::{wl_buffer, wl_shm, wl_surface},
};

use crate::linux::{
    Globals, WaylandClientStatePtr,
    cpu::{Image, Presenter},
};

/// One the compositor shows, one it may still read, and one to draw into.
const MAX_BUFFERS: usize = 3;
/// More parts than this are copied as one.
const MAX_STALE: usize = 32;

/// Memory both sides see.
pub(super) struct Shared {
    start: NonNull<u8>,
    len: usize,
    pub(super) file: File,
}

impl Shared {
    pub(super) fn new(len: usize) -> anyhow::Result<Self> {
        // SAFETY: the name is a C string, and the result is checked before it is used.
        let fd = unsafe { libc::memfd_create(c"kgx-frame".as_ptr(), libc::MFD_CLOEXEC) };
        if fd < 0 {
            return Err(std::io::Error::last_os_error()).context("no shared memory");
        }
        // SAFETY: `fd` was opened above and belongs to nobody else.
        let file = unsafe { File::from_raw_fd(fd) };
        file.set_len(len as u64)?;
        // SAFETY: a new mapping of a file of `len` bytes, which is checked before it is used.
        let start = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                len,
                libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_SHARED,
                file.as_raw_fd(),
                0,
            )
        };
        if start == libc::MAP_FAILED {
            return Err(std::io::Error::last_os_error()).context("shared memory was not mapped");
        }
        let start = NonNull::new(start.cast()).context("shared memory at address zero")?;
        Ok(Self { start, len, file })
    }

    pub(super) fn bytes(&mut self) -> &mut [u8] {
        // SAFETY: the mapping has `len` bytes for as long as `self` lives. The compositor only
        // reads them, and not while the buffer is ours.
        unsafe { std::slice::from_raw_parts_mut(self.start.as_ptr(), self.len) }
    }
}

impl Drop for Shared {
    fn drop(&mut self) {
        // SAFETY: `new` mapped exactly this.
        unsafe { libc::munmap(self.start.as_ptr().cast(), self.len) };
    }
}

struct Buffer {
    memory: Shared,
    buffer: wl_buffer::WlBuffer,
    /// Whether the compositor is done with it.
    free: Arc<AtomicBool>,
    /// Where it differs from the last frame.
    stale: Vec<DirtyRect>,
}

impl Drop for Buffer {
    fn drop(&mut self) {
        self.buffer.destroy();
    }
}

pub(crate) struct ShmPresenter {
    surface: wl_surface::WlSurface,
    globals: Globals,
    buffers: Vec<Buffer>,
    /// Width, height and transparency of the buffers.
    shape: (u32, u32, bool),
}

impl ShmPresenter {
    pub(crate) fn new(surface: &wl_surface::WlSurface, globals: &Globals) -> Self {
        Self {
            surface: surface.clone(),
            globals: globals.clone(),
            buffers: Vec::new(),
            shape: (0, 0, false),
        }
    }

    fn add_buffer(&mut self) -> anyhow::Result<()> {
        let (width, height, transparent) = self.shape;
        let len = width as usize * height as usize * 4;
        let memory = Shared::new(len)?;
        let format = match transparent {
            true => wl_shm::Format::Argb8888,
            false => wl_shm::Format::Xrgb8888,
        };
        let qh = &self.globals.qh;
        let pool = self
            .globals
            .shm
            .create_pool(memory.file.as_fd(), i32::try_from(len)?, qh, ());
        let free = Arc::new(AtomicBool::new(true));
        let buffer = pool.create_buffer(
            0,
            width as i32,
            height as i32,
            width as i32 * 4,
            format,
            qh,
            Arc::clone(&free),
        );
        pool.destroy();
        self.buffers.push(Buffer {
            memory,
            buffer,
            free,
            stale: vec![DirtyRect {
                x: 0,
                y: 0,
                width,
                height,
            }],
        });
        Ok(())
    }
}

impl Presenter for ShmPresenter {
    fn present(&mut self, image: Image<'_>, damage: &[DirtyRect]) -> anyhow::Result<()> {
        if damage.is_empty() || image.pixels.is_empty() {
            // Still a commit: the surface may have asked for a callback or changed its state.
            self.surface.commit();
            return Ok(());
        }
        let shape = (image.width, image.height, image.transparent);
        if self.shape != shape {
            self.shape = shape;
            self.buffers.clear();
        }
        for buffer in &mut self.buffers {
            buffer.stale.extend_from_slice(damage);
            if buffer.stale.len() > MAX_STALE {
                buffer.stale = vec![DirtyRect {
                    x: 0,
                    y: 0,
                    width: image.width,
                    height: image.height,
                }];
            }
        }
        let is_free = |buffer: &Buffer| buffer.free.load(Ordering::Acquire);
        if !self.buffers.iter().any(is_free) && self.buffers.len() < MAX_BUFFERS {
            self.add_buffer()?;
        }
        let buffer = self
            .buffers
            .iter_mut()
            .find(|buffer| is_free(buffer))
            .context("the compositor holds all buffers")?;

        let stride = image.width as usize * 4;
        let bytes = buffer.memory.bytes();
        for part in buffer.stale.drain(..) {
            for y in part.y as usize..(part.y + part.height) as usize {
                let row = y * stride + part.x as usize * 4;
                let row = row..row + part.width as usize * 4;
                bytes[row.clone()].copy_from_slice(&image.pixels[row]);
            }
        }
        buffer.free.store(false, Ordering::Release);
        self.surface.attach(Some(&buffer.buffer), 0, 0);
        if self.surface.version() < wl_surface::REQ_DAMAGE_BUFFER_SINCE {
            // In coordinates of the surface, so nothing smaller is sure to be right.
            self.surface.damage(0, 0, i32::MAX, i32::MAX);
            self.surface.commit();
            return Ok(());
        }
        for part in damage {
            self.surface.damage_buffer(
                part.x as i32,
                part.y as i32,
                part.width as i32,
                part.height as i32,
            );
        }
        self.surface.commit();
        Ok(())
    }
}

impl Dispatch<wl_buffer::WlBuffer, Arc<AtomicBool>> for WaylandClientStatePtr {
    fn event(
        _: &mut Self,
        _: &wl_buffer::WlBuffer,
        event: wl_buffer::Event,
        free: &Arc<AtomicBool>,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let wl_buffer::Event::Release = event {
            free.store(true, Ordering::Release);
        }
    }
}
