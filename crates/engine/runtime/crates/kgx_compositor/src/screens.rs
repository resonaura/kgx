// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The screens that lie in the picture: what clients know of them, and which one a window fills.

use std::collections::HashMap;

use smithay::output::{self, Output, PhysicalProperties, Subpixel};
use smithay::reexports::wayland_server::backend::GlobalId;
use smithay::reexports::wayland_server::protocol::wl_output::WlOutput;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{DisplayHandle, Resource as _};
use smithay::utils::{Logical, Physical, Point, Rectangle, Size};

use crate::state::State;
use crate::windows::{Fill, Window, WindowId};

/// The name of the one screen that is as large as the picture.
const WHOLE: &str = "KGX-1";

/// Where a screen lies in the picture, in pixels of the clients.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ScreenPlace {
    /// Its own among the screens, and the same when it comes back.
    pub name: String,
    pub position: (i32, i32),
    pub size: (i32, i32),
}

struct Screen {
    name: String,
    output: Output,
    global: GlobalId,
    area: Rectangle<i32, Logical>,
}

pub(crate) struct Screens {
    /// The picture that they all lie in, in its own pixels.
    size: Size<i32, Physical>,
    scale: f64,
    /// The main one is the first. There is always one.
    all: Vec<Screen>,
    /// Whether the shell has said where they are. Until then there is one of the whole picture.
    placed: bool,
    /// Also of the screens that are gone. A client may ask about one of those later, and Smithay
    /// takes it for granted that it still knows it.
    outputs: HashMap<String, Output>,
}

fn whole((width, height): (u32, u32)) -> Size<i32, Physical> {
    (width as i32, height as i32).into()
}

impl Screens {
    pub(crate) fn new(display: &DisplayHandle, size: (u32, u32), scale: f64) -> Self {
        let mut screens = Self {
            size: whole(size),
            scale: scale.max(1.),
            all: Vec::new(),
            placed: false,
            outputs: HashMap::new(),
        };
        let area = screens.area();
        let screen = screens.open(display, WHOLE, area);
        screens.all.push(screen);
        screens
    }

    /// How many pixels of the picture, along a line, make one of the clients.
    pub(crate) fn scale(&self) -> f64 {
        self.scale
    }

    /// The whole picture.
    pub(crate) fn area(&self) -> Rectangle<i32, Logical> {
        Rectangle::from_size(self.size.to_f64().to_logical(self.scale).to_i32_round())
    }

    fn main(&self) -> Rectangle<i32, Logical> {
        self.all
            .first()
            .map_or_else(|| self.area(), |screen| screen.area)
    }

    fn named(&self, name: &str) -> Option<Rectangle<i32, Logical>> {
        let mut all = self.all.iter();
        Some(all.find(|screen| screen.name == name)?.area)
    }

    fn at(&self, place: Point<i32, Logical>) -> Option<&Screen> {
        self.all.iter().find(|screen| screen.area.contains(place))
    }

    /// The one that has the most of an area.
    fn with_most_of(&self, area: Rectangle<i32, Logical>) -> Option<&Screen> {
        let seen = |screen: &Screen| {
            let part = screen.area.intersection(area);
            part.map_or(0, |part| i64::from(part.size.w) * i64::from(part.size.h))
        };
        // The first of those that have as much.
        let all = self.all.iter().rev().filter(|screen| seen(screen) > 0);
        all.max_by_key(|screen| seen(screen))
    }

    /// Which of them show something of an area.
    pub(crate) fn touched(&self, area: Rectangle<f64, Logical>) -> Vec<bool> {
        let all = self.all.iter();
        all.map(|screen| screen.area.to_f64().overlaps(area))
            .collect()
    }

    /// Tells the client of a surface on which of them it is.
    pub(crate) fn show_on(&self, surface: &WlSurface, touched: &[bool]) {
        for (screen, touched) in self.all.iter().zip(touched) {
            if *touched {
                screen.output.enter(surface);
            } else {
                screen.output.leave(surface);
            }
        }
    }

    /// Forgets the surfaces that are gone.
    pub(crate) fn tidy(&self) {
        for screen in &self.all {
            screen.output.cleanup();
        }
    }

    fn open(
        &mut self,
        display: &DisplayHandle,
        name: &str,
        area: Rectangle<i32, Logical>,
    ) -> Screen {
        let known = self.outputs.entry(name.to_owned());
        let output = known.or_insert_with(|| {
            let properties = PhysicalProperties {
                size: (0, 0).into(),
                subpixel: Subpixel::Unknown,
                make: "KGX".into(),
                model: name.to_owned(),
            };
            Output::new(name.to_owned(), properties)
        });
        let output = output.clone();
        // Before a client can see it.
        self.tell(&output, area);
        Screen {
            name: name.to_owned(),
            global: output.create_global::<State>(display),
            output,
            area,
        }
    }

    fn tell(&self, output: &Output, area: Rectangle<i32, Logical>) {
        // The size of the whole picture may be no whole number of pixels of the clients.
        let size = if self.placed {
            area.size.to_f64().to_physical(self.scale).to_i32_round()
        } else {
            self.size
        };
        let mode = output::Mode {
            size,
            refresh: 60_000,
        };
        if let Some(old) = output.current_mode()
            && old != mode
        {
            output.delete_mode(old);
        }
        output.set_preferred(mode);
        let scale = output::Scale::Custom {
            advertised_integer: self.scale.ceil() as i32,
            fractional: self.scale,
        };
        output.change_current_state(Some(mode), None, Some(scale), Some(area.loc));
    }

    fn resize(&mut self, size: (u32, u32), scale: f64) {
        self.size = whole(size);
        self.scale = scale.max(1.);
        if !self.placed {
            let area = self.area();
            for screen in &mut self.all {
                screen.area = area;
            }
        }
        for screen in &self.all {
            self.tell(&screen.output, screen.area);
        }
    }

    fn place(&mut self, display: &DisplayHandle, places: &[ScreenPlace]) {
        let is_sane = |place: &&ScreenPlace| place.size.0 > 0 && place.size.1 > 0;
        let mut places: Vec<_> = places.iter().filter(is_sane).cloned().collect();
        self.placed = !places.is_empty();
        if !self.placed {
            let Size { w, h, .. } = self.area().size;
            places.push(ScreenPlace {
                name: WHOLE.into(),
                position: (0, 0),
                size: (w, h),
            });
        }
        let mut old = std::mem::take(&mut self.all);
        for place in &places {
            if self.named(&place.name).is_some() {
                log::warn!("two screens are named {}", place.name);
                continue;
            }
            let area = Rectangle::new(place.position.into(), place.size.into());
            let known = old.iter().position(|screen| screen.name == place.name);
            let screen = match known.map(|index| old.swap_remove(index)) {
                Some(mut screen) => {
                    screen.area = area;
                    self.tell(&screen.output, area);
                    screen
                }
                None => self.open(display, &place.name, area),
            };
            self.all.push(screen);
        }
        // Only now, so that a client is never without a screen. The global is not freed: one that
        // has not heard of it yet may still bind it.
        for screen in old {
            display.disable_global::<State>(screen.global);
        }
    }
}

impl State {
    /// The picture that all screens lie in.
    pub(crate) fn screen(&self) -> Rectangle<i32, Logical> {
        self.screens.area()
    }

    pub(crate) fn scale(&self) -> f64 {
        self.screens.scale()
    }

    /// The screen that shows the most of a window. The main one before it is anywhere.
    pub(crate) fn screen_of(&self, window: &Window) -> Rectangle<i32, Logical> {
        self.home_of(window)
            .map_or_else(|| self.screens.main(), |screen| screen.area)
    }

    fn home_of(&self, window: &Window) -> Option<&Screen> {
        // One that fills a screen is there before it has drawn anything.
        let first = || window.fills_screen().then(|| (1, 1).into());
        let size = self.window_size(window).or_else(first)?;
        let area = Rectangle::new(window.position, size);
        self.screens.with_most_of(area)
    }

    /// The screen at a place, or the one of the window when there is none.
    pub(crate) fn screen_at(
        &self,
        place: Point<i32, Logical>,
        window: &Window,
    ) -> Rectangle<i32, Logical> {
        let found = self.screens.at(place).map(|screen| screen.area);
        found.unwrap_or_else(|| self.screen_of(window))
    }

    /// The screen that a client means, while it is there.
    pub(crate) fn screen_named_by(&self, output: &WlOutput) -> Option<Rectangle<i32, Logical>> {
        self.screens.named(&Output::from_resource(output)?.name())
    }

    /// Tells the clients another size of the picture, in its own pixels, and how many of them make
    /// one of theirs. Windows that fill a screen follow it.
    pub(crate) fn resize_screen(&mut self, size: (u32, u32), scale: f64) {
        // XWayland has to know the scale before it hears of the screen.
        if let Some(client) = self.x11.as_ref().and_then(|x11| x11.client.as_ref()) {
            self.scale_xwayland(client, scale.max(1.));
        }
        self.change_screens(|screens, _| screens.resize(size, scale));
    }

    /// Tells the clients where the screens are. Without any, there is one of the whole picture.
    pub(crate) fn place_screens(&mut self, places: &[ScreenPlace]) {
        self.change_screens(|screens, display| screens.place(display, places));
    }

    fn change_screens(&mut self, change: impl FnOnce(&mut Screens, &DisplayHandle)) {
        // A window that fills a screen goes where that one goes.
        let homes = self.windows.iter().map(|window| {
            let home = self.home_of(window).map(|screen| screen.name.clone());
            (window.id, home)
        });
        let homes: Vec<_> = homes.collect();
        change(&mut self.screens, &self.display);
        self.tell_scale();
        for (id, home) in homes {
            let area = home.and_then(|name| self.screens.named(&name));
            let Some(window) = self.window(id) else {
                continue;
            };
            let area = area.unwrap_or_else(|| self.screen_of(window));
            if let Some(window) = self.window_mut(id) {
                window.toplevel.set_bounds(area.size);
                if window.fills_screen() {
                    window.move_to(area.loc);
                    window.toplevel.set_size(Some(area.size));
                }
                window.toplevel.tell();
            }
        }
        self.changed = true;
    }

    fn tell_scale(&mut self) {
        self.scale_x11();
        for id in self.shown.keys() {
            if let Ok(surface) = WlSurface::from_id(&self.display, id.clone()) {
                self.prefer_scale(&surface);
            }
        }
    }

    /// Lets a window fill the screen it is on, or gives it back its place.
    pub(crate) fn fill_screen(&mut self, id: WindowId, fill: Fill, on: bool) -> bool {
        self.fill_area(id, fill, on, None)
    }

    /// The same, on the screen that its client wants.
    pub(crate) fn fill_area(
        &mut self,
        id: WindowId,
        fill: Fill,
        on: bool,
        wanted: Option<Rectangle<i32, Logical>>,
    ) -> bool {
        let Some(window) = self.window(id) else {
            return false;
        };
        let screen = wanted.unwrap_or_else(|| self.screen_of(window));
        let size = self.window_size(window);
        let before = (window.position, size);
        let Some(window) = self.window_mut(id) else {
            return false;
        };
        let filled = window.fills_screen();
        window.toplevel.set_fill(fill, on);
        if on && !filled {
            window.restore = Some(before);
        }
        let place = if window.fills_screen() {
            Some((screen.loc, Some(screen.size)))
        } else {
            window.restore.take()
        };
        if let Some((position, size)) = place {
            window.move_to(position);
            window.resize = None;
            window.toplevel.set_size(size);
        }
        // The protocol wants an answer even when nothing changes.
        if window.toplevel.has_started() {
            window.toplevel.tell_again();
        }
        true
    }
}
