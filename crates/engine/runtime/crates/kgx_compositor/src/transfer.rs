// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Data on its way through a pipe, without waiting for the other side.

use std::fs::File;
use std::io::{ErrorKind, Read as _, Write as _};
use std::os::fd::OwnedFd;

use smithay::reexports::calloop::generic::Generic;
use smithay::reexports::calloop::{Interest, LoopHandle, Mode, PostAction};
use smithay::reexports::rustix::fs::{OFlags, fcntl_getfl, fcntl_setfl};

use crate::state::State;

/// Reads until the other side is done, then says what it was. Nothing when that fails.
pub(crate) fn read_all(
    events: &LoopHandle<'static, State>,
    from: OwnedFd,
    done: impl FnOnce(&mut State, Option<Vec<u8>>) + 'static,
) -> anyhow::Result<()> {
    let mut done = Some(done);
    let mut all = Vec::new();
    let source = Generic::new(without_waiting(from)?, Interest::READ, Mode::Level);
    let watched = events.insert_source(source, move |_, file, state| {
        let mut part = [0; 16 * 1024];
        let all = match (&**file).read(&mut part) {
            Ok(0) => Some(std::mem::take(&mut all)),
            Ok(length) => {
                all.extend_from_slice(&part[..length]);
                return Ok(PostAction::Continue);
            }
            Err(error) if is_not_ready(&error) => return Ok(PostAction::Continue),
            Err(error) => {
                log::debug!("dragged data is not read: {error}");
                None
            }
        };
        if let Some(done) = done.take() {
            done(state, all);
        }
        Ok(PostAction::Remove)
    });
    watched.map_err(|error| anyhow::anyhow!("watching a pipe: {error}"))?;
    Ok(())
}

/// Writes all of it as fast as the other side reads, then closes the pipe.
pub(crate) fn write_all(
    events: &LoopHandle<'static, State>,
    to: OwnedFd,
    bytes: Vec<u8>,
) -> anyhow::Result<()> {
    let mut written = 0;
    let source = Generic::new(without_waiting(to)?, Interest::WRITE, Mode::Level);
    let watched = events.insert_source(source, move |_, file, _| {
        if written == bytes.len() {
            return Ok(PostAction::Remove);
        }
        match (&**file).write(&bytes[written..]) {
            Ok(length) => written += length,
            Err(error) if is_not_ready(&error) => {}
            // It has seen enough.
            Err(_) => return Ok(PostAction::Remove),
        }
        Ok(PostAction::Continue)
    });
    watched.map_err(|error| anyhow::anyhow!("watching a pipe: {error}"))?;
    Ok(())
}

fn without_waiting(pipe: OwnedFd) -> anyhow::Result<File> {
    fcntl_setfl(&pipe, fcntl_getfl(&pipe)? | OFlags::NONBLOCK)?;
    Ok(File::from(pipe))
}

fn is_not_ready(error: &std::io::Error) -> bool {
    matches!(error.kind(), ErrorKind::WouldBlock | ErrorKind::Interrupted)
}
