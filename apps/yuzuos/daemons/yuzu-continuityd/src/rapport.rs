// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Clean-room Apache-2.0 Apple Rapport (`_companion-link._tcp`) client & server:
//! - X25519 + Ed25519 TLV8 Pair-Verify handshake deriving HKDF-SHA512 / ChaCha20-Poly1305 session keys
//! - Encrypted OPACK framing with monotonic 64-bit nonces
//! - Single persistent session per peer with inline + bulk (`DataSize > len(extraData)`) transfer
//! - Handles `com.apple.handoff.payload-request` in both directions

use std::collections::{BTreeMap, HashMap};
use std::net::SocketAddr;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow, bail};
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use hkdf::Hkdf;
use rand::rngs::OsRng;
use sha2::Sha512;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{Mutex, RwLock};
use x25519_dalek::{EphemeralSecret, PublicKey as X25519Public};

use crate::identity::RapportIdentity;
use crate::opack::{self, OpackValue};

pub const HANDOFF_PAYLOAD_REQUEST: &str = "com.apple.handoff.payload-request";
const FRAME_PAIR_VERIFY: u8 = 0x06;
const FRAME_OPACK_ENC: u8 = 0x07;
const FRAME_BULK_CHUNK: u8 = 0x08;
const INLINE_THRESHOLD: usize = 32 * 1024;
const CHUNK_SIZE: usize = 60 * 1024;
const MAX_FRAME_LEN: usize = 16 * 1024 * 1024;

/// Local clipboard snapshot provider used by the Rapport TCP server when an Apple peer pulls from us.
pub type LocalClipboardProvider =
    Arc<dyn Fn(&str) -> Option<(String, Vec<u8>)> + Send + Sync>;

struct CipherStream {
    tx_cipher: ChaCha20Poly1305,
    rx_cipher: ChaCha20Poly1305,
    tx_nonce: u64,
    rx_nonce: u64,
}

impl CipherStream {
    fn from_shared(shared: &[u8; 32], is_client: bool) -> Result<Self> {
        let hk = Hkdf::<Sha512>::new(Some(b"Pair-Verify-Encrypt-Salt"), shared);
        let mut c2s = [0u8; 32];
        let mut s2c = [0u8; 32];
        hk.expand(b"ClientEncrypt-Read-Key", &mut c2s)
            .map_err(|_| anyhow!("HKDF c2s failed"))?;
        hk.expand(b"ServerEncrypt-Read-Key", &mut s2c)
            .map_err(|_| anyhow!("HKDF s2c failed"))?;
        let (tx, rx) = if is_client { (c2s, s2c) } else { (s2c, c2s) };
        Ok(Self {
            tx_cipher: ChaCha20Poly1305::new_from_slice(&tx)
                .map_err(|_| anyhow!("tx cipher init"))?,
            rx_cipher: ChaCha20Poly1305::new_from_slice(&rx)
                .map_err(|_| anyhow!("rx cipher init"))?,
            tx_nonce: 0,
            rx_nonce: 0,
        })
    }

    fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>> {
        let mut nonce = [0u8; 12];
        nonce[4..12].copy_from_slice(&self.tx_nonce.to_le_bytes());
        self.tx_nonce = self.tx_nonce.wrapping_add(1);
        self.tx_cipher
            .encrypt(Nonce::from_slice(&nonce), plaintext)
            .map_err(|_| anyhow!("Rapport AEAD encrypt failed"))
    }

    fn decrypt(&mut self, ciphertext: &[u8]) -> Result<Vec<u8>> {
        let mut nonce = [0u8; 12];
        nonce[4..12].copy_from_slice(&self.rx_nonce.to_le_bytes());
        self.rx_nonce = self.rx_nonce.wrapping_add(1);
        self.rx_cipher
            .decrypt(Nonce::from_slice(&nonce), ciphertext)
            .map_err(|_| anyhow!("Rapport AEAD decrypt failed"))
    }
}

async fn write_frame(stream: &mut TcpStream, kind: u8, body: &[u8]) -> Result<()> {
    if body.len() > MAX_FRAME_LEN {
        bail!("Rapport frame exceeds max size");
    }
    let len = body.len() as u32;
    let hdr = [kind, ((len >> 16) & 0xFF) as u8, ((len >> 8) & 0xFF) as u8, (len & 0xFF) as u8];
    stream.write_all(&hdr).await?;
    stream.write_all(body).await?;
    stream.flush().await?;
    Ok(())
}

async fn read_frame(stream: &mut TcpStream) -> Result<(u8, Vec<u8>)> {
    let mut hdr = [0u8; 4];
    stream.read_exact(&mut hdr).await?;
    let kind = hdr[0];
    let len = ((hdr[1] as usize) << 16) | ((hdr[2] as usize) << 8) | (hdr[3] as usize);
    if len > MAX_FRAME_LEN {
        bail!("Rapport incoming frame too large: {len}");
    }
    let mut body = vec![0u8; len];
    stream.read_exact(&mut body).await?;
    Ok((kind, body))
}

fn encode_tlv8(items: &[(u8, &[u8])]) -> Vec<u8> {
    let mut out = Vec::new();
    for &(tag, val) in items {
        if val.is_empty() {
            out.push(tag);
            out.push(0);
            continue;
        }
        for chunk in val.chunks(255) {
            out.push(tag);
            out.push(chunk.len() as u8);
            out.extend_from_slice(chunk);
        }
    }
    out
}

fn decode_tlv8(data: &[u8]) -> Result<HashMap<u8, Vec<u8>>> {
    let mut map: HashMap<u8, Vec<u8>> = HashMap::new();
    let mut i = 0usize;
    while i + 2 <= data.len() {
        let tag = data[i];
        let len = data[i + 1] as usize;
        i += 2;
        if i + len > data.len() {
            bail!("truncated TLV8 field 0x{tag:02x}");
        }
        map.entry(tag).or_default().extend_from_slice(&data[i..i + len]);
        i += len;
    }
    Ok(map)
}

fn verify_peer_signature(
    peer_id: &str,
    peer_pub_x: &[u8; 32],
    own_pub_x: &[u8; 32],
    sig_bytes: &[u8],
    identity: &RapportIdentity,
) -> Result<()> {
    let peer = identity
        .peers
        .iter()
        .find(|p| p.peer_id == peer_id)
        .ok_or_else(|| anyhow!("unknown Rapport peer `{peer_id}`"))?;
    let pub_raw = hex::decode(&peer.ed25519_pub_hex).context("decoding peer Ed25519 pubkey")?;
    let pub_arr: [u8; 32] = pub_raw
        .try_into()
        .map_err(|_| anyhow!("peer Ed25519 pubkey must be 32 bytes"))?;
    let vk = VerifyingKey::from_bytes(&pub_arr).map_err(|_| anyhow!("invalid peer Ed25519 key"))?;
    let sig_arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| anyhow!("signature must be 64 bytes"))?;
    let sig = Signature::from_bytes(&sig_arr);
    let mut signed_msg = Vec::with_capacity(64 + peer_id.len());
    signed_msg.extend_from_slice(peer_pub_x);
    signed_msg.extend_from_slice(peer_id.as_bytes());
    signed_msg.extend_from_slice(own_pub_x);
    vk.verify(&signed_msg, &sig)
        .map_err(|_| anyhow!("Pair-Verify Ed25519 signature invalid for `{peer_id}`"))
}

fn sign_pair_verify(
    signing: &SigningKey,
    own_pub_x: &[u8; 32],
    own_id: &str,
    peer_pub_x: &[u8; 32],
) -> Vec<u8> {
    let mut msg = Vec::with_capacity(64 + own_id.len());
    msg.extend_from_slice(own_pub_x);
    msg.extend_from_slice(own_id.as_bytes());
    msg.extend_from_slice(peer_pub_x);
    signing.sign(&msg).to_bytes().to_vec()
}

/// Active verified Rapport session carrying one persistent encrypted TCP connection per peer.
pub struct RapportSession {
    stream: TcpStream,
    cipher: CipherStream,
}

impl RapportSession {
    /// Performs client-side Pair-Verify (M1..M4) with a remote Rapport server.
    pub async fn connect(addr: &str, identity: &RapportIdentity) -> Result<Self> {
        let mut stream = TcpStream::connect(addr)
            .await
            .with_context(|| format!("connecting to Rapport peer {addr}"))?;
        let signing = identity.signing_key()?;
        let client_secret = EphemeralSecret::random_from_rng(OsRng);
        let client_pub = X25519Public::from(&client_secret).to_bytes();

        // M1: client ephemeral X25519 public key
        let m1 = encode_tlv8(&[(0x06, &[1u8]), (0x03, &client_pub)]);
        write_frame(&mut stream, FRAME_PAIR_VERIFY, &m1).await?;

        // M2: server ephemeral public key + encrypted (server_id, signature)
        let (kind, m2_raw) = read_frame(&mut stream).await?;
        if kind != FRAME_PAIR_VERIFY {
            bail!("unexpected Rapport M2 frame 0x{kind:02x}");
        }
        let m2 = decode_tlv8(&m2_raw)?;
        let server_pub_vec = m2.get(&0x03).ok_or_else(|| anyhow!("missing M2 pubkey"))?;
        let server_pub: [u8; 32] = server_pub_vec
            .as_slice()
            .try_into()
            .map_err(|_| anyhow!("M2 pubkey must be 32 bytes"))?;
        let enc_box = m2.get(&0x05).ok_or_else(|| anyhow!("missing M2 encrypted data"))?;

        let shared = client_secret
            .diffie_hellman(&X25519Public::from(server_pub))
            .to_bytes();
        let mut cipher = CipherStream::from_shared(&shared, true)?;
        let dec = cipher.decrypt(enc_box)?;
        let sub = decode_tlv8(&dec)?;
        let server_id = String::from_utf8(
            sub.get(&0x01)
                .ok_or_else(|| anyhow!("missing server_id in M2"))?
                .clone(),
        )?;
        let server_sig = sub.get(&0x0A).ok_or_else(|| anyhow!("missing signature in M2"))?;
        if !identity.peers.is_empty() {
            verify_peer_signature(&server_id, &server_pub, &client_pub, server_sig, identity)?;
        }

        // M3: client encrypted (client_id, signature)
        let sig = sign_pair_verify(&signing, &client_pub, &identity.device_id, &server_pub);
        let m3_inner = encode_tlv8(&[(0x01, identity.device_id.as_bytes()), (0x0A, &sig)]);
        let m3_enc = cipher.encrypt(&m3_inner)?;
        let m3 = encode_tlv8(&[(0x06, &[3u8]), (0x05, &m3_enc)]);
        write_frame(&mut stream, FRAME_PAIR_VERIFY, &m3).await?;

        // M4: server verify confirmation
        let (k4, m4_raw) = read_frame(&mut stream).await?;
        if k4 != FRAME_PAIR_VERIFY {
            bail!("unexpected Rapport M4 frame 0x{k4:02x}");
        }
        let m4 = decode_tlv8(&m4_raw)?;
        if let Some(err) = m4.get(&0x07) {
            bail!("Rapport Pair-Verify rejected by peer: {err:?}");
        }
        Ok(Self { stream, cipher })
    }

    /// Sends `com.apple.handoff.payload-request` and retrieves either inline or bulk payload bytes.
    pub async fn pull_clipboard(&mut self, requested_uti: &str) -> Result<(String, Vec<u8>)> {
        let mut req = BTreeMap::new();
        req.insert("_i".into(), OpackValue::String(HANDOFF_PAYLOAD_REQUEST.into()));
        req.insert("uti".into(), OpackValue::String(requested_uti.into()));
        let plain = opack::encode(&OpackValue::Dict(req));
        let enc = self.cipher.encrypt(&plain)?;
        write_frame(&mut self.stream, FRAME_OPACK_ENC, &enc).await?;

        let (kind, body) = read_frame(&mut self.stream).await?;
        if kind != FRAME_OPACK_ENC {
            bail!("unexpected Rapport response frame 0x{kind:02x}");
        }
        let dec = self.cipher.decrypt(&body)?;
        let val = opack::decode(&dec)?;
        let dict = val
            .as_dict()
            .ok_or_else(|| anyhow!("Rapport response must be OPACK dict"))?;
        if let Some(err) = dict.get("error").and_then(OpackValue::as_str) {
            bail!("Rapport peer error: {err}");
        }
        let uti = dict
            .get("uti")
            .and_then(OpackValue::as_str)
            .unwrap_or(requested_uti)
            .to_owned();
        let data_size = dict.get("DataSize").and_then(OpackValue::as_i64).unwrap_or(0) as usize;
        let mut payload = dict
            .get("extraData")
            .and_then(OpackValue::as_bytes)
            .unwrap_or(&[])
            .to_vec();

        // Bulk transfer when `DataSize > len(extraData)`
        while payload.len() < data_size {
            let (ckind, cbody) = read_frame(&mut self.stream).await?;
            if ckind != FRAME_BULK_CHUNK {
                bail!("expected bulk chunk frame 0x{FRAME_BULK_CHUNK:02x}, got 0x{ckind:02x}");
            }
            let chunk = self.cipher.decrypt(&cbody)?;
            payload.extend_from_slice(&chunk);
            if payload.len() > MAX_FRAME_LEN {
                bail!("bulk clipboard transfer exceeded safety cap");
            }
        }
        payload.truncate(data_size.max(payload.len()));
        Ok((uti, payload))
    }
}

/// Persistent single-session pool per Rapport peer so repeated pastes reuse the verified channel.
pub struct PeerSessionPool {
    sessions: Mutex<HashMap<String, Arc<Mutex<RapportSession>>>>,
}

impl PeerSessionPool {
    pub fn new() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
        }
    }

    pub async fn pull(
        &self,
        peer_id: &str,
        addr: &str,
        requested_uti: &str,
        identity: &RapportIdentity,
    ) -> Result<(String, Vec<u8>)> {
        let existing = self.sessions.lock().await.get(peer_id).cloned();
        if let Some(sess) = existing {
            let mut guard = sess.lock().await;
            if let Ok(res) = guard.pull_clipboard(requested_uti).await {
                return Ok(res);
            }
            self.sessions.lock().await.remove(peer_id);
        }
        let fresh = RapportSession::connect(addr, identity).await?;
        let arc = Arc::new(Mutex::new(fresh));
        self.sessions.lock().await.insert(peer_id.to_owned(), arc.clone());
        let mut guard = arc.lock().await;
        guard.pull_clipboard(requested_uti).await
    }
}

/// Local Rapport `_companion-link._tcp` server serving local Wayland clipboard selections to Apple peers.
pub struct RapportServer {
    addr: SocketAddr,
    _task: tokio::task::JoinHandle<()>,
}

impl RapportServer {
    pub async fn start(
        bind_addr: &str,
        identity: Arc<RwLock<RapportIdentity>>,
        provider: LocalClipboardProvider,
    ) -> Result<Self> {
        let listener = TcpListener::bind(bind_addr)
            .await
            .with_context(|| format!("binding Rapport TCP server on {bind_addr}"))?;
        let addr = listener.local_addr()?;
        log::info!("Rapport _companion-link._tcp server listening on {addr}");
        let task = tokio::spawn(async move {
            loop {
                let Ok((stream, _peer)) = listener.accept().await else {
                    break;
                };
                let id = identity.clone();
                let prov = provider.clone();
                tokio::spawn(async move {
                    if let Err(err) = serve_connection(stream, id, prov).await {
                        log::debug!("Rapport peer connection closed: {err:#}");
                    }
                });
            }
        });
        Ok(Self { addr, _task: task })
    }

    pub fn port(&self) -> u16 {
        self.addr.port()
    }
}

async fn serve_connection(
    mut stream: TcpStream,
    identity_lock: Arc<RwLock<RapportIdentity>>,
    provider: LocalClipboardProvider,
) -> Result<()> {
    let identity = identity_lock.read().await.clone();
    let signing = identity.signing_key()?;

    // M1 from client
    let (k1, m1_raw) = read_frame(&mut stream).await?;
    if k1 != FRAME_PAIR_VERIFY {
        bail!("expected Pair-Verify M1");
    }
    let m1 = decode_tlv8(&m1_raw)?;
    let client_pub: [u8; 32] = m1
        .get(&0x03)
        .ok_or_else(|| anyhow!("missing M1 pubkey"))?
        .as_slice()
        .try_into()
        .map_err(|_| anyhow!("M1 pubkey must be 32 bytes"))?;

    // M2 from server
    let server_secret = EphemeralSecret::random_from_rng(OsRng);
    let server_pub = X25519Public::from(&server_secret).to_bytes();
    let shared = server_secret
        .diffie_hellman(&X25519Public::from(client_pub))
        .to_bytes();
    let mut cipher = CipherStream::from_shared(&shared, false)?;
    let sig = sign_pair_verify(&signing, &server_pub, &identity.device_id, &client_pub);
    let m2_inner = encode_tlv8(&[(0x01, identity.device_id.as_bytes()), (0x0A, &sig)]);
    let m2_enc = cipher.encrypt(&m2_inner)?;
    let m2 = encode_tlv8(&[(0x06, &[2u8]), (0x03, &server_pub), (0x05, &m2_enc)]);
    write_frame(&mut stream, FRAME_PAIR_VERIFY, &m2).await?;

    // M3 from client
    let (k3, m3_raw) = read_frame(&mut stream).await?;
    if k3 != FRAME_PAIR_VERIFY {
        bail!("expected Pair-Verify M3");
    }
    let m3 = decode_tlv8(&m3_raw)?;
    let m3_enc = m3.get(&0x05).ok_or_else(|| anyhow!("missing M3 encrypted box"))?;
    let m3_dec = cipher.decrypt(m3_enc)?;
    let sub = decode_tlv8(&m3_dec)?;
    let client_id = String::from_utf8(
        sub.get(&0x01)
            .ok_or_else(|| anyhow!("missing client_id in M3"))?
            .clone(),
    )?;
    let client_sig = sub.get(&0x0A).ok_or_else(|| anyhow!("missing signature in M3"))?;
    if !identity.peers.is_empty() {
        if verify_peer_signature(&client_id, &client_pub, &server_pub, client_sig, &identity).is_err() {
            let reject = encode_tlv8(&[(0x06, &[4u8]), (0x07, &[0x02])]);
            let _ = write_frame(&mut stream, FRAME_PAIR_VERIFY, &reject).await;
            bail!("rejected unverified Rapport peer `{client_id}`");
        }
    }

    // M4 OK
    let m4 = encode_tlv8(&[(0x06, &[4u8])]);
    write_frame(&mut stream, FRAME_PAIR_VERIFY, &m4).await?;

    // Serve persistent encrypted OPACK requests
    loop {
        let Ok((kind, body)) = read_frame(&mut stream).await else {
            break;
        };
        if kind != FRAME_OPACK_ENC {
            continue;
        }
        let plain = cipher.decrypt(&body)?;
        let req = opack::decode(&plain)?;
        let Some(dict) = req.as_dict() else { continue };
        let req_id = dict.get("_i").and_then(OpackValue::as_str).unwrap_or("");
        if req_id != HANDOFF_PAYLOAD_REQUEST {
            continue;
        }
        let wanted_uti = dict
            .get("uti")
            .and_then(OpackValue::as_str)
            .unwrap_or("public.utf8-plain-text");
        let mut resp = BTreeMap::new();
        match provider(wanted_uti) {
            Some((uti, bytes)) => {
                resp.insert("uti".into(), OpackValue::String(uti));
                resp.insert("DataSize".into(), OpackValue::Int(bytes.len() as i64));
                if bytes.len() <= INLINE_THRESHOLD {
                    resp.insert("extraData".into(), OpackValue::Bytes(bytes));
                    let enc = cipher.encrypt(&opack::encode(&OpackValue::Dict(resp)))?;
                    write_frame(&mut stream, FRAME_OPACK_ENC, &enc).await?;
                } else {
                    resp.insert("extraData".into(), OpackValue::Bytes(bytes[..INLINE_THRESHOLD].to_vec()));
                    let enc = cipher.encrypt(&opack::encode(&OpackValue::Dict(resp)))?;
                    write_frame(&mut stream, FRAME_OPACK_ENC, &enc).await?;
                    for chunk in bytes[INLINE_THRESHOLD..].chunks(CHUNK_SIZE) {
                        let cenc = cipher.encrypt(chunk)?;
                        write_frame(&mut stream, FRAME_BULK_CHUNK, &cenc).await?;
                    }
                }
            }
            None => {
                resp.insert("error".into(), OpackValue::String("no local clipboard payload".into()));
                let enc = cipher.encrypt(&opack::encode(&OpackValue::Dict(resp)))?;
                write_frame(&mut stream, FRAME_OPACK_ENC, &enc).await?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::identity::RapportPeerRecord;

    #[tokio::test]
    async fn pair_verify_serves_inline_and_bulk_clipboard_over_single_session() {
        let mut server_id = RapportIdentity::generate_local();
        let mut client_id = RapportIdentity::generate_local();
        server_id.peers.push(RapportPeerRecord {
            peer_id: client_id.device_id.clone(),
            name: "Client".into(),
            model: "YuzuOS1,1".into(),
            ed25519_pub_hex: client_id.ed25519_pub_hex.clone(),
            irk_hex: client_id.irk_hex.clone(),
            last_host: None,
            last_port: None,
        });
        client_id.peers.push(RapportPeerRecord {
            peer_id: server_id.device_id.clone(),
            name: "Server".into(),
            model: "MacBookPro18,1".into(),
            ed25519_pub_hex: server_id.ed25519_pub_hex.clone(),
            irk_hex: server_id.irk_hex.clone(),
            last_host: None,
            last_port: None,
        });

        let bulk_png: Vec<u8> = (0..(96 * 1024)).map(|i| (i % 251) as u8).collect();
        let bulk_clone = bulk_png.clone();
        let provider: LocalClipboardProvider = Arc::new(move |uti| match uti {
            "public.png" => Some(("public.png".into(), bulk_clone.clone())),
            _ => Some(("public.utf8-plain-text".into(), b"Hello from Rapport!".to_vec())),
        });

        let server = RapportServer::start(
            "127.0.0.1:0",
            Arc::new(RwLock::new(server_id.clone())),
            provider,
        )
        .await
        .expect("start rapport server");
        let addr = format!("127.0.0.1:{}", server.port());
        let pool = PeerSessionPool::new();

        // 1) Inline text pull
        let (uti1, data1) = pool
            .pull(&server_id.device_id, &addr, "public.utf8-plain-text", &client_id)
            .await
            .expect("inline pull");
        assert_eq!(uti1, "public.utf8-plain-text");
        assert_eq!(data1, b"Hello from Rapport!");

        // 2) Bulk (>96KB) PNG pull reuses the same verified session
        let (uti2, data2) = pool
            .pull(&server_id.device_id, &addr, "public.png", &client_id)
            .await
            .expect("bulk pull");
        assert_eq!(uti2, "public.png");
        assert_eq!(data2, bulk_png);
    }
}
