// SPDX-License-Identifier: Apache-2.0

//! Windows on machines without a GPU. A driver that runs shaders on the CPU is far slower than a
//! rasterizer made for it, so such a driver only draws when it is asked for.

use std::sync::{
    Arc, OnceLock,
    atomic::{AtomicBool, Ordering},
};

use kgx::{DevicePixels, GpuSpecs, PlatformAtlas, Scene, Size};
use kgx_soft::{DirtyRect, SoftwareRenderer};
use kgx_wgpu::{WgpuRenderer, wgpu};
use raw_window_handle::{HasDisplayHandle, HasWindowHandle};

/// A frame in memory: rows of BGRA pixels with premultiplied alpha.
pub(crate) struct Image<'a> {
    pub(crate) pixels: &'a [u8],
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) transparent: bool,
}

/// Brings frames from memory into a window.
pub(crate) trait Presenter {
    /// Shows `damage` of `image`. The rest of it is in the window already.
    fn present(&mut self, image: Image<'_>, damage: &[DirtyRect]) -> anyhow::Result<()>;
}

pub(crate) struct CpuRenderer {
    software: SoftwareRenderer,
    presenter: Box<dyn Presenter>,
    transparent: bool,
    /// Whether the window shows something other than the last frame.
    lost: bool,
}

impl CpuRenderer {
    fn new(presenter: Box<dyn Presenter>, size: Size<DevicePixels>, transparent: bool) -> Self {
        let mut software = SoftwareRenderer::new();
        software.resize(size);
        let mut renderer = Self {
            software,
            presenter,
            transparent: !transparent,
            lost: true,
        };
        renderer.update_transparency(transparent);
        renderer
    }

    fn update_transparency(&mut self, transparent: bool) {
        if self.transparent != transparent {
            self.transparent = transparent;
            self.lost = true;
            let alpha = if transparent { 0 } else { 255 };
            self.software.set_clear_color_bgra([0, 0, 0, alpha]);
        }
    }

    fn draw(&mut self, scene: &Scene) -> bool {
        let mut damage = self.software.draw_changes(scene);
        let (width, height) = (self.software.width(), self.software.height());
        if self.lost {
            damage = vec![DirtyRect {
                x: 0,
                y: 0,
                width,
                height,
            }];
        }
        let image = Image {
            pixels: self.software.framebuffer_bgra(),
            width,
            height,
            transparent: self.transparent,
        };
        let shown = self.presenter.present(image, &damage);
        self.lost = shown.is_err();
        if let Err(error) = &shown {
            log::warn!("a frame was not shown: {error:#}");
        }
        shown.is_ok()
    }
}

/// What draws a window.
pub(crate) enum WindowRenderer {
    Gpu(Box<WgpuRenderer>),
    Cpu(CpuRenderer),
}

#[derive(Clone, Copy, PartialEq)]
enum Wanted {
    Auto,
    Gpu,
    Cpu,
}

fn wanted() -> Wanted {
    static WANTED: OnceLock<Wanted> = OnceLock::new();
    *WANTED.get_or_init(|| match std::env::var("KGX_RENDERER").as_deref() {
        Ok("gpu") => Wanted::Gpu,
        Ok("cpu") => Wanted::Cpu,
        Ok("auto") | Err(_) => Wanted::Auto,
        Ok(other) => {
            log::warn!("KGX_RENDERER is auto, gpu or cpu, not {other}");
            Wanted::Auto
        }
    })
}

/// Whether an earlier window found no GPU, which spares the later ones the search.
static NO_GPU: AtomicBool = AtomicBool::new(false);

impl WindowRenderer {
    /// Takes a GPU if there is one, else the CPU, and as the last resort a driver that emulates a
    /// GPU. `gpu` is told whether to accept such a driver.
    pub(crate) fn new(
        size: Size<DevicePixels>,
        transparent: bool,
        mut gpu: impl FnMut(bool) -> anyhow::Result<WgpuRenderer>,
        cpu: impl FnOnce() -> anyhow::Result<Box<dyn Presenter>>,
    ) -> anyhow::Result<Self> {
        let wanted = wanted();
        if wanted == Wanted::Gpu {
            return Ok(Self::Gpu(Box::new(gpu(true)?)));
        }
        if wanted == Wanted::Auto && !NO_GPU.load(Ordering::Relaxed) {
            match gpu(false) {
                Ok(renderer) => return Ok(Self::Gpu(Box::new(renderer))),
                Err(error) => log::info!("no GPU for this window: {error:#}"),
            }
        }
        match cpu() {
            Ok(presenter) => {
                NO_GPU.store(true, Ordering::Relaxed);
                log::info!("the CPU draws this window");
                Ok(Self::Cpu(CpuRenderer::new(presenter, size, transparent)))
            }
            Err(error) => {
                log::warn!("the CPU cannot draw this window: {error:#}");
                Ok(Self::Gpu(Box::new(gpu(true)?)))
            }
        }
    }

    pub(crate) fn draw(&mut self, scene: &Scene) -> bool {
        match self {
            Self::Gpu(renderer) => renderer.draw(scene),
            Self::Cpu(renderer) => renderer.draw(scene),
        }
    }

    /// The window lost what it showed, so the next frame is shown whole.
    #[cfg(feature = "x11")]
    pub(crate) fn lose_contents(&mut self) {
        if let Self::Cpu(renderer) = self {
            renderer.lost = true;
        }
    }

    pub(crate) fn update_drawable_size(&mut self, size: Size<DevicePixels>) {
        match self {
            Self::Gpu(renderer) => renderer.update_drawable_size(size),
            Self::Cpu(renderer) => renderer.software.resize(size),
        }
    }

    pub(crate) fn update_transparency(&mut self, transparent: bool) {
        match self {
            Self::Gpu(renderer) => renderer.update_transparency(transparent),
            Self::Cpu(renderer) => renderer.update_transparency(transparent),
        }
    }

    pub(crate) fn set_subpixel_layout(&mut self, is_bgr: bool) {
        if let Self::Gpu(renderer) = self {
            renderer.set_subpixel_layout(is_bgr);
        }
    }

    pub(crate) fn sprite_atlas(&self) -> Arc<dyn PlatformAtlas> {
        match self {
            Self::Gpu(renderer) => renderer.sprite_atlas().clone(),
            Self::Cpu(renderer) => renderer.software.sprite_atlas(),
        }
    }

    pub(crate) fn max_texture_size(&self) -> u32 {
        match self {
            Self::Gpu(renderer) => renderer.max_texture_size(),
            // Sides of X11 windows are signed 16-bit numbers.
            Self::Cpu(_) => i16::MAX as u32,
        }
    }

    pub(crate) fn gpu_specs(&self) -> GpuSpecs {
        match self {
            Self::Gpu(renderer) => renderer.gpu_specs(),
            Self::Cpu(_) => GpuSpecs {
                is_software_emulated: true,
                device_name: "CPU".to_string(),
                driver_name: "kgx_soft".to_string(),
                driver_info: String::new(),
            },
        }
    }

    pub(crate) fn gpu_context(&self) -> Option<(Arc<wgpu::Device>, Arc<wgpu::Queue>)> {
        match self {
            Self::Gpu(renderer) => Some(renderer.gpu_context()),
            Self::Cpu(_) => None,
        }
    }

    pub(crate) fn device_lost(&self) -> bool {
        matches!(self, Self::Gpu(renderer) if renderer.device_lost())
    }

    /// Starts over on a new device after the old one was lost.
    pub(crate) fn recover<W>(&mut self, window: &W) -> anyhow::Result<()>
    where
        W: HasWindowHandle + HasDisplayHandle + std::fmt::Debug + Send + Sync + Clone + 'static,
    {
        match self {
            Self::Gpu(renderer) => renderer.recover(window),
            Self::Cpu(_) => Ok(()),
        }
    }

    pub(crate) fn needs_redraw(&mut self) -> bool {
        match self {
            Self::Gpu(renderer) => renderer.needs_redraw(),
            Self::Cpu(_) => false,
        }
    }

    pub(crate) fn destroy(&mut self) {
        if let Self::Gpu(renderer) = self {
            renderer.destroy();
        }
    }
}
