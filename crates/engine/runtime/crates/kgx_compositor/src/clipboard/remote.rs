// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Compositor-native lazy pull-on-paste offers for remote Shared Clipboard peers.
//!
//! Advertises a virtual `wl_data_offer` without fetching payload bytes until a local Wayland or
//! X11 client actually pastes (`wl_data_offer.receive`), then streams the resolved bytes directly
//! into the requesting pipe fd.

use std::collections::HashMap;
use std::os::fd::OwnedFd;
use std::time::{Duration, Instant};

use super::codec::MAX_CLIPBOARD_BYTES;

const PULL_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_PENDING_PULLS: usize = 16;

/// Pull-on-paste request emitted by the compositor when a client reads a remote selection.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteClipboardRequest {
    pub request_id: u64,
    pub offer_id: String,
    pub peer_id: String,
    pub mime: String,
}

struct RemoteOffer {
    offer_id: String,
    peer_id: String,
    mime_types: Vec<String>,
    cached: HashMap<String, Vec<u8>>,
}

struct PendingPull {
    offer_id: String,
    mime: String,
    fd: OwnedFd,
    created_at: Instant,
}

#[derive(Default)]
pub(crate) struct RemoteClipboardState {
    active: Option<RemoteOffer>,
    pending: HashMap<u64, PendingPull>,
    next_id: u64,
}

impl RemoteClipboardState {
    pub(crate) fn clear_active(&mut self) {
        self.active = None;
        self.prune_expired();
    }

    pub(crate) fn register_offer(
        &mut self,
        offer_id: String,
        peer_id: String,
        mime_types: Vec<String>,
    ) {
        self.prune_expired();
        self.active = Some(RemoteOffer {
            offer_id,
            peer_id,
            mime_types,
            cached: HashMap::new(),
        });
    }

    pub(crate) fn cached_bytes(&self, offer_id: &str, mime: &str) -> Option<&[u8]> {
        let active = self.active.as_ref()?;
        if active.offer_id != offer_id {
            return None;
        }
        active.cached.get(mime).map(Vec::as_slice)
    }

    /// Records a pending client pipe fd and returns the request to dispatch to the shell/daemon.
    pub(crate) fn queue_pull(
        &mut self,
        offer_id: &str,
        peer_id: &str,
        mime: String,
        fd: OwnedFd,
    ) -> Option<RemoteClipboardRequest> {
        self.prune_expired();
        if self.pending.len() >= MAX_PENDING_PULLS {
            return None;
        }
        if let Some(active) = &self.active
            && active.offer_id == offer_id
            && !active.mime_types.is_empty()
            && !active.mime_types.iter().any(|m| m.eq_ignore_ascii_case(&mime))
        {
            return None;
        }
        self.next_id = self.next_id.wrapping_add(1).max(1);
        let request_id = self.next_id;
        self.pending.insert(
            request_id,
            PendingPull {
                offer_id: offer_id.to_owned(),
                mime: mime.clone(),
                fd,
                created_at: Instant::now(),
            },
        );
        Some(RemoteClipboardRequest {
            request_id,
            offer_id: offer_id.to_owned(),
            peer_id: peer_id.to_owned(),
            mime,
        })
    }

    /// Resolves a pending pull-on-paste request, returning its pipe fd and payload bytes.
    pub(crate) fn resolve_pull(
        &mut self,
        request_id: u64,
        bytes: Option<Vec<u8>>,
    ) -> Option<(OwnedFd, Vec<u8>)> {
        self.prune_expired();
        let entry = self.pending.remove(&request_id)?;
        let data = bytes?;
        if data.is_empty() || data.len() > MAX_CLIPBOARD_BYTES {
            return None;
        }
        if let Some(active) = &mut self.active
            && active.offer_id == entry.offer_id
        {
            active.cached.insert(entry.mime, data.clone());
        }
        Some((entry.fd, data))
    }

    pub(crate) fn prune_expired(&mut self) {
        let now = Instant::now();
        self.pending
            .retain(|_, item| now.saturating_duration_since(item.created_at) < PULL_TIMEOUT);
    }
}
