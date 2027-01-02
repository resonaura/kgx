// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Embedded Proton (`umu-launcher` + `SteamLinuxRuntime_sniper` + `GE-Proton` + `protonfixes`)
//! and Patched Wine-Staging / Wine-Adobe 2026 runtime manager (`~/.local/share/yuzu-compat/`).

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use serde::Deserialize;
use tokio::process::Command;

use crate::model::{CompatRuntimeKind, RuntimeInventory};

const UMU_RELEASE_API: &str =
    "https://api.github.com/repos/Open-Wine-Components/umu-launcher/releases/latest";
const GE_PROTON_RELEASE_API: &str =
    "https://api.github.com/repos/GloriousEggroll/proton-ge-custom/releases/latest";
const PROTONFIXES_ARCHIVE_URL: &str =
    "https://github.com/Open-Wine-Components/umu-protonfixes/archive/refs/heads/master.tar.gz";

pub fn default_compat_root() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_COMPAT_DIR") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let data_home = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
            PathBuf::from(home).join(".local").join("share")
        });
    data_home.join("yuzu-compat")
}

fn find_in_path(name: &str) -> Option<String> {
    let path_var = std::env::var("PATH").ok()?;
    for dir in path_var.split(':').filter(|d| !d.is_empty()) {
        let p = Path::new(dir).join(name);
        if p.is_file() {
            return Some(p.to_string_lossy().into_owned());
        }
    }
    None
}

fn latest_dir_matching(dir: &Path, prefix: &str) -> Option<String> {
    let mut dirs: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.is_dir()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.to_ascii_lowercase().starts_with(&prefix.to_ascii_lowercase()))
                    .unwrap_or(false)
        })
        .collect();
    dirs.sort();
    dirs.pop().map(|p| p.to_string_lossy().into_owned())
}

pub fn probe_inventory(root: &Path) -> RuntimeInventory {
    let runtimes = root.join("runtimes");
    let local_umu = runtimes.join("umu-launcher/umu-run");
    let umu_launcher = if local_umu.is_file() {
        Some(local_umu.to_string_lossy().into_owned())
    } else {
        find_in_path("umu-run")
    };

    let sniper = runtimes.join("SteamLinuxRuntime_sniper");
    let steam_runtime_sniper = if sniper.is_dir() {
        Some(sniper.to_string_lossy().into_owned())
    } else {
        None
    };

    let ge_proton = latest_dir_matching(&runtimes, "GE-Proton").or_else(|| {
        let home = std::env::var("HOME").ok()?;
        let steam_compat = PathBuf::from(home).join(".local/share/Steam/compatibilitytools.d");
        latest_dir_matching(&steam_compat, "GE-Proton")
    });

    let protonfixes_present = runtimes.join("protonfixes").is_dir();

    let wine_adobe = runtimes.join("wine-adobe-2026/bin/wine");
    let wine_adobe_2026 = if wine_adobe.is_file() {
        Some(wine_adobe.to_string_lossy().into_owned())
    } else {
        None
    };

    let local_wine = runtimes.join("wine-staging/bin/wine");
    let wine_staging = if local_wine.is_file() {
        Some(local_wine.to_string_lossy().into_owned())
    } else {
        find_in_path("wine")
    };

    RuntimeInventory {
        compat_root: root.to_string_lossy().into_owned(),
        umu_launcher,
        steam_runtime_sniper,
        ge_proton,
        protonfixes_present,
        wine_adobe_2026,
        wine_staging,
        bwrap_available: find_in_path("bwrap").is_some(),
        kvm_rdp_available: find_in_path("xfreerdp3").is_some()
            || find_in_path("xfreerdp").is_some(),
    }
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

/// Downloads & extracts missing runtimes (`GE-Proton`, `umu-launcher`, `protonfixes`) into
/// `~/.local/share/yuzu-compat/runtimes/` with zero manual user configuration.
pub async fn ensure_runtime(root: &Path, kind: CompatRuntimeKind) -> Result<RuntimeInventory> {
    let runtimes = root.join("runtimes");
    tokio::fs::create_dir_all(&runtimes).await?;
    let inv = probe_inventory(root);

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .user_agent("YuzuOS-Compatd/0.1")
        .build()?;

    if matches!(kind, CompatRuntimeKind::GeProton) {
        if inv.ge_proton.is_none() {
            let rel: GhRelease = http
                .get(GE_PROTON_RELEASE_API)
                .send()
                .await
                .context("querying latest GE-Proton release")?
                .error_for_status()?
                .json()
                .await?;
            let asset = rel
                .assets
                .into_iter()
                .find(|a| a.name.ends_with(".tar.gz"))
                .ok_or_else(|| anyhow!("no .tar.gz asset in GE-Proton {}", rel.tag_name))?;
            let archive = runtimes.join(&asset.name);
            let bytes = http
                .get(&asset.browser_download_url)
                .send()
                .await?
                .error_for_status()?
                .bytes()
                .await?;
            tokio::fs::write(&archive, &bytes).await?;
            let _ = Command::new("tar")
                .args([
                    "-xzf",
                    &archive.to_string_lossy(),
                    "-C",
                    &runtimes.to_string_lossy(),
                ])
                .output()
                .await?;
            let _ = tokio::fs::remove_file(&archive).await;
        }
        if inv.umu_launcher.is_none() {
            if let Ok(resp) = http.get(UMU_RELEASE_API).send().await {
                if let Ok(rel) = resp.json::<GhRelease>().await {
                    if let Some(asset) = rel
                        .assets
                        .into_iter()
                        .find(|a| a.name.contains("zipapp") || a.name.ends_with(".tar.gz"))
                    {
                        if let Ok(dl) = http.get(&asset.browser_download_url).send().await {
                            if let Ok(bytes) = dl.bytes().await {
                                let dest = runtimes.join("umu-launcher");
                                let _ = tokio::fs::create_dir_all(&dest).await;
                                let file = dest.join(&asset.name);
                                let _ = tokio::fs::write(&file, &bytes).await;
                                if asset.name.ends_with(".tar.gz") {
                                    let _ = Command::new("tar")
                                        .args([
                                            "-xzf",
                                            &file.to_string_lossy(),
                                            "-C",
                                            &dest.to_string_lossy(),
                                        ])
                                        .output()
                                        .await;
                                }
                            }
                        }
                    }
                }
            }
        }
        if !inv.protonfixes_present {
            if let Ok(resp) = http.get(PROTONFIXES_ARCHIVE_URL).send().await {
                if let Ok(bytes) = resp.bytes().await {
                    let archive = runtimes.join("protonfixes.tar.gz");
                    let _ = tokio::fs::write(&archive, &bytes).await;
                    let target = runtimes.join("protonfixes");
                    let _ = tokio::fs::create_dir_all(&target).await;
                    let _ = Command::new("tar")
                        .args([
                            "-xzf",
                            &archive.to_string_lossy(),
                            "--strip-components=1",
                            "-C",
                            &target.to_string_lossy(),
                        ])
                        .output()
                        .await;
                    let _ = tokio::fs::remove_file(&archive).await;
                }
            }
        }
    }

    Ok(probe_inventory(root))
}
