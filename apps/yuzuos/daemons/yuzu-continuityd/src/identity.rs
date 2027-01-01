// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Shared identity storage (`~/.local/share/yuzu-apple-authd/`) for Continuity peers,
//! Rapport certificates/keys, BLE Handoff IRK, and single-instance daemon locking.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::{DateTime, Utc};
use ed25519_dalek::SigningKey;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const RAPPORT_IDENTITY_FILE: &str = "rapport_identity.json";
const CERT_FILE: &str = "certificate.pem";
const KEY_FILE: &str = "key.pem";
const LOCK_FILE: &str = "continuityd.lock";

pub struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    pub fn acquire(dir: &Path) -> Result<Self> {
        ensure_private_dir(dir)?;
        let path = dir.join(LOCK_FILE);
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-continuityd already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct RapportPeerRecord {
    pub peer_id: String,
    pub name: String,
    pub model: String,
    /// Hex-encoded 32-byte Ed25519 public key used during Pair-Verify.
    pub ed25519_pub_hex: String,
    /// Optional 16-byte hex Identity Resolving Key / Handoff encryption key.
    #[serde(default)]
    pub irk_hex: String,
    #[serde(default)]
    pub last_host: Option<String>,
    #[serde(default)]
    pub last_port: Option<u16>,
}

/// Persisted Continuity identity stored in `~/.local/share/yuzu-apple-authd/rapport_identity.json`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RapportIdentity {
    pub device_id: String,
    pub device_name: String,
    pub model: String,
    /// 32-byte Ed25519 private seed (hex) for Rapport Pair-Verify.
    pub ed25519_seed_hex: String,
    /// 32-byte Ed25519 public key (hex).
    pub ed25519_pub_hex: String,
    /// 16-byte hex Continuity/Handoff IRK shared across user devices.
    pub irk_hex: String,
    /// Optional base64 Continuity AES-128 Handoff auth key imported from Mac Keychain.
    #[serde(default)]
    pub handoff_key_b64: String,
    #[serde(default)]
    pub peers: Vec<RapportPeerRecord>,
    pub imported_from_mac: bool,
    pub updated_at: DateTime<Utc>,
}

impl RapportIdentity {
    pub fn generate_local() -> Self {
        let mut seed = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut seed);
        let signing = SigningKey::from_bytes(&seed);
        let pub_bytes = signing.verifying_key().to_bytes();
        let mut irk = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut irk);
        let host = std::env::var("HOSTNAME")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| fs::read_to_string("/etc/hostname").ok().map(|s| s.trim().to_owned()))
            .unwrap_or_else(|| "YuzuOS".to_owned());
        Self {
            device_id: Uuid::new_v4().to_string().to_uppercase(),
            device_name: host,
            model: "YuzuOS1,1".into(),
            ed25519_seed_hex: hex::encode(seed),
            ed25519_pub_hex: hex::encode(pub_bytes),
            irk_hex: hex::encode(irk),
            handoff_key_b64: B64.encode(irk),
            peers: Vec::new(),
            imported_from_mac: false,
            updated_at: Utc::now(),
        }
    }

    pub fn signing_key(&self) -> Result<SigningKey> {
        let raw = hex::decode(&self.ed25519_seed_hex).context("decoding ed25519_seed_hex")?;
        let arr: [u8; 32] = raw
            .try_into()
            .map_err(|_| anyhow::anyhow!("ed25519 seed must be 32 bytes"))?;
        Ok(SigningKey::from_bytes(&arr))
    }

    pub fn handoff_key_16(&self) -> [u8; 16] {
        if let Ok(bytes) = B64.decode(&self.handoff_key_b64) {
            if bytes.len() >= 16 {
                let mut out = [0u8; 16];
                out.copy_from_slice(&bytes[..16]);
                return out;
            }
        }
        if let Ok(bytes) = hex::decode(&self.irk_hex) {
            if bytes.len() >= 16 {
                let mut out = [0u8; 16];
                out.copy_from_slice(&bytes[..16]);
                return out;
            }
        }
        [0u8; 16]
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct IdentityStatus {
    pub data_dir: String,
    pub device_id: String,
    pub device_name: String,
    pub rapport_configured: bool,
    pub imported_from_mac: bool,
    pub has_certificate: bool,
    pub has_key: bool,
    pub peer_count: usize,
    pub irk_prefix: String,
}

pub struct IdentityStore {
    dir: PathBuf,
}

impl IdentityStore {
    pub fn open(dir: PathBuf) -> Result<Self> {
        ensure_private_dir(&dir)?;
        Ok(Self { dir })
    }

    pub fn default_dir() -> PathBuf {
        if let Ok(custom) = std::env::var("YUZU_APPLE_AUTHD_DIR") {
            if !custom.trim().is_empty() {
                return PathBuf::from(custom);
            }
        }
        let base = std::env::var("XDG_DATA_HOME")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
                PathBuf::from(home).join(".local/share")
            });
        base.join("yuzu-apple-authd")
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn load_or_create_rapport(&self) -> Result<RapportIdentity> {
        let path = self.dir.join(RAPPORT_IDENTITY_FILE);
        if path.exists() {
            let raw = fs::read_to_string(&path)
                .with_context(|| format!("reading {}", path.display()))?;
            if let Ok(parsed) = serde_json::from_str::<RapportIdentity>(&raw) {
                return Ok(parsed);
            }
        }
        let created = RapportIdentity::generate_local();
        self.save_rapport(&created)?;
        Ok(created)
    }

    pub fn save_rapport(&self, identity: &RapportIdentity) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(identity)?;
        write_atomic_private(&self.dir.join(RAPPORT_IDENTITY_FILE), &bytes)
    }

    /// Imports an externally exported `rapport_identity.json` (plus optional `certificate.pem`
    /// and `key.pem`) from a paired Mac or Keychain export.
    pub fn import_rapport(
        &self,
        raw_json: &str,
        cert_pem: Option<&str>,
        key_pem: Option<&str>,
    ) -> Result<RapportIdentity> {
        let value: serde_json::Value =
            serde_json::from_str(raw_json).context("parsing rapport_identity.json")?;
        let mut current = self.load_or_create_rapport()?;
        if let Some(id) = value
            .get("device_id")
            .or_else(|| value.get("identifier"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            current.device_id = id.to_owned();
        }
        if let Some(name) = value
            .get("device_name")
            .or_else(|| value.get("name"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            current.device_name = name.to_owned();
        }
        if let Some(irk) = value
            .get("irk_hex")
            .or_else(|| value.get("irk"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            current.irk_hex = irk.to_owned();
        }
        if let Some(hk) = value
            .get("handoff_key_b64")
            .or_else(|| value.get("handoffKey"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            current.handoff_key_b64 = hk.to_owned();
        }
        if let Some(seed) = value
            .get("ed25519_seed_hex")
            .or_else(|| value.get("ed25519PrivateKey"))
            .and_then(|v| v.as_str())
            .filter(|s| s.len() == 64)
        {
            current.ed25519_seed_hex = seed.to_owned();
            if let Ok(sk) = current.signing_key() {
                current.ed25519_pub_hex = hex::encode(sk.verifying_key().to_bytes());
            }
        }
        if let Some(peers) = value.get("peers").and_then(|v| v.as_array()) {
            for p in peers {
                if let Ok(rec) = serde_json::from_value::<RapportPeerRecord>(p.clone()) {
                    current.peers.retain(|existing| existing.peer_id != rec.peer_id);
                    current.peers.push(rec);
                }
            }
        }
        if let Some(cert) = cert_pem.filter(|s| !s.trim().is_empty()) {
            write_atomic_private(&self.dir.join(CERT_FILE), cert.as_bytes())?;
        }
        if let Some(key) = key_pem.filter(|s| !s.trim().is_empty()) {
            write_atomic_private(&self.dir.join(KEY_FILE), key.as_bytes())?;
        }
        current.imported_from_mac = true;
        current.updated_at = Utc::now();
        self.save_rapport(&current)?;
        Ok(current)
    }

    pub fn status(&self, identity: &RapportIdentity) -> IdentityStatus {
        IdentityStatus {
            data_dir: self.dir.display().to_string(),
            device_id: identity.device_id.clone(),
            device_name: identity.device_name.clone(),
            rapport_configured: identity.imported_from_mac || !identity.peers.is_empty(),
            imported_from_mac: identity.imported_from_mac,
            has_certificate: self.dir.join(CERT_FILE).is_file(),
            has_key: self.dir.join(KEY_FILE).is_file(),
            peer_count: identity.peers.len(),
            irk_prefix: identity.irk_hex.chars().take(8).collect(),
        }
    }
}

pub fn ensure_private_dir(dir: &Path) -> Result<()> {
    if !dir.exists() {
        fs::create_dir_all(dir).with_context(|| format!("creating {}", dir.display()))?;
    }
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
        .with_context(|| format!("chmod 0700 {}", dir.display()))?;
    Ok(())
}

pub fn write_atomic_private(path: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        ensure_private_dir(parent)?;
    }
    let tmp = path.with_extension(format!("tmp.{}", Uuid::new_v4()));
    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(&tmp)
        .with_context(|| format!("creating {}", tmp.display()))?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
    fs::rename(&tmp, path)?;
    Ok(())
}
