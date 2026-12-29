// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a client hears of the user: it writes every event down.

use std::os::fd::OwnedFd;

use kgx_compositor::{Compositor, Input};
use wayland_client::protocol::{
    wl_data_device, wl_data_device_manager, wl_data_offer, wl_data_source, wl_keyboard, wl_output,
    wl_pointer, wl_seat, wl_surface, wl_touch,
};
use wayland_client::{
    Connection, Dispatch, Proxy as _, QueueHandle, WEnum, delegate_noop, event_created_child,
};
use wayland_protocols::wp::cursor_shape::v1::client::{
    wp_cursor_shape_device_v1, wp_cursor_shape_manager_v1,
};
use wayland_protocols::xdg::decoration::zv1::client::{
    zxdg_decoration_manager_v1, zxdg_toplevel_decoration_v1,
};
use wayland_protocols::xdg::shell::client::{xdg_popup, xdg_positioner};

use crate::support::{Client, Events, Turn};

/// The left button.
pub const LEFT: u32 = 0x110;

#[derive(Default)]
pub struct Heard {
    /// Events in words, in their order.
    pub log: Vec<String>,
    /// Of the last press, for requests that need one.
    pub serial: u32,
    pub enter_serial: u32,
    /// Surfaces, and the screens they are on.
    pub screens: Vec<(wl_surface::WlSurface, wl_output::WlOutput)>,
    pub keymap: Option<(OwnedFd, u32)>,
    /// The place and the size the compositor gave to a popup.
    pub popup: Option<(i32, i32, i32, i32)>,
    pub popup_done: bool,
    /// The clipboard, when this client may see it.
    pub selection: Option<wl_data_offer::WlDataOffer>,
    /// What is dragged over this client.
    pub dragged: Option<wl_data_offer::WlDataOffer>,
    pub mime_types: Vec<String>,
    /// What would be done with what this client drags.
    pub action: Option<wl_data_device_manager::DndAction>,
}

pub struct Seat {
    pub seat: wl_seat::WlSeat,
    pub pointer: wl_pointer::WlPointer,
}

impl Client {
    pub fn seat(&mut self, turn: &mut dyn Turn) -> Seat {
        let handle = self.handle();
        let seat: wl_seat::WlSeat = self.bind(8);
        seat.get_keyboard(&handle, ());
        seat.get_touch(&handle, ());
        let seat = Seat {
            pointer: seat.get_pointer(&handle, ()),
            seat,
        };
        self.settle(turn);
        seat
    }

    /// What it heard since it was last asked.
    pub fn heard(&mut self, turn: &mut dyn Turn) -> Vec<String> {
        self.settle(turn);
        std::mem::take(&mut self.events.user.log)
    }
}

pub fn name(surface: &wl_surface::WlSurface) -> String {
    format!("@{}", surface.id().protocol_id())
}

pub fn point(desktop: &mut Compositor, x: f64, y: f64) {
    desktop.input(Input::PointerMoved { to: (x, y) });
}

pub fn press(desktop: &mut Compositor) {
    desktop.input(Input::PointerButton {
        button: LEFT,
        pressed: true,
    });
}

pub fn release(desktop: &mut Compositor) {
    desktop.input(Input::PointerButton {
        button: LEFT,
        pressed: false,
    });
}

pub fn click(desktop: &mut Compositor, x: f64, y: f64) {
    point(desktop, x, y);
    press(desktop);
    release(desktop);
}

pub fn key(desktop: &mut Compositor, code: u32, pressed: bool) {
    desktop.input(Input::Key { code, pressed });
}

fn word<T: std::fmt::Debug>(value: WEnum<T>) -> String {
    match value {
        WEnum::Value(value) => format!("{value:?}").to_lowercase(),
        WEnum::Unknown(value) => value.to_string(),
    }
}

impl Dispatch<wl_pointer::WlPointer, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_pointer::WlPointer,
        event: wl_pointer::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use wl_pointer::Event;
        let user = &mut events.user;
        user.log.push(match event {
            Event::Enter {
                serial,
                surface,
                surface_x,
                surface_y,
            } => {
                user.enter_serial = serial;
                format!("enter {} {surface_x},{surface_y}", name(&surface))
            }
            Event::Leave { surface, .. } => format!("leave {}", name(&surface)),
            Event::Motion {
                surface_x,
                surface_y,
                ..
            } => format!("move {surface_x},{surface_y}"),
            Event::Button {
                serial,
                button,
                state,
                ..
            } => {
                user.serial = serial;
                format!("button {button} {}", word(state))
            }
            Event::Axis { axis, value, .. } => format!("scroll {} {value}", word(axis)),
            Event::AxisSource { axis_source } => format!("scroll by {}", word(axis_source)),
            Event::AxisStop { axis, .. } => format!("scroll {} ends", word(axis)),
            Event::AxisValue120 { axis, value120 } => format!("notch {} {value120}", word(axis)),
            _ => return,
        });
    }
}

impl Dispatch<wl_keyboard::WlKeyboard, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_keyboard::WlKeyboard,
        event: wl_keyboard::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use wl_keyboard::Event;
        let user = &mut events.user;
        user.log.push(match event {
            Event::Keymap { fd, size, .. } => {
                user.keymap = Some((fd, size));
                return;
            }
            Event::Enter { surface, .. } => format!("keyboard on {}", name(&surface)),
            Event::Leave { surface, .. } => format!("keyboard off {}", name(&surface)),
            Event::Key { key, state, .. } => format!("key {key} {}", word(state)),
            Event::Modifiers { mods_depressed, .. } => format!("modifiers {mods_depressed}"),
            _ => return,
        });
    }
}

impl Dispatch<wl_touch::WlTouch, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_touch::WlTouch,
        event: wl_touch::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use wl_touch::Event;
        events.user.log.push(match event {
            Event::Down {
                surface, id, x, y, ..
            } => format!("touch {id} on {} {x},{y}", name(&surface)),
            Event::Motion { id, x, y, .. } => format!("touch {id} moves {x},{y}"),
            Event::Up { id, .. } => format!("touch {id} up"),
            Event::Cancel => "touches cancelled".into(),
            _ => return,
        });
    }
}

impl Dispatch<wl_output::WlOutput, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_output::WlOutput,
        event: wl_output::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use wl_output::Event;
        events.user.log.push(match event {
            Event::Mode {
                width,
                height,
                refresh,
                ..
            } => format!("mode {width}x{height} {refresh}"),
            Event::Scale { factor } => format!("scale {factor}"),
            Event::Name { name } => format!("name {name}"),
            Event::Done => "done".into(),
            _ => return,
        });
    }
}

impl Dispatch<wl_surface::WlSurface, ()> for Events {
    fn event(
        events: &mut Self,
        surface: &wl_surface::WlSurface,
        event: wl_surface::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            wl_surface::Event::Enter { output } => {
                events.user.screens.push((surface.clone(), output));
                let line = format!("{} on the screen", name(surface));
                events.user.log.push(line);
            }
            wl_surface::Event::Leave { output } => {
                let screens = &mut events.user.screens;
                screens.retain(|(on, screen)| on != surface || *screen != output);
                let line = format!("{} off the screen", name(surface));
                events.user.log.push(line);
            }
            _ => {}
        }
    }
}

impl Dispatch<xdg_popup::XdgPopup, ()> for Events {
    fn event(
        events: &mut Self,
        _: &xdg_popup::XdgPopup,
        event: xdg_popup::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            xdg_popup::Event::Configure {
                x,
                y,
                width,
                height,
            } => events.user.popup = Some((x, y, width, height)),
            xdg_popup::Event::PopupDone => events.user.popup_done = true,
            _ => {}
        }
    }
}

impl Dispatch<wl_data_device::WlDataDevice, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_data_device::WlDataDevice,
        event: wl_data_device::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use wl_data_device::Event;
        let user = &mut events.user;
        match event {
            Event::DataOffer { .. } => user.mime_types.clear(),
            Event::Selection { id } => user.selection = id,
            Event::Enter {
                serial,
                surface,
                x,
                y,
                id,
            } => {
                user.enter_serial = serial;
                user.dragged = id;
                user.log
                    .push(format!("drag enters {} {x},{y}", name(&surface)));
            }
            Event::Leave => user.log.push("drag leaves".into()),
            Event::Motion { x, y, .. } => user.log.push(format!("drag moves {x},{y}")),
            Event::Drop => user.log.push("drop".into()),
            _ => {}
        }
    }

    event_created_child!(Events, wl_data_device::WlDataDevice, [
        wl_data_device::EVT_DATA_OFFER_OPCODE => (wl_data_offer::WlDataOffer, ()),
    ]);
}

impl Dispatch<wl_data_offer::WlDataOffer, ()> for Events {
    fn event(
        events: &mut Self,
        _: &wl_data_offer::WlDataOffer,
        event: wl_data_offer::Event,
        (): &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let wl_data_offer::Event::Offer { mime_type } = event {
            events.user.mime_types.push(mime_type);
        }
    }
}

/// The text a source gives to whoever asks for it.
impl Dispatch<wl_data_source::WlDataSource, String> for Events {
    fn event(
        events: &mut Self,
        _: &wl_data_source::WlDataSource,
        event: wl_data_source::Event,
        text: &String,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use std::io::Write as _;
        match event {
            wl_data_source::Event::Send { fd, .. } => std::fs::File::from(fd)
                .write_all(text.as_bytes())
                .expect("the other client reads"),
            wl_data_source::Event::Cancelled => events.user.log.push("source cancelled".into()),
            wl_data_source::Event::Action { dnd_action } => {
                events.user.action = dnd_action.into_result().ok();
            }
            wl_data_source::Event::DndFinished => events.user.log.push("drag finished".into()),
            _ => {}
        }
    }
}

delegate_noop!(Events: ignore wl_seat::WlSeat);
delegate_noop!(Events: wl_data_device_manager::WlDataDeviceManager);
delegate_noop!(Events: xdg_positioner::XdgPositioner);
delegate_noop!(Events: wp_cursor_shape_manager_v1::WpCursorShapeManagerV1);
delegate_noop!(Events: wp_cursor_shape_device_v1::WpCursorShapeDeviceV1);
delegate_noop!(Events: zxdg_decoration_manager_v1::ZxdgDecorationManagerV1);
delegate_noop!(Events: ignore zxdg_toplevel_decoration_v1::ZxdgToplevelDecorationV1);
