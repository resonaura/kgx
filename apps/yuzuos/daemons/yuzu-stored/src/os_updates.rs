// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! System Settings -> General -> Software Update engine:
//! Separates OS updates, Linux kernel updates, GPU/Wi-Fi drivers, and hardware firmware (`fwupd`)
//! cleanly from user apps in App Store -> Updates.
//! On NixOS: strictly read-only inspection + safe `nixos-rebuild` command guidance (never mutates flakes).

use anyhow::{Result, bail};
use chrono::Utc;
use tokio::process::Command;

use crate::distro::{command_exists, detect_distro};
use crate::model::{DistroFamily, OsUpdateCategory, OsUpdateItem, OsUpdateState, YuzuChannel};

fn classify_package(name: &str) -> (OsUpdateCategory, bool) {
    let lower = name.to_ascii_lowercase();
    if lower.starts_with("linux-")
        || lower == "linux"
        || lower.starts_with("kernel")
        || lower.contains("initramfs")
        || lower.contains("systemd")
    {
        return (OsUpdateCategory::Kernel, true);
    }
    if lower.contains("nvidia")
        || lower.contains("mesa")
        || lower.contains("amdgpu")
        || lower.contains("vulkan")
        || lower.contains("iwlwifi")
        || lower.contains("linux-firmware")
        || lower.contains("wireless")
        || lower.contains("wifi")
        || lower.contains("bluetooth")
    {
        return (OsUpdateCategory::Driver, true);
    }
    if lower.starts_with("yuzu") || lower.starts_with("kgx") {
        return (OsUpdateCategory::YuzuCore, false);
    }
    (OsUpdateCategory::System, false)
}

pub async fn check_os_updates(channel: YuzuChannel, automatic_checks: bool) -> OsUpdateState {
    let distro = detect_distro();
    let mut updates = Vec::new();

    match distro.family {
        DistroFamily::DebianUbuntu if command_exists("apt") => {
            if let Ok(out) = Command::new("apt")
                .args(["list", "--upgradable"])
                .output()
                .await
            {
                for line in String::from_utf8_lossy(&out.stdout).lines().skip(1) {
                    if let Some((pkg_part, rest)) = line.split_once(' ') {
                        let pkg = pkg_part.split('/').next().unwrap_or(pkg_part).trim();
                        let new_ver = rest.split_whitespace().next().unwrap_or("Latest").trim();
                        let (category, requires_restart) = classify_package(pkg);
                        updates.push(OsUpdateItem {
                            id: format!("os:{pkg}"),
                            name: pkg.to_owned(),
                            category,
                            current_version: "Installed".into(),
                            new_version: new_ver.to_owned(),
                            size_bytes: 0,
                            summary: format!("System package update for {pkg}"),
                            changelog: line.trim().to_owned(),
                            requires_restart,
                            source: "APT".into(),
                        });
                    }
                }
            }
        }
        DistroFamily::Fedora if command_exists("dnf5") || command_exists("dnf") => {
            let bin = if command_exists("dnf5") { "dnf5" } else { "dnf" };
            if let Ok(out) = Command::new(bin)
                .args(["check-update", "-q"])
                .output()
                .await
            {
                for line in String::from_utf8_lossy(&out.stdout).lines() {
                    let cols: Vec<&str> = line.split_whitespace().collect();
                    if cols.len() < 3 {
                        continue;
                    }
                    let pkg = cols[0].split('.').next().unwrap_or(cols[0]);
                    let (category, requires_restart) = classify_package(pkg);
                    updates.push(OsUpdateItem {
                        id: format!("os:{pkg}"),
                        name: pkg.to_owned(),
                        category,
                        current_version: "Installed".into(),
                        new_version: cols[1].to_owned(),
                        size_bytes: 0,
                        summary: format!("Fedora package update from {}", cols[2]),
                        changelog: line.trim().to_owned(),
                        requires_restart,
                        source: bin.to_uppercase(),
                    });
                }
            }
        }
        DistroFamily::Arch => {
            let cmd = if command_exists("checkupdates") {
                Some(("checkupdates", vec![]))
            } else if command_exists("pacman") {
                Some(("pacman", vec!["-Qu"]))
            } else {
                None
            };
            if let Some((bin, args)) = cmd {
                if let Ok(out) = Command::new(bin).args(args).output().await {
                    for line in String::from_utf8_lossy(&out.stdout).lines() {
                        let cols: Vec<&str> = line.split_whitespace().collect();
                        if cols.len() >= 4 && cols[2] == "->" {
                            let pkg = cols[0];
                            let (category, requires_restart) = classify_package(pkg);
                            updates.push(OsUpdateItem {
                                id: format!("os:{pkg}"),
                                name: pkg.to_owned(),
                                category,
                                current_version: cols[1].to_owned(),
                                new_version: cols[3].to_owned(),
                                size_bytes: 0,
                                summary: format!("Arch / CachyOS package update for {pkg}"),
                                changelog: line.trim().to_owned(),
                                requires_restart,
                                source: "pacman".into(),
                            });
                        }
                    }
                }
            }
        }
        DistroFamily::Nixos => {
            // Strictly read-only on NixOS: inspect current system generation without mutating flakes.
            let gen = Command::new("readlink")
                .args(["/run/current-system"])
                .output()
                .await
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
                .unwrap_or_else(|| "current-generation".into());
            updates.push(OsUpdateItem {
                id: "nixos:declarative-check".into(),
                name: "NixOS System Generation".into(),
                category: OsUpdateCategory::System,
                current_version: gen,
                new_version: "Declarative Rebuild".into(),
                size_bytes: 0,
                summary: "NixOS manages OS, kernel, and drivers declaratively. Run nixos-rebuild when ready.".into(),
                changelog: "Your flake / configuration.nix is untouched by YuzuOS.".into(),
                requires_restart: true,
                source: "NixOS".into(),
            });
        }
        _ => {}
    }

    // Hardware & BIOS/UEFI firmware via `fwupd` (`fwupdmgr get-updates --json`).
    if distro.has_fwupd {
        if let Ok(out) = Command::new("fwupdmgr")
            .args(["get-updates", "--json"])
            .output()
            .await
        {
            if let Ok(parsed) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                if let Some(devices) = parsed.get("Devices").and_then(|v| v.as_array()) {
                    for dev in devices {
                        let dev_name = dev
                            .get("Name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Hardware Firmware");
                        let current = dev
                            .get("Version")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Current");
                        let Some(releases) = dev.get("Releases").and_then(|v| v.as_array()) else {
                            continue;
                        };
                        if let Some(rel) = releases.first() {
                            let new_ver = rel
                                .get("Version")
                                .and_then(|v| v.as_str())
                                .unwrap_or("New");
                            let summary = rel
                                .get("Summary")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Device firmware update via LVFS / fwupd");
                            let changelog = rel
                                .get("Description")
                                .and_then(|v| v.as_str())
                                .unwrap_or(summary);
                            updates.push(OsUpdateItem {
                                id: format!(
                                    "fwupd:{}",
                                    dev.get("DeviceId")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or(dev_name)
                                ),
                                name: dev_name.to_owned(),
                                category: OsUpdateCategory::Firmware,
                                current_version: current.to_owned(),
                                new_version: new_ver.to_owned(),
                                size_bytes: rel
                                    .get("Size")
                                    .and_then(|v| v.as_u64())
                                    .unwrap_or(0),
                                summary: summary.to_owned(),
                                changelog: changelog.to_owned(),
                                requires_restart: true,
                                source: "fwupd".into(),
                            });
                        }
                    }
                }
            }
        }
    }

    let requires_restart = updates.iter().any(|u| u.requires_restart);
    let declarative_rebuild_command = if distro.family == DistroFamily::Nixos {
        Some("sudo nixos-rebuild switch --upgrade".into())
    } else if distro.family == DistroFamily::Immutable {
        Some("rpm-ostree upgrade".into())
    } else {
        None
    };

    let status_message = if distro.family == DistroFamily::Nixos {
        "NixOS declarative mode active — run nixos-rebuild to apply system updates.".into()
    } else if updates.is_empty() {
        format!("{} is up to date.", distro.pretty_name)
    } else {
        format!("{} system update(s) available.", updates.len())
    };

    OsUpdateState {
        distro,
        channel,
        automatic_checks,
        last_checked_at: Some(Utc::now().timestamp_millis()),
        checking: false,
        installing: false,
        progress: 0.0,
        status_message,
        requires_restart,
        declarative_rebuild_command,
        updates,
    }
}

/// Applies safe distro-appropriate OS & firmware upgrades (never mutates NixOS flakes).
pub async fn apply_os_updates(include_firmware: bool) -> Result<String> {
    let distro = detect_distro();
    if distro.family == DistroFamily::Nixos {
        bail!(
            "NixOS is declarative-safe: run `sudo nixos-rebuild switch --upgrade` explicitly to apply OS updates."
        );
    }

    let out = match distro.family {
        DistroFamily::DebianUbuntu => {
            if command_exists("pkcon") {
                Command::new("pkcon").args(["update", "-y"]).output().await?
            } else {
                Command::new("pkexec")
                    .args(["apt-get", "upgrade", "-y"])
                    .output()
                    .await?
            }
        }
        DistroFamily::Fedora => {
            let bin = if command_exists("dnf5") { "dnf5" } else { "dnf" };
            Command::new("pkexec")
                .args([bin, "upgrade", "-y"])
                .output()
                .await?
        }
        DistroFamily::Arch => {
            Command::new("pkexec")
                .args(["pacman", "-Syu", "--noconfirm"])
                .output()
                .await?
        }
        DistroFamily::Immutable if command_exists("rpm-ostree") => {
            Command::new("rpm-ostree").args(["upgrade"]).output().await?
        }
        _ => bail!("automatic OS upgrade is not supported on {}", distro.pretty_name),
    };

    if !out.status.success() {
        bail!(
            "OS update failed: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        );
    }

    if include_firmware && distro.has_fwupd {
        let _ = Command::new("fwupdmgr")
            .args(["update", "-y", "--no-reboot-check"])
            .output()
            .await;
    }

    Ok("System updates installed successfully.".into())
}
