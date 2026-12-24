// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a program of X11 drags over a window of Wayland. The program has taken the pointer inside
//! of the X server and follows it to the end, so XWayland goes on to hear of the pointer while the
//! drag of Wayland has it.

use std::collections::VecDeque;
use std::os::fd::OwnedFd;

use smithay::backend::input::ButtonState;
use smithay::input::pointer::{ButtonEvent, MotionEvent, PointerTarget};
use smithay::reexports::calloop::LoopHandle;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::x11rb;
use smithay::utils::{Logical, Point, SERIAL_COUNTER};
use wayland_client::protocol::wl_data_device_manager::DndAction;
use x11rb::connection::Connection as _;
use x11rb::protocol::xproto::{
    AtomEnum, ConnectionExt as _, Property, PropertyNotifyEvent, Window as XWindow,
};

use crate::density::compositor_state;
use crate::seat::Drag;
use crate::state::State;
use crate::transfer::write_all;
use crate::xdnd::{TEXT, Xdnd};

pub(crate) struct FromX11 {
    /// The surface of the window it was taken from, and where that began.
    held: (WlSurface, Point<f64, Logical>),
    /// Of the press.
    serial: u32,
    /// The bridge was asked to drag, and it does.
    is_begun: bool,
    pub(crate) is_grabbed: bool,
    source: XWindow,
    kinds: Vec<(String, u32)>,
    /// When the program last said something, by the clock of X11.
    time: u32,
    /// The surface under the pointer, and what its client would do with it.
    over: Option<WlSurface>,
    pub(crate) action: DndAction,
    is_dropped: bool,
    /// Who waits for which kind. The first one is read now.
    wanted: VecDeque<(u32, OwnedFd)>,
    read: Vec<u8>,
    comes_in_parts: bool,
}

impl State {
    /// A program of X11 has announced that it drags something.
    pub(crate) fn begin_from_x11(&mut self) {
        let pointer = self.pointer.clone();
        let press = pointer.with_grab(|serial, grab| {
            let (focus, origin) = grab.start_data().focus.clone()?;
            Some((serial, focus.0, origin))
        });
        let Some((serial, surface, origin)) = press.flatten() else {
            return;
        };
        let client = surface.client();
        if client.as_ref().and_then(compositor_state).is_none() || self.drag.is_some() {
            return;
        }
        let Some(xdnd) = &mut self.xdnd else {
            return;
        };
        xdnd.from = Some(FromX11 {
            held: (surface, origin),
            serial: serial.into(),
            is_begun: false,
            is_grabbed: false,
            source: x11rb::NONE,
            kinds: Vec::new(),
            time: x11rb::CURRENT_TIME,
            over: None,
            action: DndAction::empty(),
            is_dropped: false,
            wanted: VecDeque::new(),
            read: Vec::new(),
            comes_in_parts: false,
        });
        self.drag = Some(Drag {
            window: self.aimed_window(),
            icon: None,
        });
    }

    pub(crate) fn is_dragged_by_x11(&self) -> bool {
        self.xdnd.as_ref().is_some_and(|xdnd| xdnd.from.is_some())
    }

    pub(crate) fn is_held_by_x11(&self, surface: &WlSurface) -> bool {
        let from = self.xdnd.as_ref().and_then(|xdnd| xdnd.from.as_ref());
        from.is_some_and(|from| from.held.0 == *surface)
    }

    /// The drag of the bridge has the pointer now.
    pub(crate) fn grab_for_x11(&mut self) {
        let from = self.xdnd.as_mut().and_then(|xdnd| xdnd.from.as_mut());
        if let Some(from) = from {
            from.is_grabbed = true;
        }
    }

    fn held(&self) -> Option<(WlSurface, Point<f64, Logical>)> {
        let from = self.xdnd.as_ref()?.from.as_ref()?;
        from.is_grabbed.then(|| from.held.clone())
    }

    pub(crate) fn move_held(&mut self, location: Point<f64, Logical>) {
        let Some((surface, origin)) = self.held() else {
            return;
        };
        let event = MotionEvent {
            location: location - origin,
            serial: SERIAL_COUNTER.next_serial(),
            time: self.now(),
        };
        let seat = self.seat.clone();
        PointerTarget::motion(&surface, &seat, self, &event);
        PointerTarget::frame(&surface, &seat, self);
    }

    /// The user lets go, before anybody else hears of it.
    pub(crate) fn release_held(&mut self, event: &ButtonEvent) {
        if event.state != ButtonState::Released || !self.is_dragged_by_x11() {
            return;
        }
        // Only the button it was taken with ends it.
        let start = self.pointer.grab_start_data();
        if start.is_some_and(|start| start.button != event.button) {
            return;
        }
        if let Some((surface, _)) = self.held() {
            let seat = self.seat.clone();
            PointerTarget::button(&surface, &seat, self, event);
            PointerTarget::frame(&surface, &seat, self);
            let serial = SERIAL_COUNTER.next_serial();
            PointerTarget::leave(&surface, &seat, self, serial, event.time);
            return;
        }
        // It never was over a window of Wayland.
        self.drag = None;
        if let Some(xdnd) = &mut self.xdnd
            && let Err(error) = xdnd.end_from_x11(false)
        {
            log::debug!("a drag of X11 does not end: {error:#}");
        }
    }
}

impl Xdnd {
    /// `XdndEnter`: the program has found the window that speaks for Wayland.
    pub(crate) fn source_enters(&mut self, data: [u32; 5]) -> anyhow::Result<()> {
        let [source, flags, few @ ..] = data;
        let Some(from) = self.from.as_mut() else {
            return Ok(());
        };
        from.source = source;
        if from.is_begun {
            return Ok(());
        }
        let list = self.atoms.XdndTypeList;
        let atoms: Vec<u32> = if flags & 1 != 0 {
            let list = self
                .server
                .get_property(false, source, list, AtomEnum::ATOM, 0, 1024)?;
            let list = list.reply()?;
            list.value32().into_iter().flatten().collect()
        } else {
            few.into_iter()
                .filter(|atom| *atom != x11rb::NONE)
                .collect()
        };
        for atom in atoms {
            let name = self.server.get_atom_name(atom)?.reply()?.name;
            let mut name = String::from_utf8_lossy(&name).into_owned();
            if atom == self.atoms.UTF8_STRING {
                name = TEXT.into();
            }
            if !from.kinds.iter().any(|(known, _)| *known == name) {
                from.kinds.push((name, atom));
            }
        }
        from.is_begun = true;
        let kinds = from.kinds.iter().map(|(name, _)| name.clone());
        self.bridge.drag(kinds, from.serial);
        Ok(())
    }

    /// `XdndPosition`: it wants to hear whether it may drop here.
    pub(crate) fn source_moves(&mut self, data: [u32; 5]) -> anyhow::Result<()> {
        self.answer_source(|from| from.time = data[3])
    }

    /// Another client has not said yet what it would do.
    pub(crate) fn pass_over(&mut self, surface: Option<WlSurface>) -> anyhow::Result<()> {
        match &mut self.from {
            Some(from) if from.over != surface => from.over = surface,
            _ => return Ok(()),
        }
        self.answer_source(|from| from.action = DndAction::empty())
    }

    pub(crate) fn answer_source(
        &mut self,
        change: impl FnOnce(&mut FromX11),
    ) -> anyhow::Result<()> {
        let Some(from) = &mut self.from else {
            return Ok(());
        };
        change(from);
        if from.source == x11rb::NONE || from.is_dropped {
            return Ok(());
        }
        let (source, wanted) = (from.source, from.action);
        let action = self.action_atom(wanted);
        // The second bit asks for every move of the pointer.
        let about = [2 | u32::from(action != x11rb::NONE), 0, 0, action];
        self.tell(source, self.atoms.XdndStatus, about)
    }

    /// `XdndDrop`.
    pub(crate) fn source_drops(&mut self, data: [u32; 5]) -> anyhow::Result<()> {
        let [source, _, time, ..] = data;
        match &mut self.from {
            Some(from) => {
                from.is_dropped = true;
                from.time = time;
                Ok(())
            }
            // The client of Wayland did not want it.
            None => self.tell(source, self.atoms.XdndFinished, [0; 4]),
        }
    }

    /// A client of Wayland reads it.
    pub(crate) fn want(&mut self, kind: &str, to: OwnedFd) -> anyhow::Result<()> {
        let Some(from) = &mut self.from else {
            return Ok(());
        };
        let Some((_, atom)) = from.kinds.iter().find(|(name, _)| name == kind) else {
            return Ok(());
        };
        from.wanted.push_back((*atom, to));
        if from.wanted.len() == 1 {
            self.ask()?;
        }
        Ok(())
    }

    /// Asks the program for what is wanted next.
    fn ask(&self) -> anyhow::Result<()> {
        if let Some(from) = &self.from
            && let Some((kind, _)) = from.wanted.front()
        {
            let (selection, property) = (self.atoms.XdndSelection, self.atoms.DATA);
            self.server
                .convert_selection(self.window, selection, *kind, property, from.time)?;
            self.server.flush()?;
        }
        Ok(())
    }

    /// The program has answered.
    pub(crate) fn receive(
        &mut self,
        events: &LoopHandle<'static, State>,
        property: u32,
    ) -> anyhow::Result<()> {
        if property == x11rb::NONE {
            return self.pass_on(events);
        }
        let (kind, bytes) = self.take_property()?;
        let Some(from) = &mut self.from else {
            return Ok(());
        };
        if kind == self.atoms.INCR {
            // Every part comes once the last one was taken away.
            from.comes_in_parts = true;
            return Ok(());
        }
        from.read = bytes;
        self.pass_on(events)
    }

    pub(crate) fn receive_part(
        &mut self,
        events: &LoopHandle<'static, State>,
        notify: &PropertyNotifyEvent,
    ) -> anyhow::Result<()> {
        let is_part = notify.atom == self.atoms.DATA && notify.state == Property::NEW_VALUE;
        if !is_part || !self.from.as_ref().is_some_and(|from| from.comes_in_parts) {
            return Ok(());
        }
        let (_, bytes) = self.take_property()?;
        if bytes.is_empty() {
            return self.pass_on(events);
        }
        if let Some(from) = &mut self.from {
            from.read.extend(bytes);
        }
        Ok(())
    }

    fn take_property(&self) -> anyhow::Result<(u32, Vec<u8>)> {
        let property = self.server.get_property(
            true,
            self.window,
            self.atoms.DATA,
            AtomEnum::ANY,
            0,
            u32::MAX / 4,
        )?;
        let property = property.reply()?;
        Ok((property.type_, property.value))
    }

    /// Gives the client what was read, and goes on with the next.
    fn pass_on(&mut self, events: &LoopHandle<'static, State>) -> anyhow::Result<()> {
        let Some(from) = &mut self.from else {
            return Ok(());
        };
        from.comes_in_parts = false;
        let bytes = std::mem::take(&mut from.read);
        if let Some((_, to)) = from.wanted.pop_front() {
            write_all(events, to, bytes)?;
        }
        self.ask()
    }

    /// The client of Wayland has all it wants, or wants nothing of it.
    pub(crate) fn end_from_x11(&mut self, is_taken: bool) -> anyhow::Result<()> {
        self.bridge.end_drag();
        let Some(from) = self.from.take() else {
            return Ok(());
        };
        if is_taken || from.is_dropped {
            let action = if is_taken {
                self.action_atom(from.action)
            } else {
                x11rb::NONE
            };
            let about = [u32::from(is_taken), action, 0, 0];
            self.tell(from.source, self.atoms.XdndFinished, about)?;
        }
        self.cover(false)
    }
}
