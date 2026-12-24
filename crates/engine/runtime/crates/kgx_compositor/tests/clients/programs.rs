// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Programs nobody here has written, on the client libraries that real desktops use. They are
//! installed in CI. Elsewhere the tests say that they did nothing, unless `KGX_REQUIRE_PROGRAMS`
//! is set.

use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use kgx::{
    AnyElement, App, Entity, InteractiveElement as _, IntoElement as _, ParentElement as _,
    Styled as _, div, px, rgb,
};
use kgx_compositor::{Compositor, WindowInfo, client_window};

use crate::shell::{Shell, keep};
use crate::support::{PATIENCE, Turn as _};

/// All windows, each in its place, in a frame if the client leaves that to the shell.
fn desktop(compositor: &Entity<Compositor>, cx: &mut App) -> AnyElement {
    let windows = compositor.read(cx).windows();
    let windows = windows.iter().filter(|window| window.size.is_some());
    let windows = windows.map(|window| {
        let content = client_window(compositor, window.id);
        let place = div().absolute().left(px(40.)).top(px(40.));
        if window.wants_frame {
            let bar = div().h(px(30.)).bg(rgb(0x313244));
            place.child(
                div()
                    .rounded(px(14.))
                    .overflow_hidden()
                    .shadow_xl()
                    .child(bar)
                    .child(content),
            )
        } else {
            place.child(content)
        }
    });
    let windows: Vec<_> = windows.collect();
    div()
        .size_full()
        .bg(rgb(0x1f6f8b))
        .occlude()
        .children(windows)
        .into_any_element()
}

/// Nothing when the program is not installed and need not be.
#[expect(
    clippy::disallowed_methods,
    reason = "the test waits for the program anyway"
)]
fn start(shell: &mut Shell, program: &str, arguments: &[&str]) -> Option<Child> {
    let socket = shell.with(|compositor| compositor.socket().to_owned());
    let started = Command::new(program)
        .args(arguments)
        .env("WAYLAND_DISPLAY", socket)
        .env_remove("DISPLAY")
        .env("GDK_BACKEND", "wayland")
        .env("QT_QPA_PLATFORM", "wayland")
        // There is no GPU for the clients in CI. They draw into shared memory.
        .env("GSK_RENDERER", "cairo")
        .stdin(Stdio::null())
        .spawn();
    match started {
        Ok(child) => Some(child),
        Err(error) if std::env::var_os("KGX_REQUIRE_PROGRAMS").is_none() => {
            eprintln!("skipped: {program} does not start: {error}");
            None
        }
        Err(error) => panic!("{program} does not start: {error}"),
    }
}

fn wait<T>(
    shell: &mut Shell,
    child: &mut Child,
    what: &str,
    mut ready: impl FnMut(&mut Shell, &mut Child) -> Option<T>,
) -> T {
    let start = Instant::now();
    loop {
        if let Some(value) = ready(shell, child) {
            return value;
        }
        if start.elapsed() > PATIENCE {
            child.kill().ok();
            panic!("{what} does not come");
        }
        shell.turn();
        // Clients draw when they are asked for a frame.
        shell.draw();
    }
}

fn first_window(shell: &mut Shell) -> Option<WindowInfo> {
    let windows = shell.with(|compositor| compositor.windows());
    windows.into_iter().find(|window| window.size.is_some())
}

/// Opens a program, looks at it, points at it, types and closes its window as a user does.
fn a_program_works(program: &str, arguments: &[&str]) {
    let mut shell = Shell::new((900, 760), desktop);
    let Some(mut child) = start(&mut shell, program, arguments) else {
        return;
    };
    let window = wait(&mut shell, &mut child, "a window", |shell, child| {
        let ended = child.try_wait().expect("the program can be asked");
        assert!(ended.is_none(), "{program} has ended: {ended:?}");
        first_window(shell)
    });
    // Animations and late parts of the first picture.
    let start = Instant::now();
    while start.elapsed() < Duration::from_millis(1500) {
        shell.turn();
        shell.draw();
    }
    shell.point(200., 200.);
    shell.point(210., 205.);
    shell.key("tab");
    for _ in 0..20 {
        shell.turn();
        shell.draw();
    }
    let picture = shell.picture();
    keep(&picture, &format!("{program}.png"));
    let mut colours: Vec<_> = picture.pixels().map(|pixel| pixel.0).collect();
    colours.sort_unstable();
    colours.dedup();
    assert!(colours.len() > 8, "{program} shows something");
    let alive = child.try_wait().expect("the program can be asked");
    assert!(alive.is_none(), "{program} has ended: {alive:?}");
    assert_eq!(first_window(&mut shell).map(|now| now.id), Some(window.id));

    shell.with(|compositor| compositor.close(window.id));
    let status = wait(&mut shell, &mut child, "the end", |_, child| {
        child.try_wait().expect("the program can be asked")
    });
    assert!(status.success(), "{program}: {status}");
    // The compositor hears of the end a little after the system does.
    wait(&mut shell, &mut child, "the end of its window", |shell, _| {
        first_window(shell).is_none().then_some(())
    });
}

#[test]
fn a_program_of_libwayland() {
    a_program_works("weston-terminal", &["--shell=/bin/cat"]);
}

#[test]
fn a_program_of_gtk() {
    a_program_works("gtk4-widget-factory", &[]);
}

#[test]
fn a_program_of_qt() {
    a_program_works("qt6ct", &[]);
}
