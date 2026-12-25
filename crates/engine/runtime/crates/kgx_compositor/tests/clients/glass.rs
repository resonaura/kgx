// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Clients that let through what is behind them, and the Liquid Glass of KGX under them.

use kgx::{
    InteractiveElement as _, IntoElement as _, ParentElement as _, Shader, ShaderInstance,
    ShaderSource, Styled as _, div, px, rgb, white,
};
use kgx_compositor::client_window;
use wayland_client::delegate_noop;
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_protocols::ext::background_effect::v1::client::{
    ext_background_effect_manager_v1::ExtBackgroundEffectManagerV1,
    ext_background_effect_surface_v1::ExtBackgroundEffectSurfaceV1,
};
use wayland_protocols_plasma::blur::client::{
    org_kde_kwin_blur::OrgKdeKwinBlur, org_kde_kwin_blur_manager::OrgKdeKwinBlurManager,
};

use crate::shell::{Shell, colour, keep, named, show};
use crate::support::{Client, Events};
use crate::{BLUE, RED, desktop};

delegate_noop!(Events: ignore ExtBackgroundEffectManagerV1);
delegate_noop!(Events: ExtBackgroundEffectSurfaceV1);
delegate_noop!(Events: OrgKdeKwinBlurManager);
delegate_noop!(Events: OrgKdeKwinBlur);

/// The one that `@kgx/native` draws `LiquidGlassMaterial` with.
fn liquid_glass() -> Shader {
    let source = include_str!("../../../../../packages/native/src/shaders/liquid-glass.wgsl");
    let source = ShaderSource::new("haus.liquid-glass.v1", source)
        .samples_backdrop(true)
        .custom_shape_alpha(true);
    Shader::new(source).expect("Liquid Glass compiles")
}

fn ask(client: &Client, surface: &WlSurface, area: (i32, i32, i32, i32)) {
    let handle = client.handle();
    let manager: ExtBackgroundEffectManagerV1 = client.bind(1);
    let effect = manager.get_background_effect(surface, &handle, ());
    let region = client.compositor.create_region(&handle, ());
    region.add(area.0, area.1, area.2, area.3);
    effect.set_blur_region(Some(&region));
    region.destroy();
}

#[test]
fn a_client_says_where_it_lets_through_what_is_behind_it() {
    let (_folder, mut desktop) = desktop();
    let mut client = Client::connect(&mut desktop);
    let handle = client.handle();
    let window = client.window("window", &mut desktop);
    client.draw(&window.surface, (60, 40), RED);
    client.settle(&mut desktop);
    let backdrop = |desktop: &kgx_compositor::Compositor| desktop.windows()[0].backdrop.clone();
    assert_eq!(backdrop(&desktop), []);

    ask(&client, &window.surface, (0, 0, 20, 900));
    client.settle(&mut desktop);
    assert_eq!(backdrop(&desktop), [], "it comes with a commit");
    window.surface.commit();
    client.settle(&mut desktop);
    assert_eq!(backdrop(&desktop), [(0, 0, 20, 40)], "inside of the window");

    // Programs of KDE, and KGX itself, ask so. Without a region they mean all of the window.
    let manager: OrgKdeKwinBlurManager = client.bind(1);
    let blur = manager.create(&window.surface, &handle, ());
    blur.commit();
    window.surface.commit();
    client.settle(&mut desktop);
    assert_eq!(backdrop(&desktop), [(0, 0, 60, 40)]);
    manager.unset(&window.surface);
    window.surface.commit();
    client.settle(&mut desktop);
    assert_eq!(backdrop(&desktop), []);
}

#[test]
fn liquid_glass_shows_the_window_of_another_client() {
    let mut shell = Shell::new((160, 100), |compositor, cx| {
        let below = named(compositor, "below", cx).map(|id| {
            let window = client_window(compositor, id);
            div().absolute().left(px(0.)).top(px(0.)).child(window)
        });
        let above = named(compositor, "above", cx).map(|id| {
            let parts = compositor.read(cx).windows();
            let parts = parts.into_iter().find(|window| window.id == id);
            let parts = parts.map(|window| window.backdrop).unwrap_or_default();
            // Its corners, bevel, index, refraction, dispersion, saturation, light, edge, shade,
            // rim, tint, darkness and magnification, without a tint and a rim.
            let glass = ShaderInstance::at(0.)
                .backdrop_blur(px(4.))
                .color(0, rgb(0xffffff))
                .params(
                    0,
                    &[0., 13., 1.5, 0.85, 0.02, 1., 0., 0., 0., 0., 0., 0., 1.],
                );
            div()
                .absolute()
                .left(px(20.))
                .top(px(10.))
                .children(parts.into_iter().map(|(x, y, width, height)| {
                    div()
                        .absolute()
                        .left(px(x as f32))
                        .top(px(y as f32))
                        .w(px(width as f32))
                        .h(px(height as f32))
                        .paint_background_shader(liquid_glass(), glass)
                }))
                .child(client_window(compositor, id))
        });
        div()
            .size_full()
            .bg(white())
            .children(below)
            .children(above)
            .into_any_element()
    });
    let mut client = shell.connect();
    let below = show(&mut client, "below", (140, 90), RED, &mut shell);
    let above = show(&mut client, "above", (120, 80), [0; 4], &mut shell);
    ask(&client, &above.surface, (0, 0, 120, 80));
    above.surface.commit();
    client.settle(&mut shell);

    // The middle of the glass, in pixels: far from its edges and from those of the window below.
    let picture = shell.picture();
    keep(&picture, "liquid-glass.png");
    let [red, green, blue] = colour(&picture, 140, 90);
    assert!(red > 200 && green < 60 && blue < 60, "{red} {green} {blue}");

    // The glass is as live as the client below it.
    client.draw(&below.surface, (280, 180), BLUE);
    client.settle(&mut shell);
    let [red, green, blue] = colour(&shell.picture(), 140, 90);
    assert!(blue > 200 && red < 60 && green < 60, "{red} {green} {blue}");
}
