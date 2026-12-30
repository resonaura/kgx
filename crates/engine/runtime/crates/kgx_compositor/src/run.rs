// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The clients in the event loop of a KGX app.

use std::io::ErrorKind;
use std::os::fd::{AsFd as _, AsRawFd as _, OwnedFd};
use std::os::unix::net::UnixStream;
use std::sync::mpsc;
use std::time::Duration;

use anyhow::Context as _;
use kgx::{App, Entity, Task};

use crate::compositor::Compositor;

impl Compositor {
    /// Answers the clients for as long as the task is kept, and redraws the windows of KGX that
    /// show something of the compositor when it changes.
    pub fn run(compositor: &Entity<Self>, cx: &mut App) -> anyhow::Result<Task<()>> {
        let events = compositor.read(cx).events.as_fd().try_clone_to_owned()?;
        // It ends the thread: the task holds one end, and drops it when it is dropped.
        let (alive, end) = UnixStream::pair()?;
        let (wake, woken) = async_channel::bounded(1);
        let (listen, listening) = mpsc::channel();
        std::thread::Builder::new()
            .name("wayland clients".into())
            .spawn(move || {
                let mut band = crate::priority::Held::new();
                band.look();
                while listening.recv().is_ok() && wait(&events, &end) {
                    band.look();
                    if wake.send_blocking(()).is_err() {
                        break;
                    }
                }
            })
            .context("starting the thread that waits for clients")?;
        let compositor = compositor.downgrade();
        Ok(cx.spawn(async move |cx| {
            let _alive = alive;
            while listen.send(()).is_ok() && woken.recv().await.is_ok() {
                let turned = compositor.update(cx, |compositor, cx| {
                    let turned = compositor.dispatch(Duration::ZERO);
                    if compositor.take_changed() {
                        cx.notify();
                    }
                    turned
                });
                match turned {
                    Ok(Ok(())) => {}
                    Ok(Err(error)) => {
                        log::error!("the Wayland clients are not answered any more: {error:#}");
                        break;
                    }
                    // The compositor is gone.
                    Err(_) => break,
                }
            }
        }))
    }
}

/// Returns once a client says something, or with `false` when nobody wants to know any more.
fn wait(events: &OwnedFd, end: &UnixStream) -> bool {
    let mut waiting = [events.as_raw_fd(), end.as_raw_fd()].map(|fd| libc::pollfd {
        fd,
        events: libc::POLLIN,
        revents: 0,
    });
    loop {
        // SAFETY: the array is valid for the call, and both descriptors are open.
        let ready = unsafe { libc::poll(waiting.as_mut_ptr(), 2, -1) };
        if ready >= 0 {
            return waiting[1].revents == 0;
        }
        let error = std::io::Error::last_os_error();
        if error.kind() != ErrorKind::Interrupted {
            log::error!("waiting for Wayland clients: {error}");
            return false;
        }
    }
}
