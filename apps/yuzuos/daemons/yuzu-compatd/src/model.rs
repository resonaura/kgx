// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Core data models for `yuzu-compatd` (Wine, GE-Proton via `umu-launcher`, and curated recipes).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CompatRuntimeKind {
    GeProton,
    WineAdobe2026,
    WineStaging,
    SeamlessKvm,
    NativeFlatpak,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RecipeModeKind {
    NativeWine,
    SeamlessKvm,
    CustomLocalInstaller,
    ProtonUmu,
    NativeFlatpak,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeModeSpec {
    pub id: String,
    pub kind: RecipeModeKind,
    pub label: String,
    pub subtitle: String,
    pub runtime: CompatRuntimeKind,
    pub verbs: Vec<String>,
    pub env: Vec<(String, String)>,
    pub requires_local_installer: bool,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CuratedRecipe {
    pub id: String,
    pub app_id: String,
    pub name: String,
    pub subtitle: String,
    pub publisher: String,
    pub section: String,
    pub categories: Vec<String>,
    pub umu_id: Option<String>,
    pub sha256_matches: Vec<String>,
    pub filename_patterns: Vec<String>,
    pub compatibility_label: String,
    pub shared_prefix_group: Option<String>,
    pub modes: Vec<RecipeModeSpec>,
    pub flatpak_id: Option<String>,
    pub permissions: Vec<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInventory {
    pub compat_root: String,
    pub umu_launcher: Option<String>,
    pub steam_runtime_sniper: Option<String>,
    pub ge_proton: Option<String>,
    pub protonfixes_present: bool,
    pub wine_adobe_2026: Option<String>,
    pub wine_staging: Option<String>,
    pub bwrap_available: bool,
    pub kvm_rdp_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatPrefixRecord {
    pub id: String,
    pub app_name: String,
    pub prefix_path: String,
    pub runtime: CompatRuntimeKind,
    pub recipe_id: Option<String>,
    pub exe_path: String,
    pub icon_path: Option<String>,
    pub bundle_path: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatMountEntry {
    pub scope: String,
    pub service: String,
    pub linux_path: String,
    pub windows_target: String,
    pub read_write: bool,
    pub granted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExeInspection {
    pub path: String,
    pub file_name: String,
    pub sha256: String,
    pub is_msi: bool,
    pub matched_recipe: Option<CuratedRecipe>,
    pub recommended_runtime: CompatRuntimeKind,
    pub extracted_icon_path: Option<String>,
    pub required_verbs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub ok: bool,
    pub prefix: CompatPrefixRecord,
    pub pid: Option<u32>,
    pub mounts: Vec<CompatMountEntry>,
    pub command_summary: String,
    pub message: String,
}
