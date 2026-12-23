// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The clients, their surfaces and their windows.

use std::collections::HashMap;

use kgx::{Bounds, ContentMask, DevicePixels, PaintSurface, ScaledPixels, Scene, point, size};
use smithay::input::SeatState;
use smithay::reexports::calloop::LoopHandle;
use smithay::reexports::wayland_server::backend::{ClientData, ObjectId};
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::reexports::wayland_server::protocol::wl_shm;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{DisplayHandle, Resource as _};
use smithay::utils::{Logical, Point};
use smithay::wayland::compositor::{
    BufferAssignment, CompositorClientState, CompositorState, SubsurfaceCachedState,
    SurfaceAttributes, SurfaceData, TraversalAction, with_states, with_surface_tree_upward,
};
use smithay::wayland::dmabuf::{DmabufFeedbackBuilder, DmabufState};
use smithay::wayland::shell::xdg::{
    SurfaceCachedState, ToplevelSurface, XdgShellState, XdgToplevelSurfaceData,
};
use smithay::wayland::shm::ShmState;

use crate::buffers::{Buffers, Content, PixelRect};
use crate::dmabuf::DmabufImporter;

/// Names a window for as long as the compositor runs. Numbers are not used twice.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct WindowId(u64);

/// A window as a shell sees it.
#[derive(Clone, Debug, PartialEq)]
pub struct WindowInfo {
    pub id: WindowId,
    pub title: Option<String>,
    pub app_id: Option<String>,
    /// Where its top-left corner is in the picture.
    pub position: (i32, i32),
    /// Nothing until the client has drawn.
    pub size: Option<(i32, i32)>,
}

pub(crate) struct Window {
    pub(crate) id: WindowId,
    pub(crate) toplevel: ToplevelSurface,
    pub(crate) position: Point<i32, Logical>,
}

/// What is on a `wl_surface` now.
struct Shown {
    content: Content,
    scale: i32,
}

impl Shown {
    /// In logical pixels.
    fn size(&self) -> (f32, f32) {
        let texture = &self.content.texture;
        let scale = self.scale as f32;
        (
            texture.width() as f32 / scale,
            texture.height() as f32 / scale,
        )
    }
}

#[derive(Default)]
pub(crate) struct ClientState {
    pub(crate) compositor: CompositorClientState,
}

impl ClientData for ClientState {}

pub(crate) struct State {
    pub(crate) display: DisplayHandle,
    pub(crate) events: LoopHandle<'static, State>,
    pub(crate) compositor: CompositorState,
    pub(crate) shell: XdgShellState,
    pub(crate) shm: ShmState,
    /// Without a seat in it: there are no input devices. The shell protocol names the type.
    pub(crate) seats: SeatState<State>,
    pub(crate) dmabuf: DmabufState,
    pub(crate) buffers: Buffers,
    /// From the back to the front.
    pub(crate) windows: Vec<Window>,
    shown: HashMap<ObjectId, Shown>,
    next_window: u64,
}

impl State {
    pub(crate) fn new(
        display: DisplayHandle,
        events: LoopHandle<'static, State>,
        context: &kgx_wgpu::WgpuContext,
        importer: Option<DmabufImporter>,
    ) -> anyhow::Result<Self> {
        let mut dmabuf = DmabufState::new();
        if let Some(importer) = &importer {
            let formats = importer.formats();
            if formats.is_empty() {
                log::warn!("no dma-buf import: the driver has no layout it can sample");
            } else if let Some(node) = importer.render_node() {
                let feedback = DmabufFeedbackBuilder::new(node, formats).build()?;
                dmabuf.create_global_with_default_feedback::<Self>(&display, &feedback);
            } else {
                dmabuf.create_global::<Self>(&display, formats);
            }
        }
        Ok(Self {
            compositor: CompositorState::new::<Self>(&display),
            shell: XdgShellState::new::<Self>(&display),
            shm: ShmState::new::<Self>(
                &display,
                [wl_shm::Format::Abgr8888, wl_shm::Format::Xbgr8888],
            ),
            seats: SeatState::new(),
            dmabuf,
            buffers: Buffers::new(context, importer),
            windows: Vec::new(),
            shown: HashMap::new(),
            next_window: 0,
            display,
            events,
        })
    }

    pub(crate) fn add_window(&mut self, toplevel: ToplevelSurface) {
        self.next_window += 1;
        self.windows.push(Window {
            id: WindowId(self.next_window),
            toplevel,
            position: Point::default(),
        });
    }

    pub(crate) fn window_infos(&self) -> Vec<WindowInfo> {
        self.windows
            .iter()
            .map(|window| {
                let surface = window.toplevel.wl_surface();
                let (title, app_id, geometry) = with_states(surface, |states| {
                    let names = states
                        .data_map
                        .get::<XdgToplevelSurfaceData>()
                        .and_then(|data| data.lock().ok())
                        .map(|data| (data.title.clone(), data.app_id.clone()));
                    let (title, app_id) = names.unwrap_or_default();
                    (title, app_id, geometry(states))
                });
                WindowInfo {
                    id: window.id,
                    title,
                    app_id,
                    position: (window.position.x, window.position.y),
                    size: self.shown.get(&surface.id()).map(|shown| {
                        geometry.map_or_else(
                            || {
                                let (width, height) = shown.size();
                                (width.ceil() as i32, height.ceil() as i32)
                            },
                            |geometry| (geometry.size.w, geometry.size.h),
                        )
                    }),
                }
            })
            .collect()
    }

    /// Takes what a surface has committed. Says whether that took it off the picture.
    pub(crate) fn take_commit(&mut self, surface: &WlSurface) -> bool {
        let (assignment, damage, scale) = with_states(surface, |states| {
            let mut cached = states.cached_state.get::<SurfaceAttributes>();
            let attributes = cached.current();
            let scale = attributes.buffer_scale.max(1);
            let damage = std::mem::take(&mut attributes.damage);
            (
                attributes.buffer.take(),
                PixelRect::around(&damage, scale),
                scale,
            )
        });
        let id = surface.id();
        if let Some(shown) = self.shown.get_mut(&id) {
            shown.scale = scale;
        }
        match assignment {
            None => false,
            Some(BufferAssignment::Removed) => {
                let unmapped = self.forget_surface(&id);
                if unmapped && let Some(window) = self.window_of(surface) {
                    window.toplevel.reset_initial_configure_sent();
                }
                unmapped
            }
            Some(BufferAssignment::NewBuffer(buffer)) => {
                // A window that draws before it was told its state breaks the protocol, and its
                // client gets the error here.
                let allowed = self
                    .window_of(surface)
                    .is_none_or(|window| window.toplevel.ensure_configured());
                if allowed {
                    self.show(surface, id, buffer, damage, scale);
                }
                false
            }
        }
    }

    fn show(
        &mut self,
        surface: &WlSurface,
        id: ObjectId,
        buffer: WlBuffer,
        damage: Option<PixelRect>,
        scale: i32,
    ) {
        let previous = self.shown.remove(&id).map(|shown| shown.content);
        match self.buffers.load(buffer, previous, damage) {
            Ok(content) => {
                self.shown.insert(id, Shown { content, scale });
            }
            Err(error) => {
                log::warn!("the buffer of {:?} is not shown: {error:#}", surface.id());
            }
        }
    }

    pub(crate) fn window_of(&self, surface: &WlSurface) -> Option<&Window> {
        self.windows
            .iter()
            .find(|window| window.toplevel.wl_surface() == surface)
    }

    /// Says whether the surface showed something.
    pub(crate) fn forget_surface(&mut self, id: &ObjectId) -> bool {
        let shown = self.shown.remove(id);
        let was_shown = shown.is_some();
        if let Some(shown) = shown {
            self.buffers.retire(shown.content);
        }
        was_shown
    }

    /// Puts the windows into a scene of `width` by `height` pixels.
    pub(crate) fn paint(&self, scene: &mut Scene, (width, height): (u32, u32)) {
        let content_mask = ContentMask {
            bounds: bounds((0., 0.), (width as f32, height as f32)),
        };
        for window in &self.windows {
            self.each_shown(window, |_, shown, place| {
                scene.insert_primitive(PaintSurface {
                    order: 0,
                    bounds: bounds((place.x as f32, place.y as f32), shown.size()),
                    content_mask,
                    texture: shown.content.texture.clone(),
                    texture_size: size(
                        DevicePixels(shown.content.texture.width() as i32),
                        DevicePixels(shown.content.texture.height() as i32),
                    ),
                    alpha: shown.content.alpha,
                });
            });
        }
    }

    /// Tells the clients that are in the picture to draw their next frame.
    pub(crate) fn send_frames(&self, (width, height): (u32, u32), time: u32) {
        for window in &self.windows {
            let mut visible = false;
            self.each_shown(window, |_, shown, place| {
                let (surface_width, surface_height) = shown.size();
                visible |= (place.x as f32) < width as f32
                    && (place.y as f32) < height as f32
                    && place.x as f32 + surface_width > 0.
                    && place.y as f32 + surface_height > 0.;
            });
            if !visible {
                continue;
            }
            self.each_shown(window, |states, _, _| {
                let mut cached = states.cached_state.get::<SurfaceAttributes>();
                for callback in cached.current().frame_callbacks.drain(..) {
                    callback.done(time);
                }
            });
        }
    }

    /// Visits the surfaces of a window that show something, from the back to the front, with
    /// their places in the picture. A subsurface is only there while its parent is.
    fn each_shown(
        &self,
        window: &Window,
        mut visit: impl FnMut(&SurfaceData, &Shown, Point<i32, Logical>),
    ) {
        let surface = window.toplevel.wl_surface();
        if !surface.is_alive() {
            return;
        }
        let origin = with_states(surface, geometry)
            .map_or(window.position, |geometry| window.position - geometry.loc);
        with_surface_tree_upward(
            surface,
            origin,
            |surface, states, parent| {
                if self.shown.contains_key(&surface.id()) {
                    TraversalAction::DoChildren(*parent + subsurface_place(states))
                } else {
                    TraversalAction::SkipChildren
                }
            },
            |surface, states, parent| {
                if let Some(shown) = self.shown.get(&surface.id()) {
                    visit(states, shown, *parent + subsurface_place(states));
                }
            },
            |_, _, _| true,
        );
    }
}

fn subsurface_place(states: &SurfaceData) -> Point<i32, Logical> {
    if states.role == Some("subsurface") {
        states
            .cached_state
            .get::<SubsurfaceCachedState>()
            .current()
            .location
    } else {
        Point::default()
    }
}

/// The part of the surface that is the window; around it may be shadows the client draws.
fn geometry(states: &SurfaceData) -> Option<smithay::utils::Rectangle<i32, Logical>> {
    states
        .cached_state
        .get::<SurfaceCachedState>()
        .current()
        .geometry
}

fn bounds((x, y): (f32, f32), (width, height): (f32, f32)) -> Bounds<ScaledPixels> {
    Bounds::new(
        point(ScaledPixels(x), ScaledPixels(y)),
        size(ScaledPixels(width), ScaledPixels(height)),
    )
}
