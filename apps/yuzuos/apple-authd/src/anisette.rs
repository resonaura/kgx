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
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::{SecondsFormat, Utc};
use omnisette::adi_proxy::{ADIProxy, ConfigurableADIProxy, DS_ID};
use omnisette::store_services_core::StoreServicesCoreADIProxy;
use plist::{Dictionary, Value};
use reqwest::header::{CONTENT_TYPE, HeaderMap, HeaderValue};
use reqwest::{Client, ClientBuilder};
use tokio::sync::Mutex;

use crate::storage::{AuthStorage, MachineIdentity, ensure_private_dir, write_atomic_private};

const APPLE_MUSIC_APK_URL: &str =
    "https://apps.mzstatic.com/content/android-apple-music-apk/applemusic.apk";
const GSA_URL_BAG: &str = "https://gsa.apple.com/grandslam/GsService2/lookup";
const PROVISION_UA: &str = "akd/1.0 CFNetwork/1404.0.5 Darwin/22.3.0";
// Android CoreADI (`libCoreADI.so`) embeds Android attestation in `cpim`, so `midFinishProvisioning`
// requires an Android `X-MMe-Client-Info` (sending macOS/Mac OS X fails with `-29003`).
const ANDROID_PROVISION_CLIENT_INFO: &str =
    "<Pixel 7> <Android;14;UQ1A.240205.002> <com.apple.AuthKit/1 (com.apple.akd/1.0)>";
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

type ProxyInner = StoreServicesCoreADIProxy<'static>;

/// Production local Anisette v3 provider backed by `omnisette`'s `StoreServicesCoreADIProxy`
/// and persisted `adi.pb`, with custom provisioning that sends platform-consistent headers,
/// `X-Apple-I-Client-Time`, and captures the server-assigned `X-Apple-I-MD-RINFO`.
pub struct OmnisetteLocalAnisette {
    storage: Arc<AuthStorage>,
    identity: std::sync::RwLock<MachineIdentity>,
    proxy: Mutex<Option<ProxyInner>>,
}

impl OmnisetteLocalAnisette {
    pub fn new(storage: Arc<AuthStorage>, identity: MachineIdentity) -> Self {
        Self {
            storage,
            identity: std::sync::RwLock::new(identity),
            proxy: Mutex::new(None),
        }
    }

    fn init_proxy(
        libs_dir: &PathBuf,
        state_dir: &PathBuf,
        identity: &MachineIdentity,
    ) -> Result<ProxyInner> {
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
        // Use clean lowercase 16-char hex identifier (no hyphens) for Android CoreADI.
        let android_id = identity.identifier_hex.get(..16).unwrap_or(&identity.identifier_hex);
        proxy
            .set_identifier(android_id)
            .map_err(|e| anyhow!("setting ADI android identifier: {e}"))?;
        proxy.set_local_user_uuid(identity.local_user_id.clone());
        Ok(proxy)
    }

    async fn provision_device(
        proxy: &mut ProxyInner,
        identity: &MachineIdentity,
    ) -> Result<Option<String>> {
        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/x-www-form-urlencoded"));
        headers.insert("X-MMe-Client-Info", HeaderValue::from_static(ANDROID_PROVISION_CLIENT_INFO));
        headers.insert("X-Mme-Device-Id", HeaderValue::from_str(&identity.device_id)?);
        headers.insert("X-Apple-I-MD-LU", HeaderValue::from_str(&identity.local_user_id)?);
        headers.insert("X-Apple-Client-App-Name", HeaderValue::from_static("Setup"));

        let client = ClientBuilder::new()
            .danger_accept_invalid_certs(true)
            .http1_only()
            .http1_title_case_headers()
            .pool_max_idle_per_host(0)
            .user_agent(PROVISION_UA)
            .default_headers(headers)
            .build()?;

        let bag_bytes = client
            .get(GSA_URL_BAG)
            .send()
            .await
            .context("fetching GSA URL bag")?
            .bytes()
            .await
            .context("reading GSA URL bag")?;
        let bag: Dictionary = plist::from_bytes(&bag_bytes).context("parsing GSA URL bag plist")?;
        let urls = bag
            .get("urls")
            .and_then(Value::as_dictionary)
            .ok_or_else(|| anyhow!("missing urls dict in GSA URL bag"))?;
        let start_url = urls
            .get("midStartProvisioning")
            .and_then(Value::as_string)
            .ok_or_else(|| anyhow!("missing midStartProvisioning URL"))?
            .to_owned();
        let finish_url = urls
            .get("midFinishProvisioning")
            .and_then(Value::as_string)
            .ok_or_else(|| anyhow!("missing midFinishProvisioning URL"))?
            .to_owned();

        let sp_body = build_plist_request(Dictionary::new())?;
        let now_start = Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true);
        let sp_bytes = client
            .post(&start_url)
            .header("X-Apple-I-Client-Time", &now_start)
            .body(sp_body)
            .send()
            .await
            .context("calling midStartProvisioning")?
            .bytes()
            .await
            .context("reading midStartProvisioning response")?;
        let sp_resp = parse_provisioning_response(&sp_bytes, "midStartProvisioning")?;
        let spim_b64 = sp_resp
            .get("spim")
            .and_then(Value::as_string)
            .ok_or_else(|| anyhow!("missing spim in midStartProvisioning response"))?;
        let spim = B64.decode(spim_b64).context("decoding spim base64")?;

        let first = proxy
            .start_provisioning(DS_ID, &spim)
            .map_err(|e| anyhow!("CoreADI start_provisioning failed: {e}"))?;

        let mut fp_req = Dictionary::new();
        fp_req.insert("cpim".into(), Value::String(B64.encode(&first.cpim)));
        let fp_body = build_plist_request(fp_req)?;
        let now_finish = Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true);
        let fp_send = client
            .post(&finish_url)
            .header("X-Apple-I-Client-Time", &now_finish)
            .body(fp_body)
            .send()
            .await;
        let fp_bytes = match fp_send {
            Ok(resp) => resp
                .bytes()
                .await
                .context("reading midFinishProvisioning response"),
            Err(err) => {
                let _ = proxy.destroy_provisioning_session(first.session);
                return Err(anyhow!("calling midFinishProvisioning: {err}"));
            }
        }?;
        let fp_resp = match parse_provisioning_response(&fp_bytes, "midFinishProvisioning") {
            Ok(dict) => dict,
            Err(err) => {
                let _ = proxy.destroy_provisioning_session(first.session);
                return Err(err);
            }
        };
        let ptm_b64 = fp_resp
            .get("ptm")
            .and_then(Value::as_string)
            .ok_or_else(|| anyhow!("missing ptm in midFinishProvisioning response"))?;
        let tk_b64 = fp_resp
            .get("tk")
            .and_then(Value::as_string)
            .ok_or_else(|| anyhow!("missing tk in midFinishProvisioning response"))?;
        let rinfo = fp_resp
            .get("X-Apple-I-MD-RINFO")
            .and_then(|v| {
                v.as_string()
                    .map(ToOwned::to_owned)
                    .or_else(|| v.as_signed_integer().map(|n| n.to_string()))
                    .or_else(|| v.as_unsigned_integer().map(|n| n.to_string()))
            });
        let ptm = B64.decode(ptm_b64).context("decoding ptm base64")?;
        let tk = B64.decode(tk_b64).context("decoding tk base64")?;
        proxy
            .end_provisioning(first.session, &ptm, &tk)
            .map_err(|e| anyhow!("CoreADI end_provisioning failed: {e}"))?;
        Ok(rinfo)
    }
}

fn build_plist_request(request: Dictionary) -> Result<Vec<u8>> {
    let mut root = Dictionary::new();
    root.insert("Header".into(), Value::Dictionary(Dictionary::new()));
    root.insert("Request".into(), Value::Dictionary(request));
    let mut out = Vec::new();
    Value::Dictionary(root).to_writer_xml(&mut out)?;
    Ok(out)
}

fn parse_provisioning_response(bytes: &[u8], stage: &str) -> Result<Dictionary> {
    let root: Dictionary =
        plist::from_bytes(bytes).with_context(|| format!("parsing {stage} plist"))?;
    let resp = root
        .get("Response")
        .and_then(Value::as_dictionary)
        .ok_or_else(|| anyhow!("{stage}: missing Response dict"))?;
    if let Some(status) = resp.get("Status").and_then(Value::as_dictionary) {
        let code = status.get("ec").and_then(Value::as_signed_integer).unwrap_or(0);
        if code != 0 {
            let desc = status
                .get("em")
                .and_then(Value::as_string)
                .unwrap_or("unknown error");
            return Err(anyhow!("{stage} failed (ec={code}): {desc}"));
        }
    }
    Ok(resp.clone())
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
        let mut identity = self.identity();
        let state_dir = self.storage.dir().to_path_buf();
        let mut guard = self.proxy.lock().await;
        if guard.is_none() {
            *guard = Some(Self::init_proxy(&libs_dir, &state_dir, &identity)?);
        }
        let proxy = guard.as_mut().expect("proxy initialized");
        if !proxy.is_machine_provisioned(DS_ID) {
            if let Some(rinfo) = Self::provision_device(proxy, &identity).await? {
                if !rinfo.is_empty() && rinfo != identity.routing_info {
                    identity.routing_info = rinfo;
                    let _ = self.storage.save_identity(&identity);
                    *self.identity.write().expect("identity rwlock") = identity.clone();
                }
            }
        }
        let machine_data = proxy
            .request_otp(DS_ID)
            .map_err(|e| anyhow!("local Anisette v3 OTP generation failed: {e}"))?;

        let otp = B64.encode(machine_data.otp);
        let machine_id = B64.encode(machine_data.mid);
        let routing_info = identity.routing_info.clone();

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
        *self.proxy.lock().await = None;
        Ok(())
    }
}
