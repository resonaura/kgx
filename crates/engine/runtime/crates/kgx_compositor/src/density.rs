// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Programs of X11 know nothing of a scale that belongs to a screen. They get all pixels of it and
//! are told how large to draw, so that nobody has to stretch what they have drawn.

use smithay::reexports::wayland_server::Client;
use smithay::reexports::wayland_server::Resource as _;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::wayland::compositor::CompositorClientState;
use smithay::xwayland::XWaylandClientData;
use smithay::xwayland::xwm::settings::Value;

use crate::state::State;
use crate::toplevel::Toplevel;

/// What makes text its normal size where one pixel is one: 96 dots per inch, in parts of 1024.
const DOTS: f64 = 96. * 1024.;

impl State {
    /// The coordinates of XWayland are the pixels of the screen. Before it hears of the screen.
    pub(crate) fn scale_xwayland(&self, client: &Client, scale: f64) {
        if let Some(state) = compositor_state(client) {
            state.set_client_scale(scale);
        }
    }

    /// Tells the programs of X11 the scale of the screen, and their windows the size this makes.
    pub(crate) fn scale_x11(&mut self) {
        let scale = self.scale();
        let manager = self.x11.as_mut().and_then(|x11| x11.manager.as_mut());
        let Some(manager) = manager else {
            return;
        };
        if let Err(error) = manager.set_xsettings(settings(scale).into_iter()) {
            log::debug!("the programs of X11 do not know the scale: {error}");
        }
        for window in &self.windows {
            if let Toplevel::X11 { window, .. } = &window.toplevel
                && let Err(error) = window.configure(None)
            {
                log::debug!("a window of X11 has not got its size: {error}");
            }
        }
    }

    /// How many units of its client make one of the compositor along a line.
    pub(crate) fn density(&self, surface: &WlSurface) -> f64 {
        let client = surface.client();
        let state = client.as_ref().and_then(compositor_state);
        state.map_or(1., CompositorClientState::client_scale)
    }
}

/// GTK draws everything a whole number of times larger, and the text as large as is left to do.
/// The others go by the size of the text.
fn settings(scale: f64) -> Vec<(String, Value)> {
    let whole = scale.floor().max(1.);
    let number = |value: f64| Value::Integer(value.round() as i32);
    vec![
        ("Xft/DPI".into(), number(DOTS * scale)),
        ("Gdk/WindowScalingFactor".into(), number(whole)),
        ("Gdk/UnscaledDPI".into(), number(DOTS * scale / whole)),
        ("Gtk/CursorThemeSize".into(), number(24. * scale)),
    ]
}

/// Nothing for clients other than XWayland.
pub(crate) fn compositor_state(client: &Client) -> Option<&CompositorClientState> {
    let data = client.get_data::<XWaylandClientData>()?;
    Some(&data.compositor_state)
}
