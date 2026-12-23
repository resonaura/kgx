// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! dma-bufs as textures, without a copy.
//!
//! The memory belongs to the client between two uses. Vulkan calls that a foreign queue family:
//! [`DmabufImporter::acquire`] takes the image from it, [`DmabufImporter::release`] gives it back.

use std::ffi::CStr;
use std::os::fd::{AsFd as _, AsRawFd as _, BorrowedFd, IntoRawFd as _};
use std::sync::Arc;

use anyhow::Context as _;
use ash::{ext, khr, vk};
use kgx_wgpu::WgpuContext;
use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::backend::allocator::{Buffer as _, Format, Modifier};
use wgpu::hal::vulkan::{Api as Vulkan, TextureMemory};

use crate::formats::{FORMATS, PixelFormat, pixel_format};

const HANDLE_TYPE: vk::ExternalMemoryHandleTypeFlags =
    vk::ExternalMemoryHandleTypeFlags::DMA_BUF_EXT;

/// A layout of pixels the driver can sample.
struct Layout {
    format: PixelFormat,
    modifier: u64,
    planes: u32,
    max_size: (u32, u32),
}

pub(crate) struct DmabufImporter {
    device: Arc<wgpu::Device>,
    queue: Arc<wgpu::Queue>,
    memory_fd: khr::external_memory_fd::Device,
    memory_types: vk::PhysicalDeviceMemoryProperties,
    layouts: Vec<Layout>,
    render_node: Option<libc::dev_t>,
    queue_family: u32,
    /// Who owns an image while the client uses it.
    foreign_family: u32,
}

/// Where the ownership of an image goes.
#[derive(Clone, Copy)]
enum Handover {
    FromClient,
    ToClient,
}

impl DmabufImporter {
    /// `extensions` are those the device was opened with.
    pub(crate) fn new(context: &WgpuContext, extensions: &[&CStr]) -> anyhow::Result<Self> {
        // SAFETY: the raw handles are used while the device is alive and are not destroyed here.
        let hal = unsafe { context.device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
        let instance = hal.shared_instance().raw_instance();
        let physical = hal.raw_physical_device();
        // SAFETY: the physical device belongs to this instance.
        let memory_types = unsafe { instance.get_physical_device_memory_properties(physical) };
        Ok(Self {
            device: Arc::clone(&context.device),
            queue: Arc::clone(&context.queue),
            memory_fd: khr::external_memory_fd::Device::new(instance, hal.raw_device()),
            memory_types,
            layouts: layouts(instance, physical),
            render_node: extensions
                .contains(&ext::physical_device_drm::NAME)
                .then(|| render_node(instance, physical))
                .flatten(),
            queue_family: hal.queue_family_index(),
            foreign_family: if extensions.contains(&ext::queue_family_foreign::NAME) {
                vk::QUEUE_FAMILY_FOREIGN_EXT
            } else {
                vk::QUEUE_FAMILY_EXTERNAL
            },
        })
    }

    /// What clients may allocate.
    pub(crate) fn formats(&self) -> Vec<Format> {
        self.layouts
            .iter()
            .map(|layout| Format {
                code: layout.format.fourcc,
                modifier: Modifier::from(layout.modifier),
            })
            .collect()
    }

    /// The device clients should allocate on, when the driver tells.
    pub(crate) fn render_node(&self) -> Option<libc::dev_t> {
        self.render_node
    }

    /// Makes a texture of the memory of a client. The client owns the image afterwards.
    pub(crate) fn import(&self, dmabuf: &Dmabuf) -> anyhow::Result<Arc<wgpu::Texture>> {
        let code = dmabuf.format().code;
        let format = pixel_format(code).with_context(|| format!("unsupported format {code:?}"))?;
        let modifier = u64::from(dmabuf.format().modifier);
        let layout = self
            .layouts
            .iter()
            .find(|layout| layout.format == format && layout.modifier == modifier)
            .with_context(|| format!("unsupported modifier {modifier:#x} of {code:?}"))?;
        let size = (
            u32::try_from(dmabuf.size().w)?,
            u32::try_from(dmabuf.size().h)?,
        );
        anyhow::ensure!(
            size.0 > 0 && size.1 > 0 && size.0 <= layout.max_size.0 && size.1 <= layout.max_size.1,
            "a buffer of {}x{} does not fit a texture",
            size.0,
            size.1
        );
        anyhow::ensure!(
            dmabuf.num_planes() == layout.planes as usize,
            "{} planes, where the modifier has {}",
            dmabuf.num_planes(),
            layout.planes
        );
        let memory = single_memory(dmabuf)?;

        // SAFETY: the raw device is used while the guard keeps the device alive.
        let hal = unsafe { self.device.as_hal::<Vulkan>() }.context("not a Vulkan device")?;
        let raw = hal.raw_device();
        let image = create_image(raw, dmabuf, format, size, modifier)?;
        let memory = match self.bind(raw, image, memory) {
            Ok(memory) => memory,
            Err(error) => {
                // SAFETY: the image was made above and nothing uses it.
                unsafe { raw.destroy_image(image, None) };
                return Err(error);
            }
        };

        let extent = wgpu::Extent3d {
            width: size.0,
            height: size.1,
            depth_or_array_layers: 1,
        };
        // SAFETY: the image was made with these values, and wgpu now owns it and its memory.
        let texture = unsafe {
            hal.texture_from_raw(
                image,
                &wgpu::hal::TextureDescriptor {
                    label: Some("client dma-buf"),
                    size: extent,
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: format.wgpu,
                    usage: wgpu::TextureUses::RESOURCE,
                    memory_flags: wgpu::hal::MemoryFlags::empty(),
                    view_formats: Vec::new(),
                },
                None,
                TextureMemory::Dedicated(memory),
            )
        };
        drop(hal);
        // SAFETY: the texture comes from this device and matches the descriptor.
        let texture = unsafe {
            self.device.create_texture_from_hal::<Vulkan>(
                texture,
                &wgpu::TextureDescriptor {
                    label: Some("client dma-buf"),
                    size: extent,
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: format.wgpu,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING,
                    view_formats: &[],
                },
            )
        };

        // wgpu takes a new texture out of the undefined layout before its first use. That is done
        // here, once, so that it never happens to a frame of the client.
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.transition_resources(
            std::iter::empty(),
            std::iter::once(wgpu::TextureTransition {
                texture: &texture,
                selector: None,
                state: wgpu::TextureUses::RESOURCE,
            }),
        );
        self.queue.submit([encoder.finish()]);
        self.hand_over(&texture, Handover::ToClient)?;
        Ok(Arc::new(texture))
    }

    /// Takes the image from the client, with the pixels it has written.
    pub(crate) fn acquire(&self, texture: &wgpu::Texture) -> anyhow::Result<()> {
        self.hand_over(texture, Handover::FromClient)
    }

    /// Gives the image back to the client, once the GPU gets there.
    pub(crate) fn release(&self, texture: &wgpu::Texture) -> anyhow::Result<()> {
        self.hand_over(texture, Handover::ToClient)
    }

    fn hand_over(&self, texture: &wgpu::Texture, handover: Handover) -> anyhow::Result<()> {
        // SAFETY: the handle is only named in a barrier; the texture is kept alive below.
        let image = unsafe {
            texture
                .as_hal::<Vulkan>()
                .context("not a Vulkan texture")?
                .raw_handle()
        };
        let barrier = vk::ImageMemoryBarrier::default()
            .image(image)
            .subresource_range(vk::ImageSubresourceRange {
                aspect_mask: vk::ImageAspectFlags::COLOR,
                base_mip_level: 0,
                level_count: 1,
                base_array_layer: 0,
                layer_count: 1,
            });
        let (barrier, from, to) = match handover {
            Handover::FromClient => (
                barrier
                    .old_layout(vk::ImageLayout::GENERAL)
                    .new_layout(vk::ImageLayout::SHADER_READ_ONLY_OPTIMAL)
                    .src_queue_family_index(self.foreign_family)
                    .dst_queue_family_index(self.queue_family)
                    .dst_access_mask(vk::AccessFlags::SHADER_READ),
                vk::PipelineStageFlags::TOP_OF_PIPE,
                vk::PipelineStageFlags::FRAGMENT_SHADER,
            ),
            Handover::ToClient => (
                barrier
                    .old_layout(vk::ImageLayout::SHADER_READ_ONLY_OPTIMAL)
                    .new_layout(vk::ImageLayout::GENERAL)
                    .src_queue_family_index(self.queue_family)
                    .dst_queue_family_index(self.foreign_family)
                    .src_access_mask(vk::AccessFlags::SHADER_READ),
                vk::PipelineStageFlags::FRAGMENT_SHADER,
                vk::PipelineStageFlags::BOTTOM_OF_PIPE,
            ),
        };

        // SAFETY: the raw device is used while the guard keeps the device alive.
        let raw = unsafe { self.device.as_hal::<Vulkan>() }
            .context("not a Vulkan device")?
            .raw_device()
            .clone();
        let mut encoder = self.device.create_command_encoder(&Default::default());
        // SAFETY: only a barrier is recorded, outside a pass. It leaves the image in the layout
        // wgpu believes it to be in whenever a frame samples it: `Buffers` acquires an image
        // before it is shown and releases it when no frame shows it.
        unsafe {
            encoder.as_hal_mut::<Vulkan, _, _>(|encoder| {
                let encoder = encoder.context("not a Vulkan encoder")?;
                raw.cmd_pipeline_barrier(
                    encoder.raw_handle(),
                    from,
                    to,
                    vk::DependencyFlags::empty(),
                    &[],
                    &[],
                    &[barrier],
                );
                anyhow::Ok(())
            })
        }?;
        // wgpu does not see the texture in this submission, so it is kept until the end of it.
        let texture = texture.clone();
        self.queue.submit([encoder.finish()]);
        self.queue.on_submitted_work_done(move || drop(texture));
        Ok(())
    }

    /// Imports the memory behind `fd` and binds `image` to it.
    fn bind(
        &self,
        raw: &ash::Device,
        image: vk::Image,
        fd: BorrowedFd<'_>,
    ) -> anyhow::Result<vk::DeviceMemory> {
        let mut fd_properties = vk::MemoryFdPropertiesKHR::default();
        // SAFETY: the descriptor is open, and the image belongs to this device.
        let requirements = unsafe {
            self.memory_fd
                .get_memory_fd_properties(HANDLE_TYPE, fd.as_raw_fd(), &mut fd_properties)
                .context("asking for the memory of a dma-buf")?;
            raw.get_image_memory_requirements(image)
        };
        let available = memory_size(fd)?;
        anyhow::ensure!(
            requirements.size <= available,
            "the image needs {} bytes, the dma-buf has {available}",
            requirements.size
        );
        let types = requirements.memory_type_bits & fd_properties.memory_type_bits;
        let memory_type = (0..self.memory_types.memory_type_count)
            .find(|index| types & (1 << index) != 0)
            .context("no memory type fits the dma-buf")?;

        // Vulkan owns the descriptor when the import succeeds, and only then.
        let fd = fd.try_clone_to_owned()?;
        let mut import = vk::ImportMemoryFdInfoKHR::default()
            .handle_type(HANDLE_TYPE)
            .fd(fd.as_raw_fd());
        let mut dedicated = vk::MemoryDedicatedAllocateInfo::default().image(image);
        let allocate = vk::MemoryAllocateInfo::default()
            .allocation_size(requirements.size)
            .memory_type_index(memory_type)
            .push_next(&mut import)
            .push_next(&mut dedicated);
        // SAFETY: all handles are alive; the memory is freed when it cannot be bound.
        unsafe {
            let memory = raw
                .allocate_memory(&allocate, None)
                .context("importing a dma-buf")?;
            let _ = fd.into_raw_fd();
            if let Err(error) = raw.bind_image_memory(image, memory, 0) {
                raw.free_memory(memory, None);
                return Err(error).context("binding a dma-buf");
            }
            Ok(memory)
        }
    }
}

fn create_image(
    raw: &ash::Device,
    dmabuf: &Dmabuf,
    format: PixelFormat,
    (width, height): (u32, u32),
    modifier: u64,
) -> anyhow::Result<vk::Image> {
    let planes: Vec<_> = dmabuf
        .offsets()
        .zip(dmabuf.strides())
        .map(|(offset, stride)| vk::SubresourceLayout {
            offset: u64::from(offset),
            row_pitch: u64::from(stride),
            ..Default::default()
        })
        .collect();
    let mut explicit = vk::ImageDrmFormatModifierExplicitCreateInfoEXT::default()
        .drm_format_modifier(modifier)
        .plane_layouts(&planes);
    let mut external = vk::ExternalMemoryImageCreateInfo::default().handle_types(HANDLE_TYPE);
    let info = vk::ImageCreateInfo::default()
        .image_type(vk::ImageType::TYPE_2D)
        .format(format.vulkan)
        .extent(vk::Extent3D {
            width,
            height,
            depth: 1,
        })
        .mip_levels(1)
        .array_layers(1)
        .samples(vk::SampleCountFlags::TYPE_1)
        .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
        .usage(vk::ImageUsageFlags::SAMPLED)
        .sharing_mode(vk::SharingMode::EXCLUSIVE)
        .initial_layout(vk::ImageLayout::UNDEFINED)
        .push_next(&mut explicit)
        .push_next(&mut external);
    // SAFETY: format, modifier, planes and size were checked against what the driver supports.
    unsafe { raw.create_image(&info, None) }.context("creating the image of a dma-buf")
}

/// The one piece of memory all planes are in. Planes in several would need a disjoint image.
fn single_memory(dmabuf: &Dmabuf) -> anyhow::Result<BorrowedFd<'_>> {
    let mut handles = dmabuf.handles();
    let first = handles.next().context("a dma-buf without planes")?;
    let inode = inode(first)?;
    for other in handles {
        anyhow::ensure!(
            self::inode(other)? == inode,
            "the planes are in more than one dma-buf"
        );
    }
    Ok(first)
}

fn inode(fd: BorrowedFd<'_>) -> anyhow::Result<(u64, u64)> {
    use std::os::unix::fs::MetadataExt as _;

    let metadata = std::fs::File::from(fd.try_clone_to_owned()?).metadata()?;
    Ok((metadata.dev(), metadata.ino()))
}

fn memory_size(fd: BorrowedFd<'_>) -> anyhow::Result<u64> {
    use std::io::Seek as _;

    let mut file = std::fs::File::from(fd.as_fd().try_clone_to_owned()?);
    file.seek(std::io::SeekFrom::End(0))
        .context("the size of a dma-buf")
}

/// The modifiers of each format that the driver samples and imports.
fn layouts(instance: &ash::Instance, physical: vk::PhysicalDevice) -> Vec<Layout> {
    let mut layouts = Vec::new();
    for format in FORMATS {
        let count = {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default();
            let mut properties = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: the driver has the extension of the chained structure.
            unsafe {
                instance.get_physical_device_format_properties2(
                    physical,
                    format.vulkan,
                    &mut properties,
                );
            }
            list.drm_format_modifier_count as usize
        };
        let mut modifiers = vec![vk::DrmFormatModifierPropertiesEXT::default(); count];
        {
            let mut list = vk::DrmFormatModifierPropertiesListEXT::default()
                .drm_format_modifier_properties(&mut modifiers);
            let mut properties = vk::FormatProperties2::default().push_next(&mut list);
            // SAFETY: as above; the list has room for the count the driver gave.
            unsafe {
                instance.get_physical_device_format_properties2(
                    physical,
                    format.vulkan,
                    &mut properties,
                );
            }
        }
        for modifier in modifiers {
            let samples = modifier.drm_format_modifier_tiling_features.contains(
                vk::FormatFeatureFlags::SAMPLED_IMAGE
                    | vk::FormatFeatureFlags::SAMPLED_IMAGE_FILTER_LINEAR,
            );
            if !samples {
                continue;
            }
            if let Some(max_size) = importable_size(
                instance,
                physical,
                format.vulkan,
                modifier.drm_format_modifier,
            ) {
                layouts.push(Layout {
                    format,
                    modifier: modifier.drm_format_modifier,
                    planes: modifier.drm_format_modifier_plane_count,
                    max_size,
                });
            }
        }
    }
    layouts
}

/// The largest image of this layout that can be imported, or nothing when none can.
fn importable_size(
    instance: &ash::Instance,
    physical: vk::PhysicalDevice,
    format: vk::Format,
    modifier: u64,
) -> Option<(u32, u32)> {
    let mut drm = vk::PhysicalDeviceImageDrmFormatModifierInfoEXT::default()
        .drm_format_modifier(modifier)
        .sharing_mode(vk::SharingMode::EXCLUSIVE);
    let mut external =
        vk::PhysicalDeviceExternalImageFormatInfo::default().handle_type(HANDLE_TYPE);
    let info = vk::PhysicalDeviceImageFormatInfo2::default()
        .format(format)
        .ty(vk::ImageType::TYPE_2D)
        .tiling(vk::ImageTiling::DRM_FORMAT_MODIFIER_EXT)
        .usage(vk::ImageUsageFlags::SAMPLED)
        .push_next(&mut drm)
        .push_next(&mut external);
    let mut external_properties = vk::ExternalImageFormatProperties::default();
    let mut properties = vk::ImageFormatProperties2::default().push_next(&mut external_properties);
    // SAFETY: the driver has the extensions of the chained structures.
    unsafe {
        instance.get_physical_device_image_format_properties2(physical, &info, &mut properties)
    }
    .ok()?;
    let max = properties.image_format_properties.max_extent;
    external_properties
        .external_memory_properties
        .external_memory_features
        .contains(vk::ExternalMemoryFeatureFlags::IMPORTABLE)
        .then_some((max.width, max.height))
}

fn render_node(instance: &ash::Instance, physical: vk::PhysicalDevice) -> Option<libc::dev_t> {
    let mut drm = vk::PhysicalDeviceDrmPropertiesEXT::default();
    let mut properties = vk::PhysicalDeviceProperties2::default().push_next(&mut drm);
    // SAFETY: the driver has the extension of the chained structure.
    unsafe { instance.get_physical_device_properties2(physical, &mut properties) };
    if drm.has_render != vk::TRUE {
        return None;
    }
    Some(libc::makedev(
        u32::try_from(drm.render_major).ok()?,
        u32::try_from(drm.render_minor).ok()?,
    ))
}
