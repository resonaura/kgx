// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! System clipboard persistence and bidirectional Wayland / X11 / DRM shell sync.
//!
//! Keeps a bounded in-memory copy of the latest non-concealed clipboard selection so copied
//! text, images, and `text/uri-list` file paths survive client exit, synchronize with
//! `DrmPlatform::{read,write}_from_clipboard`, and publish change snapshots to the shell.

pub(crate) use codec::parse_uri_list;

mod codec;
mod remote;

pub use remote::RemoteClipboardRequest;

use std::collections::HashMap;
use std::os::fd::OwnedFd;
use std::sync::atomic::Ordering;

use kgx::ClipboardItem;
use smithay::reexports::calloop::channel::{self, Sender};
use smithay::reexports::wayland_server::Resource as _;
use smithay::wayland::selection::SelectionSource;
use smithay::wayland::selection::SelectionTarget;
use smithay::wayland::selection::data_device::{
    SelectionRequestError, clear_data_device_selection, current_data_device_selection_userdata,
    request_data_device_client_selection, set_data_device_focus, set_data_device_selection,
};
use smithay::wayland::selection::primary_selection::{
    clear_primary_selection, current_primary_selection_userdata, request_primary_client_selection,
    set_primary_selection,
};

use crate::grabs::Wish;
use crate::state::State;
pub use codec::{ClipboardKind, ClipboardSnapshot};
use codec::{
    ClipboardPayload, MAX_CLIPBOARD_BYTES, TEXT_MIMES, build_snapshot, create_pipe,
    format_uri_list, is_concealed_mimes, is_standard_mime, is_text_mime, offered_mimes,
    payloads_from_kgx_item, preferred_capture_mimes, push_text_mimes, spawn_pipe_reader,
    write_fd_async,
};

/// Identifies who owns a compositor-managed server selection.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum SelectionOrigin {
    X11,
    Compositor(u64),
    Remote { offer_id: String, peer_id: String },
}

pub(crate) struct ClipboardStore {
    generation: u64,
    sequence: u64,
    concealed: bool,
    only_standard_mimes: bool,
    pending_mimes: usize,
    source_app: Option<String>,
    mimes: Vec<String>,
    payloads: HashMap<String, Vec<u8>>,
    snapshot: Option<ClipboardSnapshot>,
    tx: Sender<ClipboardPayload>,
    remote: remote::RemoteClipboardState,
}

impl ClipboardStore {
    pub(crate) fn new(tx: Sender<ClipboardPayload>) -> Self {
        Self {
            generation: 0,
            sequence: 0,
            concealed: false,
            only_standard_mimes: false,
            pending_mimes: 0,
            source_app: None,
            mimes: Vec::new(),
            payloads: HashMap::new(),
            snapshot: None,
            tx,
            remote: remote::RemoteClipboardState::default(),
        }
    }

    pub(crate) fn snapshot(&self) -> Option<&ClipboardSnapshot> {
        self.snapshot.as_ref()
    }

    fn payload_for(&self, mime: &str) -> Option<&[u8]> {
        if let Some(bytes) = self.payloads.get(mime) {
            return Some(bytes.as_slice());
        }
        if is_text_mime(mime) {
            for candidate in TEXT_MIMES {
                if let Some(bytes) = self.payloads.get(*candidate) {
                    return Some(bytes.as_slice());
                }
            }
        }
        None
    }

    fn rebuild_snapshot(&mut self, remote: bool) -> Option<ClipboardItem> {
        let next_seq = self.sequence.wrapping_add(1).max(1);
        let (snap, item) =
            build_snapshot(next_seq, &self.payloads, &self.mimes, self.source_app.clone(), remote)?;
        self.sequence = next_seq;
        self.snapshot = Some(snap);
        Some(item)
    }
}

pub(crate) fn init_clipboard_channel(
    events: &smithay::reexports::calloop::LoopHandle<'static, State>,
) -> anyhow::Result<Sender<ClipboardPayload>> {
    let (tx, rx) = channel::channel::<ClipboardPayload>();
    events
        .insert_source(rx, |event, _, state| {
            if let channel::Event::Msg(payload) = event {
                state.apply_clipboard_payload(payload);
            }
        })
        .map_err(|error| anyhow::anyhow!("watching clipboard pipe reads: {error}"))?;
    Ok(tx)
}

impl State {
    fn focused_source_app(&self) -> Option<String> {
        let id = self.focused?;
        let window = self.windows.iter().find(|w| w.id == id)?;
        let (title, app_id) = window.toplevel.names();
        app_id.or(title)
    }

    /// Handles a Wayland client setting or clearing a selection (`wl_data_device`, `wlr_data_control`,
    /// or `ext_data_control`).
    ///
    /// Smithay invokes `SelectionHandler::new_selection` *before* committing the new source into
    /// `SeatData`, so both reading the client selection and re-asserting compositor persistence
    /// are deferred to an idle callback that runs immediately after `set_clipboard_selection`.
    pub(crate) fn on_wayland_selection(
        &mut self,
        target: SelectionTarget,
        source: Option<SelectionSource>,
    ) {
        if target == SelectionTarget::Clipboard {
            if let Some(ref src) = source {
                let mimes = src.mime_types();
                self.mirror_mimes_to_x11(target, Some(mimes.clone()));
                self.events.insert_idle(move |state| {
                    state.capture_wayland_clipboard(mimes);
                    let _ = state.display.flush_clients();
                });
            } else if !self.clipboard.concealed && !self.clipboard.payloads.is_empty() {
                self.events.insert_idle(|state| {
                    state.reassert_cached_clipboard();
                    let _ = state.display.flush_clients();
                });
            } else {
                self.mirror_mimes_to_x11(target, None);
            }
            return;
        }
        self.mirror_mimes_to_x11(target, source.map(|s| s.mime_types()));
    }

    /// Re-asserts cached clipboard ownership if the Wayland client that owned the selection
    /// disconnected without sending an explicit `SetSelection(None)`.
    pub(crate) fn ensure_clipboard_persisted(&mut self) {
        if !self.client_disconnected.swap(false, Ordering::AcqRel) {
            return;
        }
        if self.clipboard.concealed
            || self.clipboard.payloads.is_empty()
            || current_data_device_selection_userdata(&self.seat).is_some()
        {
            return;
        }
        let focused = self
            .keyboard
            .current_focus()
            .and_then(|focus| focus.surface.client());
        if let Some(client) = focused {
            set_data_device_focus(&self.display, &self.seat, None);
            set_data_device_focus(&self.display, &self.seat, Some(client));
        } else if let Some(other) = self
            .windows
            .iter()
            .find_map(|w| w.toplevel.surface().client())
        {
            set_data_device_focus(&self.display, &self.seat, Some(other));
            set_data_device_focus(&self.display, &self.seat, None);
        }
        if let Ok((_read_fd, write_fd)) = create_pipe()
            && matches!(
                request_data_device_client_selection(
                    &self.seat,
                    "__kgx_alive_probe__".into(),
                    write_fd,
                ),
                Err(SelectionRequestError::NoSelection)
            )
        {
            self.reassert_cached_clipboard();
        }
    }

    /// Handles an X11 client setting a selection.
    pub(crate) fn on_x11_selection(&mut self, target: SelectionTarget, kinds: Vec<String>) {
        match target {
            SelectionTarget::Clipboard => {
                set_data_device_selection(
                    &self.display,
                    &self.seat,
                    kinds.clone(),
                    SelectionOrigin::X11,
                );
                self.capture_x11_clipboard(kinds);
            }
            SelectionTarget::Primary => {
                set_primary_selection(&self.display, &self.seat, kinds, SelectionOrigin::X11);
            }
        }
    }

    /// Handles an X11 client clearing its selection.
    pub(crate) fn on_x11_cleared_selection(&mut self, target: SelectionTarget) {
        match target {
            SelectionTarget::Clipboard => {
                let is_x11 = matches!(
                    current_data_device_selection_userdata(&self.seat).as_deref(),
                    Some(SelectionOrigin::X11)
                );
                if is_x11 {
                    if !self.clipboard.concealed && !self.clipboard.payloads.is_empty() {
                        self.reassert_cached_clipboard();
                    } else {
                        clear_data_device_selection(&self.display, &self.seat);
                    }
                }
            }
            SelectionTarget::Primary => {
                let is_x11 = matches!(
                    current_primary_selection_userdata(&self.seat).as_deref(),
                    Some(SelectionOrigin::X11)
                );
                if is_x11 {
                    clear_primary_selection(&self.display, &self.seat);
                }
            }
        }
    }

    /// Serves a Wayland client reading a server-side selection (X11 or compositor cache).
    pub(crate) fn send_server_selection(
        &mut self,
        target: SelectionTarget,
        mime: String,
        to: OwnedFd,
        origin: &SelectionOrigin,
    ) {
        match origin {
            SelectionOrigin::X11 => {
                let events = self.events.clone();
                let manager = self.x11.as_mut().and_then(|x11| x11.manager.as_mut());
                if let Some(manager) = manager
                    && let Err(error) = manager.send_selection(target, mime, to, events)
                {
                    log::debug!("the clipboard of X11 is not read: {error}");
                }
            }
            SelectionOrigin::Compositor(_) => {
                if target == SelectionTarget::Clipboard
                    && let Some(bytes) = self.clipboard.payload_for(&mime)
                {
                    write_fd_async(to, bytes.to_vec());
                }
            }
            SelectionOrigin::Remote { offer_id, peer_id } => {
                if target == SelectionTarget::Clipboard {
                    self.serve_remote_selection(offer_id, peer_id, mime, to);
                }
            }
        }
    }

    fn serve_remote_selection(&mut self, offer_id: &str, peer_id: &str, mime: String, to: OwnedFd) {
        if let Some(cached) = self.clipboard.remote.cached_bytes(offer_id, &mime) {
            write_fd_async(to, cached.to_vec());
            return;
        }
        if let Some(req) = self.clipboard.remote.queue_pull(offer_id, peer_id, mime, to) {
            self.wish(Wish::ClipboardPull(req));
            self.changed = true;
        }
    }

    /// Registers a lazy virtual `wl_data_offer` advertising remote MIME types without downloading.
    pub(crate) fn offer_remote_clipboard(
        &mut self,
        offer_id: String,
        peer_id: String,
        mime_types: Vec<String>,
    ) {
        if offer_id.is_empty() || peer_id.is_empty() || mime_types.is_empty() {
            return;
        }
        self.clipboard
            .remote
            .register_offer(offer_id.clone(), peer_id.clone(), mime_types.clone());
        set_data_device_selection(
            &self.display,
            &self.seat,
            mime_types.clone(),
            SelectionOrigin::Remote { offer_id, peer_id },
        );
        self.mirror_mimes_to_x11(SelectionTarget::Clipboard, Some(mime_types));
        self.changed = true;
    }

    /// Streams pulled remote clipboard bytes directly into the requesting client's Wayland pipe.
    pub(crate) fn resolve_remote_clipboard(&mut self, request_id: u64, bytes: Option<Vec<u8>>) {
        if let Some((fd, data)) = self.clipboard.remote.resolve_pull(request_id, bytes) {
            write_fd_async(fd, data);
        }
    }

    /// Serves an X11 client reading the current Wayland/compositor selection.
    pub(crate) fn send_selection_to_x11(
        &mut self,
        target: SelectionTarget,
        mime: String,
        to: OwnedFd,
    ) {
        if target == SelectionTarget::Clipboard {
            let origin = current_data_device_selection_userdata(&self.seat)
                .as_deref()
                .cloned();
            if let Some(origin) = origin {
                match origin {
                    SelectionOrigin::Compositor(_) => {
                        if let Some(bytes) = self.clipboard.payload_for(&mime) {
                            write_fd_async(to, bytes.to_vec());
                        }
                        return;
                    }
                    SelectionOrigin::Remote { offer_id, peer_id } => {
                        self.serve_remote_selection(&offer_id, &peer_id, mime, to);
                        return;
                    }
                    SelectionOrigin::X11 => {}
                }
            }
        }
        let result = match target {
            SelectionTarget::Clipboard => {
                request_data_device_client_selection(&self.seat, mime, to)
                    .map_err(|error| error.to_string())
            }
            SelectionTarget::Primary => request_primary_client_selection(&self.seat, mime, to)
                .map_err(|error| error.to_string()),
        };
        if let Err(error) = result {
            log::debug!("a program of X11 does not get the clipboard: {error}");
        }
    }

    /// Writes a shell-originated [`ClipboardItem`] into Wayland, X11, and persistence cache.
    pub(crate) fn set_shell_clipboard_item(&mut self, item: &ClipboardItem) {
        let entries = payloads_from_kgx_item(item);
        if entries.is_empty() {
            return;
        }
        self.publish_compositor_clipboard(entries, Some("YuzuOS".into()));
    }

    /// Writes explicit shell clipboard payloads (text, file paths, and/or PNG bytes) into the
    /// unified Wayland + X11 + DRM clipboard.
    pub(crate) fn set_clipboard_payloads(
        &mut self,
        text: Option<String>,
        files: Vec<String>,
        image_png: Option<Vec<u8>>,
    ) {
        let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
        if !files.is_empty() {
            entries.push(("text/uri-list".into(), format_uri_list(&files)));
            let plain = text.clone().unwrap_or_else(|| files.join("\n"));
            push_text_mimes(&mut entries, plain.as_bytes());
        } else if let Some(plain) = text {
            push_text_mimes(&mut entries, plain.as_bytes());
        }
        if let Some(png) = image_png
            && !png.is_empty()
            && png.len() <= MAX_CLIPBOARD_BYTES
        {
            entries.push(("image/png".into(), png));
        }
        if entries.is_empty() {
            return;
        }
        self.publish_compositor_clipboard(entries, Some("YuzuOS".into()));
    }

    fn publish_compositor_clipboard(
        &mut self,
        entries: Vec<(String, Vec<u8>)>,
        source_app: Option<String>,
    ) {
        self.clipboard.generation = self.clipboard.generation.wrapping_add(1).max(1);
        let generation = self.clipboard.generation;
        self.clipboard.concealed = false;
        self.clipboard.source_app = source_app;
        self.clipboard.mimes = entries.iter().map(|(m, _)| m.clone()).collect();
        self.clipboard.payloads = entries.into_iter().collect();
        self.clipboard.remote.clear_active();

        let item = self.clipboard.rebuild_snapshot(false);
        sync_drm_clipboard_cache(item);
        let mimes = self.clipboard.mimes.clone();
        set_data_device_selection(
            &self.display,
            &self.seat,
            mimes.clone(),
            SelectionOrigin::Compositor(generation),
        );
        self.mirror_mimes_to_x11(SelectionTarget::Clipboard, Some(mimes));
        self.changed = true;
    }

    fn reassert_cached_clipboard(&mut self) {
        let generation = self.clipboard.generation;
        let mimes = offered_mimes(&self.clipboard.payloads);
        if mimes.is_empty() {
            return;
        }
        set_data_device_selection(
            &self.display,
            &self.seat,
            mimes.clone(),
            SelectionOrigin::Compositor(generation),
        );
        self.mirror_mimes_to_x11(SelectionTarget::Clipboard, Some(mimes));
    }

    fn prepare_capture(&mut self, mimes: &[String]) -> Option<(u64, Vec<String>)> {
        self.clipboard.generation = self.clipboard.generation.wrapping_add(1).max(1);
        self.clipboard.remote.clear_active();
        let generation = self.clipboard.generation;
        self.clipboard.payloads.clear();
        self.clipboard.source_app = self.focused_source_app();
        self.clipboard.concealed = is_concealed_mimes(mimes);
        if self.clipboard.concealed {
            self.clipboard.mimes.clear();
            self.clipboard.only_standard_mimes = false;
            self.clipboard.pending_mimes = 0;
            return None;
        }
        let wanted = preferred_capture_mimes(mimes);
        self.clipboard.only_standard_mimes =
            !mimes.is_empty() && mimes.iter().all(|m| is_standard_mime(m));
        self.clipboard.pending_mimes = 0;
        self.clipboard.mimes = wanted.clone();
        Some((generation, wanted))
    }

    fn capture_wayland_clipboard(&mut self, mimes: Vec<String>) {
        let Some((generation, wanted)) = self.prepare_capture(&mimes) else {
            return;
        };
        for mime in wanted {
            let Ok((read_fd, write_fd)) = create_pipe() else {
                continue;
            };
            if request_data_device_client_selection(&self.seat, mime.clone(), write_fd).is_ok() {
                self.clipboard.pending_mimes += 1;
                spawn_pipe_reader(read_fd, generation, mime, self.clipboard.tx.clone());
            }
        }
    }

    fn capture_x11_clipboard(&mut self, mimes: Vec<String>) {
        let Some((generation, wanted)) = self.prepare_capture(&mimes) else {
            return;
        };
        let events = self.events.clone();
        let Some(manager) = self.x11.as_mut().and_then(|x11| x11.manager.as_mut()) else {
            return;
        };
        for mime in wanted {
            let Ok((read_fd, write_fd)) = create_pipe() else {
                continue;
            };
            if manager
                .send_selection(
                    SelectionTarget::Clipboard,
                    mime.clone(),
                    write_fd,
                    events.clone(),
                )
                .is_ok()
            {
                self.clipboard.pending_mimes += 1;
                spawn_pipe_reader(read_fd, generation, mime, self.clipboard.tx.clone());
            }
        }
    }

    fn apply_clipboard_payload(&mut self, payload: ClipboardPayload) {
        if payload.generation != self.clipboard.generation || self.clipboard.concealed {
            return;
        }
        if payload.bytes.is_empty() {
            return;
        }
        let is_text = is_text_mime(&payload.mime);
        self.clipboard
            .payloads
            .insert(payload.mime.clone(), payload.bytes.clone());
        if is_text {
            self.clipboard
                .payloads
                .entry("text/plain;charset=utf-8".into())
                .or_insert_with(|| payload.bytes.clone());
            self.clipboard
                .payloads
                .entry("text/plain".into())
                .or_insert_with(|| payload.bytes.clone());
        }
        self.clipboard.pending_mimes = self.clipboard.pending_mimes.saturating_sub(1);
        self.clipboard.mimes = offered_mimes(&self.clipboard.payloads);
        let item = self.clipboard.rebuild_snapshot(false);
        sync_drm_clipboard_cache(item);
        if self.clipboard.only_standard_mimes
            && self.clipboard.pending_mimes == 0
            && current_data_device_selection_userdata(&self.seat).is_none()
        {
            self.reassert_cached_clipboard();
        }
        self.changed = true;
    }

    fn mirror_mimes_to_x11(&mut self, target: SelectionTarget, mimes: Option<Vec<String>>) {
        let manager = self.x11.as_mut().and_then(|x11| x11.manager.as_mut());
        if let Some(manager) = manager
            && let Err(error) = manager.new_selection(target, mimes)
        {
            log::debug!("the programs of X11 do not see the clipboard: {error}");
        }
    }
}

fn sync_drm_clipboard_cache(item: Option<ClipboardItem>) {
    #[cfg(feature = "drm-backend")]
    if let Some(item) = item
        && let Some(bridge) = crate::drm::current_drm_bridge()
    {
        bridge.set_clipboard_cache(item);
    }
    #[cfg(not(feature = "drm-backend"))]
    let _ = item;
}
