// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Canonical TCC permission services, client identities, and zero-trust policy types.

use serde::{Deserialize, Serialize};

/// All canonical macOS-parity TCC services enforced by `yuzu-tccd`.
pub const ALL_SERVICES: &[&str] = &[
    "camera",
    "microphone",
    "screen-recording",
    "system-audio-only",
    "location",
    "speech-recognition",
    "accessibility",
    "input-monitoring",
    "full-disk-access",
    "app-management",
    "files-and-folders",
    "files:desktop",
    "files:documents",
    "files:downloads",
    "files:removable-volumes",
    "files:network-volumes",
    "bluetooth",
    "local-network",
    "contacts",
    "calendars",
    "reminders",
    "photos",
    "automation",
];

pub fn is_valid_service(service: &str) -> bool {
    ALL_SERVICES.contains(&service)
}

pub fn normalize_service(raw: &str) -> Option<&'static str> {
    let normalized = raw.trim().to_ascii_lowercase().replace([' ', '_'], "-");
    if let Some(&exact) = ALL_SERVICES.iter().find(|&&s| s == normalized) {
        return Some(exact);
    }
    let compact = normalized.replace('-', "");
    match compact.as_str() {
        "mic" | "microphone" => Some("microphone"),
        "cam" | "camera" => Some("camera"),
        "screen" | "screenrecording" | "screencapture" => Some("screen-recording"),
        "systemaudio" | "systemaudioonly" => Some("system-audio-only"),
        "location" | "locationservices" => Some("location"),
        "speech" | "speechrecognition" => Some("speech-recognition"),
        "accessibility" => Some("accessibility"),
        "inputmonitoring" | "listenevent" => Some("input-monitoring"),
        "fulldiskaccess" | "systempolicyallfiles" => Some("full-disk-access"),
        "appmanagement" | "systempolicyappbundles" => Some("app-management"),
        "files" | "filesandfolders" => Some("files-and-folders"),
        "desktop" => Some("files:desktop"),
        "documents" => Some("files:documents"),
        "downloads" => Some("files:downloads"),
        "removablevolumes" => Some("files:removable-volumes"),
        "networkvolumes" => Some("files:network-volumes"),
        "bluetooth" => Some("bluetooth"),
        "localnetwork" => Some("local-network"),
        "contacts" | "addressbook" => Some("contacts"),
        "calendars" | "calendar" => Some("calendars"),
        "reminders" => Some("reminders"),
        "photos" => Some("photos"),
        "automation" | "appleevents" => Some("automation"),
        _ => None,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClientType {
    BundleId,
    FlatpakId,
    ExecutablePath,
    WinePrefix,
}

impl ClientType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BundleId => "bundle_id",
            Self::FlatpakId => "flatpak_id",
            Self::ExecutablePath => "executable_path",
            Self::WinePrefix => "wine_prefix",
        }
    }

    pub fn parse(raw: &str) -> Self {
        match raw {
            "flatpak_id" => Self::FlatpakId,
            "executable_path" => Self::ExecutablePath,
            "wine_prefix" => Self::WinePrefix,
            _ => Self::BundleId,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthValue {
    Unknown,
    Denied,
    Allowed,
    Limited,
}

impl AuthValue {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Denied => "denied",
            Self::Allowed => "allowed",
            Self::Limited => "limited",
        }
    }

    pub fn parse(raw: &str) -> Self {
        match raw {
            "allowed" => Self::Allowed,
            "denied" => Self::Denied,
            "limited" => Self::Limited,
            _ => Self::Unknown,
        }
    }

    pub fn is_granted(self) -> bool {
        matches!(self, Self::Allowed | Self::Limited)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthReason {
    UserConsent,
    UserSet,
    SystemSet,
}

impl AuthReason {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::UserConsent => "user_consent",
            Self::UserSet => "user_set",
            Self::SystemSet => "system_set",
        }
    }

    pub fn parse(raw: &str) -> Self {
        match raw {
            "user_set" => Self::UserSet,
            "system_set" => Self::SystemSet,
            _ => Self::UserConsent,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TccEntry {
    pub service: String,
    pub client: String,
    pub client_type: ClientType,
    pub auth_value: AuthValue,
    pub auth_reason: AuthReason,
    pub indirect_object: String,
    pub last_modified_at: i64,
    pub expires_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub app_name: Option<String>,
}

impl TccEntry {
    pub fn effective_auth(&self, now_ms: i64) -> AuthValue {
        if let Some(exp) = self.expires_at {
            if exp <= now_ms {
                return AuthValue::Unknown;
            }
        }
        self.auth_value
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetPermissionInput {
    pub service: String,
    pub client: String,
    #[serde(default)]
    pub client_type: Option<ClientType>,
    pub auth_value: AuthValue,
    #[serde(default)]
    pub auth_reason: Option<AuthReason>,
    #[serde(default)]
    pub indirect_object: Option<String>,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default)]
    pub app_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptRequest {
    pub id: String,
    pub service: String,
    pub client: String,
    pub client_type: ClientType,
    pub app_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usage_description: Option<String>,
    #[serde(default)]
    pub indirect_object: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_app_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptOutcome {
    pub auth_value: AuthValue,
    #[serde(default)]
    pub open_settings: bool,
}
