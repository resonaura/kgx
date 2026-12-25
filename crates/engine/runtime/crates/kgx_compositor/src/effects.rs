// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! What a client wants behind its windows: a blur, by `ext-background-effect-v1` or, as older
//! programs ask for it, by `org_kde_kwin_blur`. The compositor only says where; the shell draws.

use std::sync::atomic::{AtomicBool, Ordering};

use smithay::reexports::wayland_protocols::ext::background_effect::v1::server::{
    ext_background_effect_manager_v1::{self as manager, ExtBackgroundEffectManagerV1},
    ext_background_effect_surface_v1::{self as effect, ExtBackgroundEffectSurfaceV1},
};
use smithay::reexports::wayland_server::protocol::wl_region::WlRegion;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::{
    Client, DataInit, Dispatch, DisplayHandle, GlobalDispatch, New, Resource as _, Weak,
};
use smithay::utils::{Logical, Rectangle, Size};
use smithay::wayland::compositor::{
    Cacheable, RectangleKind, SurfaceData, get_region_attributes, with_states,
};
use wayland_protocols_plasma::blur::server::{
    org_kde_kwin_blur::{self as kde_blur, OrgKdeKwinBlur},
    org_kde_kwin_blur_manager::{self as kde_manager, OrgKdeKwinBlurManager},
};

use crate::state::State;

type Area = Rectangle<i32, Logical>;

/// The blur of a surface. It changes with a commit of the surface, like its picture.
#[derive(Clone, Debug, Default)]
pub(crate) enum Blur {
    #[default]
    None,
    Whole,
    Parts(Vec<(RectangleKind, Area)>),
}

impl Blur {
    fn of(region: Option<&WlRegion>) -> Option<Self> {
        region.map(|region| Self::Parts(get_region_attributes(region).rects))
    }
}

impl Cacheable for Blur {
    fn commit(&mut self, _: &DisplayHandle) -> Self {
        self.clone()
    }

    fn merge_into(self, into: &mut Self, _: &DisplayHandle) {
        *into = self;
    }
}

/// Whether the surface has an effect object: a second one is an error.
#[derive(Default)]
struct HasEffect(AtomicBool);

fn wish(surface: &WlSurface, blur: Blur) {
    with_states(surface, |states| {
        *states.cached_state.get::<Blur>().pending() = blur;
    });
}

/// The parts of a window to blur, from its corner.
pub(crate) fn blurred(states: &SurfaceData, window: Area) -> Vec<Area> {
    let mut cached = states.cached_state.get::<Blur>();
    let parts = match cached.current() {
        Blur::None => return Vec::new(),
        Blur::Whole => vec![window],
        Blur::Parts(parts) => boxes(&whole(parts, window)),
    };
    let from_corner = |mut part: Area| {
        part.loc -= window.loc;
        part
    };
    parts.into_iter().map(from_corner).collect()
}

/// A region as areas that do not cover each other, inside of `limit`.
fn whole(region: &[(RectangleKind, Area)], limit: Area) -> Vec<Area> {
    let mut areas: Vec<Area> = Vec::new();
    for (kind, area) in region {
        let Some(area) = area.intersection(limit).filter(|area| !area.is_empty()) else {
            continue;
        };
        areas = areas
            .iter()
            .flat_map(|other| without(*other, area))
            .collect();
        if matches!(kind, RectangleKind::Add) {
            areas.push(area);
        }
    }
    areas
}

/// What is left of an area once a hole is cut: above, below, left and right of it.
fn without(area: Area, hole: Area) -> Vec<Area> {
    let Some(hole) = area.intersection(hole).filter(|hole| !hole.is_empty()) else {
        return vec![area];
    };
    let (right, bottom) = (area.loc.x + area.size.w, area.loc.y + area.size.h);
    let (hole_right, hole_bottom) = (hole.loc.x + hole.size.w, hole.loc.y + hole.size.h);
    let piece = |x: i32, y: i32, to_x: i32, to_y: i32| {
        Rectangle::new((x, y).into(), Size::from((to_x - x, to_y - y)))
    };
    [
        piece(area.loc.x, area.loc.y, right, hole.loc.y),
        piece(area.loc.x, hole_bottom, right, bottom),
        piece(area.loc.x, hole.loc.y, hole.loc.x, hole_bottom),
        piece(hole_right, hole.loc.y, right, hole_bottom),
    ]
    .into_iter()
    .filter(|piece| !piece.is_empty())
    .collect()
}

/// More of them than this are drawn as the box around them.
const MOST: usize = 16;

/// Toolkits build round corners of strips that are one pixel high. Glass needs its shape in one
/// piece, and the shell rounds the window anyway: areas that touch and almost fill the box around
/// them become that box.
fn boxes(areas: &[Area]) -> Vec<Area> {
    let mut groups: Vec<Vec<Area>> = Vec::new();
    for area in areas {
        let touches =
            |group: &Vec<Area>| group.iter().any(|other| area.overlaps_or_touches(*other));
        let (near, far): (Vec<_>, Vec<_>) = groups.into_iter().partition(touches);
        groups = far;
        groups.push(near.into_iter().flatten().chain([*area]).collect());
    }
    let extent = |area: &Area| i64::from(area.size.w) * i64::from(area.size.h);
    groups
        .into_iter()
        .flat_map(|group| {
            let Some(around) = group.iter().copied().reduce(Area::merge) else {
                return group;
            };
            let filled: i64 = group.iter().map(extent).sum();
            if group.len() > MOST || filled * 10 >= extent(&around) * 9 {
                vec![around]
            } else {
                group
            }
        })
        .collect()
}

impl State {
    /// The globals live as long as the display.
    pub(crate) fn offer_effects(display: &DisplayHandle) {
        display.create_global::<Self, ExtBackgroundEffectManagerV1, ()>(1, ());
        display.create_global::<Self, OrgKdeKwinBlurManager, ()>(1, ());
    }
}

impl GlobalDispatch<ExtBackgroundEffectManagerV1, ()> for State {
    fn bind(
        _: &mut Self,
        _: &DisplayHandle,
        _: &Client,
        resource: New<ExtBackgroundEffectManagerV1>,
        (): &(),
        init: &mut DataInit<'_, Self>,
    ) {
        init.init(resource, ())
            .capabilities(manager::Capability::Blur);
    }
}

impl Dispatch<ExtBackgroundEffectManagerV1, ()> for State {
    fn request(
        _: &mut Self,
        _: &Client,
        resource: &ExtBackgroundEffectManagerV1,
        request: manager::Request,
        (): &(),
        _: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        if let manager::Request::GetBackgroundEffect { id, surface } = request {
            let taken = with_states(&surface, |states| {
                let has = states.data_map.get_or_insert_threadsafe(HasEffect::default);
                has.0.swap(true, Ordering::Relaxed)
            });
            if taken {
                resource.post_error(
                    manager::Error::BackgroundEffectExists,
                    "the surface has a background effect already",
                );
            }
            init.init(id, surface.downgrade());
        }
    }
}

impl Dispatch<ExtBackgroundEffectSurfaceV1, Weak<WlSurface>> for State {
    fn request(
        _: &mut Self,
        _: &Client,
        resource: &ExtBackgroundEffectSurfaceV1,
        request: effect::Request,
        surface: &Weak<WlSurface>,
        _: &DisplayHandle,
        _: &mut DataInit<'_, Self>,
    ) {
        let surface = surface.upgrade();
        match (request, surface) {
            (effect::Request::SetBlurRegion { region }, Ok(surface)) => {
                wish(&surface, Blur::of(region.as_ref()).unwrap_or_default());
            }
            (effect::Request::SetBlurRegion { .. }, Err(_)) => resource.post_error(
                effect::Error::SurfaceDestroyed,
                "the surface of the effect is gone",
            ),
            (effect::Request::Destroy, Ok(surface)) => {
                wish(&surface, Blur::None);
                with_states(&surface, |states| {
                    if let Some(has) = states.data_map.get::<HasEffect>() {
                        has.0.store(false, Ordering::Relaxed);
                    }
                });
            }
            _ => {}
        }
    }
}

impl GlobalDispatch<OrgKdeKwinBlurManager, ()> for State {
    fn bind(
        _: &mut Self,
        _: &DisplayHandle,
        _: &Client,
        resource: New<OrgKdeKwinBlurManager>,
        (): &(),
        init: &mut DataInit<'_, Self>,
    ) {
        init.init(resource, ());
    }
}

/// The blur a KDE object will ask for, once the client says that it is complete.
pub(crate) struct KdeBlur {
    surface: Weak<WlSurface>,
    region: std::sync::Mutex<Option<Blur>>,
}

impl Dispatch<OrgKdeKwinBlurManager, ()> for State {
    fn request(
        _: &mut Self,
        _: &Client,
        _: &OrgKdeKwinBlurManager,
        request: kde_manager::Request,
        (): &(),
        _: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        match request {
            kde_manager::Request::Create { id, surface } => {
                let blur = KdeBlur {
                    surface: surface.downgrade(),
                    region: std::sync::Mutex::new(None),
                };
                init.init(id, blur);
            }
            kde_manager::Request::Unset { surface } => wish(&surface, Blur::None),
            _ => {}
        }
    }
}

impl Dispatch<OrgKdeKwinBlur, KdeBlur> for State {
    fn request(
        _: &mut Self,
        _: &Client,
        _: &OrgKdeKwinBlur,
        request: kde_blur::Request,
        blur: &KdeBlur,
        _: &DisplayHandle,
        _: &mut DataInit<'_, Self>,
    ) {
        let mut region = blur
            .region
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        match request {
            kde_blur::Request::SetRegion { region: wanted } => *region = Blur::of(wanted.as_ref()),
            kde_blur::Request::Commit => {
                if let Ok(surface) = blur.surface.upgrade() {
                    // No region is the whole surface here, not none of it. So is an empty one.
                    let empty =
                        |blur: &Blur| matches!(blur, Blur::Parts(parts) if parts.is_empty());
                    let wanted = region.clone().filter(|blur| !empty(blur));
                    wish(&surface, wanted.unwrap_or(Blur::Whole));
                }
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area(x: i32, y: i32, width: i32, height: i32) -> Area {
        Rectangle::new((x, y).into(), (width, height).into())
    }

    fn covers(areas: &[Area], x: i32, y: i32) -> usize {
        areas.iter().filter(|area| area.contains((x, y))).count()
    }

    #[test]
    fn a_region_with_holes_covers_each_place_once() {
        let region = [
            (RectangleKind::Add, area(0, 0, 10, 10)),
            (RectangleKind::Add, area(5, 5, 10, 10)),
            (RectangleKind::Subtract, area(2, 2, 6, 6)),
        ];
        let areas = whole(&region, area(0, 0, 12, 12));
        for (x, y) in (0..16).flat_map(|x| (0..16).map(move |y| (x, y))) {
            let inside = x < 12 && y < 12 && ((x < 10 && y < 10) || (x >= 5 && y >= 5));
            let hole = (2..8).contains(&x) && (2..8).contains(&y);
            assert_eq!(
                covers(&areas, x, y),
                usize::from(inside && !hole),
                "{x} {y}"
            );
        }
    }

    #[test]
    fn the_strips_of_round_corners_become_one_box() {
        let strips = [(6, 0), (3, 1), (1, 2)].map(|(inset, y)| area(inset, y, 200 - inset * 2, 1));
        let areas: Vec<Area> = strips.into_iter().chain([area(0, 3, 200, 97)]).collect();
        assert_eq!(boxes(&areas), [area(0, 0, 200, 100)]);
    }

    #[test]
    fn a_sidebar_and_a_panel_apart_stay_two() {
        let areas = [area(0, 0, 200, 600), area(600, 0, 200, 600)];
        assert_eq!(boxes(&areas), areas);
        let bend = [area(0, 0, 200, 600), area(200, 0, 600, 40)];
        assert_eq!(boxes(&bend), bend);
    }
}
