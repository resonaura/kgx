// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What the compositor does when a client asks for something.

use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::input::{SeatHandler, SeatState};
use smithay::reexports::calloop::Interest;
use smithay::reexports::wayland_server::protocol::wl_buffer::WlBuffer;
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
use smithay::wayland::shell::xdg::{
    PopupSurface, PositionerState, ToplevelSurface, XdgShellHandler, XdgShellState,
};
use smithay::wayland::shm::{ShmHandler, ShmState};
use smithay::{delegate_compositor, delegate_dmabuf, delegate_shm, delegate_xdg_shell};

use crate::state::{ClientState, State};

impl CompositorHandler for State {
    fn compositor_state(&mut self) -> &mut CompositorState {
        &mut self.compositor
    }

    fn client_compositor_state<'a>(&self, client: &'a Client) -> &'a CompositorClientState {
        &client
            .get_data::<ClientState>()
            .expect("every client is inserted with a ClientState")
            .compositor
    }

    fn new_surface(&mut self, surface: &WlSurface) {
        add_pre_commit_hook::<Self, _>(surface, |state, _, surface| state.wait_for_pixels(surface));
    }

    fn commit(&mut self, surface: &WlSurface) {
        let unmapped = self.take_commit(surface);
        // The commit after the one that unmaps a window starts it again, with a configure.
        if !unmapped
            && let Some(window) = self.window_of(surface)
            && !window.toplevel.is_initial_configure_sent()
        {
            window.toplevel.send_configure();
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

impl SeatHandler for State {
    type KeyboardFocus = WlSurface;
    type PointerFocus = WlSurface;
    type TouchFocus = WlSurface;

    fn seat_state(&mut self) -> &mut SeatState<Self> {
        &mut self.seats
    }
}

impl XdgShellHandler for State {
    fn xdg_shell_state(&mut self) -> &mut XdgShellState {
        &mut self.shell
    }

    fn new_toplevel(&mut self, surface: ToplevelSurface) {
        // The configure goes out with the first commit, as the protocol wants it.
        self.add_window(surface);
    }

    fn toplevel_destroyed(&mut self, surface: ToplevelSurface) {
        self.windows.retain(|window| window.toplevel != surface);
    }

    // Popups need input to be of use, and to be closed again (K10.3). Until then a client is told
    // at once that its popup was dismissed, so it does not wait for one.
    fn new_popup(&mut self, surface: PopupSurface, _: PositionerState) {
        surface.send_popup_done();
    }

    fn grab(&mut self, surface: PopupSurface, _: WlSeat, _: Serial) {
        surface.send_popup_done();
    }

    fn reposition_request(&mut self, surface: PopupSurface, _: PositionerState, token: u32) {
        surface.send_repositioned(token);
    }
}

delegate_compositor!(State);
delegate_shm!(State);
delegate_dmabuf!(State);
delegate_xdg_shell!(State);
