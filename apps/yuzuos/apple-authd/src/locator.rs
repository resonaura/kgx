// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Native Apple Locator clients:
//! - Active Devices (`pXX-fmip.icloud.com/fmipservice/device/{adsid}/...`)
//! - People (`pXX-fmf.icloud.com/fmf/v1/...`)
//! - Offline Tags & AirTags (`gateway.icloud.com/acsnservice/fetch` + local P-224 ECIES decryption)

use std::sync::Arc;
use std::time::Duration;

use anyhow::{Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::{Duration as ChronoDuration, Utc};
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderName, HeaderValue, USER_AGENT};
use reqwest::{Client, ClientBuilder};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::anisette::AnisetteHeaders;
use crate::manager::AuthManager;
use crate::srp::{decrypt_acsn_report, hashed_adv_key_b64};

const FMIP_UA: &str = "FindMyiPhone/500 CFNetwork/978.0.7 Darwin/18.7.0";
const FMF_UA: &str = "FindMyFriends/500 CFNetwork/978.0.7 Darwin/18.7.0";
const ACSN_FETCH_URL: &str = "https://gateway.icloud.com/acsnservice/fetch";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NativeDevice {
    pub id: String,
    pub name: String,
    pub model: String,
    pub device_class: String,
    pub online: bool,
    pub shared: bool,
    pub owner_name: Option<String>,
    pub battery_level: Option<u8>,
    pub battery_charging: bool,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub accuracy_m: Option<f64>,
    pub updated_at: i64,
    pub lost_active: bool,
    pub lost_phone: Option<String>,
    pub lost_message: Option<String>,
    pub can_lock: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NativePerson {
    pub id: String,
    pub name: String,
    pub handle: String,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub accuracy_m: Option<f64>,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NativeItem {
    pub id: String,
    pub name: String,
    pub form: String,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub accuracy_m: Option<f64>,
    pub updated_at: i64,
}

pub struct NativeLocatorClient {
    auth: Arc<AuthManager>,
    http: Client,
    fmip_server_context: Mutex<Option<Value>>,
}

impl NativeLocatorClient {
    pub fn new(auth: Arc<AuthManager>) -> Result<Self> {
        let http = ClientBuilder::new()
            .timeout(Duration::from_secs(25))
            .build()?;
        Ok(Self {
            auth,
            http,
            fmip_server_context: Mutex::new(None),
        })
    }

    pub async fn fetch_devices(&self) -> Result<Vec<NativeDevice>> {
        for attempt in 0..2 {
            let (adsid, settings, headers) = self.auth.ensure_account_settings(attempt > 0).await?;
            let host = settings
                .fmip_host
                .as_deref()
                .ok_or_else(|| anyhow!("no native FMIP partition host in Apple account settings"))?;
            let token = settings
                .mme_fmip_token
                .as_deref()
                .ok_or_else(|| anyhow!("no native mmeFMIPToken in Apple account settings"))?;

            let ctx = self.fmip_server_context.lock().await.clone();
            let action = if ctx.is_some() { "refreshClient" } else { "initClient" };
            let url = format!("https://{host}/fmipservice/device/{adsid}/{action}");
            let mut payload = json!({
                "clientContext": {
                    "appName": "FindMyiPhone",
                    "appVersion": "7.0",
                    "apiVersion": "3.0",
                    "deviceListVersion": 1,
                    "fmly": true,
                    "shouldLocate": true,
                    "selectedDevice": "all",
                    "inactiveTime": 0,
                }
            });
            if let Some(sc) = ctx {
                payload["serverContext"] = sc;
                payload["isUpdatingAllLocations"] = Value::Bool(true);
            }

            let resp = self
                .http
                .post(&url)
                .headers(build_fmip_headers(&adsid, token, &headers)?)
                .json(&payload)
                .send()
                .await?;
            let status = resp.status().as_u16();
            if (status == 401 || status == 403 || status == 450) && attempt == 0 {
                *self.fmip_server_context.lock().await = None;
                continue;
            }
            if !resp.status().is_success() {
                return Err(anyhow!("native FMIP {action} HTTP {status}"));
            }
            let body: Value = resp.json().await?;
            if let Some(sc) = body.get("serverContext") {
                *self.fmip_server_context.lock().await = Some(sc.clone());
            }
            return Ok(parse_fmip_devices(&body));
        }
        Err(anyhow!("native FMIP unauthorized after silent token renewal"))
    }

    pub async fn play_sound(&self, device_id: &str) -> Result<String> {
        let raw_id = device_id.strip_prefix("apple:").unwrap_or(device_id);
        for attempt in 0..2 {
            let (adsid, settings, headers) = self.auth.ensure_account_settings(attempt > 0).await?;
            let host = settings.fmip_host.as_deref().ok_or_else(|| anyhow!("no FMIP host"))?;
            let token = settings.mme_fmip_token.as_deref().ok_or_else(|| anyhow!("no mmeFMIPToken"))?;
            let url = format!("https://{host}/fmipservice/device/{adsid}/playSound");
            let payload = json!({
                "device": raw_id,
                "subject": "Locator",
                "clientContext": { "fmly": true },
            });
            let resp = self
                .http
                .post(&url)
                .headers(build_fmip_headers(&adsid, token, &headers)?)
                .json(&payload)
                .send()
                .await?;
            let status = resp.status().as_u16();
            if (status == 401 || status == 403 || status == 450) && attempt == 0 {
                continue;
            }
            if !resp.status().is_success() {
                return Err(anyhow!("native FMIP playSound HTTP {status}"));
            }
            return Ok("pending".into());
        }
        Err(anyhow!("playSound unauthorized after silent token renewal"))
    }

    pub async fn set_lost_mode(
        &self,
        device_id: &str,
        active: bool,
        phone: Option<&str>,
        message: Option<&str>,
    ) -> Result<()> {
        let raw_id = device_id.strip_prefix("apple:").unwrap_or(device_id);
        for attempt in 0..2 {
            let (adsid, settings, headers) = self.auth.ensure_account_settings(attempt > 0).await?;
            let host = settings.fmip_host.as_deref().ok_or_else(|| anyhow!("no FMIP host"))?;
            let token = settings.mme_fmip_token.as_deref().ok_or_else(|| anyhow!("no mmeFMIPToken"))?;
            let url = format!("https://{host}/fmipservice/device/{adsid}/lostDevice");
            let payload = json!({
                "device": raw_id,
                "lostModeEnabled": active,
                "trackingEnabled": active,
                "userText": message.is_some_and(|m| !m.is_empty()),
                "text": message.unwrap_or(""),
                "ownerNbr": phone.unwrap_or(""),
                "emailUpdates": active,
                "passcode": "",
            });
            let resp = self
                .http
                .post(&url)
                .headers(build_fmip_headers(&adsid, token, &headers)?)
                .json(&payload)
                .send()
                .await?;
            let status = resp.status().as_u16();
            if (status == 401 || status == 403 || status == 450) && attempt == 0 {
                continue;
            }
            if !resp.status().is_success() {
                return Err(anyhow!("native FMIP lostDevice HTTP {status}"));
            }
            return Ok(());
        }
        Err(anyhow!("lostDevice unauthorized after silent token renewal"))
    }

    pub async fn fetch_people(&self) -> Result<Vec<NativePerson>> {
        let (adsid, settings, headers) = self.auth.ensure_account_settings(false).await?;
        let (Some(host), Some(token)) = (settings.fmf_host.as_deref(), settings.mme_fmf_token.as_deref()) else {
            // Accounts migrated purely to newer IDS/FindMy People may omit FMF host/token.
            return Ok(Vec::new());
        };
        let url = format!("https://{host}/fmf/v1/initClient");
        let auth_hdr = format!("Basic {}", B64.encode(format!("{adsid}:{token}")));
        let mut map = anisette_header_map(&headers);
        map.insert(AUTHORIZATION, HeaderValue::from_str(&auth_hdr)?);
        map.insert(USER_AGENT, HeaderValue::from_static(FMF_UA));
        map.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

        let resp = self
            .http
            .post(&url)
            .headers(map)
            .json(&json!({ "clientContext": { "appName": "FindMyFriends", "appVersion": "7.0" } }))
            .send()
            .await?;
        if !resp.status().is_success() {
            log::debug!("native FMF initClient HTTP {} (returning empty people)", resp.status());
            return Ok(Vec::new());
        }
        let body: Value = resp.json().await.unwrap_or(Value::Null);
        Ok(parse_fmf_people(&body))
    }

    pub async fn fetch_offline_items(&self) -> Result<Vec<NativeItem>> {
        let keys = self.auth.offline_keys().await;
        if keys.is_empty() {
            return Ok(Vec::new());
        }
        let (adsid, settings, headers) = self.auth.ensure_account_settings(false).await?;
        let Some(sp_token) = settings.search_party_token.as_deref() else {
            return Ok(Vec::new());
        };

        let mut prepared = Vec::new();
        for entry in &keys {
            if let Ok(priv_bytes) = B64.decode(&entry.private_key_b64) {
                if let Ok(adv_id) = hashed_adv_key_b64(&priv_bytes) {
                    prepared.push((entry, priv_bytes, adv_id));
                }
            }
        }
        if prepared.is_empty() {
            return Ok(Vec::new());
        }

        let now = Utc::now();
        let start_ms = (now - ChronoDuration::days(7)).timestamp_millis();
        let end_ms = now.timestamp_millis();
        let ids: Vec<String> = prepared.iter().map(|(_, _, id)| id.clone()).collect();
        let payload = json!({
            "clientContext": {
                "clientBundleIdentifier": "com.apple.icloud.searchpartyuseragent",
                "policy": "foregroundClient"
            },
            "fetch": [{
                "ownedDeviceIds": [],
                "keyType": 1,
                "startDate": start_ms,
                "startDateSecondary": start_ms,
                "endDate": end_ms,
                "primaryIds": ids,
                "secondaryIds": []
            }]
        });

        let auth_hdr = format!("Basic {}", B64.encode(format!("{adsid}:{sp_token}")));
        let mut map = anisette_header_map(&headers);
        map.insert(AUTHORIZATION, HeaderValue::from_str(&auth_hdr)?);
        map.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

        let resp = self
            .http
            .post(ACSN_FETCH_URL)
            .headers(map)
            .json(&payload)
            .send()
            .await?;
        if !resp.status().is_success() {
            return Err(anyhow!("acsnservice/fetch HTTP {}", resp.status()));
        }
        let body: Value = resp.json().await.unwrap_or(Value::Null);
        let mut items = Vec::new();
        for (entry, priv_bytes, adv_id) in prepared {
            let mut latest = None;
            if let Some(groups) = body.pointer("/acsnLocations/locationPayload").and_then(Value::as_array) {
                for g in groups {
                    if g.get("id").and_then(Value::as_str) != Some(adv_id.as_str()) {
                        continue;
                    }
                    if let Some(infos) = g.get("locationInfo").and_then(Value::as_array) {
                        for raw in infos.iter().filter_map(Value::as_str) {
                            if let Ok(bytes) = B64.decode(raw) {
                                if let Ok(dec) = decrypt_acsn_report(&priv_bytes, &bytes) {
                                    if latest.as_ref().is_none_or(|cur: &crate::srp::DecryptedOfflineReport| dec.timestamp_ms > cur.timestamp_ms) {
                                        latest = Some(dec);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            items.push(NativeItem {
                id: format!("apple-tag:{}", entry.id),
                name: entry.name.clone(),
                form: entry.form.clone(),
                lat: latest.as_ref().map(|r| r.lat),
                lon: latest.as_ref().map(|r| r.lon),
                accuracy_m: latest.as_ref().map(|r| r.accuracy_m),
                updated_at: latest.map(|r| r.timestamp_ms).unwrap_or(end_ms),
            });
        }
        Ok(items)
    }
}

fn anisette_header_map(h: &AnisetteHeaders) -> HeaderMap {
    let mut map = HeaderMap::new();
    for (k, v) in h.to_http_headers() {
        if let (Ok(name), Ok(val)) = (HeaderName::from_bytes(k.as_bytes()), HeaderValue::from_str(&v)) {
            map.insert(name, val);
        }
    }
    map
}

fn build_fmip_headers(adsid: &str, fmip_token: &str, anisette: &AnisetteHeaders) -> Result<HeaderMap> {
    let mut map = anisette_header_map(anisette);
    let auth = format!("Basic {}", B64.encode(format!("{adsid}:{fmip_token}")));
    map.insert(AUTHORIZATION, HeaderValue::from_str(&auth)?);
    map.insert(CONTENT_TYPE, HeaderValue::from_static("application/json; charset=utf-8"));
    map.insert(USER_AGENT, HeaderValue::from_static(FMIP_UA));
    map.insert("X-Apple-Find-API-Ver", HeaderValue::from_static("3.0"));
    map.insert("X-Apple-AuthScheme", HeaderValue::from_static("UserIdGuest"));
    Ok(map)
}

fn parse_fmip_devices(body: &Value) -> Vec<NativeDevice> {
    let members = body.pointer("/userInfo/membersInfo");
    let Some(list) = body.get("content").and_then(Value::as_array) else {
        return Vec::new();
    };
    let now = Utc::now().timestamp_millis();
    list.iter()
        .filter_map(|d| {
            let id = d.get("id")?.as_str()?.to_owned();
            let loc = d.get("location");
            let status = d.get("batteryStatus").and_then(Value::as_str).unwrap_or("");
            let level = d
                .get("batteryLevel")
                .and_then(Value::as_f64)
                .filter(|_| !status.is_empty() && status != "Unknown")
                .map(|v| (v * 100.0).round().clamp(0.0, 100.0) as u8);
            let shared = d.get("fmlyShare").and_then(Value::as_bool).unwrap_or(false);
            let owner_name = d
                .get("prsId")
                .and_then(Value::as_str)
                .and_then(|pid| members.and_then(|m| m.get(pid)))
                .map(|m| {
                    let f = m.get("firstName").and_then(Value::as_str).unwrap_or("");
                    let l = m.get("lastName").and_then(Value::as_str).unwrap_or("");
                    format!("{f} {l}").trim().to_owned()
                })
                .filter(|n| !n.is_empty());
            let lost = d.get("lostDevice");
            Some(NativeDevice {
                id: format!("apple:{id}"),
                name: d.get("name").and_then(Value::as_str).unwrap_or("Apple Device").to_owned(),
                model: d
                    .get("deviceDisplayName")
                    .or_else(|| d.get("modelDisplayName"))
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned(),
                device_class: d.get("deviceClass").and_then(Value::as_str).unwrap_or("").to_owned(),
                online: d.get("deviceStatus").and_then(Value::as_str) == Some("200"),
                shared,
                owner_name,
                battery_level: level,
                battery_charging: status == "Charging",
                lat: loc.and_then(|l| l.get("latitude")).and_then(Value::as_f64),
                lon: loc.and_then(|l| l.get("longitude")).and_then(Value::as_f64),
                accuracy_m: loc.and_then(|l| l.get("horizontalAccuracy")).and_then(Value::as_f64),
                updated_at: loc.and_then(|l| l.get("timeStamp")).and_then(Value::as_i64).unwrap_or(now),
                lost_active: d.get("lostModeEnabled").and_then(Value::as_bool).unwrap_or(false),
                lost_phone: lost.and_then(|l| l.get("ownerNbr")).and_then(Value::as_str).map(ToOwned::to_owned),
                lost_message: lost.and_then(|l| l.get("text")).and_then(Value::as_str).map(ToOwned::to_owned),
                can_lock: d.get("lostModeCapable").and_then(Value::as_bool).unwrap_or(false),
            })
        })
        .collect()
}

fn parse_fmf_people(body: &Value) -> Vec<NativePerson> {
    let Some(locations) = body.get("locations").and_then(Value::as_array) else {
        return Vec::new();
    };
    let following = body.get("following").and_then(Value::as_array);
    let now = Utc::now().timestamp_millis();
    locations
        .iter()
        .filter_map(|item| {
            let id = item.get("id")?.as_str()?.to_owned();
            let loc = item.get("location");
            let contact = following.and_then(|f| f.iter().find(|c| c.get("id").and_then(Value::as_str) == Some(id.as_str())));
            let handle = contact
                .and_then(|c| c.get("invitationAcceptedHandles"))
                .and_then(Value::as_array)
                .and_then(|a| a.first())
                .and_then(Value::as_str)
                .unwrap_or(&id)
                .to_owned();
            Some(NativePerson {
                id: format!("apple-person:{id}"),
                name: handle.clone(),
                handle,
                lat: loc.and_then(|l| l.get("latitude")).and_then(Value::as_f64),
                lon: loc.and_then(|l| l.get("longitude")).and_then(Value::as_f64),
                accuracy_m: loc.and_then(|l| l.get("horizontalAccuracy")).and_then(Value::as_f64),
                updated_at: loc.and_then(|l| l.get("timestamp")).and_then(Value::as_i64).unwrap_or(now),
            })
        })
        .collect()
}
