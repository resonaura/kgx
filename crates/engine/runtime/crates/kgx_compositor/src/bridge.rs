// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The programs of X11 as one client of Wayland, for data that is dragged. XWayland knows nothing
//! of that, so the compositor connects to itself: this client gets what other clients drag over a
//! window of X11, and drags what a program of X11 has taken.

use std::io::ErrorKind;
use std::os::fd::OwnedFd;
use std::os::unix::net::UnixStream;
use std::sync::Arc;

use anyhow::Context as _;
use smithay::reexports::wayland_server::{Client, DisplayHandle};
use wayland_client::backend::WaylandError;
use wayland_client::protocol::wl_data_device::{self, WlDataDevice};
use wayland_client::protocol::wl_data_device_manager::{DndAction, WlDataDeviceManager};
use wayland_client::protocol::wl_data_offer::{self, WlDataOffer};
use wayland_client::protocol::wl_data_source::{self, WlDataSource};
use wayland_client::protocol::wl_registry::{self, WlRegistry};
use wayland_client::protocol::{wl_compositor, wl_seat, wl_surface};
use wayland_client::{
    Connection, Dispatch, EventQueue, QueueHandle, WEnum, delegate_noop, event_created_child,
};

use crate::state::ClientState;

/// What the bridge hears from the other clients.
pub(crate) enum Told {
    /// Something is dragged over a window of X11.
    Offered(Offer),
    Left,
    Dropped,
    /// The other side wants to have what a program of X11 drags.
    Wanted {
        kind: String,
        to: OwnedFd,
    },
    /// What the client under the pointer would do with it. It takes it if that is anything:
    /// Smithay does not pass on whether a client likes the kinds, and cancels the drop if not.
    Action(DndAction),
    Finished,
    Cancelled,
}

pub(crate) struct Offer {
    pub(crate) offer: WlDataOffer,
    pub(crate) serial: u32,
    pub(crate) kinds: Vec<String>,
    pub(crate) actions: DndAction,
}

#[derive(Default)]
struct Ears {
    compositor: Option<wl_compositor::WlCompositor>,
    seat: Option<wl_seat::WlSeat>,
    manager: Option<WlDataDeviceManager>,
    device: Option<(WlDataDevice, wl_surface::WlSurface)>,
    /// Of the offer that is described now.
    kinds: Vec<String>,
    actions: Option<DndAction>,
    told: Vec<Told>,
}

pub(crate) struct Bridge {
    connection: Connection,
    queue: EventQueue<Ears>,
    ears: Ears,
    source: Option<WlDataSource>,
}

impl Bridge {
    /// Also gives how the compositor knows it, and what is readable when there is something to
    /// [hear](Self::hear).
    pub(crate) fn new(display: &mut DisplayHandle) -> anyhow::Result<(Self, Client, OwnedFd)> {
        let (own, other) = UnixStream::pair()?;
        let readable = own.try_clone()?.into();
        let client = display.insert_client(other, Arc::new(ClientState::default()))?;
        let connection = Connection::from_socket(own).context("connecting to itself")?;
        let queue = connection.new_event_queue();
        connection.display().get_registry(&queue.handle(), ());
        let bridge = Self {
            connection,
            queue,
            ears: Ears::default(),
            source: None,
        };
        bridge.flush();
        Ok((bridge, client, readable))
    }

    pub(crate) fn flush(&self) {
        if let Err(error) = self.connection.flush() {
            log::warn!("X11 and Wayland cannot drag to each other: {error}");
        }
    }

    pub(crate) fn hear(&mut self) -> anyhow::Result<Vec<Told>> {
        if let Some(guard) = self.queue.prepare_read() {
            match guard.read() {
                Ok(_) => {}
                Err(WaylandError::Io(error)) if error.kind() == ErrorKind::WouldBlock => {}
                Err(error) => return Err(error.into()),
            }
        }
        self.queue.dispatch_pending(&mut self.ears)?;
        self.flush();
        Ok(std::mem::take(&mut self.ears.told))
    }

    /// Drags something with the press of this serial.
    pub(crate) fn drag(&mut self, kinds: impl Iterator<Item = String>, serial: u32) {
        let (Some(manager), Some((device, surface))) = (&self.ears.manager, &self.ears.device)
        else {
            return;
        };
        let source = manager.create_data_source(&self.queue.handle(), ());
        kinds.for_each(|kind| source.offer(kind));
        source.set_actions(DndAction::Copy | DndAction::Move);
        device.start_drag(Some(&source), surface, None, serial);
        self.source = Some(source);
        self.flush();
    }

    pub(crate) fn end_drag(&mut self) {
        if let Some(source) = self.source.take() {
            source.destroy();
            self.flush();
        }
    }
}

impl Dispatch<WlRegistry, ()> for Ears {
    fn event(
        ears: &mut Self,
        registry: &WlRegistry,
        event: wl_registry::Event,
        (): &(),
        _: &Connection,
        queue: &QueueHandle<Self>,
    ) {
        let wl_registry::Event::Global {
            name, interface, ..
        } = event
        else {
            return;
        };
        match interface.as_str() {
            "wl_compositor" => ears.compositor = Some(registry.bind(name, 4, queue, ())),
            "wl_seat" => ears.seat = Some(registry.bind(name, 1, queue, ())),
            "wl_data_device_manager" => ears.manager = Some(registry.bind(name, 3, queue, ())),
            _ => return,
        }
        if let (Some(compositor), Some(seat), Some(manager), None) =
            (&ears.compositor, &ears.seat, &ears.manager, &ears.device)
        {
            let device = manager.get_data_device(seat, queue, ());
            ears.device = Some((device, compositor.create_surface(queue, ())));
        }
    }
}

impl Dispatch<WlDataDevice, ()> for Ears {
    fn event(
        ears: &mut Self,
        _: &WlDataDevice,
        event: wl_data_device::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            wl_data_device::Event::DataOffer { .. } => {
                ears.kinds.clear();
                ears.actions = None;
            }
            wl_data_device::Event::Enter {
                serial,
                id: Some(offer),
                ..
            } => ears.told.push(Told::Offered(Offer {
                offer,
                serial,
                kinds: std::mem::take(&mut ears.kinds),
                actions: ears.actions.unwrap_or(DndAction::Copy),
            })),
            wl_data_device::Event::Leave => ears.told.push(Told::Left),
            wl_data_device::Event::Drop => ears.told.push(Told::Dropped),
            // The way of the pointer is known without the detour.
            _ => {}
        }
    }

    event_created_child!(Ears, WlDataDevice, [
        wl_data_device::EVT_DATA_OFFER_OPCODE => (WlDataOffer, ()),
    ]);
}

impl Dispatch<WlDataOffer, ()> for Ears {
    fn event(
        ears: &mut Self,
        _: &WlDataOffer,
        event: wl_data_offer::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            wl_data_offer::Event::Offer { mime_type } => ears.kinds.push(mime_type),
            wl_data_offer::Event::SourceActions { source_actions } => {
                ears.actions = source_actions.into_result().ok();
            }
            _ => {}
        }
    }
}

impl Dispatch<WlDataSource, ()> for Ears {
    fn event(
        ears: &mut Self,
        _: &WlDataSource,
        event: wl_data_source::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        ears.told.push(match event {
            wl_data_source::Event::Send { mime_type, fd } => Told::Wanted {
                kind: mime_type,
                to: fd,
            },
            wl_data_source::Event::Action {
                dnd_action: WEnum::Value(action),
            } => Told::Action(action),
            wl_data_source::Event::DndFinished => Told::Finished,
            wl_data_source::Event::Cancelled => Told::Cancelled,
            _ => return,
        });
    }
}

delegate_noop!(Ears: ignore wl_compositor::WlCompositor);
delegate_noop!(Ears: ignore wl_seat::WlSeat);
delegate_noop!(Ears: ignore wl_surface::WlSurface);
delegate_noop!(Ears: ignore WlDataDeviceManager);
