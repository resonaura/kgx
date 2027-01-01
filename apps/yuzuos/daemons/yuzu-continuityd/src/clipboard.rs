// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Bidirectional Shared Clipboard engine:
//! - Apple UTI <-> Linux MIME conversion
//! - LRU SHA-256 content digest cache strictly preventing echo loops
//! - Lazy remote offers (pulled on-demand when Wayland `wl_data_offer.receive` fires)
//! - BLE Handoff broadcast + Rapport `_companion-link._tcp` server + `~/haus` P2P fallback

use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

use anyhow::{Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::Utc;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::{Mutex, RwLock, broadcast};
use uuid::Uuid;

use crate::ble_handoff::{HandoffWatcher, broadcast_ble_handoff, encode_handoff_tlv, parse_handoff_tlv, verify_handoff_frame};
use crate::identity::RapportIdentity;
use crate::rapport::{LocalClipboardProvider, PeerSessionPool, RapportServer};

const LRU_CAPACITY: usize = 128;

pub fn uti_to_mime(uti: &str) -> &'static str {
    match uti {
        "public.utf8-plain-text" | "public.plain-text" | "public.text" => {
            "text/plain;charset=utf-8"
        }
        "public.png" => "image/png",
        "public.tiff" => "image/tiff",
        "public.jpeg" => "image/jpeg",
        "public.html" => "text/html",
        "public.file-url" => "text/uri-list",
        _ => "text/plain;charset=utf-8",
    }
}

pub fn mime_to_uti(mime: &str) -> &'static str {
    if mime.starts_with("text/plain") || mime.eq_ignore_ascii_case("UTF8_STRING") {
        "public.utf8-plain-text"
    } else if mime.eq_ignore_ascii_case("image/png") {
        "public.png"
    } else if mime.eq_ignore_ascii_case("image/tiff") {
        "public.tiff"
    } else if mime.eq_ignore_ascii_case("text/html") {
        "public.html"
    } else if mime.eq_ignore_ascii_case("text/uri-list") {
        "public.file-url"
    } else {
        "public.utf8-plain-text"
    }
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

/// Bounded LRU cache of SHA-256 content digests used to break clipboard echo loops.
pub struct DigestLru {
    order: VecDeque<String>,
    cap: usize,
}

impl DigestLru {
    pub fn new(cap: usize) -> Self {
        Self {
            order: VecDeque::with_capacity(cap),
            cap: cap.max(1),
        }
    }

    pub fn contains(&self, digest: &str) -> bool {
        self.order.iter().any(|d| d == digest)
    }

    pub fn insert(&mut self, digest: String) {
        self.order.retain(|d| d != &digest);
        if self.order.len() >= self.cap {
            self.order.pop_front();
        }
        self.order.push_back(digest);
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RemoteClipboardOffer {
    pub offer_id: String,
    pub peer_id: String,
    pub peer_name: String,
    pub transport: String,
    pub mime_types: Vec<String>,
    pub address: Option<String>,
    pub inline_payloads: HashMap<String, Vec<u8>>,
    pub created_at_ms: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClipboardSyncStatus {
    pub enabled: bool,
    pub rapport_port: u16,
    pub ble_version_bit: bool,
    pub local_mimes: Vec<String>,
    pub active_remote_offer: Option<String>,
    pub active_remote_peer: Option<String>,
    pub echoes_suppressed: u64,
    pub pulls_completed: u64,
    pub broadcasts_sent: u64,
    pub haus_url: Option<String>,
}

pub struct SharedClipboardEngine {
    identity: Arc<RwLock<RapportIdentity>>,
    local_payloads: Arc<std::sync::RwLock<HashMap<String, Vec<u8>>>>,
    remote_offers: Mutex<HashMap<String, RemoteClipboardOffer>>,
    recent_remote_digests: Mutex<DigestLru>,
    recent_local_digests: Mutex<DigestLru>,
    handoff_watcher: Mutex<HandoffWatcher>,
    pool: PeerSessionPool,
    http: Client,
    events: broadcast::Sender<serde_json::Value>,
    state: Mutex<EngineMeta>,
    _server: Option<RapportServer>,
}

struct EngineMeta {
    enabled: bool,
    rapport_port: u16,
    ble_version_bit: bool,
    iv_counter: u16,
    active_offer_id: Option<String>,
    active_peer_name: Option<String>,
    echoes_suppressed: u64,
    pulls_completed: u64,
    broadcasts_sent: u64,
    haus_url: Option<String>,
    haus_token: Option<String>,
}

impl SharedClipboardEngine {
    pub async fn start(
        identity: Arc<RwLock<RapportIdentity>>,
        events: broadcast::Sender<serde_json::Value>,
        bind_addr: &str,
    ) -> Result<Self> {
        let local_payloads = Arc::new(std::sync::RwLock::new(HashMap::<String, Vec<u8>>::new()));
        let provider_map = local_payloads.clone();
        let provider: LocalClipboardProvider = Arc::new(move |uti| {
            let mime = uti_to_mime(uti);
            let guard = provider_map.read().ok()?;
            if let Some(bytes) = guard.get(mime) {
                return Some((uti.to_owned(), bytes.clone()));
            }
            if let Some(bytes) = guard.get("text/plain;charset=utf-8") {
                return Some(("public.utf8-plain-text".into(), bytes.clone()));
            }
            if let Some(bytes) = guard.get("image/png") {
                return Some(("public.png".into(), bytes.clone()));
            }
            None
        });
        let server = RapportServer::start(bind_addr, identity.clone(), provider).await.ok();
        let rapport_port = server.as_ref().map(|s| s.port()).unwrap_or(0);
        let haus_url = std::env::var("YUZU_HAUS_URL").ok().filter(|v| !v.trim().is_empty());
        let haus_token = std::env::var("YUZU_HAUS_TOKEN").ok().filter(|v| !v.trim().is_empty());
        Ok(Self {
            identity,
            local_payloads,
            remote_offers: Mutex::new(HashMap::new()),
            recent_remote_digests: Mutex::new(DigestLru::new(LRU_CAPACITY)),
            recent_local_digests: Mutex::new(DigestLru::new(LRU_CAPACITY)),
            handoff_watcher: Mutex::new(HandoffWatcher::default()),
            pool: PeerSessionPool::new(),
            http: Client::builder().timeout(std::time::Duration::from_secs(5)).build()?,
            events,
            state: Mutex::new(EngineMeta {
                enabled: true,
                rapport_port,
                ble_version_bit: false,
                iv_counter: 1,
                active_offer_id: None,
                active_peer_name: None,
                echoes_suppressed: 0,
                pulls_completed: 0,
                broadcasts_sent: 0,
                haus_url,
                haus_token,
            }),
            _server: server,
        })
    }

    pub async fn status(&self) -> ClipboardSyncStatus {
        let meta = self.state.lock().await;
        let local_mimes = self
            .local_payloads
            .read()
            .map(|m| m.keys().cloned().collect())
            .unwrap_or_default();
        ClipboardSyncStatus {
            enabled: meta.enabled,
            rapport_port: meta.rapport_port,
            ble_version_bit: meta.ble_version_bit,
            local_mimes,
            active_remote_offer: meta.active_offer_id.clone(),
            active_remote_peer: meta.active_peer_name.clone(),
            echoes_suppressed: meta.echoes_suppressed,
            pulls_completed: meta.pulls_completed,
            broadcasts_sent: meta.broadcasts_sent,
            haus_url: meta.haus_url.clone(),
        }
    }

    pub async fn set_enabled(&self, enabled: bool) -> ClipboardSyncStatus {
        self.state.lock().await.enabled = enabled;
        self.status().await
    }

    pub async fn set_haus(&self, url: Option<String>, token: Option<String>) {
        let mut meta = self.state.lock().await;
        meta.haus_url = url.filter(|s| !s.trim().is_empty());
        meta.haus_token = token.filter(|s| !s.trim().is_empty());
    }

    /// Handles a local copy from the YuzuOS Wayland compositor.
    /// Suppresses echo if the SHA-256 digest matches a recently pulled remote clipboard payload.
    pub async fn handle_local_copy(&self, payloads: HashMap<String, Vec<u8>>) -> Result<bool> {
        let mut meta = self.state.lock().await;
        if !meta.enabled || payloads.is_empty() {
            return Ok(false);
        }
        let primary = payloads
            .get("text/plain;charset=utf-8")
            .or_else(|| payloads.get("image/png"))
            .or_else(|| payloads.values().next())
            .cloned()
            .unwrap_or_default();
        let digest = sha256_hex(&primary);
        if self.recent_remote_digests.lock().await.contains(&digest) {
            meta.echoes_suppressed = meta.echoes_suppressed.saturating_add(1);
            return Ok(false);
        }
        self.recent_local_digests.lock().await.insert(digest.clone());
        if let Ok(mut guard) = self.local_payloads.write() {
            *guard = payloads.clone();
        }
        meta.active_offer_id = None;
        meta.active_peer_name = None;
        meta.ble_version_bit = !meta.ble_version_bit;
        meta.iv_counter = meta.iv_counter.wrapping_add(1);
        meta.broadcasts_sent = meta.broadcasts_sent.saturating_add(1);

        let key = self.identity.read().await.handoff_key_16();
        let mut tag_bytes = [0u8; 10];
        let digest_bytes = hex::decode(&digest).unwrap_or_default();
        for i in 0..10.min(digest_bytes.len()) {
            tag_bytes[i] = digest_bytes[i];
        }
        let tlv = encode_handoff_tlv(&key, true, meta.ble_version_bit, meta.iv_counter, &tag_bytes);
        let haus_url = meta.haus_url.clone();
        let haus_token = meta.haus_token.clone();
        drop(meta);

        broadcast_ble_handoff(&tlv).await;

        if let Some(base) = haus_url {
            let endpoint = format!("{}/api/v1/clipboard/offer", base.trim_end_matches('/'));
            let encoded: HashMap<String, String> = payloads
                .iter()
                .map(|(k, v)| (k.clone(), B64.encode(v)))
                .collect();
            let mut req = self.http.post(endpoint).json(&serde_json::json!({
                "sha256": digest,
                "payloads": encoded,
            }));
            if let Some(tok) = haus_token {
                req = req.bearer_auth(tok);
            }
            let _ = req.send().await;
        }
        Ok(true)
    }

    /// Processes an incoming BLE Continuity Handoff advertisement (Manufacturer ID `0x004C`).
    pub async fn ingest_ble_handoff(
        &self,
        peer_id: &str,
        peer_name: &str,
        address: Option<String>,
        manufacturer_data: &[u8],
    ) -> Result<Option<RemoteClipboardOffer>> {
        let Some(frame) = parse_handoff_tlv(manufacturer_data) else {
            return Ok(None);
        };
        let identity = self.identity.read().await.clone();
        let key = identity.handoff_key_16();
        if identity.imported_from_mac && !verify_handoff_frame(&frame, &key) {
            return Ok(None);
        }
        if !self.handoff_watcher.lock().await.observe(peer_id, &frame) {
            return Ok(None);
        }
        let offer = self
            .register_remote_offer(
                peer_id.to_owned(),
                peer_name.to_owned(),
                "rapport".into(),
                vec![
                    "text/plain;charset=utf-8".into(),
                    "image/png".into(),
                    "text/html".into(),
                ],
                address,
                HashMap::new(),
            )
            .await;
        Ok(Some(offer))
    }

    /// Registers a lazy remote offer (from BLE Handoff or Haus P2P) and notifies the compositor.
    pub async fn register_remote_offer(
        &self,
        peer_id: String,
        peer_name: String,
        transport: String,
        mime_types: Vec<String>,
        address: Option<String>,
        inline_payloads: HashMap<String, Vec<u8>>,
    ) -> RemoteClipboardOffer {
        let offer_id = Uuid::new_v4().to_string();
        let offer = RemoteClipboardOffer {
            offer_id: offer_id.clone(),
            peer_id: peer_id.clone(),
            peer_name: peer_name.clone(),
            transport,
            mime_types: mime_types.clone(),
            address,
            inline_payloads,
            created_at_ms: Utc::now().timestamp_millis(),
        };
        self.remote_offers.lock().await.insert(offer_id.clone(), offer.clone());
        let mut meta = self.state.lock().await;
        meta.active_offer_id = Some(offer_id.clone());
        meta.active_peer_name = Some(peer_name.clone());
        drop(meta);

        let _ = self.events.send(serde_json::json!({
            "event": "clipboard.remote_offer",
            "offer_id": offer_id,
            "peer_id": peer_id,
            "peer_name": peer_name,
            "mime_types": mime_types,
        }));
        offer
    }

    /// Triggered lazily on `wl_data_offer.receive` (`Ctrl+V` / `Cmd+V`): pulls bytes on demand.
    pub async fn pull_remote(&self, offer_id: &str, mime: &str) -> Result<(String, Vec<u8>)> {
        let offer = self
            .remote_offers
            .lock()
            .await
            .get(offer_id)
            .cloned()
            .ok_or_else(|| anyhow!("unknown remote clipboard offer `{offer_id}`"))?;

        let (resolved_mime, bytes) = if let Some(inline) = offer.inline_payloads.get(mime) {
            (mime.to_owned(), inline.clone())
        } else if let Some(addr) = offer.address.as_deref() {
            let identity = self.identity.read().await.clone();
            let uti = mime_to_uti(mime);
            let (returned_uti, data) = self
                .pool
                .pull(&offer.peer_id, addr, uti, &identity)
                .await?;
            (uti_to_mime(&returned_uti).to_owned(), data)
        } else if let Some((k, v)) = offer.inline_payloads.iter().next() {
            (k.clone(), v.clone())
        } else {
            return Err(anyhow!("remote peer `{}` has no reachable Rapport address", offer.peer_id));
        };

        let digest = sha256_hex(&bytes);
        self.recent_remote_digests.lock().await.insert(digest);
        self.state.lock().await.pulls_completed += 1;
        Ok((resolved_mime, bytes))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::identity::RapportPeerRecord;

    #[tokio::test]
    async fn sha256_anti_echo_suppresses_pulled_remote_payload() {
        let mut peer_a = RapportIdentity::generate_local();
        let mut peer_b = RapportIdentity::generate_local();
        peer_a.peers.push(RapportPeerRecord {
            peer_id: peer_b.device_id.clone(),
            name: "PeerB".into(),
            model: "YuzuOS1,1".into(),
            ed25519_pub_hex: peer_b.ed25519_pub_hex.clone(),
            irk_hex: peer_b.irk_hex.clone(),
            last_host: None,
            last_port: None,
        });
        peer_b.peers.push(RapportPeerRecord {
            peer_id: peer_a.device_id.clone(),
            name: "PeerA".into(),
            model: "YuzuOS1,1".into(),
            ed25519_pub_hex: peer_a.ed25519_pub_hex.clone(),
            irk_hex: peer_a.irk_hex.clone(),
            last_host: None,
            last_port: None,
        });

        let (tx_a, _) = broadcast::channel(16);
        let (tx_b, _) = broadcast::channel(16);
        let engine_a = SharedClipboardEngine::start(Arc::new(RwLock::new(peer_a.clone())), tx_a, "127.0.0.1:0")
            .await
            .expect("start A");
        let engine_b = SharedClipboardEngine::start(Arc::new(RwLock::new(peer_b.clone())), tx_b, "127.0.0.1:0")
            .await
            .expect("start B");

        // Peer A copies text locally
        let mut map = HashMap::new();
        map.insert("text/plain;charset=utf-8".into(), b"secret-paste-42".to_vec());
        assert!(engine_a.handle_local_copy(map.clone()).await.expect("copy A"));

        // Peer B receives BLE Handoff offer referencing Peer A's live Rapport port
        let port_a = engine_a.status().await.rapport_port;
        let offer = engine_b
            .register_remote_offer(
                peer_a.device_id.clone(),
                "PeerA".into(),
                "rapport".into(),
                vec!["text/plain;charset=utf-8".into()],
                Some(format!("127.0.0.1:{port_a}")),
                HashMap::new(),
            )
            .await;

        // Pull-on-paste retrieves bytes from Peer A over verified Rapport
        let (mime, bytes) = engine_b
            .pull_remote(&offer.offer_id, "text/plain;charset=utf-8")
            .await
            .expect("pull on paste");
        assert_eq!(mime, "text/plain;charset=utf-8");
        assert_eq!(bytes, b"secret-paste-42");

        // If compositor reports that same pasted payload back to Peer B, SHA-256 cache suppresses echo!
        assert!(!engine_b.handle_local_copy(map).await.expect("suppressed echo"));
        assert_eq!(engine_b.status().await.echoes_suppressed, 1);
    }
}
