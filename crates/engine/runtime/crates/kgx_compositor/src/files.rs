// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Files that a client drags over the shell itself: its dock and its desktop are no clients, so no
//! offer of Wayland reaches them. The shell hears instead which files they are and where.

use std::os::fd::AsFd as _;

use smithay::reexports::rustix::pipe::{PipeFlags, pipe_with};
use smithay::reexports::wayland_server::protocol::wl_data_source::WlDataSource;
use smithay::wayland::selection::data_device::with_source_metadata;

use crate::clipboard::parse_uri_list;
use crate::grabs::{HoldPhase, Wish};
use crate::state::State;
use crate::transfer::read_all;

const FILES: &str = "text/uri-list";

/// A step of a drag of files over the shell.
#[derive(Clone, Debug, PartialEq)]
pub struct DraggedFiles {
    pub paths: Vec<String>,
    /// Cancelled where they went on to a client.
    pub phase: HoldPhase,
    /// In the window of the shell.
    pub at: (f32, f32),
}

/// What is known of the files in the hand.
#[derive(Default)]
pub(crate) struct HeldFiles {
    paths: Vec<String>,
    /// Where the shell has heard of them last.
    told: Option<(f32, f32)>,
    /// The shell has to hear of them again.
    has_moved: bool,
}

impl State {
    /// Asks the client for the names, before anybody needs them.
    pub(crate) fn read_dragged_files(&mut self, source: Option<&WlDataSource>) {
        self.held_files = HeldFiles::default();
        let Some(source) = source.filter(|_| self.shell_holds) else {
            return;
        };
        let has_files = with_source_metadata(source, |about| {
            about.mime_types.iter().any(|kind| kind == FILES)
        });
        if !matches!(has_files, Ok(true)) {
            return;
        }
        let Ok((from, to)) = pipe_with(PipeFlags::CLOEXEC) else {
            return;
        };
        source.send(FILES.into(), to.as_fd());
        drop(to);
        let read = read_all(&self.events, from, |state, list| {
            // It may be over by now.
            if state.drag.is_some()
                && let Some(list) = list
            {
                state.held_files.paths = parse_uri_list(&list);
                state.tell_dragged_files();
            }
        });
        if let Err(error) = read {
            log::debug!("the names of dragged files are not read: {error:#}");
        }
    }

    /// The pointer has moved with them.
    pub(crate) fn tell_dragged_files(&mut self) {
        if self.drag.is_some() && !self.held_files.paths.is_empty() {
            self.held_files.has_moved = true;
            self.pixels_changed = true;
        }
    }

    /// Whether they are over a client is known once every window has heard of the pointer.
    pub(crate) fn settle_dragged_files(&mut self) {
        if !std::mem::take(&mut self.held_files.has_moved) {
            return;
        }
        let at = self.pointer_for_shell();
        if self.aimed_window().is_some() {
            self.end_dragged_files(HoldPhase::Cancel);
        } else if self.held_files.told != Some(at) {
            self.held_files.told = Some(at);
            self.wish_files(HoldPhase::Move, at);
        }
    }

    /// They were let go.
    pub(crate) fn drop_dragged_files(&mut self) {
        self.settle_dragged_files();
        let phase = match self.aimed_window() {
            Some(_) => HoldPhase::Cancel,
            None => HoldPhase::End,
        };
        self.end_dragged_files(phase);
        self.held_files = HeldFiles::default();
    }

    fn end_dragged_files(&mut self, phase: HoldPhase) {
        if self.held_files.told.take().is_some() {
            self.wish_files(phase, self.pointer_for_shell());
        }
    }

    fn wish_files(&mut self, phase: HoldPhase, at: (f32, f32)) {
        let paths = self.held_files.paths.clone();
        // Only the last place counts.
        if phase == HoldPhase::Move {
            self.wishes.retain(
                |wish| !matches!(wish, Wish::Files(last) if last.phase == HoldPhase::Move),
            );
        }
        self.wish(Wish::Files(DraggedFiles { paths, phase, at }));
    }
}
