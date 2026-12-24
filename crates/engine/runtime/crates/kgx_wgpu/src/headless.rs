//! Pictures of windows without a screen, for tests.

use std::sync::Arc;

use anyhow::Context as _;
use image::RgbaImage;
use kgx::{DevicePixels, PlatformAtlas, PlatformHeadlessRenderer, Scene, Size};

use crate::{WgpuContext, WgpuRenderer};

/// Draws the windows of a [`HeadlessAppContext`](kgx::HeadlessAppContext).
pub struct WgpuHeadlessRenderer {
    renderer: WgpuRenderer,
}

impl WgpuHeadlessRenderer {
    /// It draws with the device of `context`, so textures of that device can be in its scenes.
    pub fn new(context: &WgpuContext) -> anyhow::Result<Self> {
        let size = Size::new(DevicePixels(1), DevicePixels(1));
        Ok(Self {
            renderer: WgpuRenderer::new_offscreen(context, size)?,
        })
    }
}

impl PlatformHeadlessRenderer for WgpuHeadlessRenderer {
    fn render_scene_to_image(
        &mut self,
        scene: &Scene,
        size: Size<DevicePixels>,
    ) -> anyhow::Result<RgbaImage> {
        let (width, height) = (size.width.0.max(1) as u32, size.height.0.max(1) as u32);
        let mut pixels = vec![0; width as usize * height as usize * 4];
        self.renderer.render_to_pixels(scene, size, &mut pixels)?;
        RgbaImage::from_raw(width, height, pixels).context("the size of the picture")
    }

    fn render_scene(&mut self, scene: &Scene, size: Size<DevicePixels>) -> anyhow::Result<()> {
        self.render_scene_to_image(scene, size).map(|_| ())
    }

    fn sprite_atlas(&self) -> Arc<dyn PlatformAtlas> {
        self.renderer.sprite_atlas().clone()
    }

    #[cfg(any(target_os = "linux", target_os = "freebsd"))]
    fn gpu_context(&self) -> Option<Box<dyn std::any::Any>> {
        Some(Box::new(self.renderer.gpu_context()))
    }
}
