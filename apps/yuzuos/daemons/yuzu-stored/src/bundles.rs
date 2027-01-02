// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! macOS-style `~/Applications` & `/Applications` `.app` bundle unification +
//! zero-trust `yuzu-tccd` `app-management` permission gate.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;

use crate::model::{InstalledApp, PackageSource};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectedBundleInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub source: PackageSource,
    pub exec_command: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flatpak_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compat_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon_path: Option<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
}

pub fn user_applications_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
    PathBuf::from(home).join("Applications")
}

pub fn system_applications_dir() -> PathBuf {
    PathBuf::from("/Applications")
}

pub fn safe_bundle_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | '\0' | ':' => '-',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Application.app".into()
    } else if trimmed.ends_with(".app") {
        trimmed.to_owned()
    } else {
        format!("{trimmed}.app")
    }
}

/// Projects any installed Flatpak, native desktop app, YuzuOS `.app`, AppImage, or Windows `.exe`
/// cleanly as a unified `~/Applications/<Name>.app` bundle (`Info.json`, `Yuzu.toml`, launcher shim,
/// and composited icon) so Files, Spotlight, and Dock treat every app identically.
pub fn project_app_bundle(info: &ProjectedBundleInfo, target_root: Option<&Path>) -> Result<PathBuf> {
    let root = target_root
        .map(PathBuf::from)
        .unwrap_or_else(user_applications_dir);
    fs::create_dir_all(&root).with_context(|| format!("creating {}", root.display()))?;

    let bundle_dir = root.join(safe_bundle_filename(&info.name));
    let contents_dir = bundle_dir.join("Contents");
    let resources_dir = contents_dir.join("Resources");
    let linux_dir = contents_dir.join("Linux");

    fs::create_dir_all(&resources_dir)?;
    fs::create_dir_all(&linux_dir)?;

    // Copy composited or source icon into the bundle when available.
    let mut bundled_icon: Option<String> = None;
    if let Some(src_icon) = &info.icon_path {
        let src_path = Path::new(src_icon);
        if src_path.is_file() {
            let ext = src_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("png");
            let dst_name = format!("icon.{ext}");
            let dst_path = resources_dir.join(&dst_name);
            if src_path != dst_path {
                let _ = fs::copy(src_path, &dst_path);
            }
            bundled_icon = Some(dst_name);
        }
    }

    let info_json = serde_json::to_string_pretty(info)?;
    fs::write(bundle_dir.join("Info.json"), info_json)?;

    // Write `@kgx/yuzu-registry` compatible `Yuzu.toml` so Files, Dock, and Launchpad discover it.
    let toml_icon_line = bundled_icon
        .as_deref()
        .map(|f| format!("icon = \"{f}\"\n"))
        .unwrap_or_default();
    let yuzu_toml = format!(
        "# Projected by yuzu-stored\nid = \"{}\"\nname = \"{}\"\nversion = \"{}\"\nhost = 1\n{}exec = \"{}\"\n",
        info.id.replace('"', ""),
        info.name.replace('"', ""),
        info.version.replace('"', ""),
        toml_icon_line,
        info.exec_command.replace('"', "\\\"")
    );
    fs::write(resources_dir.join("Yuzu.toml"), yuzu_toml)?;

    // Executable launcher shim.
    let launch_script = format!("#!/bin/sh\nexec {} \"$@\"\n", info.exec_command);
    let launch_path = linux_dir.join("launch");
    fs::write(&launch_path, launch_script)?;
    fs::set_permissions(&launch_path, fs::Permissions::from_mode(0o755))?;
    fs::set_permissions(&bundle_dir, fs::Permissions::from_mode(0o755))?;

    Ok(bundle_dir)
}

/// Lists unified `.app` bundles across `~/Applications` and `/Applications`.
pub fn scan_unified_applications() -> Vec<InstalledApp> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for dir in [user_applications_dir(), system_applications_dir()] {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() || path.extension().and_then(|e| e.to_str()) != Some("app") {
                continue;
            }
            let info_path = path.join("Info.json");
            let Ok(raw) = fs::read_to_string(&info_path) else {
                continue;
            };
            let Ok(info) = serde_json::from_str::<ProjectedBundleInfo>(&raw) else {
                continue;
            };
            if !seen.insert(info.id.clone()) {
                continue;
            }
            let icon = info.icon_path.or_else(|| {
                for cand in ["icon.png", "icon.svg"] {
                    let p = path.join("Contents/Resources").join(cand);
                    if p.is_file() {
                        return Some(p.to_string_lossy().into_owned());
                    }
                }
                None
            });
            out.push(InstalledApp {
                id: info.id,
                name: info.name,
                version: info.version,
                source: info.source,
                bundle_path: path.to_string_lossy().into_owned(),
                icon_path: icon,
                exec_command: info.exec_command,
                flatpak_id: info.flatpak_id,
                compat_id: info.compat_id,
                size_bytes: 0,
                update_available: None,
            });
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

pub fn remove_projected_bundle(app_id: &str) {
    let dir = user_applications_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("app") {
            continue;
        }
        let info_path = path.join("Info.json");
        if let Ok(raw) = fs::read_to_string(&info_path) {
            if let Ok(info) = serde_json::from_str::<ProjectedBundleInfo>(&raw) {
                if info.id == app_id {
                    let _ = fs::remove_dir_all(&path);
                }
            }
        }
    }
}

/// Zero-trust App Management gate: requests `app-management` consent from `yuzu-tccd`
/// before modifying, installing, updating, or removing bundles in `~/Applications` / `/Applications`.
pub async fn require_app_management_permission(
    tccd_socket: &Path,
    caller_client: &str,
    caller_name: &str,
    action_description: &str,
) -> Result<()> {
    if !tccd_socket.exists() {
        // When yuzu-tccd is not running (e.g. standalone CLI outside YuzuOS session), fail closed
        // only when YUZU_STRICT_TCC=1 is set; inside YuzuOS session tccd.sock always exists.
        if std::env::var("YUZU_STRICT_TCC").as_deref() == Ok("1") {
            bail!("App Management permission denied: yuzu-tccd is not running.");
        }
        return Ok(());
    }

    let mut stream = UnixStream::connect(tccd_socket)
        .await
        .with_context(|| format!("connecting to yuzu-tccd at {}", tccd_socket.display()))?;
    let req = serde_json::json!({
        "id": 1,
        "method": "tcc.request",
        "params": {
            "service": "app-management",
            "client": caller_client,
            "clientType": "bundle_id",
            "appName": caller_name,
            "usageDescription": action_description,
        }
    });
    stream
        .write_all(format!("{}\n", serde_json::to_string(&req)?).as_bytes())
        .await?;

    let mut line = String::new();
    let mut reader = BufReader::new(stream);
    reader.read_line(&mut line).await?;
    let parsed: serde_json::Value = serde_json::from_str(line.trim())
        .map_err(|e| anyhow!("invalid response from yuzu-tccd: {e}"))?;
    let auth = parsed
        .pointer("/result/authValue")
        .and_then(|v| v.as_str())
        .unwrap_or("denied");
    if auth == "allowed" || auth == "limited" {
        Ok(())
    } else {
        bail!(
            "“{caller_name}” does not have App Management permission. Enable it in Settings → Privacy & Security → App Management."
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn projects_unified_app_bundle_structure() {
        let dir = TempDir::new().unwrap();
        let info = ProjectedBundleInfo {
            id: "org.blender.Blender".into(),
            name: "Blender".into(),
            version: "4.3.0".into(),
            source: PackageSource::Flatpak,
            exec_command: "flatpak run --user org.blender.Blender".into(),
            flatpak_id: Some("org.blender.Blender".into()),
            compat_id: None,
            icon_path: None,
            permissions: vec!["files-and-folders".into()],
        };
        let bundle = project_app_bundle(&info, Some(dir.path())).unwrap();
        assert!(bundle.join("Info.json").is_file());
        assert!(bundle.join("Contents/Resources/Yuzu.toml").is_file());
        assert!(bundle.join("Contents/Linux/launch").is_file());
    }
}
