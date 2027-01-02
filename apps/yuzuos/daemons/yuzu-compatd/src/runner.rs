// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Zero-friction `.exe` / `.msi` runner:
//! 1. SHA256 + recipe + umu-id inspection
//! 2. Invisible per-app or shared workspace prefix provisioning
//! 3. TCC-gated transparent Linux `$HOME` & volume mapping (`yuzu-tccd`)
//! 4. PE icon extraction & unified `~/Applications/<Name>.app` bundle projection

use std::fs;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use chrono::Utc;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;
use tokio::process::Command;

use crate::model::{
    CompatMountEntry, CompatPrefixRecord, CompatRuntimeKind, CuratedRecipe, ExeInspection,
    LaunchResult,
};
use crate::pe_icon::extract_pe_icon_to_file;
use crate::recipes::{load_all_recipes, match_exe_recipe};
use crate::runtime::probe_inventory;

pub fn slugify(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if matches!(ch, ' ' | '-' | '_' | '.') && !out.ends_with('-') {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-');
    if trimmed.is_empty() {
        "windows-app".into()
    } else {
        trimmed.to_owned()
    }
}

pub fn sha256_file(path: &Path) -> Result<String> {
    let bytes = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
    Ok(hex::encode(Sha256::digest(&bytes)))
}

pub fn inspect_exe(root: &Path, exe_path: &Path) -> Result<ExeInspection> {
    let file_name = exe_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("app.exe")
        .to_owned();
    let is_msi = exe_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("msi"))
        .unwrap_or(false);
    let sha256 = if exe_path.is_file() {
        sha256_file(exe_path).unwrap_or_default()
    } else {
        String::new()
    };

    let recipes = load_all_recipes(&root.join("recipes"));
    let matched = match_exe_recipe(&recipes, &file_name, &sha256);

    let (recommended_runtime, required_verbs) = if let Some(ref r) = matched {
        let mode = r.modes.iter().find(|m| m.recommended).or_else(|| r.modes.first());
        (
            mode.map(|m| m.runtime).unwrap_or(CompatRuntimeKind::GeProton),
            mode.map(|m| m.verbs.clone()).unwrap_or_default(),
        )
    } else if is_msi {
        (
            CompatRuntimeKind::WineStaging,
            vec!["corefonts".into(), "vcrun2022".into()],
        )
    } else {
        (
            CompatRuntimeKind::GeProton,
            vec!["vcrun2022".into(), "dxvk".into(), "vkd3d".into()],
        )
    };

    let slug = slugify(
        exe_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("windows-app"),
    );
    let extracted_icon_path = if !is_msi && exe_path.is_file() {
        extract_pe_icon_to_file(exe_path, &root.join("icons"), &slug)
            .map(|p| p.to_string_lossy().into_owned())
    } else {
        None
    };

    Ok(ExeInspection {
        path: exe_path.to_string_lossy().into_owned(),
        file_name,
        sha256,
        is_msi,
        matched_recipe: matched,
        recommended_runtime,
        extracted_icon_path,
        required_verbs,
    })
}

/// Queries `yuzu-tccd` for TCC-approved Linux -> Windows folder mounts, triggering the
/// first-run Liquid Glass consent dialog for `files:documents` when unknown.
pub async fn fetch_tcc_wine_mounts(
    tccd_socket: &Path,
    client_id: &str,
    app_name: &str,
) -> Vec<CompatMountEntry> {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
    if !tccd_socket.exists() {
        return Vec::new();
    }

    // Request initial Documents consent on first launch of a Windows app (zero-trust).
    if let Ok(mut stream) = UnixStream::connect(tccd_socket).await {
        let req = serde_json::json!({
            "id": 1,
            "method": "tcc.request",
            "params": {
                "service": "files:documents",
                "client": client_id,
                "clientType": "wine_prefix",
                "appName": app_name,
                "usageDescription": format!("Allow Windows app “{app_name}” to open and save files in your Documents folder."),
            }
        });
        let _ = stream
            .write_all(format!("{}\n", serde_json::to_string(&req).unwrap_or_default()).as_bytes())
            .await;
        let mut line = String::new();
        let _ = BufReader::new(stream).read_line(&mut line).await;
    }

    let Ok(mut stream) = UnixStream::connect(tccd_socket).await else {
        return Vec::new();
    };
    let req = serde_json::json!({
        "id": 2,
        "method": "tcc.wine.mounts",
        "params": { "client": client_id, "home": home }
    });
    if stream
        .write_all(format!("{}\n", serde_json::to_string(&req).unwrap_or_default()).as_bytes())
        .await
        .is_err()
    {
        return Vec::new();
    }
    let mut line = String::new();
    if BufReader::new(stream).read_line(&mut line).await.is_err() {
        return Vec::new();
    }
    serde_json::from_str::<serde_json::Value>(line.trim())
        .ok()
        .and_then(|v| v.pointer("/result/mounts").cloned())
        .and_then(|m| serde_json::from_value::<Vec<CompatMountEntry>>(m).ok())
        .unwrap_or_default()
}

/// Synchronizes Windows prefix user folders (`drive_c/users/<user>/*` & `dosdevices/*`) strictly
/// to the mounts approved by `yuzu-tccd`. Denied folders stay isolated inside the prefix!
pub fn sync_prefix_tcc_symlinks(prefix_dir: &Path, mounts: &[CompatMountEntry]) {
    let user = std::env::var("USER").unwrap_or_else(|_| "yuzu".into());
    let win_user_dir = prefix_dir.join("drive_c/users").join(&user);
    let dosdevices = prefix_dir.join("dosdevices");
    let _ = fs::create_dir_all(&win_user_dir);
    let _ = fs::create_dir_all(&dosdevices);

    for mount in mounts {
        let linux = Path::new(&mount.linux_path);
        if mount.windows_target.starts_with("drive_") {
            let letter = if mount.windows_target.contains("_e") {
                "e:"
            } else {
                "m:"
            };
            let link_path = dosdevices.join(letter);
            let _ = fs::remove_file(&link_path);
            if mount.granted && linux.exists() {
                let _ = symlink(linux, &link_path);
            }
        } else {
            let link_path = win_user_dir.join(&mount.windows_target);
            if link_path.symlink_metadata().is_ok() {
                if link_path.is_symlink() {
                    let _ = fs::remove_file(&link_path);
                } else {
                    let _ = fs::remove_dir_all(&link_path);
                }
            }
            if mount.granted && linux.exists() {
                let _ = symlink(linux, &link_path);
            } else {
                let _ = fs::create_dir_all(&link_path);
            }
        }
    }
}

/// Registers the Windows app into `~/Applications/<Name>.app` so Dock, Spotlight, and Files
/// treat it identically to native YuzuOS apps.
pub fn register_compat_bundle(
    app_id: &str,
    app_name: &str,
    exe_path: &Path,
    icon_path: Option<&str>,
) -> Result<PathBuf> {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
    let apps_dir = PathBuf::from(home).join("Applications");
    let clean_name: String = app_name
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | '\0' | ':') { '-' } else { c })
        .collect();
    let bundle = apps_dir.join(format!("{}.app", clean_name.trim()));
    let resources = bundle.join("Contents/Resources");
    let linux = bundle.join("Contents/Linux");
    fs::create_dir_all(&resources)?;
    fs::create_dir_all(&linux)?;

    let mut bundled_icon: Option<String> = None;
    if let Some(src) = icon_path {
        let src_path = Path::new(src);
        if src_path.is_file() {
            let ext = src_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("png");
            let dst = resources.join(format!("icon.{ext}"));
            let _ = fs::copy(src_path, &dst);
            bundled_icon = Some(format!("icon.{ext}"));
        }
    }

    let exec_cmd = format!("yuzu-exe-runner \"{}\"", exe_path.display());
    let info = serde_json::json!({
        "id": app_id,
        "name": app_name,
        "version": "Windows",
        "source": "windows-compat",
        "execCommand": exec_cmd,
        "compatId": app_id,
        "iconPath": icon_path,
        "permissions": ["files-and-folders", "files:documents"],
    });
    fs::write(bundle.join("Info.json"), serde_json::to_string_pretty(&info)?)?;

    let icon_line = bundled_icon
        .as_deref()
        .map(|i| format!("icon = \"{i}\"\n"))
        .unwrap_or_default();
    let toml = format!(
        "# Projected by yuzu-compatd\nid = \"{}\"\nname = \"{}\"\nversion = \"1.0\"\nhost = 1\n{}exec = \"{}\"\n",
        app_id.replace('"', ""),
        app_name.replace('"', ""),
        icon_line,
        exec_cmd.replace('"', "\\\""),
    );
    fs::write(resources.join("Yuzu.toml"), toml)?;

    let launch_path = linux.join("launch");
    fs::write(&launch_path, format!("#!/bin/sh\nexec {exec_cmd} \"$@\"\n"))?;
    fs::set_permissions(&launch_path, fs::Permissions::from_mode(0o755))?;
    Ok(bundle)
}

/// Launches a `.exe` / `.msi` through `umu-run` (GE-Proton) or patched Wine inside a TCC-gated prefix.
pub async fn launch_exe(
    root: &Path,
    tccd_socket: &Path,
    exe_path: &Path,
    recipe_override: Option<&CuratedRecipe>,
    mode_id: Option<&str>,
) -> Result<LaunchResult> {
    if !exe_path.exists() {
        bail!("Executable not found: {}", exe_path.display());
    }
    let inspection = inspect_exe(root, exe_path)?;
    let recipe = recipe_override.cloned().or(inspection.matched_recipe.clone());

    let app_name = recipe
        .as_ref()
        .map(|r| r.name.clone())
        .unwrap_or_else(|| {
            exe_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Windows App")
                .to_owned()
        });
    let prefix_slug = recipe
        .as_ref()
        .and_then(|r| r.shared_prefix_group.clone())
        .unwrap_or_else(|| slugify(&app_name));
    let client_id = recipe
        .as_ref()
        .map(|r| r.app_id.clone())
        .unwrap_or_else(|| format!("compat.yuzuos.{prefix_slug}"));

    let mode = recipe.as_ref().and_then(|r| {
        mode_id
            .and_then(|id| r.modes.iter().find(|m| m.id == id))
            .or_else(|| r.modes.iter().find(|m| m.recommended))
            .or_else(|| r.modes.first())
    });

    let runtime = mode
        .map(|m| m.runtime)
        .unwrap_or(inspection.recommended_runtime);

    let prefix_dir = root.join("prefixes").join(&prefix_slug);
    tokio::fs::create_dir_all(&prefix_dir).await?;

    // Strict TCC gating before exposing ANY Linux folder to Windows!
    let mounts = fetch_tcc_wine_mounts(tccd_socket, &client_id, &app_name).await;
    sync_prefix_tcc_symlinks(&prefix_dir, &mounts);

    let bundle_path = register_compat_bundle(
        &client_id,
        &app_name,
        exe_path,
        inspection.extracted_icon_path.as_deref(),
    )
    .ok()
    .map(|p| p.to_string_lossy().into_owned());

    let inv = probe_inventory(root);
    let cmd_program: String;
    let mut cmd_args: Vec<String> = Vec::new();
    let mut envs: Vec<(String, String)> = vec![
        ("WINEPREFIX".into(), prefix_dir.to_string_lossy().into_owned()),
        ("WINEARCH".into(), "win64".into()),
        ("YUZU_TCC_APP_ID".into(), client_id.clone()),
    ];
    if let Some(m) = mode {
        envs.extend(m.env.clone());
    }

    match runtime {
        CompatRuntimeKind::SeamlessKvm => {
            if let Some(rdp) = if inv.kvm_rdp_available {
                Some("xfreerdp3")
            } else {
                None
            } {
                cmd_program = rdp.into();
                cmd_args = vec!["/app:program:explorer.exe".into(), "/dynamic-resolution".into()];
            } else {
                bail!("Seamless KVM mode requires xfreerdp3 and a configured WinApps virtio VM.");
            }
        }
        CompatRuntimeKind::GeProton => {
            if let Some(umu) = inv.umu_launcher {
                cmd_program = umu;
                if let Some(proton) = inv.ge_proton {
                    envs.push(("PROTONPATH".into(), proton));
                }
                envs.push((
                    "GAMEID".into(),
                    recipe
                        .as_ref()
                        .and_then(|r| r.umu_id.clone())
                        .unwrap_or_else(|| "umu-default".into()),
                ));
                cmd_args.push(exe_path.to_string_lossy().into_owned());
            } else if let Some(wine) = inv.wine_staging {
                cmd_program = wine;
                if inspection.is_msi {
                    cmd_args.extend(["msiexec".into(), "/i".into()]);
                }
                cmd_args.push(exe_path.to_string_lossy().into_owned());
            } else {
                bail!(
                    "No Proton (umu-run) or Wine runtime installed yet. Click 'Prepare Runtime' in App Store or install umu-launcher / wine."
                );
            }
        }
        CompatRuntimeKind::WineAdobe2026 | CompatRuntimeKind::WineStaging => {
            let wine_bin = inv
                .wine_adobe_2026
                .or(inv.wine_staging)
                .ok_or_else(|| anyhow::anyhow!("Patched Wine runtime not found in ~/.local/share/yuzu-compat/runtimes/ or PATH"))?;
            cmd_program = wine_bin;
            if inspection.is_msi {
                cmd_args.extend(["msiexec".into(), "/i".into()]);
            }
            cmd_args.push(exe_path.to_string_lossy().into_owned());
        }
        CompatRuntimeKind::NativeFlatpak => {
            let flatpak_id = recipe
                .as_ref()
                .and_then(|r| r.flatpak_id.clone())
                .ok_or_else(|| anyhow::anyhow!("Recipe specifies NativeFlatpak without flatpak_id"))?;
            cmd_program = "flatpak".into();
            cmd_args = vec!["run".into(), "--user".into(), flatpak_id];
        }
    }

    let mut command = Command::new(&cmd_program);
    command.args(&cmd_args);
    for (k, v) in &envs {
        command.env(k, v);
    }
    let child = command
        .spawn()
        .with_context(|| format!("spawning {cmd_program} for {}", exe_path.display()))?;
    let pid = child.id();

    let record = CompatPrefixRecord {
        id: client_id,
        app_name: app_name.clone(),
        prefix_path: prefix_dir.to_string_lossy().into_owned(),
        runtime,
        recipe_id: recipe.map(|r| r.id),
        exe_path: exe_path.to_string_lossy().into_owned(),
        icon_path: inspection.extracted_icon_path,
        bundle_path,
        created_at: Utc::now().timestamp_millis(),
    };

    Ok(LaunchResult {
        ok: true,
        prefix: record,
        pid,
        mounts,
        command_summary: format!("{cmd_program} {}", cmd_args.join(" ")),
        message: format!("Launched “{app_name}” in isolated compatibility environment."),
    })
}
