// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the compositor does when a client asks for something.

use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::reexports::calloop::Interest;
use smithay::reexports::wayland_protocols::xdg::decoration::zv1::server::zxdg_toplevel_decoration_v1::Mode;
use smithay::reexports::wayland_protocols::xdg::shell::server::xdg_toplevel::ResizeEdge;
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
use smithay::reexports::wayland_server::protocol::wl_output::WlOutput;
use smithay::reexports::wayland_server::protocol::wl_seat::WlSeat;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{Client, Resource as _};
use smithay::utils::Serial;
use smithay::wayland::buffer::BufferHandler;
use smithay::wayland::compositor::{
    BufferAssignment, CompositorClientState, CompositorHandler, CompositorState, SurfaceAttributes,
    add_blocker, add_pre_commit_hook, with_states,
};
use smithay::wayland::dmabuf::{
    DmabufGlobal, DmabufHandler, DmabufState, ImportNotifier, get_dmabuf,
};
use smithay::wayland::shell::xdg::decoration::XdgDecorationHandler;
use smithay::wayland::shell::xdg::{
    PopupSurface, PositionerState, ToplevelSurface, XdgShellHandler, XdgShellState,
};
use smithay::wayland::shm::{ShmHandler, ShmState};
use smithay::{delegate_compositor, delegate_dmabuf, delegate_shm, delegate_xdg_decoration, delegate_xdg_shell};

use crate::density;
use crate::state::{ClientState, State};
use crate::toplevel::Toplevel;
use crate::windows::Fill;

impl CompositorHandler for State {
    fn compositor_state(&mut self) -> &mut CompositorState {
        &mut self.compositor
    }

    fn client_compositor_state<'a>(&self, client: &'a Client) -> &'a CompositorClientState {
        let ours = client.get_data::<ClientState>();
        ours.map(|state| &state.compositor)
            .or_else(|| density::compositor_state(client))
            .expect("every client but Xwayland is inserted with a ClientState")
    }

    fn new_surface(&mut self, surface: &WlSurface) {
        self.know_bridge(surface);
        add_pre_commit_hook::<Self, _>(surface, |state, _, surface| state.wait_for_pixels(surface));
    }

    fn commit(&mut self, surface: &WlSurface) {
        let unmapped = self.take_commit(surface);
        if self.lock_surface_committed(surface) {
            return;
        }
        if !self.window_committed(surface, unmapped) {
            self.popup_committed(surface, unmapped);
        }
    }

    fn destroyed(&mut self, surface: &WlSurface) {
        self.forget_surface(&surface.id());
    }
}

impl State {
    /// Holds a commit back while the GPU of the client still draws into the dma-buf.
    fn wait_for_pixels(&mut self, surface: &WlSurface) {
        let pending = with_states(surface, |states| {
            let mut cached = states.cached_state.get::<SurfaceAttributes>();
            match &cached.pending().buffer {
                Some(BufferAssignment::NewBuffer(buffer)) => get_dmabuf(buffer).cloned().ok(),
                _ => None,
            }
        });
        let (Some(dmabuf), Some(client)) = (pending, surface.client()) else {
            return;
        };
        let Ok((blocker, source)) = dmabuf.generate_blocker(Interest::READ) else {
            return; // The pixels are there.
        };
        let waiting = self.events.insert_source(source, move |(), _, state| {
            let display = state.display.clone();
            state
                .client_compositor_state(&client)
                .blocker_cleared(state, &display);
            Ok(())
        });
        match waiting {
            Ok(_) => add_blocker(surface, blocker),
            Err(error) => log::warn!("not waiting for the pixels of a client: {error}"),
        }
    }
}

impl BufferHandler for State {
    fn buffer_destroyed(&mut self, buffer: &WlBuffer) {
        self.buffers.remove(buffer);
    }
}

impl ShmHandler for State {
    fn shm_state(&self) -> &ShmState {
        &self.shm
    }
}

impl DmabufHandler for State {
    fn dmabuf_state(&mut self) -> &mut DmabufState {
        &mut self.dmabuf
    }

    fn dmabuf_imported(&mut self, _: &DmabufGlobal, dmabuf: Dmabuf, notifier: ImportNotifier) {
        match self.buffers.import(&dmabuf) {
            Ok(texture) => {
                // It fails when the client is gone, and the texture goes with it.
                if let Ok(buffer) = notifier.successful::<Self>() {
                    self.buffers.add(&buffer, &dmabuf, texture);
                }
            }
            Err(error) => {
                log::warn!("a dma-buf is refused: {error:#}");
                notifier.failed();
            }
        }
    }
}

impl XdgShellHandler for State {
    fn xdg_shell_state(&mut self) -> &mut XdgShellState {
        &mut self.shell
    }

    fn new_toplevel(&mut self, surface: ToplevelSurface) {
        // The configure goes out with the first commit, as the protocol wants it.
        self.add_window(Toplevel::Wayland(surface));
    }

    fn toplevel_destroyed(&mut self, surface: ToplevelSurface) {
        if let Some(id) = self.window_of(surface.wl_surface()).map(|window| window.id) {
            self.remove_window(id);
        }
    }

    fn title_changed(&mut self, _: ToplevelSurface) {
        self.changed = true;
    }

    fn app_id_changed(&mut self, _: ToplevelSurface) {
        self.changed = true;
    }

    fn new_popup(&mut self, surface: PopupSurface, positioner: PositionerState) {
        self.add_popup(surface, positioner);
    }

    fn grab(&mut self, surface: PopupSurface, _: WlSeat, serial: Serial) {
        self.grab_popup(&surface, serial);
    }

    fn reposition_request(
        &mut self,
        surface: PopupSurface,
        positioner: PositionerState,
        token: u32,
    ) {
        self.place_popup(&surface, positioner);
        surface.send_repositioned(token);
    }

    fn move_request(&mut self, surface: ToplevelSurface, _: WlSeat, serial: Serial) {
        self.drag_window(surface.wl_surface(), Some(serial));
    }

    fn resize_request(
        &mut self,
        surface: ToplevelSurface,
        _: WlSeat,
        serial: Serial,
        edge: ResizeEdge,
    ) {
        self.resize_window(surface.wl_surface(), Some(serial), edge.into());
    }

    fn maximize_request(&mut self, surface: ToplevelSurface) {
        self.fill(&surface, Fill::Maximized, true);
    }

    fn unmaximize_request(&mut self, surface: ToplevelSurface) {
        self.fill(&surface, Fill::Maximized, false);
    }

    fn fullscreen_request(&mut self, surface: ToplevelSurface, output: Option<WlOutput>) {
        let wanted = output.and_then(|output| self.screen_named_by(&output));
        if let Some(window) = self.window_of(surface.wl_surface()) {
            self.fill_area(window.id, Fill::Fullscreen, true, wanted);
        }
    }

    fn unfullscreen_request(&mut self, surface: ToplevelSurface) {
        self.fill(&surface, Fill::Fullscreen, false);
    }

    fn minimize_request(&mut self, surface: ToplevelSurface) {
        if let Some(window) = self.window_of(surface.wl_surface()) {
            self.minimize(window.id);
        }
    }
}

impl State {
    fn fill(&mut self, surface: &ToplevelSurface, fill: Fill, on: bool) {
        if let Some(window) = self.window_of(surface.wl_surface()) {
            self.fill_asked(window.id, fill, on);
        }
    }
}

impl XdgDecorationHandler for State {
    fn new_decoration(&mut self, toplevel: ToplevelSurface) {
        self.record_frame_wish(&toplevel, None);
        let mode = self.effective_frame_mode_for(&toplevel, None);
        self.set_frame(&toplevel, mode);
    }

    fn request_mode(&mut self, toplevel: ToplevelSurface, mode: Mode) {
        self.record_frame_wish(&toplevel, Some(mode));
        let effective = self.effective_frame_mode_for(&toplevel, Some(mode));
        self.set_frame(&toplevel, effective);
    }

    fn unset_mode(&mut self, toplevel: ToplevelSurface) {
        self.record_frame_wish(&toplevel, None);
        let mode = self.effective_frame_mode_for(&toplevel, None);
        self.set_frame(&toplevel, mode);
    }
}

delegate_compositor!(State);
delegate_shm!(State);
delegate_dmabuf!(State);
delegate_xdg_shell!(State);
delegate_xdg_decoration!(State);
