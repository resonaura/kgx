// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a client of Wayland drags over a window of X11, and drops there.

use smithay::reexports::calloop::LoopHandle;
use smithay::reexports::rustix::pipe::{PipeFlags, pipe_with};
use smithay::reexports::x11rb;
use std::os::fd::AsFd as _;
use wayland_client::protocol::wl_data_device_manager::DndAction;
use x11rb::connection::{Connection as _, RequestConnection as _};
use x11rb::protocol::xproto::{
    AtomEnum, ConnectionExt as _, EventMask, PropMode, SELECTION_NOTIFY_EVENT,
    SelectionNotifyEvent, SelectionRequestEvent, Window as XWindow,
};
use x11rb::wrapper::ConnectionExt as _;

use crate::bridge::Offer;
use crate::state::State;
use crate::transfer::read_all;
use crate::xdnd::{TEXT, Xdnd};

pub(crate) struct ToX11 {
    offer: Offer,
    /// What X11 calls the kinds of the offer.
    kinds: Vec<(u32, String)>,
    /// The window it is over, and whether that takes part in this.
    window: Option<(XWindow, bool)>,
    is_accepted: bool,
    /// The window has not answered yet. Until then it is told of no other place.
    is_waiting: bool,
    next: Option<(i32, i32)>,
    is_dropped: bool,
}

impl ToX11 {
    fn target(&self) -> Option<XWindow> {
        self.window.filter(|(_, is_aware)| *is_aware).map(|w| w.0)
    }
}

impl Xdnd {
    pub(crate) fn take_offer(&mut self, offer: Offer) -> anyhow::Result<()> {
        let mut kinds = Vec::new();
        for kind in &offer.kinds {
            let atom = self.server.intern_atom(false, kind.as_bytes())?;
            kinds.push((atom.reply()?.atom, kind.clone()));
            if kind == TEXT {
                kinds.push((self.atoms.UTF8_STRING, kind.clone()));
            }
        }
        self.to = Some(ToX11 {
            offer,
            kinds,
            window: None,
            is_accepted: false,
            is_waiting: false,
            next: None,
            is_dropped: false,
        });
        let selection = self.atoms.XdndSelection;
        self.server
            .set_selection_owner(self.window, selection, x11rb::CURRENT_TIME)?;
        self.hover(self.over)
    }

    /// It is dragged over another place, or over no window of X11 any more.
    pub(crate) fn hover(&mut self, over: Option<(XWindow, (i32, i32))>) -> anyhow::Result<()> {
        self.over = over;
        let Some(to) = self.to.as_mut().filter(|to| !to.is_dropped) else {
            return Ok(());
        };
        let window = over.map(|(window, _)| window);
        if window != to.window.map(|(window, _)| window) {
            let before = to.target();
            to.window = None;
            to.is_accepted = false;
            to.is_waiting = false;
            to.next = None;
            to.offer.offer.accept(to.offer.serial, None);
            if let Some(before) = before {
                self.tell(before, self.atoms.XdndLeave, [0; 4])?;
            }
            if let Some(window) = window {
                let is_aware = self.is_aware(window)?;
                if let Some(to) = &mut self.to {
                    to.window = Some((window, is_aware));
                }
                if is_aware {
                    self.enter(window)?;
                }
            }
        }
        let Some((to, (_, place))) = self.to.as_mut().zip(over) else {
            return Ok(());
        };
        if to.is_waiting {
            to.next = Some(place);
            return Ok(());
        }
        self.point(place)
    }

    fn is_aware(&self, window: XWindow) -> anyhow::Result<bool> {
        let aware = self.atoms.XdndAware;
        let property = self
            .server
            .get_property(false, window, aware, AtomEnum::ATOM, 0, 1)?;
        let version = property.reply()?.value32().and_then(|mut all| all.next());
        Ok(version.is_some_and(|version| version >= 5))
    }

    fn enter(&self, window: XWindow) -> anyhow::Result<()> {
        let Some(to) = &self.to else {
            return Ok(());
        };
        let kinds: Vec<u32> = to.kinds.iter().map(|(atom, _)| *atom).collect();
        self.server.change_property32(
            PropMode::REPLACE,
            self.window,
            self.atoms.XdndTypeList,
            AtomEnum::ATOM,
            &kinds,
        )?;
        let first = |index: usize| kinds.get(index).copied().unwrap_or(x11rb::NONE);
        // The lowest bit sends the window to the list.
        let version = 5 << 24 | u32::from(kinds.len() > 3);
        let about = [version, first(0), first(1), first(2)];
        self.tell(window, self.atoms.XdndEnter, about)
    }

    fn point(&mut self, (x, y): (i32, i32)) -> anyhow::Result<()> {
        let Some(to) = &mut self.to else {
            return Ok(());
        };
        let Some(window) = to.target() else {
            return Ok(());
        };
        to.is_waiting = true;
        let wanted = if to.offer.actions.contains(DndAction::Copy) {
            DndAction::Copy
        } else {
            DndAction::Move
        };
        let place = (x as u32 & 0xffff) << 16 | (y as u32 & 0xffff);
        let about = [0, place, x11rb::CURRENT_TIME, self.action_atom(wanted)];
        self.tell(window, self.atoms.XdndPosition, about)
    }

    /// `XdndStatus`: whether the window would take it here.
    pub(crate) fn target_answers(&mut self, data: [u32; 5]) -> anyhow::Result<()> {
        let [window, flags, _, _, action] = data;
        let is_move = action == self.atoms.XdndActionMove;
        let Some(to) = self.to.as_mut().filter(|to| to.target() == Some(window)) else {
            return Ok(());
        };
        if to.is_dropped {
            return Ok(());
        }
        to.is_accepted = flags & 1 != 0;
        to.is_waiting = false;
        let (offer, serial) = (&to.offer.offer, to.offer.serial);
        if to.is_accepted {
            offer.accept(serial, to.offer.kinds.first().cloned());
            let action = if is_move {
                DndAction::Move
            } else {
                DndAction::Copy
            };
            offer.set_actions(action, action);
        } else {
            offer.accept(serial, None);
        }
        self.bridge.flush();
        match self.to.as_mut().and_then(|to| to.next.take()) {
            Some(place) => self.point(place),
            None => Ok(()),
        }
    }

    pub(crate) fn lose_offer(&mut self) -> anyhow::Result<()> {
        // It also leaves after a drop. Then the window still reads it.
        if self.to.as_ref().is_none_or(|to| to.is_dropped) {
            return Ok(());
        }
        let over = self.over;
        self.hover(None)?;
        self.over = over;
        self.forget_offer();
        Ok(())
    }

    fn forget_offer(&mut self) {
        if let Some(to) = self.to.take() {
            to.offer.offer.destroy();
        }
    }

    pub(crate) fn drop_offer(&mut self) -> anyhow::Result<()> {
        let Some(to) = &mut self.to else {
            return Ok(());
        };
        match to.target().filter(|_| to.is_accepted) {
            Some(window) => {
                to.is_dropped = true;
                let about = [0, x11rb::CURRENT_TIME, 0, 0];
                self.tell(window, self.atoms.XdndDrop, about)
            }
            None => {
                self.forget_offer();
                Ok(())
            }
        }
    }

    /// `XdndFinished`: the window has read all it wants.
    pub(crate) fn target_finishes(&mut self, data: [u32; 5]) -> anyhow::Result<()> {
        let [window, flags, ..] = data;
        if let Some(to) = &self.to
            && to.is_dropped
            && to.target() == Some(window)
        {
            if flags & 1 != 0 {
                to.offer.offer.finish();
            }
            self.forget_offer();
            self.bridge.flush();
        }
        Ok(())
    }

    /// The window reads what is dragged. The client writes it.
    pub(crate) fn give(
        &self,
        events: &LoopHandle<'static, State>,
        request: SelectionRequestEvent,
    ) -> anyhow::Result<()> {
        let Some(to) = &self.to else {
            return self.answer(request, None);
        };
        if request.target == self.atoms.TARGETS {
            let kinds = to.kinds.iter().map(|(atom, _)| *atom);
            let kinds: Vec<u32> = kinds.chain([self.atoms.TARGETS]).collect();
            self.server.change_property32(
                PropMode::REPLACE,
                request.requestor,
                request.property,
                AtomEnum::ATOM,
                &kinds,
            )?;
            return self.notify(request, request.property);
        }
        let kind = to.kinds.iter().find(|(atom, _)| *atom == request.target);
        let Some((_, kind)) = kind else {
            return self.answer(request, None);
        };
        let (reader, writer) = pipe_with(PipeFlags::CLOEXEC)?;
        to.offer.offer.receive(kind.clone(), writer.as_fd());
        self.bridge.flush();
        read_all(events, reader, move |state, bytes| {
            if let Some(xdnd) = &state.xdnd
                && let Err(error) = xdnd.answer(request, bytes)
            {
                log::debug!("dragged data does not get to X11: {error:#}");
            }
        })
    }

    fn answer(&self, request: SelectionRequestEvent, bytes: Option<Vec<u8>>) -> anyhow::Result<()> {
        // Without room for the request around it, this is what the server takes at once.
        let most = self.server.maximum_request_bytes().saturating_sub(64);
        let Some(bytes) = bytes.filter(|bytes| bytes.len() <= most) else {
            return self.notify(request, x11rb::NONE);
        };
        self.server.change_property8(
            PropMode::REPLACE,
            request.requestor,
            request.property,
            request.target,
            &bytes,
        )?;
        self.notify(request, request.property)
    }

    fn notify(&self, request: SelectionRequestEvent, property: u32) -> anyhow::Result<()> {
        let done = SelectionNotifyEvent {
            response_type: SELECTION_NOTIFY_EVENT,
            sequence: 0,
            time: request.time,
            requestor: request.requestor,
            selection: request.selection,
            target: request.target,
            property,
        };
        self.server
            .send_event(false, request.requestor, EventMask::NO_EVENT, done)?;
        self.server.flush()?;
        Ok(())
    }
}
