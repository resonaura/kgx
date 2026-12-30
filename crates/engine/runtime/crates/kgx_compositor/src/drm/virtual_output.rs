// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Offscreen virtual outputs (`VIRTUAL-N`) for ScreenCast and extended wireless displays.

use std::sync::Arc;
use std::time::Instant;

use kgx::{DevicePixels, ScaledPixels, Scene, point, size};
use kgx_wgpu::{WgpuAtlas, WgpuContext, WgpuRenderer};

use super::capture::CaptureManager;
use super::cursor::HardwareCursor;
use super::{OutputInfo, OutputModeInfo, OutputTransform, logical_size_of};

/// Offscreen virtual output (e.g. `VIRTUAL-1`) rendered alongside physical DRM outputs.
pub(crate) struct VirtualOutput {
    pub(crate) name: String,
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) refresh_mhz: u32,
    pub(crate) position: (i32, i32),
    pub(crate) scale: f64,
    pub(crate) transform: OutputTransform,
    texture: wgpu::Texture,
    renderer: WgpuRenderer,
    readback: Arc<Vec<u8>>,
}

impl VirtualOutput {
    pub(crate) fn new(
        name: String,
        width: u32,
        height: u32,
        refresh_mhz: u32,
        position: (i32, i32),
        wgpu_ctx: &WgpuContext,
        atlas: Arc<WgpuAtlas>,
    ) -> anyhow::Result<Self> {
        let format = wgpu::TextureFormat::Bgra8Unorm;
        let texture = wgpu_ctx.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("virtual output target"),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let dev_size = size(DevicePixels(width as i32), DevicePixels(height as i32));
        let renderer = WgpuRenderer::new_offscreen_with_atlas(wgpu_ctx, atlas, dev_size, format)?;
        Ok(Self {
            name,
            width,
            height,
            refresh_mhz,
            position,
            scale: 1.0,
            transform: OutputTransform::Normal,
            texture,
            renderer,
            readback: Arc::default(),
        })
    }

    pub(crate) fn logical_size(&self) -> (i32, i32) {
        logical_size_of(self.width, self.height, self.scale, self.transform)
    }

    pub(crate) fn info(&self) -> OutputInfo {
        let (lw, lh) = self.logical_size();
        let mode = OutputModeInfo {
            width: self.width,
            height: self.height,
            refresh_mhz: self.refresh_mhz,
            preferred: true,
        };
        OutputInfo {
            name: self.name.clone(),
            identity: self.name.clone(),
            make: "KGX".into(),
            model: "Virtual Display".into(),
            serial: self.name.clone(),
            physical_mm: (0, 0),
            x: self.position.0,
            y: self.position.1,
            width: lw,
            height: lh,
            scale: self.scale,
            transform: self.transform,
            dpms: true,
            virtual_output: true,
            current_mode: mode,
            modes: vec![mode],
        }
    }

    pub(crate) fn render_if_captured(
        &mut self,
        scene: &Scene,
        scene_scale: f64,
        captures: &mut CaptureManager,
        cursor: Option<&HardwareCursor>,
        pointer_pos: (f64, f64),
    ) -> anyhow::Result<()> {
        if !captures.needs_frame(&self.name, Instant::now()) {
            return Ok(());
        }
        let dev_size = size(
            DevicePixels(self.width as i32),
            DevicePixels(self.height as i32),
        );
        let projected = scene.project_viewport(
            point(
                ScaledPixels(self.position.0 as f32 * scene_scale as f32),
                ScaledPixels(self.position.1 as f32 * scene_scale as f32),
            ),
            (self.scale / scene_scale) as f32,
            size(
                ScaledPixels(self.width as f32),
                ScaledPixels(self.height as f32),
            ),
        );
        self.renderer
            .render_to_texture(&projected, &self.texture, dev_size)?;
        let needed = (self.width * self.height * 4) as usize;
        let room = super::capture::room(&mut self.readback, needed);
        self.renderer.read_texture_to_pixels(&self.texture, dev_size, room)?;
        let stamp = cursor.and_then(|one| one.stamp(self.position, self.scale, pointer_pos));
        captures.submit_frame(&self.name, self.width, self.height, &mut self.readback, stamp);
        Ok(())
    }
}
