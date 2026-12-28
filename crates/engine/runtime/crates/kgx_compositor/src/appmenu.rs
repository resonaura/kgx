// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Application menu metadata for windows: Wayland `org_kde_kwin_appmenu` and X11 window
//! properties (`_KDE_NET_WM_APPMENU_*` and `_GTK_MENUBAR_OBJECT_PATH` / `_GTK_APPLICATION_*`).
//! The compositor only passes the D-Bus address to the shell, which reads the menu over D-Bus.

use std::sync::Mutex;

use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{
    Client, DataInit, Dispatch, DisplayHandle, GlobalDispatch, New, Resource as _, Weak,
};
use smithay::reexports::x11rb::protocol::xproto::{AtomEnum, ConnectionExt as _, Window as XWindow};
use smithay::wayland::compositor::with_states;
use wayland_protocols_plasma::appmenu::server::{
    org_kde_kwin_appmenu::{self as menu, OrgKdeKwinAppmenu},
    org_kde_kwin_appmenu_manager::{self as manager, OrgKdeKwinAppmenuManager},
};

use crate::state::State;
use crate::toplevel::Toplevel;
use crate::windows::Window;

/// Which D-Bus menu protocol the client advertises.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AppMenuKind {
    /// `com.canonical.dbusmenu` (Qt, KDE, Chromium/Electron, libdbusmenu-gtk).
    DbusMenu,
    /// `org.gtk.Menus` + `org.gtk.Actions` (GTK 3 / GTK 4 / GApplication).
    GtkMenu,
}

/// D-Bus location of a window's menu bar.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AppMenuTarget {
    pub kind: AppMenuKind,
    pub service: String,
    pub path: String,
    pub app_path: Option<String>,
    pub window_path: Option<String>,
}

/// Stored on a `WlSurface`'s `data_map` when the client binds `org_kde_kwin_appmenu`.
#[derive(Default)]
struct WaylandAppMenu(Mutex<Option<(String, String)>>);

fn set_wayland_menu(surface: &WlSurface, value: Option<(String, String)>) {
    with_states(surface, |states| {
        let cell = states.data_map.get_or_insert_threadsafe(WaylandAppMenu::default);
        let mut guard = cell
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        *guard = value;
    });
}

fn wayland_menu(surface: &WlSurface) -> Option<AppMenuTarget> {
    with_states(surface, |states| {
        let cell = states.data_map.get::<WaylandAppMenu>()?;
        let guard = cell
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let (service, path) = guard.as_ref()?;
        Some(AppMenuTarget {
            kind: AppMenuKind::DbusMenu,
            service: service.clone(),
            path: path.clone(),
            app_path: None,
            window_path: None,
        })
    })
}

fn read_x11_string(state: &State, window: XWindow, atom: u32) -> Option<String> {
    let xdnd = state.xdnd.as_ref()?;
    let reply = xdnd
        .server
        .get_property(false, window, atom, AtomEnum::ANY, 0, 1024)
        .ok()?
        .reply()
        .ok()?;
    if reply.format != 8 || reply.value.is_empty() {
        return None;
    }
    let bytes = match reply.value.iter().position(|&b| b == 0) {
        Some(end) => &reply.value[..end],
        None => &reply.value[..],
    };
    let text = String::from_utf8(bytes.to_vec()).ok()?;
    (!text.is_empty()).then_some(text)
}

impl State {
    /// Registers `org_kde_kwin_appmenu_manager` for Wayland clients.
    pub(crate) fn offer_appmenu(display: &DisplayHandle) {
        display.create_global::<Self, OrgKdeKwinAppmenuManager, ()>(2, ());
    }

    /// Reads X11 appmenu / GTK menu properties for `xwindow` and caches the result.
    pub(crate) fn refresh_x11_appmenu(&mut self, xwindow: XWindow) {
        let target = self.read_x11_appmenu(xwindow);
        let changed = self.x11_appmenus.get(&xwindow) != Some(&target);
        if changed {
            self.x11_appmenus.insert(xwindow, target);
            self.changed = true;
        }
    }

    fn read_x11_appmenu(&self, xwindow: XWindow) -> Option<AppMenuTarget> {
        let atoms = &self.xdnd.as_ref()?.atoms;
        if let (Some(service), Some(path)) = (
            read_x11_string(self, xwindow, atoms.KDE_APPMENU_SERVICE),
            read_x11_string(self, xwindow, atoms.KDE_APPMENU_PATH),
        ) {
            return Some(AppMenuTarget {
                kind: AppMenuKind::DbusMenu,
                service,
                path,
                app_path: None,
                window_path: None,
            });
        }
        let menubar = read_x11_string(self, xwindow, atoms.GTK_MENUBAR_PATH)?;
        let service = read_x11_string(self, xwindow, atoms.GTK_UNIQUE_BUS_NAME)
            .or_else(|| read_x11_string(self, xwindow, atoms.GTK_APPLICATION_ID))?;
        Some(AppMenuTarget {
            kind: AppMenuKind::GtkMenu,
            service,
            path: menubar,
            app_path: read_x11_string(self, xwindow, atoms.GTK_APPLICATION_PATH),
            window_path: read_x11_string(self, xwindow, atoms.GTK_WINDOW_PATH),
        })
    }

    /// Returns the advertised D-Bus menu target for `window`, if any.
    pub(crate) fn window_app_menu(&self, window: &Window) -> Option<AppMenuTarget> {
        match &window.toplevel {
            Toplevel::Wayland(toplevel) => wayland_menu(toplevel.wl_surface()),
            Toplevel::X11 { window, .. } => self
                .x11_appmenus
                .get(&window.window_id())
                .cloned()
                .flatten(),
        }
    }
}

impl GlobalDispatch<OrgKdeKwinAppmenuManager, ()> for State {
    fn bind(
        _: &mut Self,
        _: &DisplayHandle,
        _: &Client,
        resource: New<OrgKdeKwinAppmenuManager>,
        (): &(),
        init: &mut DataInit<'_, Self>,
    ) {
        init.init(resource, ());
    }
}

impl Dispatch<OrgKdeKwinAppmenuManager, ()> for State {
    fn request(
        _: &mut Self,
        _: &Client,
        _: &OrgKdeKwinAppmenuManager,
        request: manager::Request,
        (): &(),
        _: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        if let manager::Request::Create { id, surface } = request {
            init.init(id, surface.downgrade());
        }
    }
}

impl Dispatch<OrgKdeKwinAppmenu, Weak<WlSurface>> for State {
    fn request(
        state: &mut Self,
        _: &Client,
        _: &OrgKdeKwinAppmenu,
        request: menu::Request,
        surface: &Weak<WlSurface>,
        _: &DisplayHandle,
        _: &mut DataInit<'_, Self>,
    ) {
        let Ok(surface) = surface.upgrade() else {
            return;
        };
        match request {
            menu::Request::SetAddress {
                service_name,
                object_path,
            } => {
                let value = (!service_name.is_empty() && !object_path.is_empty())
                    .then_some((service_name, object_path));
                set_wayland_menu(&surface, value);
                state.changed = true;
            }
            menu::Request::Release => {
                set_wayland_menu(&surface, None);
                state.changed = true;
            }
            _ => {}
        }
    }

    fn destroyed(
        state: &mut Self,
        _: smithay::reexports::wayland_server::backend::ClientId,
        _: &OrgKdeKwinAppmenu,
        surface: &Weak<WlSurface>,
    ) {
        if let Ok(surface) = surface.upgrade() {
            set_wayland_menu(&surface, None);
            state.changed = true;
        }
    }
}
