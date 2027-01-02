// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Core data models and the `PackageBackend` trait for `yuzu-stored`.

use anyhow::Result;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DistroFamily {
    DebianUbuntu,
    Fedora,
    Arch,
    Nixos,
    OpenSuse,
    Void,
    Alpine,
    Immutable,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DistroInfo {
    pub id: String,
    pub name: String,
    pub pretty_name: String,
    pub version_id: String,
    pub family: DistroFamily,
    pub declarative_safe: bool,
    pub has_flatpak: bool,
    pub has_flathub_user: bool,
    pub has_packagekit: bool,
    pub has_fwupd: bool,
    pub native_manager: Option<String>,
    pub aur_helper: Option<String>,
    pub default_source: PackageSource,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PackageSource {
    Auto,
    Flatpak,
    Native,
    YuzuRepo,
    Appimage,
    Recipe,
    WindowsCompat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum YuzuChannel {
    Stable,
    Beta,
    Dev,
}

impl YuzuChannel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Beta => "beta",
            Self::Dev => "dev",
        }
    }

    pub fn parse(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "dev" => Self::Dev,
            "beta" => Self::Beta,
            _ => Self::Stable,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CompatibilityTier {
    NativeLinux,
    YuzuOriginal,
    ProtonGold,
    PatchedWine,
    CuratedRecipe,
    SeamlessVm,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseNote {
    pub version: String,
    pub date: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreReview {
    pub id: String,
    pub app_id: String,
    pub author: String,
    pub rating: u8,
    pub summary: String,
    pub description: String,
    pub date: String,
    pub source: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RatingSummary {
    pub average: f32,
    pub total: u32,
    pub stars: [u32; 5],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreAppSummary {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub publisher: String,
    pub verified: bool,
    pub icon_url: Option<String>,
    pub composited_icon_path: Option<String>,
    pub categories: Vec<String>,
    pub section: String,
    pub source: PackageSource,
    pub available_sources: Vec<PackageSource>,
    pub compatibility: CompatibilityTier,
    pub version: String,
    pub size_bytes: u64,
    pub rating: f32,
    pub review_count: u32,
    pub installed: bool,
    pub update_available: Option<String>,
    pub permissions: Vec<String>,
    pub flatpak_id: Option<String>,
    pub native_pkg: Option<String>,
    pub recipe_id: Option<String>,
    pub nix_attr: Option<String>,
    pub license: String,
    pub homepage: Option<String>,
    pub screenshots: Vec<String>,
    pub description: String,
    pub releases: Vec<ReleaseNote>,
    pub bundle_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
    pub version: String,
    pub source: PackageSource,
    pub bundle_path: String,
    pub icon_path: Option<String>,
    pub exec_command: String,
    pub flatpak_id: Option<String>,
    pub compat_id: Option<String>,
    pub size_bytes: u64,
    pub update_available: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgress {
    pub app_id: String,
    pub source: PackageSource,
    pub phase: String,
    pub progress: f32,
    pub message: String,
    pub done: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NixSnippet {
    pub app_id: String,
    pub flatpak_snippet: String,
    pub configuration_nix_snippet: String,
    pub profile_command: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum OsUpdateCategory {
    System,
    Kernel,
    Driver,
    Firmware,
    YuzuCore,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsUpdateItem {
    pub id: String,
    pub name: String,
    pub category: OsUpdateCategory,
    pub current_version: String,
    pub new_version: String,
    pub size_bytes: u64,
    pub summary: String,
    pub changelog: String,
    pub requires_restart: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsUpdateState {
    pub distro: DistroInfo,
    pub channel: YuzuChannel,
    pub automatic_checks: bool,
    pub last_checked_at: Option<i64>,
    pub checking: bool,
    pub installing: bool,
    pub progress: f32,
    pub status_message: String,
    pub requires_restart: bool,
    pub declarative_rebuild_command: Option<String>,
    pub updates: Vec<OsUpdateItem>,
}

/// Multi-distro safe package adapter trait. Every backend must be non-destructive to host configs.
#[async_trait]
pub trait PackageBackend: Send + Sync {
    fn id(&self) -> &'static str;
    fn source(&self) -> PackageSource;
    async fn is_available(&self) -> bool;
    async fn search(&self, query: &str) -> Result<Vec<StoreAppSummary>>;
    async fn list_installed(&self) -> Result<Vec<InstalledApp>>;
    async fn list_updates(&self) -> Result<Vec<(String, String)>>;
    async fn install(
        &self,
        app_id: &str,
        progress: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp>;
    async fn update(
        &self,
        app_id: &str,
        progress: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp>;
    async fn remove(&self, app_id: &str) -> Result<()>;
}
