// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Native Apple Grand Slam Auth (`gsa.apple.com/grandslam/GsService2`) and iCloud native account
//! settings (`setup.icloud.com/setup/get_account_settings` / `loginDelegates`) HTTP client.

use std::collections::HashMap;
use std::time::Duration;

use async_trait::async_trait;
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use plist::{Dictionary, Value};
use reqwest::header::{AUTHORIZATION, ACCEPT, CONTENT_TYPE, HeaderMap, HeaderName, HeaderValue, USER_AGENT};
use reqwest::{Client, ClientBuilder};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::anisette::AnisetteHeaders;
use crate::srp::{
    apptokens_checksum, compute_gsa_proofs, decrypt_apptokens_et, decrypt_spd_aes_cbc,
    derive_gsa_password, generate_ephemeral,
};
use crate::storage::{CachedAccountSettings, CachedToken};

const GSA_URL: &str = "https://gsa.apple.com/grandslam/GsService2";
const GSA_VALIDATE_URL: &str = "https://gsa.apple.com/grandslam/GsService2/validate";
const GSA_TD_REQUEST_URL: &str = "https://gsa.apple.com/auth/verify/trusteddevice";
const GSA_AUTH_URL: &str = "https://gsa.apple.com/auth";
const GSA_PHONE_URL: &str = "https://gsa.apple.com/auth/verify/phone";
const GSA_PHONE_VERIFY_URL: &str = "https://gsa.apple.com/auth/verify/phone/securitycode";
const ACCOUNT_SETTINGS_URL: &str = "https://setup.icloud.com/setup/get_account_settings";
const LOGIN_DELEGATES_URL: &str = "https://setup.icloud.com/setup/iosbuddy/loginDelegates";

const AKD_UA: &str = "akd/1.0 CFNetwork/1404.0.5 Darwin/22.3.0";
const ICLOUD_HELPER_UA: &str = "com.apple.iCloudHelper/282 CFNetwork/1408.0.4 Darwin/22.5.0";

pub const SCOPE_ICLOUD_AUTH: &str = "com.apple.gs.icloud.auth";
pub const SCOPE_IDMS_PET: &str = "com.apple.gs.idms.pet";
pub const SCOPE_FMIP_AUTH: &str = "com.apple.gs.fmip.auth";
pub const SCOPE_FMF_AUTH: &str = "com.apple.gs.fmf.auth";
pub const SCOPE_IDMS_HB: &str = "com.apple.gs.idms.hb";

#[derive(Debug, Error)]
pub enum GsaError {
    #[error("invalid Apple ID or password: {0}")]
    BadCredentials(String),
    #[error("invalid 2FA security code")]
    BadCode,
    #[error("credentials revoked by Apple ({code}): {message}")]
    RevokedCredentials { code: i64, message: String },
    #[error("rate limited by Apple")]
    RateLimited,
    #[error("additional Apple account step required: {0}")]
    ExtraStep(String),
    #[error("transient Apple error: {0}")]
    Transient(String),
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrustedPhone {
    pub id: u32,
    pub number: String,
}

#[derive(Clone, Debug)]
pub struct SpdBundle {
    pub adsid: String,
    pub full_name: String,
    pub idms_token: String,
    pub sk: Vec<u8>,
    pub c: Vec<u8>,
    pub tokens: HashMap<String, CachedToken>,
}

#[derive(Clone, Debug)]
pub enum SrpOutcome {
    Authenticated(SpdBundle),
    Needs2FA {
        adsid: String,
        idms_token: String,
        trusted_device: bool,
    },
}

#[async_trait]
pub trait GsaTransport: Send + Sync {
    async fn srp_login(
        &self,
        apple_id: &str,
        password: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<SrpOutcome, GsaError>;

    async fn list_sms_phones(
        &self,
        adsid: &str,
        idms_token: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<Vec<TrustedPhone>, GsaError>;

    async fn request_trusted_device_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError>;

    async fn request_sms_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        phone_id: u32,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError>;

    async fn verify_trusted_device_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        code: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError>;

    async fn verify_sms_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        phone_id: u32,
        code: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError>;

    async fn fetch_app_tokens(
        &self,
        adsid: &str,
        idms_token: &str,
        sk: &[u8],
        c: &[u8],
        scopes: &[&str],
        anisette: &AnisetteHeaders,
    ) -> Result<HashMap<String, CachedToken>, GsaError>;

    async fn fetch_account_settings(
        &self,
        apple_id: &str,
        adsid: &str,
        icloud_auth_token: Option<&str>,
        idms_pet: Option<&str>,
        anisette: &AnisetteHeaders,
    ) -> Result<CachedAccountSettings, GsaError>;
}

pub struct HttpGsaClient {
    http: Client,
}

impl HttpGsaClient {
    pub fn new() -> Result<Self, GsaError> {
        // `gsa.apple.com` chains to Apple's internal Root CA (not in Mozilla WebPKI roots bundled
        // with rustls); disable WebPKI chain check like `omnisette`, use HTTP/1.1 title-case
        // headers, and avoid reusing keep-alive sockets between SRP `init` and `complete`.
        let http = ClientBuilder::new()
            .danger_accept_invalid_certs(true)
            .http1_only()
            .http1_title_case_headers()
            .pool_max_idle_per_host(0)
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|e| GsaError::Transient(format!("building reqwest client: {e:#}")))?;
        Ok(Self { http })
    }

    async fn gsa_plist_call(
        &self,
        request_dict: Dictionary,
        anisette: &AnisetteHeaders,
    ) -> Result<Dictionary, GsaError> {
        let mut root = Dictionary::new();
        let mut header = Dictionary::new();
        header.insert("Version".into(), Value::String("1.0.1".into()));
        root.insert("Header".into(), Value::Dictionary(header));
        root.insert("Request".into(), Value::Dictionary(request_dict));

        let mut xml = Vec::new();
        Value::Dictionary(root)
            .to_writer_xml(&mut xml)
            .map_err(|e| GsaError::Transient(format!("encoding GSA plist: {e}")))?;

        let resp = self
            .http
            .post(GSA_URL)
            .header(CONTENT_TYPE, "text/x-xml-plist")
            .header(ACCEPT, "*/*")
            .header(USER_AGENT, AKD_UA)
            .header("X-MMe-Client-Info", &anisette.client_info)
            .body(xml)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("GSA network error: {e:#}")))?;

        let status = resp.status().as_u16();
        if status == 429 {
            return Err(GsaError::RateLimited);
        }
        if status >= 500 {
            return Err(GsaError::Transient(format!("GSA HTTP {status}")));
        }
        let body = resp
            .bytes()
            .await
            .map_err(|e| GsaError::Transient(format!("reading GSA response: {e}")))?;
        let parsed: Dictionary = plist::from_bytes(&body)
            .map_err(|e| GsaError::Transient(format!("parsing GSA plist (HTTP {status}): {e}")))?;
        let inner = parsed
            .get("Response")
            .and_then(Value::as_dictionary)
            .cloned()
            .ok_or_else(|| GsaError::Transient("missing Response dict in GSA plist".into()))?;
        check_gsa_status(&inner)?;
        Ok(inner)
    }

    fn build_2fa_headers(
        &self,
        adsid: &str,
        idms_token: &str,
        anisette: &AnisetteHeaders,
        json_mode: bool,
    ) -> Result<HeaderMap, GsaError> {
        let mut map = HeaderMap::new();
        for (k, v) in anisette.to_http_headers() {
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(k.as_bytes()),
                HeaderValue::from_str(&v),
            ) {
                map.insert(name, val);
            }
        }
        let id_tok = B64.encode(format!("{adsid}:{idms_token}"));
        map.insert("X-Apple-Identity-Token", hv(&id_tok)?);
        map.insert(USER_AGENT, hv(AKD_UA)?);
        map.insert("Accept-Language", hv("en-US")?);
        map.insert("Loc", hv(&anisette.locale)?);
        if json_mode {
            map.insert(ACCEPT, hv("application/json")?);
            map.insert(CONTENT_TYPE, hv("application/json")?);
        } else {
            map.insert(ACCEPT, hv("text/x-xml-plist")?);
            map.insert(CONTENT_TYPE, hv("text/x-xml-plist")?);
        }
        Ok(map)
    }
}

#[async_trait]
impl GsaTransport for HttpGsaClient {
    async fn srp_login(
        &self,
        apple_id: &str,
        password: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<SrpOutcome, GsaError> {
        let eph = generate_ephemeral();

        let mut init_req = Dictionary::new();
        init_req.insert("A2k".into(), Value::Data(eph.a_pub.clone()));
        init_req.insert("cpd".into(), Value::Dictionary(anisette.to_cpd_plist()));
        init_req.insert("o".into(), Value::String("init".into()));
        init_req.insert(
            "ps".into(),
            Value::Array(vec![Value::String("s2k".into()), Value::String("s2k_fo".into())]),
        );
        init_req.insert("u".into(), Value::String(apple_id.to_owned()));

        let init_res = self.gsa_plist_call(init_req, anisette).await?;
        let salt = init_res
            .get("s")
            .and_then(Value::as_data)
            .ok_or_else(|| GsaError::Transient("missing SRP salt".into()))?;
        let b_pub = init_res
            .get("B")
            .and_then(Value::as_data)
            .ok_or_else(|| GsaError::Transient("missing SRP B".into()))?;
        let iters = init_res
            .get("i")
            .and_then(Value::as_signed_integer)
            .ok_or_else(|| GsaError::Transient("missing SRP iterations".into()))?
            as u32;
        let challenge = init_res
            .get("c")
            .and_then(Value::as_string)
            .ok_or_else(|| GsaError::Transient("missing SRP challenge c".into()))?;
        let protocol = init_res.get("sp").and_then(Value::as_string).unwrap_or("s2k");

        let derived = derive_gsa_password(password, salt, iters, protocol)
            .map_err(|e| GsaError::Transient(e.to_string()))?;
        let proof = compute_gsa_proofs(apple_id, &derived, salt, &eph, b_pub)
            .map_err(|e| GsaError::Transient(e.to_string()))?;

        let mut complete_req = Dictionary::new();
        complete_req.insert("M1".into(), Value::Data(proof.m1));
        complete_req.insert("c".into(), Value::String(challenge.to_owned()));
        complete_req.insert("cpd".into(), Value::Dictionary(anisette.to_cpd_plist()));
        complete_req.insert("o".into(), Value::String("complete".into()));
        complete_req.insert("u".into(), Value::String(apple_id.to_owned()));

        let complete_res = self.gsa_plist_call(complete_req, anisette).await?;
        let m2 = complete_res
            .get("M2")
            .and_then(Value::as_data)
            .ok_or_else(|| GsaError::Transient("missing SRP M2".into()))?;
        if m2 != proof.expected_m2.as_slice() {
            return Err(GsaError::BadCredentials("server M2 verification mismatch".into()));
        }

        let spd_enc = complete_res
            .get("spd")
            .and_then(Value::as_data)
            .ok_or_else(|| GsaError::Transient("missing GSA spd payload".into()))?;
        let spd_bytes = decrypt_spd_aes_cbc(&proof.session_key, spd_enc)
            .map_err(|e| GsaError::Transient(e.to_string()))?;
        let spd: Dictionary = plist::from_bytes(&spd_bytes)
            .map_err(|e| GsaError::Transient(format!("parsing decrypted spd plist: {e}")))?;

        let adsid = spd
            .get("adsid")
            .and_then(Value::as_string)
            .unwrap_or_default()
            .to_owned();
        let idms_token = spd
            .get("GsIdmsToken")
            .and_then(Value::as_string)
            .unwrap_or_default()
            .to_owned();
        let first = spd.get("fn").and_then(Value::as_string).unwrap_or_default();
        let last = spd.get("ln").and_then(Value::as_string).unwrap_or_default();
        let full_name = format!("{first} {last}").trim().to_owned();
        let sk = spd
            .get("sk")
            .and_then(Value::as_data)
            .map(|b| b.to_vec())
            .unwrap_or_else(|| proof.session_key.clone());
        let c = spd
            .get("c")
            .and_then(Value::as_data)
            .map(|b| b.to_vec())
            .unwrap_or_default();

        let status_dict = complete_res.get("Status").and_then(Value::as_dictionary);
        let au = status_dict.and_then(|s| s.get("au")).and_then(Value::as_string);
        if let Some(action) = au {
            return match action {
                "trustedDeviceSecondaryAuth" => Ok(SrpOutcome::Needs2FA {
                    adsid,
                    idms_token,
                    trusted_device: true,
                }),
                "secondaryAuth" => Ok(SrpOutcome::Needs2FA {
                    adsid,
                    idms_token,
                    trusted_device: false,
                }),
                other => Err(GsaError::ExtraStep(other.to_owned())),
            };
        }
        // Since Oct 2026 Apple may signal 2FA via Status.hsc == 409 without an `au` field.
        if status_dict.and_then(|s| s.get("hsc")).and_then(Value::as_signed_integer) == Some(409) {
            return Ok(SrpOutcome::Needs2FA {
                adsid,
                idms_token,
                trusted_device: true,
            });
        }

        let tokens = parse_token_map(spd.get("t").and_then(Value::as_dictionary));
        Ok(SrpOutcome::Authenticated(SpdBundle {
            adsid,
            full_name,
            idms_token,
            sk,
            c,
            tokens,
        }))
    }

    async fn list_sms_phones(
        &self,
        adsid: &str,
        idms_token: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<Vec<TrustedPhone>, GsaError> {
        let headers = self.build_2fa_headers(adsid, idms_token, anisette, true)?;
        let resp = self
            .http
            .get(GSA_AUTH_URL)
            .headers(headers)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("listing 2FA phones: {e}")))?;
        let text = resp.text().await.unwrap_or_default();
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
            return Ok(extract_phones_from_json(&json));
        }
        // Fallback: HTML boot_args script block (same structure used by FindMy.py).
        if let Some(start) = text.find("boot_args") {
            if let Some(open) = text[start..].find('{') {
                if let Some(end) = text[start + open..].find("</script>") {
                    let slice = &text[start + open..start + open + end];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(slice) {
                        return Ok(extract_phones_from_json(&json));
                    }
                }
            }
        }
        Ok(Vec::new())
    }

    async fn request_trusted_device_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError> {
        let headers = self.build_2fa_headers(adsid, idms_token, anisette, false)?;
        let resp = self
            .http
            .get(GSA_TD_REQUEST_URL)
            .headers(headers)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("requesting trusted-device 2FA: {e}")))?;
        if resp.status().as_u16() == 429 {
            return Err(GsaError::RateLimited);
        }
        if !resp.status().is_success() {
            return Err(GsaError::Transient(format!("trusted-device 2FA HTTP {}", resp.status())));
        }
        Ok(())
    }

    async fn request_sms_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        phone_id: u32,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError> {
        let headers = self.build_2fa_headers(adsid, idms_token, anisette, true)?;
        let body = serde_json::json!({ "phoneNumber": { "id": phone_id }, "mode": "sms" });
        let resp = self
            .http
            .put(GSA_PHONE_URL)
            .headers(headers)
            .json(&body)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("requesting SMS 2FA: {e}")))?;
        if !resp.status().is_success() {
            return Err(GsaError::Transient(format!("SMS 2FA HTTP {}", resp.status())));
        }
        Ok(())
    }

    async fn verify_trusted_device_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        code: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError> {
        let mut headers = self.build_2fa_headers(adsid, idms_token, anisette, false)?;
        headers.insert("security-code", hv(code)?);
        let resp = self
            .http
            .get(GSA_VALIDATE_URL)
            .headers(headers)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("validating trusted-device code: {e}")))?;
        let status = resp.status().as_u16();
        let bytes = resp.bytes().await.unwrap_or_default();
        if let Ok(dict) = plist::from_bytes::<Dictionary>(&bytes) {
            if let Err(err) = check_gsa_status(&dict) {
                return match err {
                    GsaError::BadCredentials(_) => Err(GsaError::BadCode),
                    other => Err(other),
                };
            }
            return Ok(());
        }
        if (200..300).contains(&status) {
            Ok(())
        } else if status == 400 || status == 401 || status == 409 {
            Err(GsaError::BadCode)
        } else {
            Err(GsaError::Transient(format!("2FA validate HTTP {status}")))
        }
    }

    async fn verify_sms_2fa(
        &self,
        adsid: &str,
        idms_token: &str,
        phone_id: u32,
        code: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<(), GsaError> {
        let headers = self.build_2fa_headers(adsid, idms_token, anisette, true)?;
        let body = serde_json::json!({
            "phoneNumber": { "id": phone_id },
            "mode": "sms",
            "securityCode": { "code": code }
        });
        let resp = self
            .http
            .post(GSA_PHONE_VERIFY_URL)
            .headers(headers)
            .json(&body)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("verifying SMS 2FA code: {e}")))?;
        if resp.status().is_success() {
            Ok(())
        } else if resp.status().as_u16() == 400 || resp.status().as_u16() == 401 {
            Err(GsaError::BadCode)
        } else {
            Err(GsaError::Transient(format!("SMS verify HTTP {}", resp.status())))
        }
    }

    async fn fetch_app_tokens(
        &self,
        adsid: &str,
        idms_token: &str,
        sk: &[u8],
        c: &[u8],
        scopes: &[&str],
        anisette: &AnisetteHeaders,
    ) -> Result<HashMap<String, CachedToken>, GsaError> {
        let checksum = apptokens_checksum(sk, adsid, scopes)
            .map_err(|e| GsaError::Transient(e.to_string()))?;

        let mut req = Dictionary::new();
        req.insert(
            "app".into(),
            Value::Array(scopes.iter().map(|s| Value::String((*s).to_owned())).collect()),
        );
        req.insert("c".into(), Value::Data(c.to_vec()));
        req.insert("checksum".into(), Value::Data(checksum));
        req.insert("cpd".into(), Value::Dictionary(anisette.to_cpd_plist()));
        req.insert("o".into(), Value::String("apptokens".into()));
        req.insert("t".into(), Value::String(idms_token.to_owned()));
        req.insert("u".into(), Value::String(adsid.to_owned()));

        let res = self.gsa_plist_call(req, anisette).await?;
        if let Some(et) = res.get("et").and_then(Value::as_data) {
            let decrypted = decrypt_apptokens_et(sk, et)
                .map_err(|e| GsaError::Transient(e.to_string()))?;
            let inner: Dictionary = plist::from_bytes(&decrypted)
                .map_err(|e| GsaError::Transient(format!("parsing decrypted apptokens plist: {e}")))?;
            let map = parse_token_map(inner.get("t").and_then(Value::as_dictionary).or(Some(&inner)));
            if !map.is_empty() {
                return Ok(map);
            }
        }
        let map = parse_token_map(res.get("t").and_then(Value::as_dictionary));
        if map.is_empty() {
            return Err(GsaError::Transient("GSA apptokens returned no tokens".into()));
        }
        Ok(map)
    }

    async fn fetch_account_settings(
        &self,
        apple_id: &str,
        adsid: &str,
        icloud_auth_token: Option<&str>,
        idms_pet: Option<&str>,
        anisette: &AnisetteHeaders,
    ) -> Result<CachedAccountSettings, GsaError> {
        // Primary: native `setup.icloud.com/setup/get_account_settings` with `com.apple.gs.icloud.auth`.
        if let Some(tok) = icloud_auth_token {
            if let Ok(settings) = self.call_get_account_settings(adsid, tok, anisette).await {
                if settings.mme_fmip_token.is_some() || settings.search_party_token.is_some() {
                    return Ok(settings);
                }
            }
        }
        // Fallback: native `setup.icloud.com/setup/iosbuddy/loginDelegates` with `com.apple.gs.idms.pet`.
        if let Some(pet) = idms_pet {
            return self
                .call_login_delegates(apple_id, adsid, pet, anisette)
                .await;
        }
        Err(GsaError::Transient("no icloud.auth or idms.pet token available for account settings".into()))
    }
}

impl HttpGsaClient {
    async fn call_get_account_settings(
        &self,
        adsid: &str,
        icloud_auth_token: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<CachedAccountSettings, GsaError> {
        let auth = format!("Basic {}", B64.encode(format!("{adsid}:{icloud_auth_token}")));
        let mut body = Dictionary::new();
        let mut client_info = Dictionary::new();
        client_info.insert("udid".into(), Value::String(anisette.device_id.clone()));
        body.insert("clientInfo".into(), Value::Dictionary(client_info));
        let mut xml = Vec::new();
        Value::Dictionary(body)
            .to_writer_xml(&mut xml)
            .map_err(|e| GsaError::Transient(e.to_string()))?;

        let mut headers = HeaderMap::new();
        for (k, v) in anisette.to_http_headers() {
            if let (Ok(n), Ok(val)) = (HeaderName::from_bytes(k.as_bytes()), HeaderValue::from_str(&v)) {
                headers.insert(n, val);
            }
        }
        headers.insert(AUTHORIZATION, hv(&auth)?);
        headers.insert(CONTENT_TYPE, hv("application/x-apple-plist")?);
        headers.insert(USER_AGENT, hv(ICLOUD_HELPER_UA)?);
        headers.insert("X-Apple-ADSID", hv(adsid)?);

        let resp = self
            .http
            .post(ACCOUNT_SETTINGS_URL)
            .headers(headers)
            .body(xml)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("get_account_settings network: {e}")))?;
        let status = resp.status().as_u16();
        if status == 401 || status == 403 {
            return Err(GsaError::Transient(format!("get_account_settings HTTP {status}")));
        }
        if status == 429 {
            return Err(GsaError::RateLimited);
        }
        let bytes = resp.bytes().await.unwrap_or_default();
        let dict: Dictionary = plist::from_bytes(&bytes)
            .map_err(|e| GsaError::Transient(format!("parsing get_account_settings plist: {e}")))?;
        Ok(parse_account_settings_plist(&dict))
    }

    async fn call_login_delegates(
        &self,
        apple_id: &str,
        adsid: &str,
        idms_pet: &str,
        anisette: &AnisetteHeaders,
    ) -> Result<CachedAccountSettings, GsaError> {
        let auth = format!("Basic {}", B64.encode(format!("{apple_id}:{idms_pet}")));
        let mut delegates = Dictionary::new();
        delegates.insert("com.apple.mobileme".into(), Value::Dictionary(Dictionary::new()));
        let mut body = Dictionary::new();
        body.insert("apple-id".into(), Value::String(apple_id.to_owned()));
        body.insert("password".into(), Value::String(idms_pet.to_owned()));
        body.insert("client-id".into(), Value::String(anisette.local_user_id.clone()));
        body.insert("delegates".into(), Value::Dictionary(delegates));

        let mut xml = Vec::new();
        Value::Dictionary(body)
            .to_writer_xml(&mut xml)
            .map_err(|e| GsaError::Transient(e.to_string()))?;

        let mut headers = HeaderMap::new();
        for (k, v) in anisette.to_http_headers() {
            if let (Ok(n), Ok(val)) = (HeaderName::from_bytes(k.as_bytes()), HeaderValue::from_str(&v)) {
                headers.insert(n, val);
            }
        }
        headers.insert(AUTHORIZATION, hv(&auth)?);
        headers.insert(CONTENT_TYPE, hv("application/x-apple-plist")?);
        headers.insert(USER_AGENT, hv(ICLOUD_HELPER_UA)?);
        headers.insert("X-Apple-ADSID", hv(adsid)?);

        let resp = self
            .http
            .post(LOGIN_DELEGATES_URL)
            .headers(headers)
            .body(xml)
            .send()
            .await
            .map_err(|e| GsaError::Transient(format!("loginDelegates network: {e}")))?;
        let status = resp.status().as_u16();
        if status == 429 {
            return Err(GsaError::RateLimited);
        }
        let bytes = resp.bytes().await.unwrap_or_default();
        let dict: Dictionary = plist::from_bytes(&bytes)
            .map_err(|e| GsaError::Transient(format!("parsing loginDelegates plist: {e}")))?;
        let service_data = dict
            .get("delegates")
            .and_then(Value::as_dictionary)
            .and_then(|d| d.get("com.apple.mobileme"))
            .and_then(Value::as_dictionary)
            .and_then(|m| m.get("service-data"))
            .and_then(Value::as_dictionary)
            .unwrap_or(&dict);
        Ok(parse_account_settings_plist(service_data))
    }
}

fn hv(s: &str) -> Result<HeaderValue, GsaError> {
    HeaderValue::from_str(s).map_err(|e| GsaError::Transient(format!("invalid header value: {e}")))
}

fn check_gsa_status(dict: &Dictionary) -> Result<(), GsaError> {
    let status = dict
        .get("Status")
        .and_then(Value::as_dictionary)
        .unwrap_or(dict);
    let ec = status.get("ec").and_then(Value::as_signed_integer).unwrap_or(0);
    if ec == 0 {
        return Ok(());
    }
    let em = status
        .get("em")
        .and_then(Value::as_string)
        .unwrap_or("GSA error")
        .to_owned();
    match ec {
        -20101 | -22406 | -22421 | -20209 | -20283 => Err(GsaError::RevokedCredentials { code: ec, message: em }),
        -21669 | -21655 | -21656 => Err(GsaError::BadCode),
        -22411 | -20970 | -20001 | -20002 => Err(GsaError::BadCredentials(em)),
        _ => Err(GsaError::Transient(format!("GSA ec={ec}: {em}"))),
    }
}

fn parse_token_map(dict: Option<&Dictionary>) -> HashMap<String, CachedToken> {
    let mut out = HashMap::new();
    let Some(map) = dict else {
        return out;
    };
    let now = Utc::now();
    for (scope, value) in map {
        let Some(entry) = value.as_dictionary() else {
            continue;
        };
        let Some(token) = entry.get("token").and_then(Value::as_string) else {
            continue;
        };
        let expires_at: DateTime<Utc> = if let Some(exp_ms) = entry.get("expiry").and_then(Value::as_signed_integer) {
            DateTime::from_timestamp_millis(exp_ms).unwrap_or_else(|| now + ChronoDuration::hours(2))
        } else if let Some(dur) = entry.get("duration").and_then(Value::as_signed_integer) {
            now + ChronoDuration::seconds(dur.max(60))
        } else {
            now + ChronoDuration::hours(2)
        };
        out.insert(
            scope.clone(),
            CachedToken {
                token: token.to_owned(),
                expires_at,
            },
        );
    }
    out
}

fn extract_host(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix("https://").or_else(|| trimmed.strip_prefix("http://")) {
        return rest.split('/').next().map(|h| h.to_owned());
    }
    Some(trimmed.split('/').next().unwrap_or(trimmed).to_owned())
}

fn parse_account_settings_plist(dict: &Dictionary) -> CachedAccountSettings {
    let tokens = dict.get("tokens").and_then(Value::as_dictionary);
    let tok = |k: &str| tokens.and_then(|t| t.get(k)).and_then(Value::as_string).map(ToOwned::to_owned);

    let dc_url = |key: &str| -> Option<String> {
        dict.get(key)
            .and_then(Value::as_dictionary)
            .and_then(|d| d.get("url").or_else(|| d.get("hostname")))
            .and_then(Value::as_string)
            .and_then(extract_host)
    };
    let dc_map = dict.get("com.apple.mobileme").and_then(Value::as_dictionary);
    let fmip_host = dc_url("com.apple.dataclass.findmy")
        .or_else(|| dc_url("com.apple.dataclass.fmip"))
        .or_else(|| {
            dc_map
                .and_then(|m| m.get("com.apple.dataclass.findmy"))
                .and_then(Value::as_dictionary)
                .and_then(|d| d.get("url").or_else(|| d.get("hostname")))
                .and_then(Value::as_string)
                .and_then(extract_host)
        })
        .or_else(|| {
            dict.get("fmip")
                .and_then(Value::as_dictionary)
                .and_then(|d| d.get("url"))
                .and_then(Value::as_string)
                .and_then(extract_host)
        });
    let fmf_host = dc_url("com.apple.dataclass.fmf")
        .or_else(|| {
            dict.get("fmf")
                .and_then(Value::as_dictionary)
                .and_then(|d| d.get("url"))
                .and_then(Value::as_string)
                .and_then(extract_host)
        });

    CachedAccountSettings {
        mme_fmip_token: tok("mmeFMIPToken"),
        mme_fmf_token: tok("mmeFMFToken"),
        search_party_token: tok("searchPartyToken"),
        mme_auth_token: tok("mmeAuthToken"),
        fmip_host,
        fmf_host,
        fetched_at: Some(Utc::now()),
    }
}

fn extract_phones_from_json(val: &serde_json::Value) -> Vec<TrustedPhone> {
    let arr = val
        .get("trustedPhoneNumbers")
        .or_else(|| val.pointer("/phoneNumberVerification/trustedPhoneNumbers"))
        .or_else(|| val.pointer("/direct/phoneNumberVerification/trustedPhoneNumbers"))
        .and_then(serde_json::Value::as_array);
    let Some(list) = arr else {
        return Vec::new();
    };
    list.iter()
        .filter_map(|item| {
            let id = item.get("id")?.as_u64()? as u32;
            let number = item
                .get("numberWithDialCode")
                .or_else(|| item.get("obfuscatedNumber"))
                .and_then(serde_json::Value::as_str)?
                .to_owned();
            Some(TrustedPhone { id, number })
        })
        .collect()
}
