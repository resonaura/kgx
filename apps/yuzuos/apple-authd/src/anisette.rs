// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Pure local Anisette v3 header generation backed by `omnisette`'s `StoreServicesCoreADIProxy`
//! and persisted `adi.pb`. Never contacts third-party remote Anisette servers.

use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, anyhow};
use async_trait::async_trait;
use chrono::{SecondsFormat, Utc};
use omnisette::adi_proxy::{ADIProxy, ADIProxyAnisetteProvider, ConfigurableADIProxy};
use omnisette::anisette_headers_provider::AnisetteHeadersProvider;
use omnisette::store_services_core::StoreServicesCoreADIProxy;
use reqwest::Client;
use tokio::sync::Mutex;

use crate::storage::{AuthStorage, MachineIdentity, ensure_private_dir, write_atomic_private};

const APPLE_MUSIC_APK_URL: &str =
    "https://apps.mzstatic.com/content/android-apple-music-apk/applemusic.apk";
const MIN_VALID_UNIX_SECS: u64 = 1_704_067_200; // 2024-01-01T00:00:00Z

#[cfg(target_arch = "x86_64")]
const APK_ARCH: &str = "x86_64";
#[cfg(target_arch = "aarch64")]
const APK_ARCH: &str = "arm64-v8a";
#[cfg(target_arch = "x86")]
const APK_ARCH: &str = "x86";
#[cfg(target_arch = "arm")]
const APK_ARCH: &str = "armeabi-v7a";

#[derive(Clone, Debug)]
pub struct AnisetteHeaders {
    pub otp: String,
    pub machine_id: String,
    pub routing_info: String,
    pub local_user_id: String,
    pub device_id: String,
    pub client_info: String,
    pub client_time: String,
    pub timezone: String,
    pub locale: String,
    pub serial_number: String,
}

impl AnisetteHeaders {
    pub fn to_http_headers(&self) -> HashMap<String, String> {
        let mut h = HashMap::new();
        h.insert("X-Apple-I-MD".into(), self.otp.clone());
        h.insert("X-Apple-I-MD-M".into(), self.machine_id.clone());
        h.insert("X-Apple-I-MD-RINFO".into(), self.routing_info.clone());
        h.insert("X-Apple-I-MD-LU".into(), self.local_user_id.clone());
        h.insert("X-Mme-Device-Id".into(), self.device_id.clone());
        h.insert("X-MMe-Client-Info".into(), self.client_info.clone());
        h.insert("X-Apple-I-Client-Time".into(), self.client_time.clone());
        h.insert("X-Apple-I-TimeZone".into(), self.timezone.clone());
        h.insert("X-Apple-Locale".into(), self.locale.clone());
        h.insert("X-Apple-I-SRL-NO".into(), self.serial_number.clone());
        h
    }

    /// Builds the `cpd` (client properties dictionary) sent in Apple GSA plist requests.
    pub fn to_cpd_plist(&self) -> plist::Dictionary {
        let mut d = plist::Dictionary::new();
        d.insert("bootstrap".into(), plist::Value::Boolean(true));
        d.insert("icscrec".into(), plist::Value::Boolean(true));
        d.insert("loc".into(), plist::Value::String(self.locale.clone()));
        d.insert("pbe".into(), plist::Value::Boolean(false));
        d.insert("prkgen".into(), plist::Value::Boolean(true));
        d.insert("svct".into(), plist::Value::String("iCloud".into()));
        d.insert("X-Apple-I-MD".into(), plist::Value::String(self.otp.clone()));
        d.insert("X-Apple-I-MD-M".into(), plist::Value::String(self.machine_id.clone()));
        d.insert("X-Apple-I-MD-RINFO".into(), plist::Value::String(self.routing_info.clone()));
        d.insert("X-Apple-I-MD-LU".into(), plist::Value::String(self.local_user_id.clone()));
        d.insert("X-Mme-Device-Id".into(), plist::Value::String(self.device_id.clone()));
        d.insert("X-Apple-I-Client-Time".into(), plist::Value::String(self.client_time.clone()));
        d.insert("X-Apple-I-TimeZone".into(), plist::Value::String(self.timezone.clone()));
        d.insert("X-Apple-Locale".into(), plist::Value::String(self.locale.clone()));
        d.insert("X-Apple-I-SRL-NO".into(), plist::Value::String(self.serial_number.clone()));
        d
    }
}

#[async_trait]
pub trait LocalAnisetteSource: Send + Sync {
    async fn generate(&self) -> Result<AnisetteHeaders>;
    fn is_provisioned(&self) -> bool;
    fn libs_installed(&self) -> bool;
    fn identity(&self) -> MachineIdentity;
    async fn reload_identity(&self, identity: MachineIdentity) -> Result<()>;
}

pub fn clock_sanity_ok() -> bool {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .is_ok_and(|d| d.as_secs() >= MIN_VALID_UNIX_SECS)
}

pub fn libs_present(libs_dir: &Path) -> bool {
    let arch_dir = libs_dir.join("lib").join(APK_ARCH);
    arch_dir.join("libstoreservicescore.so").is_file() && arch_dir.join("libCoreADI.so").is_file()
}

/// Downloads Apple Music's Android APK once at runtime and extracts only the two required ADI
/// shared objects for the host architecture into `libs_dir/lib/<arch>/`.
pub async fn ensure_adi_libraries(libs_dir: &Path) -> Result<()> {
    if libs_present(libs_dir) {
        return Ok(());
    }
    let arch_dir = libs_dir.join("lib").join(APK_ARCH);
    ensure_private_dir(&arch_dir)?;
    log::info!("Provisioning local ADI libraries for {APK_ARCH} into {}", arch_dir.display());
    let client = Client::builder()
        .user_agent("Dalvik/2.1.0 (Linux; U; Android 13)")
        .build()?;
    let bytes = client
        .get(APPLE_MUSIC_APK_URL)
        .send()
        .await
        .context("downloading Apple Music APK for local ADI")?
        .error_for_status()
        .context("Apple Music APK HTTP error")?
        .bytes()
        .await
        .context("reading Apple Music APK payload")?;

    let wanted = [
        format!("lib/{APK_ARCH}/libstoreservicescore.so"),
        format!("lib/{APK_ARCH}/libCoreADI.so"),
    ];
    let cursor = std::io::Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(cursor).context("opening APK zip archive")?;
    for entry_name in wanted {
        let mut entry = archive
            .by_name(&entry_name)
            .with_context(|| format!("missing {entry_name} inside Apple Music APK"))?;
        let mut buf = Vec::with_capacity(entry.size() as usize);
        entry.read_to_end(&mut buf)?;
        let file_name = Path::new(&entry_name)
            .file_name()
            .ok_or_else(|| anyhow!("invalid archive entry"))?;
        write_atomic_private(&arch_dir.join(file_name), &buf)?;
    }
    Ok(())
}

type ProviderInner = ADIProxyAnisetteProvider<StoreServicesCoreADIProxy<'static>>;

/// Production local Anisette v3 provider backed by `omnisette` + persisted `adi.pb`.
pub struct OmnisetteLocalAnisette {
    storage: Arc<AuthStorage>,
    identity: std::sync::RwLock<MachineIdentity>,
    provider: Mutex<Option<ProviderInner>>,
}

impl OmnisetteLocalAnisette {
    pub fn new(storage: Arc<AuthStorage>, identity: MachineIdentity) -> Self {
        Self {
            storage,
            identity: std::sync::RwLock::new(identity),
            provider: Mutex::new(None),
        }
    }

    fn init_provider(
        libs_dir: &PathBuf,
        state_dir: &PathBuf,
        identity: &MachineIdentity,
    ) -> Result<ProviderInner> {
        let mut proxy = StoreServicesCoreADIProxy::with_custom_provisioning_path(libs_dir, state_dir)
            .map_err(|e| anyhow!("initializing StoreServicesCoreADIProxy: {e}"))?;
        proxy
            .set_provisioning_path(
                state_dir
                    .to_str()
                    .ok_or_else(|| anyhow!("non-UTF-8 provisioning path"))?,
            )
            .map_err(|e| anyhow!("setting ADI provisioning path: {e}"))?;
        proxy
            .set_device_identifier(identity.device_id.clone())
            .map_err(|e| anyhow!("setting ADI device identifier: {e}"))?;
        proxy.set_local_user_uuid(identity.local_user_id.clone());
        let provider = ADIProxyAnisetteProvider::without_identifier(proxy)
            .map_err(|e| anyhow!("creating ADIProxyAnisetteProvider: {e}"))?;
        Ok(provider)
    }
}

#[async_trait]
impl LocalAnisetteSource for OmnisetteLocalAnisette {
    async fn generate(&self) -> Result<AnisetteHeaders> {
        if !clock_sanity_ok() {
            log::warn!("System clock appears skewed; X-Apple-I-MD OTP validation may fail");
        }
        let libs_dir = self.storage.libs_dir();
        if !libs_present(&libs_dir) {
            ensure_adi_libraries(&libs_dir).await?;
        }
        let identity = self.identity();
        let state_dir = self.storage.dir().to_path_buf();
        let mut guard = self.provider.lock().await;
        if guard.is_none() {
            *guard = Some(Self::init_provider(&libs_dir, &state_dir, &identity)?);
        }
        let prov = guard.as_mut().expect("provider initialized");
        let raw = prov
            .get_anisette_headers(false)
            .await
            .map_err(|e| anyhow!("local Anisette v3 generation failed: {e}"))?;

        let otp = raw
            .get("X-Apple-I-MD")
            .cloned()
            .ok_or_else(|| anyhow!("missing X-Apple-I-MD from local ADI"))?;
        let machine_id = raw
            .get("X-Apple-I-MD-M")
            .cloned()
            .ok_or_else(|| anyhow!("missing X-Apple-I-MD-M from local ADI"))?;
        let routing_info = raw
            .get("X-Apple-I-MD-RINFO")
            .cloned()
            .unwrap_or_else(|| identity.routing_info.clone());

        // Restrict `adi.pb` to owner-only permissions right after first provisioning.
        let adi_path = self.storage.adi_pb_path();
        if adi_path.exists() {
            let _ = fs::set_permissions(&adi_path, std::os::unix::fs::PermissionsExt::from_mode(0o600));
        }

        let client_time = Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true);
        let timezone = std::env::var("TZ")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| "UTC".to_owned());

        Ok(AnisetteHeaders {
            otp,
            machine_id,
            routing_info,
            local_user_id: identity.local_user_id,
            device_id: identity.device_id,
            client_info: identity.client_info,
            client_time,
            timezone,
            locale: "en_US".into(),
            serial_number: "0".into(),
        })
    }

    fn is_provisioned(&self) -> bool {
        self.storage.is_adi_provisioned()
    }

    fn libs_installed(&self) -> bool {
        libs_present(&self.storage.libs_dir())
    }

    fn identity(&self) -> MachineIdentity {
        self.identity.read().expect("identity rwlock").clone()
    }

    async fn reload_identity(&self, identity: MachineIdentity) -> Result<()> {
        *self.identity.write().expect("identity rwlock") = identity;
        *self.provider.lock().await = None;
        Ok(())
    }
}
