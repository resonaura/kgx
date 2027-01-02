// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Single-flight GSA session manager with proactive token renewal, exponential backoff on
//! transient failures, and zero password persistence on disk.

use std::sync::Arc;

use anyhow::{Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, RwLock};
use zeroize::Zeroizing;

use crate::anisette::{AnisetteHeaders, LocalAnisetteSource, clock_sanity_ok};
use crate::gsa::{
    GsaError, GsaTransport, SCOPE_FMF_AUTH, SCOPE_FMIP_AUTH, SCOPE_ICLOUD_AUTH, SCOPE_IDMS_HB,
    SCOPE_IDMS_PET, SpdBundle, SrpOutcome, TrustedPhone,
};
use crate::storage::{
    AuthStorage, CachedAccountSettings, OfflineKeyEntry, PersistedAccountState, PersistedSession,
};

const PROACTIVE_REFRESH_MARGIN_MINS: i64 = 15;
const SETTINGS_TTL_MINS: i64 = 55;
const BACKOFF_SCHEDULE_SECS: [i64; 3] = [30, 120, 600];

const DEFAULT_SCOPES: &[&str] = &[
    SCOPE_ICLOUD_AUTH,
    SCOPE_IDMS_PET,
    SCOPE_FMIP_AUTH,
    SCOPE_FMF_AUTH,
    SCOPE_IDMS_HB,
];

/// In-RAM only state during interactive 2FA login; zeroized and dropped immediately on completion.
struct Pending2FA {
    apple_id: String,
    password: Zeroizing<String>,
    adsid: String,
    idms_token: String,
    trusted_device: bool,
    phones: Vec<TrustedPhone>,
    sms_phone_id: Option<u32>,
}

#[derive(Default)]
struct BackoffState {
    consecutive_failures: usize,
    until: Option<DateTime<Utc>>,
    last_error: Option<String>,
}

impl BackoffState {
    fn record_failure(&mut self, msg: String) {
        let idx = self.consecutive_failures.min(BACKOFF_SCHEDULE_SECS.len() - 1);
        let secs = BACKOFF_SCHEDULE_SECS[idx];
        self.consecutive_failures = self.consecutive_failures.saturating_add(1);
        self.until = Some(Utc::now() + ChronoDuration::seconds(secs));
        self.last_error = Some(msg);
    }

    fn clear(&mut self) {
        self.consecutive_failures = 0;
        self.until = None;
        self.last_error = None;
    }

    fn is_cooling_down(&self) -> bool {
        self.until.is_some_and(|u| Utc::now() < u)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuthStatusResponse {
    pub state: String,
    pub apple_id: String,
    pub full_name: String,
    pub adsid: String,
    pub adi_provisioned: bool,
    pub libs_installed: bool,
    pub trusted_device_2fa: bool,
    pub phones: Vec<TrustedPhone>,
    pub silent_refresh_count: u64,
    pub last_renewed_at: Option<String>,
    pub fmip_host: Option<String>,
    pub fmf_host: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DiagnosticsResponse {
    pub adi_provisioned: bool,
    pub libs_installed: bool,
    pub device_id_prefix: String,
    pub client_info: String,
    pub account_state: String,
    pub apple_id: String,
    pub idms_token_status: String,
    pub silent_refresh_count: u64,
    pub last_renewed_at: Option<String>,
    pub fmip_host: Option<String>,
    pub fmf_host: Option<String>,
    pub cached_scopes: Vec<String>,
    pub offline_key_count: usize,
    pub backoff_until: Option<String>,
    pub last_error: Option<String>,
    pub clock_ok: bool,
}

pub struct AuthManager {
    storage: Arc<AuthStorage>,
    anisette: Arc<dyn LocalAnisetteSource>,
    gsa: Arc<dyn GsaTransport>,
    session: RwLock<Option<PersistedSession>>,
    pending: Mutex<Option<Pending2FA>>,
    /// Single-flight lock ensuring concurrent 401/expiry renewals trigger exactly one GSA roundtrip.
    refresh_lock: Mutex<()>,
    backoff: Mutex<BackoffState>,
}

impl AuthManager {
    pub fn new(
        storage: Arc<AuthStorage>,
        anisette: Arc<dyn LocalAnisetteSource>,
        gsa: Arc<dyn GsaTransport>,
    ) -> Result<Self> {
        let loaded = storage.load_session().unwrap_or_else(|err| {
            log::warn!("Could not load session.enc (starting signed out): {err:#}");
            None
        });
        Ok(Self {
            storage,
            anisette,
            gsa,
            session: RwLock::new(loaded),
            pending: Mutex::new(None),
            refresh_lock: Mutex::new(()),
            backoff: Mutex::new(BackoffState::default()),
        })
    }

    pub async fn status(&self) -> AuthStatusResponse {
        let pending = self.pending.lock().await;
        let session = self.session.read().await;
        let backoff = self.backoff.lock().await;
        if let Some(p) = pending.as_ref() {
            return AuthStatusResponse {
                state: "needs_2fa".into(),
                apple_id: p.apple_id.clone(),
                full_name: String::new(),
                adsid: p.adsid.clone(),
                adi_provisioned: self.anisette.is_provisioned(),
                libs_installed: self.anisette.libs_installed(),
                trusted_device_2fa: p.trusted_device,
                phones: p.phones.clone(),
                silent_refresh_count: 0,
                last_renewed_at: None,
                fmip_host: None,
                fmf_host: None,
                last_error: backoff.last_error.clone(),
            };
        }
        let state_str = match session.as_ref().map(|s| s.state) {
            Some(PersistedAccountState::SignedIn) => "signed_in",
            Some(PersistedAccountState::ReauthRequired) => "reauth_required",
            _ => "signed_out",
        };
        AuthStatusResponse {
            state: state_str.into(),
            apple_id: session.as_ref().map(|s| s.apple_id.clone()).unwrap_or_default(),
            full_name: session.as_ref().map(|s| s.full_name.clone()).unwrap_or_default(),
            adsid: session.as_ref().map(|s| s.adsid.clone()).unwrap_or_default(),
            adi_provisioned: self.anisette.is_provisioned(),
            libs_installed: self.anisette.libs_installed(),
            trusted_device_2fa: false,
            phones: Vec::new(),
            silent_refresh_count: session.as_ref().map(|s| s.silent_refresh_count).unwrap_or(0),
            last_renewed_at: session.as_ref().and_then(|s| s.last_renewed_at).map(|t| t.to_rfc3339()),
            fmip_host: session.as_ref().and_then(|s| s.account_settings.fmip_host.clone()),
            fmf_host: session.as_ref().and_then(|s| s.account_settings.fmf_host.clone()),
            last_error: backoff.last_error.clone(),
        }
    }

    pub async fn diagnostics(&self) -> DiagnosticsResponse {
        let id = self.anisette.identity();
        let session = self.session.read().await;
        let backoff = self.backoff.lock().await;
        let state = session.as_ref().map(|s| s.state).unwrap_or(PersistedAccountState::SignedOut);
        let idms_status = match state {
            PersistedAccountState::SignedIn => "valid",
            PersistedAccountState::ReauthRequired => "reauth_required",
            PersistedAccountState::SignedOut => "none",
        };
        DiagnosticsResponse {
            adi_provisioned: self.anisette.is_provisioned(),
            libs_installed: self.anisette.libs_installed(),
            device_id_prefix: id.device_id.chars().take(8).collect(),
            client_info: id.client_info,
            account_state: format!("{state:?}").to_lowercase(),
            apple_id: session.as_ref().map(|s| s.apple_id.clone()).unwrap_or_default(),
            idms_token_status: idms_status.into(),
            silent_refresh_count: session.as_ref().map(|s| s.silent_refresh_count).unwrap_or(0),
            last_renewed_at: session.as_ref().and_then(|s| s.last_renewed_at).map(|t| t.to_rfc3339()),
            fmip_host: session.as_ref().and_then(|s| s.account_settings.fmip_host.clone()),
            fmf_host: session.as_ref().and_then(|s| s.account_settings.fmf_host.clone()),
            cached_scopes: session
                .as_ref()
                .map(|s| s.gsa_tokens.keys().cloned().collect())
                .unwrap_or_default(),
            offline_key_count: session.as_ref().map(|s| s.offline_keys.len()).unwrap_or(0),
            backoff_until: backoff.until.map(|t| t.to_rfc3339()),
            last_error: backoff.last_error.clone(),
            clock_ok: clock_sanity_ok(),
        }
    }

    /// One-time interactive login. Password stays in zeroized RAM only during 2FA and is NEVER persisted.
    pub async fn login(&self, apple_id: &str, password: &str) -> Result<AuthStatusResponse> {
        let clean_id = apple_id.trim().to_owned();
        let headers = match self.anisette.generate().await {
            Ok(h) => h,
            Err(err) => {
                self.backoff.lock().await.last_error = Some(err.to_string());
                return Err(err);
            }
        };
        match self.gsa.srp_login(&clean_id, password, &headers).await {
            Ok(SrpOutcome::Authenticated(spd)) => {
                self.finish_authenticated(&clean_id, spd, &headers).await?;
                Ok(self.status().await)
            }
            Ok(SrpOutcome::Needs2FA {
                adsid,
                idms_token,
                trusted_device,
            }) => {
                let phones = self
                    .gsa
                    .list_sms_phones(&adsid, &idms_token, &headers)
                    .await
                    .unwrap_or_default();
                if trusted_device {
                    let _ = self
                        .gsa
                        .request_trusted_device_2fa(&adsid, &idms_token, &headers)
                        .await;
                }
                *self.pending.lock().await = Some(Pending2FA {
                    apple_id: clean_id,
                    password: Zeroizing::new(password.to_owned()),
                    adsid,
                    idms_token,
                    trusted_device,
                    phones,
                    sms_phone_id: None,
                });
                self.backoff.lock().await.clear();
                Ok(self.status().await)
            }
            Err(err) => {
                self.backoff.lock().await.last_error = Some(err.to_string());
                Err(anyhow!("{err}"))
            }
        }
    }

    pub async fn send_2fa_device(&self) -> Result<AuthStatusResponse> {
        let headers = self.anisette.generate().await?;
        let (adsid, idms_token) = {
            let mut guard = self.pending.lock().await;
            let p = guard.as_mut().ok_or_else(|| anyhow!("no pending 2FA session"))?;
            p.sms_phone_id = None;
            (p.adsid.clone(), p.idms_token.clone())
        };
        self.gsa
            .request_trusted_device_2fa(&adsid, &idms_token, &headers)
            .await?;
        Ok(self.status().await)
    }

    pub async fn send_2fa_sms(&self, phone_id: u32) -> Result<AuthStatusResponse> {
        let headers = self.anisette.generate().await?;
        let (adsid, idms_token) = {
            let mut guard = self.pending.lock().await;
            let p = guard.as_mut().ok_or_else(|| anyhow!("no pending 2FA session"))?;
            p.sms_phone_id = Some(phone_id);
            (p.adsid.clone(), p.idms_token.clone())
        };
        self.gsa
            .request_sms_2fa(&adsid, &idms_token, phone_id, &headers)
            .await?;
        Ok(self.status().await)
    }

    pub async fn submit_2fa(&self, code: &str) -> Result<AuthStatusResponse> {
        let digits: String = code.chars().filter(|c| c.is_ascii_digit()).collect();
        let headers = self.anisette.generate().await?;
        let (apple_id, password, adsid, idms_token, sms_phone_id) = {
            let guard = self.pending.lock().await;
            let p = guard.as_ref().ok_or_else(|| anyhow!("no pending 2FA session"))?;
            (
                p.apple_id.clone(),
                p.password.clone(),
                p.adsid.clone(),
                p.idms_token.clone(),
                p.sms_phone_id,
            )
        };

        if let Some(phone_id) = sms_phone_id {
            self.gsa
                .verify_sms_2fa(&adsid, &idms_token, phone_id, &digits, &headers)
                .await?;
        } else {
            self.gsa
                .verify_trusted_device_2fa(&adsid, &idms_token, &digits, &headers)
                .await?;
        }

        // Complete GSA exchange once verified; password is dropped and zeroized immediately after.
        let fresh = self.anisette.generate().await?;
        let outcome = self.gsa.srp_login(&apple_id, password.as_str(), &fresh).await?;
        drop(password);
        match outcome {
            SrpOutcome::Authenticated(spd) => {
                *self.pending.lock().await = None;
                self.finish_authenticated(&apple_id, spd, &fresh).await?;
                Ok(self.status().await)
            }
            SrpOutcome::Needs2FA { .. } => Err(anyhow!("Apple still requires 2FA verification")),
        }
    }

    /// Clears `session.enc` ONLY; preserves `adi.pb` and `device_id` unless `reset_device_identity` is true.
    pub async fn logout(&self, reset_device_identity: bool) -> Result<AuthStatusResponse> {
        *self.pending.lock().await = None;
        *self.session.write().await = None;
        self.backoff.lock().await.clear();
        self.storage.clear_session()?;
        if reset_device_identity {
            let id = self.storage.reset_identity()?;
            self.anisette.reload_identity(id).await?;
        }
        Ok(self.status().await)
    }

    /// Ensures valid native account settings (`mmeFMIPToken`, `mmeFMFToken`, `searchPartyToken`,
    /// partition hosts), performing single-flight silent GSA renewal when expired or `force` is true.
    pub async fn ensure_account_settings(
        &self,
        force: bool,
    ) -> Result<(String, CachedAccountSettings, AnisetteHeaders)> {
        let now = Utc::now();
        if !force {
            let guard = self.session.read().await;
            if let Some(sess) = guard.as_ref() {
                if sess.state == PersistedAccountState::SignedIn {
                    let fresh_settings = sess
                        .account_settings
                        .fetched_at
                        .is_some_and(|at| now - at < ChronoDuration::minutes(SETTINGS_TTL_MINS));
                    let has_tok = sess.account_settings.mme_fmip_token.is_some()
                        || sess.account_settings.search_party_token.is_some();
                    if fresh_settings && has_tok {
                        let headers = self.anisette.generate().await?;
                        return Ok((sess.adsid.clone(), sess.account_settings.clone(), headers));
                    }
                }
            }
        }
        self.refresh_tokens_single_flight(force).await
    }

    /// Single-flight silent `GsIdmsToken` renewal. Concurrent callers await the in-flight refresh.
    pub async fn refresh_tokens_single_flight(
        &self,
        force: bool,
    ) -> Result<(String, CachedAccountSettings, AnisetteHeaders)> {
        let before_count = self
            .session
            .read()
            .await
            .as_ref()
            .map(|s| s.silent_refresh_count)
            .unwrap_or(0);
        let _flight = self.refresh_lock.lock().await;

        // If another concurrent caller just completed a refresh while we waited, reuse its result!
        {
            let guard = self.session.read().await;
            if let Some(sess) = guard.as_ref() {
                if sess.state == PersistedAccountState::SignedIn && sess.silent_refresh_count > before_count {
                    let headers = self.anisette.generate().await?;
                    return Ok((sess.adsid.clone(), sess.account_settings.clone(), headers));
                }
            }
        }

        {
            let backoff = self.backoff.lock().await;
            if !force && backoff.is_cooling_down() {
                return Err(anyhow!(
                    "Apple refresh cooling down after transient error: {}",
                    backoff.last_error.as_deref().unwrap_or("backoff")
                ));
            }
        }

        let current = self
            .session
            .read()
            .await
            .clone()
            .ok_or_else(|| anyhow!("not signed in to Apple Account"))?;
        if current.state != PersistedAccountState::SignedIn || current.idms_token.is_empty() {
            return Err(anyhow!("Apple Account requires sign-in"));
        }

        let headers = self.anisette.generate().await?;
        let now = Utc::now();
        let needs_gsa = force
            || current
                .gsa_tokens
                .get(SCOPE_ICLOUD_AUTH)
                .is_none_or(|t| t.expires_at - now < ChronoDuration::minutes(PROACTIVE_REFRESH_MARGIN_MINS));

        let mut next = current.clone();
        if needs_gsa {
            let sk = B64
                .decode(&current.sk_b64)
                .map_err(|e| anyhow!("decoding persisted sk: {e}"))?;
            let c = B64
                .decode(&current.c_b64)
                .map_err(|e| anyhow!("decoding persisted c: {e}"))?;
            match self
                .gsa
                .fetch_app_tokens(&current.adsid, &current.idms_token, &sk, &c, DEFAULT_SCOPES, &headers)
                .await
            {
                Ok(tokens) => {
                    for (k, v) in tokens {
                        next.gsa_tokens.insert(k, v);
                    }
                    self.backoff.lock().await.clear();
                }
                Err(GsaError::RevokedCredentials { code, message }) => {
                    next.state = PersistedAccountState::ReauthRequired;
                    self.storage.save_session(&next)?;
                    *self.session.write().await = Some(next);
                    self.backoff.lock().await.last_error = Some(format!("Revoked ({code}): {message}"));
                    return Err(anyhow!("Apple credentials revoked ({code}): {message}"));
                }
                Err(err) => {
                    // Network / 5xx / 429: backoff ONLY, never clear session or prompt 2FA!
                    self.backoff.lock().await.record_failure(err.to_string());
                    return Err(anyhow!("{err}"));
                }
            }
        }

        let icloud_tok = next.gsa_tokens.get(SCOPE_ICLOUD_AUTH).map(|t| t.token.as_str());
        let pet_tok = next.gsa_tokens.get(SCOPE_IDMS_PET).map(|t| t.token.as_str());
        match self
            .gsa
            .fetch_account_settings(&next.apple_id, &next.adsid, icloud_tok, pet_tok, &headers)
            .await
        {
            Ok(settings) => {
                next.account_settings = settings;
                next.silent_refresh_count = next.silent_refresh_count.saturating_add(1);
                next.last_renewed_at = Some(Utc::now());
                self.storage.save_session(&next)?;
                *self.session.write().await = Some(next.clone());
                self.backoff.lock().await.clear();
                Ok((next.adsid, next.account_settings, headers))
            }
            Err(err) => {
                self.backoff.lock().await.record_failure(err.to_string());
                Err(anyhow!("{err}"))
            }
        }
    }

    pub async fn offline_keys(&self) -> Vec<OfflineKeyEntry> {
        self.session
            .read()
            .await
            .as_ref()
            .map(|s| s.offline_keys.clone())
            .unwrap_or_default()
    }

    pub async fn import_offline_key(&self, entry: OfflineKeyEntry) -> Result<usize> {
        let mut guard = self.session.write().await;
        let sess = guard.as_mut().ok_or_else(|| anyhow!("sign in before importing offline keys"))?;
        sess.offline_keys.retain(|k| k.id != entry.id);
        sess.offline_keys.push(entry);
        let count = sess.offline_keys.len();
        self.storage.save_session(sess)?;
        Ok(count)
    }

    pub async fn shared_identity_status(&self) -> serde_json::Value {
        let dir = self.storage.dir();
        let has_rapport = dir.join("rapport_identity.json").is_file();
        let has_cert = dir.join("certificate.pem").is_file();
        let has_key = dir.join("key.pem").is_file();
        let has_hw = dir.join("hardware_validation.json").is_file();
        let offline_keys = self.offline_keys().await.len();
        serde_json::json!({
            "data_dir": dir.display().to_string(),
            "has_rapport_identity": has_rapport,
            "has_certificate": has_cert,
            "has_key": has_key,
            "has_hardware_validation": has_hw,
            "offline_key_count": offline_keys,
        })
    }

    pub async fn import_rapport_bundle(
        &self,
        raw_json: &str,
        cert_pem: Option<&str>,
        key_pem: Option<&str>,
    ) -> Result<serde_json::Value> {
        let _: serde_json::Value =
            serde_json::from_str(raw_json).map_err(|e| anyhow!("invalid rapport_identity.json: {e}"))?;
        let dir = self.storage.dir();
        crate::storage::write_atomic_private(&dir.join("rapport_identity.json"), raw_json.as_bytes())?;
        if let Some(c) = cert_pem.filter(|s| !s.trim().is_empty()) {
            crate::storage::write_atomic_private(&dir.join("certificate.pem"), c.as_bytes())?;
        }
        if let Some(k) = key_pem.filter(|s| !s.trim().is_empty()) {
            crate::storage::write_atomic_private(&dir.join("key.pem"), k.as_bytes())?;
        }
        Ok(self.shared_identity_status().await)
    }

    pub async fn import_hardware_validation(&self, code: &str) -> Result<serde_json::Value> {
        let trimmed = code.trim();
        if trimmed.len() < 16 {
            return Err(anyhow!("hardware validation payload is too short"));
        }
        let dir = self.storage.dir();
        let payload = serde_json::json!({
            "raw": trimmed,
            "imported_at": Utc::now().to_rfc3339(),
        });
        crate::storage::write_atomic_private(
            &dir.join("hardware_validation.json"),
            &serde_json::to_vec_pretty(&payload)?,
        )?;
        Ok(self.shared_identity_status().await)
    }

    async fn finish_authenticated(
        &self,
        apple_id: &str,
        spd: SpdBundle,
        headers: &AnisetteHeaders,
    ) -> Result<()> {
        let existing_keys = self
            .session
            .read()
            .await
            .as_ref()
            .map(|s| s.offline_keys.clone())
            .unwrap_or_default();
        let mut tokens = spd.tokens;
        if !tokens.contains_key(SCOPE_ICLOUD_AUTH) && !spd.sk.is_empty() && !spd.idms_token.is_empty() {
            if let Ok(extra) = self
                .gsa
                .fetch_app_tokens(&spd.adsid, &spd.idms_token, &spd.sk, &spd.c, DEFAULT_SCOPES, headers)
                .await
            {
                tokens.extend(extra);
            }
        }
        let settings = self
            .gsa
            .fetch_account_settings(
                apple_id,
                &spd.adsid,
                tokens.get(SCOPE_ICLOUD_AUTH).map(|t| t.token.as_str()),
                tokens.get(SCOPE_IDMS_PET).map(|t| t.token.as_str()),
                headers,
            )
            .await
            .unwrap_or_default();

        let persisted = PersistedSession {
            apple_id: apple_id.to_owned(),
            adsid: spd.adsid,
            full_name: spd.full_name,
            idms_token: spd.idms_token,
            sk_b64: B64.encode(&spd.sk),
            c_b64: B64.encode(&spd.c),
            gsa_tokens: tokens,
            account_settings: settings,
            offline_keys: existing_keys,
            silent_refresh_count: 0,
            last_renewed_at: Some(Utc::now()),
            state: PersistedAccountState::SignedIn,
        };
        self.storage.save_session(&persisted)?;
        *self.session.write().await = Some(persisted);
        self.backoff.lock().await.clear();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::time::Duration;

    use super::*;
    use crate::storage::{CachedToken, MachineIdentity, write_atomic_private};

    struct MockAnisette {
        storage: Arc<AuthStorage>,
        id: std::sync::RwLock<MachineIdentity>,
    }

    #[async_trait::async_trait]
    impl LocalAnisetteSource for MockAnisette {
        async fn generate(&self) -> Result<AnisetteHeaders> {
            let id = self.identity();
            Ok(AnisetteHeaders {
                otp: "mock-otp".into(),
                machine_id: "mock-mid".into(),
                routing_info: id.routing_info,
                local_user_id: id.local_user_id,
                device_id: id.device_id,
                client_info: id.client_info,
                client_time: Utc::now().to_rfc3339(),
                timezone: "UTC".into(),
                locale: "en_US".into(),
                serial_number: "0".into(),
            })
        }
        fn is_provisioned(&self) -> bool {
            self.storage.is_adi_provisioned()
        }
        fn libs_installed(&self) -> bool {
            true
        }
        fn identity(&self) -> MachineIdentity {
            self.id.read().unwrap().clone()
        }
        async fn reload_identity(&self, id: MachineIdentity) -> Result<()> {
            *self.id.write().unwrap() = id;
            Ok(())
        }
    }

    struct MockGsa {
        refresh_calls: AtomicUsize,
        fail_transient: AtomicBool,
        fail_revoked: AtomicBool,
    }

    #[async_trait::async_trait]
    impl GsaTransport for MockGsa {
        async fn srp_login(&self, _: &str, _: &str, _: &AnisetteHeaders) -> Result<SrpOutcome, GsaError> {
            let mut tokens = HashMap::new();
            tokens.insert(
                SCOPE_ICLOUD_AUTH.into(),
                CachedToken {
                    token: "icloud-tok-1".into(),
                    expires_at: Utc::now() + ChronoDuration::hours(2),
                },
            );
            Ok(SrpOutcome::Authenticated(SpdBundle {
                adsid: "001122-3344".into(),
                full_name: "Test User".into(),
                idms_token: "master-idms-tok".into(),
                sk: vec![0xAA; 32],
                c: vec![0xBB; 16],
                tokens,
            }))
        }
        async fn list_sms_phones(&self, _: &str, _: &str, _: &AnisetteHeaders) -> Result<Vec<TrustedPhone>, GsaError> {
            Ok(vec![])
        }
        async fn request_trusted_device_2fa(&self, _: &str, _: &str, _: &AnisetteHeaders) -> Result<(), GsaError> {
            Ok(())
        }
        async fn request_sms_2fa(&self, _: &str, _: &str, _: u32, _: &AnisetteHeaders) -> Result<(), GsaError> {
            Ok(())
        }
        async fn verify_trusted_device_2fa(&self, _: &str, _: &str, _: &str, _: &AnisetteHeaders) -> Result<(), GsaError> {
            Ok(())
        }
        async fn verify_sms_2fa(&self, _: &str, _: &str, _: u32, _: &str, _: &AnisetteHeaders) -> Result<(), GsaError> {
            Ok(())
        }
        async fn fetch_app_tokens(
            &self,
            _: &str,
            _: &str,
            _: &[u8],
            _: &[u8],
            _: &[&str],
            _: &AnisetteHeaders,
        ) -> Result<HashMap<String, CachedToken>, GsaError> {
            self.refresh_calls.fetch_add(1, Ordering::SeqCst);
            tokio::time::sleep(Duration::from_millis(40)).await;
            if self.fail_revoked.load(Ordering::SeqCst) {
                return Err(GsaError::RevokedCredentials {
                    code: -22406,
                    message: "revoked".into(),
                });
            }
            if self.fail_transient.load(Ordering::SeqCst) {
                return Err(GsaError::Transient("network down".into()));
            }
            let mut m = HashMap::new();
            m.insert(
                SCOPE_ICLOUD_AUTH.into(),
                CachedToken {
                    token: "icloud-tok-refreshed".into(),
                    expires_at: Utc::now() + ChronoDuration::hours(2),
                },
            );
            Ok(m)
        }
        async fn fetch_account_settings(
            &self,
            _: &str,
            _: &str,
            _: Option<&str>,
            _: Option<&str>,
            _: &AnisetteHeaders,
        ) -> Result<CachedAccountSettings, GsaError> {
            Ok(CachedAccountSettings {
                mme_fmip_token: Some("fmip-tok".into()),
                mme_fmf_token: Some("fmf-tok".into()),
                search_party_token: Some("sp-tok".into()),
                mme_auth_token: None,
                fmip_host: Some("p42-fmip.icloud.com".into()),
                fmf_host: Some("p42-fmf.icloud.com".into()),
                fetched_at: Some(Utc::now()),
            })
        }
    }

    #[tokio::test]
    async fn single_flight_deduplicates_concurrent_401_refreshes() {
        let tmp = tempfile::tempdir().unwrap();
        let storage = Arc::new(AuthStorage::open(tmp.path().to_path_buf()).unwrap());
        let id = storage.load_or_create_identity().unwrap();
        write_atomic_private(&storage.adi_pb_path(), b"adi").unwrap();
        let anisette = Arc::new(MockAnisette {
            storage: storage.clone(),
            id: std::sync::RwLock::new(id),
        });
        let gsa = Arc::new(MockGsa {
            refresh_calls: AtomicUsize::new(0),
            fail_transient: AtomicBool::new(false),
            fail_revoked: AtomicBool::new(false),
        });
        let mgr = Arc::new(AuthManager::new(storage, anisette, gsa.clone()).unwrap());
        mgr.login("user@icloud.com", "secret").await.unwrap();

        let mut tasks = Vec::new();
        for _ in 0..5 {
            let m = mgr.clone();
            tasks.push(tokio::spawn(async move { m.refresh_tokens_single_flight(true).await }));
        }
        for t in tasks {
            t.await.unwrap().unwrap();
        }
        assert_eq!(gsa.refresh_calls.load(Ordering::SeqCst), 1);
        assert_eq!(mgr.diagnostics().await.silent_refresh_count, 1);
    }

    #[tokio::test]
    async fn transient_outage_backs_off_without_wiping_session_and_logout_keeps_adi() {
        let tmp = tempfile::tempdir().unwrap();
        let storage = Arc::new(AuthStorage::open(tmp.path().to_path_buf()).unwrap());
        let id = storage.load_or_create_identity().unwrap();
        write_atomic_private(&storage.adi_pb_path(), b"adi").unwrap();
        let anisette = Arc::new(MockAnisette {
            storage: storage.clone(),
            id: std::sync::RwLock::new(id.clone()),
        });
        let gsa = Arc::new(MockGsa {
            refresh_calls: AtomicUsize::new(0),
            fail_transient: AtomicBool::new(false),
            fail_revoked: AtomicBool::new(false),
        });
        let mgr = AuthManager::new(storage.clone(), anisette, gsa.clone()).unwrap();
        mgr.login("user@icloud.com", "secret").await.unwrap();

        gsa.fail_transient.store(true, Ordering::SeqCst);
        assert!(mgr.refresh_tokens_single_flight(true).await.is_err());
        let diag = mgr.diagnostics().await;
        assert_eq!(diag.account_state, "signedin");
        assert!(diag.backoff_until.is_some());
        assert!(storage.load_session().unwrap().is_some());

        // Logout clears session.enc ONLY, preserving adi.pb and device_id.
        mgr.logout(false).await.unwrap();
        assert!(storage.load_session().unwrap().is_none());
        assert!(storage.is_adi_provisioned());
        assert_eq!(storage.load_or_create_identity().unwrap().device_id, id.device_id);
    }
}
