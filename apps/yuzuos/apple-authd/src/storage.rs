// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Persistent machine identity (`identity.json` + `identifier` + `adi.pb`), single-instance file
//! locking (`daemon.lock`), and AES-256-GCM encrypted session storage (`session.enc`).

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use anyhow::{Context, Result, anyhow, bail};
use chrono::{DateTime, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

// GSA (`gsa.apple.com/grandslam/GsService2`) edge WAF drops `<macOS;...>`, `<Android;...>`, and
// `com.apple.dt.Xcode` with HTTP 503. Using `Mac OS X;` + `com.apple.akd/1.0` matches accepted
// desktop AuthKit requests (CoreADI provisioning separately uses Android client info to match
// `libCoreADI.so`).
pub const DEFAULT_CLIENT_INFO: &str =
    "<MacBookPro18,3> <Mac OS X;15.2;24C101> <com.apple.AuthKit/1 (com.apple.akd/1.0)>";
pub const DEFAULT_ROUTING_INFO: &str = "17106176";

const IDENTITY_FILE: &str = "identity.json";
const IDENTIFIER_FILE: &str = "identifier";
const ADI_PB_FILE: &str = "adi.pb";
const SESSION_FILE: &str = "session.enc";
const KEY_FILE: &str = "session.key";
const LOCK_FILE: &str = "daemon.lock";
const SESSION_MAGIC: &[u8; 4] = b"YZA1";

/// Exclusive `flock` guard preventing duplicate daemon instances from racing Apple or corrupting `adi.pb`.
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
            bail!("another yuzu-apple-authd instance already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

/// Immutable hardware fingerprint persisted once and NEVER regenerated across restarts, logout, or 401.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct MachineIdentity {
    pub device_id: String,
    pub local_user_id: String,
    pub identifier_hex: String,
    pub client_info: String,
    pub routing_info: String,
    pub created_at: DateTime<Utc>,
}

impl MachineIdentity {
    pub fn generate() -> Self {
        let mut raw = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut raw);
        let device_id = Uuid::from_bytes(raw).to_string().to_uppercase();
        let local_user_id = hex::encode(Sha256::digest(raw)).to_uppercase();
        Self {
            device_id,
            local_user_id,
            identifier_hex: hex::encode(raw),
            client_info: DEFAULT_CLIENT_INFO.to_owned(),
            routing_info: DEFAULT_ROUTING_INFO.to_owned(),
            created_at: Utc::now(),
        }
    }

    pub fn identifier_bytes(&self) -> Result<[u8; 16]> {
        let decoded = hex::decode(&self.identifier_hex).context("decoding identifier_hex")?;
        let arr: [u8; 16] = decoded
            .try_into()
            .map_err(|_| anyhow!("identifier_hex must be 16 bytes"))?;
        Ok(arr)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct CachedToken {
    pub token: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct CachedAccountSettings {
    pub mme_fmip_token: Option<String>,
    pub mme_fmf_token: Option<String>,
    pub search_party_token: Option<String>,
    pub mme_auth_token: Option<String>,
    pub fmip_host: Option<String>,
    pub fmf_host: Option<String>,
    pub fetched_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct OfflineKeyEntry {
    pub id: String,
    pub name: String,
    pub form: String,
    /// Base64-encoded 28-byte NIST P-224 private key (compatible with OpenHaystack / FindMy.py).
    pub private_key_b64: String,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PersistedAccountState {
    #[default]
    SignedOut,
    SignedIn,
    ReauthRequired,
}

/// Encrypted session state persisted in `session.enc`. Never stores the user's password.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PersistedSession {
    pub apple_id: String,
    pub adsid: String,
    pub full_name: String,
    pub idms_token: String,
    pub sk_b64: String,
    pub c_b64: String,
    pub gsa_tokens: HashMap<String, CachedToken>,
    pub account_settings: CachedAccountSettings,
    #[serde(default)]
    pub offline_keys: Vec<OfflineKeyEntry>,
    pub silent_refresh_count: u64,
    pub last_renewed_at: Option<DateTime<Utc>>,
    pub state: PersistedAccountState,
}

pub struct AuthStorage {
    dir: PathBuf,
}

impl AuthStorage {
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

    pub fn libs_dir(&self) -> PathBuf {
        self.dir.join("libs")
    }

    pub fn adi_pb_path(&self) -> PathBuf {
        self.dir.join(ADI_PB_FILE)
    }

    pub fn is_adi_provisioned(&self) -> bool {
        self.adi_pb_path()
            .metadata()
            .is_ok_and(|meta| meta.is_file() && meta.len() > 0)
    }

    /// Loads immutable machine identity or generates it once and persists both `identity.json`
    /// and `omnisette`'s 16-byte `identifier` file atomically.
    pub fn load_or_create_identity(&self) -> Result<MachineIdentity> {
        let path = self.dir.join(IDENTITY_FILE);
        let mut id = if path.exists() {
            let raw = fs::read_to_string(&path)
                .with_context(|| format!("reading {}", path.display()))?;
            serde_json::from_str::<MachineIdentity>(&raw)
                .with_context(|| format!("parsing {}", path.display()))?
        } else {
            let created = MachineIdentity::generate();
            let bytes = serde_json::to_vec_pretty(&created)?;
            write_atomic_private(&path, &bytes)?;
            created
        };
        // Migrate legacy client_info strings (`<macOS;`, `<Android;`, `com.apple.dt.Xcode`) that
        // Apple's `gsa.apple.com` edge rejects with HTTP 503, while preserving device_id/adi.pb.
        if needs_client_info_migration(&id.client_info) {
            id.client_info = DEFAULT_CLIENT_INFO.to_owned();
            self.save_identity(&id)?;
        }
        let identifier_path = self.dir.join(IDENTIFIER_FILE);
        let expected = id.identifier_bytes()?;
        let needs_sync = fs::read(&identifier_path).ok().as_deref() != Some(&expected[..]);
        if needs_sync {
            write_atomic_private(&identifier_path, &expected)?;
        }
        Ok(id)
    }

    pub fn save_identity(&self, id: &MachineIdentity) -> Result<()> {
        let path = self.dir.join(IDENTITY_FILE);
        let bytes = serde_json::to_vec_pretty(id)?;
        write_atomic_private(&path, &bytes)
    }

    /// Explicitly resets `identity.json`, `identifier`, and `adi.pb` only when caller requests it.
    pub fn reset_identity(&self) -> Result<MachineIdentity> {
        for name in [IDENTITY_FILE, IDENTIFIER_FILE, ADI_PB_FILE] {
            let p = self.dir.join(name);
            if p.exists() {
                let _ = fs::remove_file(&p);
            }
        }
        self.load_or_create_identity()
    }

    pub fn load_session(&self) -> Result<Option<PersistedSession>> {
        let path = self.dir.join(SESSION_FILE);
        if !path.exists() {
            return Ok(None);
        }
        let blob = fs::read(&path).with_context(|| format!("reading {}", path.display()))?;
        if blob.len() < 4 + 12 + 16 || &blob[..4] != SESSION_MAGIC {
            bail!("corrupt session.enc header");
        }
        let key = self.load_or_create_key()?;
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| anyhow!("invalid key length"))?;
        let nonce = Nonce::from_slice(&blob[4..16]);
        let plaintext = cipher
            .decrypt(nonce, &blob[16..])
            .map_err(|_| anyhow!("decrypting session.enc failed"))?;
        let session = serde_json::from_slice::<PersistedSession>(&plaintext)
            .context("parsing decrypted session.enc")?;
        Ok(Some(session))
    }

    pub fn save_session(&self, session: &PersistedSession) -> Result<()> {
        let key = self.load_or_create_key()?;
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| anyhow!("invalid key length"))?;
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let plaintext = serde_json::to_vec(session)?;
        let ciphertext = cipher
            .encrypt(Nonce::from_slice(&nonce_bytes), plaintext.as_slice())
            .map_err(|_| anyhow!("encrypting session.enc failed"))?;
        let mut out = Vec::with_capacity(4 + 12 + ciphertext.len());
        out.extend_from_slice(SESSION_MAGIC);
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);
        write_atomic_private(&self.dir.join(SESSION_FILE), &out)
    }

    pub fn clear_session(&self) -> Result<()> {
        let path = self.dir.join(SESSION_FILE);
        if path.exists() {
            fs::remove_file(&path).with_context(|| format!("removing {}", path.display()))?;
        }
        Ok(())
    }

    /// Derives a machine-bound 32-byte AES-256 key from a `0600` local keyfile mixed with `/etc/machine-id`.
    fn load_or_create_key(&self) -> Result<[u8; 32]> {
        let path = self.dir.join(KEY_FILE);
        let raw_secret = if path.exists() {
            fs::read(&path).with_context(|| format!("reading {}", path.display()))?
        } else {
            let mut secret = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut secret);
            write_atomic_private(&path, &secret)?;
            secret.to_vec()
        };
        let machine_id = fs::read_to_string("/etc/machine-id")
            .or_else(|_| fs::read_to_string("/var/lib/dbus/machine-id"))
            .unwrap_or_default();
        let mut hasher = Sha256::new();
        hasher.update(b"yuzu-apple-authd:session-key:v1:");
        hasher.update(machine_id.trim().as_bytes());
        hasher.update(&raw_secret);
        let digest = hasher.finalize();
        let mut key = [0u8; 32];
        key.copy_from_slice(&digest);
        Ok(key)
    }
}

fn needs_client_info_migration(client_info: &str) -> bool {
    client_info.contains("<macOS;")
        || client_info.contains("<Android;")
        || client_info.contains("com.apple.dt.Xcode")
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
        .with_context(|| format!("creating temp file {}", tmp.display()))?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
    fs::rename(&tmp, path).with_context(|| format!("renaming {} -> {}", tmp.display(), path.display()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_survives_restart_and_logout() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let store = AuthStorage::open(tmp.path().to_path_buf()).expect("open");
        let first = store.load_or_create_identity().expect("create identity");
        let second = store.load_or_create_identity().expect("reload identity");
        assert_eq!(first, second);

        // Saving and clearing session.enc must never disturb identity or adi.pb.
        write_atomic_private(&store.adi_pb_path(), b"fake-adi-pb").expect("adi");
        let session = PersistedSession {
            apple_id: "user@icloud.com".into(),
            adsid: "001234-5678".into(),
            idms_token: "idms-master".into(),
            state: PersistedAccountState::SignedIn,
            ..Default::default()
        };
        store.save_session(&session).expect("save");
        let loaded = store.load_session().expect("load").expect("present");
        assert_eq!(loaded.apple_id, "user@icloud.com");
        assert_eq!(loaded.idms_token, "idms-master");

        store.clear_session().expect("clear");
        assert!(store.load_session().expect("after clear").is_none());
        assert_eq!(store.load_or_create_identity().expect("still same"), first);
        assert!(store.is_adi_provisioned());
    }

    #[test]
    fn flock_prevents_duplicate_daemons() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let _lock1 = DaemonLock::acquire(tmp.path()).expect("first lock");
        assert!(DaemonLock::acquire(tmp.path()).is_err());
    }

    #[test]
    fn migrates_blocked_client_info_without_rotating_identity() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let store = AuthStorage::open(tmp.path().to_path_buf()).expect("open");
        let mut legacy = MachineIdentity::generate();
        legacy.client_info =
            "<MacBookPro13,2> <macOS;13.1;22C65> <com.apple.AuthKit/1 (com.apple.dt.Xcode/3594.4.19)>"
                .into();
        store.save_identity(&legacy).expect("save legacy");
        write_atomic_private(&store.adi_pb_path(), b"existing-adi").expect("adi");

        let reloaded = store.load_or_create_identity().expect("reload");
        assert_eq!(reloaded.device_id, legacy.device_id);
        assert_eq!(reloaded.local_user_id, legacy.local_user_id);
        assert_eq!(reloaded.identifier_hex, legacy.identifier_hex);
        assert_eq!(reloaded.client_info, DEFAULT_CLIENT_INFO);
        assert!(store.is_adi_provisioned());
    }
}
