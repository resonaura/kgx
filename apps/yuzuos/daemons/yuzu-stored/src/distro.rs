// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Host Linux distribution detection (`/etc/os-release`) and NixOS declarative snippet generator.
//! Strictly read-only — never edits `/etc/nixos/configuration.nix`, flakes, or pacman databases.

use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::process::Command;

use crate::model::{DistroFamily, DistroInfo, NixSnippet, PackageSource};

pub fn parse_os_release(content: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let unquoted = v.trim().trim_matches('"').trim_matches('\'').to_owned();
            map.insert(k.trim().to_owned(), unquoted);
        }
    }
    map
}

pub fn classify_distro(fields: &HashMap<String, String>) -> DistroFamily {
    let id = fields
        .get("ID")
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let id_like = fields
        .get("ID_LIKE")
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let variant = fields
        .get("VARIANT_ID")
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if id == "nixos" || id_like.contains("nixos") {
        return DistroFamily::Nixos;
    }
    if matches!(
        variant.as_str(),
        "silverblue" | "kinoite" | "sericea" | "onyx" | "atomic"
    ) || matches!(id.as_str(), "bazzite" | "aurora" | "bluefin" | "steamos" | "microos")
    {
        return DistroFamily::Immutable;
    }
    if matches!(
        id.as_str(),
        "arch" | "cachyos" | "endeavouros" | "manjaro" | "garuda" | "artix"
    ) || id_like.contains("arch")
    {
        return DistroFamily::Arch;
    }
    if id == "fedora" || id_like.contains("fedora") || id_like.contains("rhel") {
        return DistroFamily::Fedora;
    }
    if matches!(
        id.as_str(),
        "debian" | "ubuntu" | "pop" | "linuxmint" | "elementary" | "zorin"
    ) || id_like.contains("debian")
        || id_like.contains("ubuntu")
    {
        return DistroFamily::DebianUbuntu;
    }
    if id.contains("suse") || id_like.contains("suse") {
        return DistroFamily::OpenSuse;
    }
    if id == "void" {
        return DistroFamily::Void;
    }
    if id == "alpine" {
        return DistroFamily::Alpine;
    }
    DistroFamily::Unknown
}

pub fn command_exists(name: &str) -> bool {
    let path_var = std::env::var("PATH").unwrap_or_default();
    for dir in path_var.split(':').filter(|d| !d.is_empty()) {
        let candidate = Path::new(dir).join(name);
        if candidate.is_file() {
            return true;
        }
    }
    false
}

fn check_flathub_user() -> bool {
    Command::new("flatpak")
        .args(["remotes", "--user", "--columns=name"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .any(|l| l.trim() == "flathub")
        })
        .unwrap_or(false)
}

pub fn detect_distro() -> DistroInfo {
    let content = fs::read_to_string("/etc/os-release")
        .or_else(|_| fs::read_to_string("/usr/lib/os-release"))
        .unwrap_or_default();
    let fields = parse_os_release(&content);
    let family = classify_distro(&fields);
    let declarative_safe = matches!(family, DistroFamily::Nixos | DistroFamily::Immutable);

    let has_flatpak = command_exists("flatpak");
    let has_flathub_user = has_flatpak && check_flathub_user();
    let has_packagekit = command_exists("pkcon");
    let has_fwupd = command_exists("fwupdmgr");

    let native_manager = match family {
        DistroFamily::DebianUbuntu if command_exists("apt-get") => Some("apt".into()),
        DistroFamily::Fedora if command_exists("dnf5") => Some("dnf5".into()),
        DistroFamily::Fedora if command_exists("dnf") => Some("dnf".into()),
        DistroFamily::Arch if command_exists("pacman") => Some("pacman".into()),
        DistroFamily::Nixos if command_exists("nix") => Some("nix".into()),
        DistroFamily::OpenSuse if command_exists("zypper") => Some("zypper".into()),
        DistroFamily::Void if command_exists("xbps-install") => Some("xbps".into()),
        DistroFamily::Alpine if command_exists("apk") => Some("apk".into()),
        _ => None,
    };

    let aur_helper = if family == DistroFamily::Arch {
        if command_exists("paru") {
            Some("paru".into())
        } else if command_exists("yay") {
            Some("yay".into())
        } else {
            None
        }
    } else {
        None
    };

    let default_source = if has_flatpak || declarative_safe {
        PackageSource::Flatpak
    } else if native_manager.is_some() {
        PackageSource::Native
    } else {
        PackageSource::Appimage
    };

    DistroInfo {
        id: fields
            .get("ID")
            .cloned()
            .unwrap_or_else(|| std::env::consts::OS.to_owned()),
        name: fields
            .get("NAME")
            .cloned()
            .unwrap_or_else(|| "Linux".to_owned()),
        pretty_name: fields
            .get("PRETTY_NAME")
            .cloned()
            .unwrap_or_else(|| "YuzuOS Linux".to_owned()),
        version_id: fields.get("VERSION_ID").cloned().unwrap_or_default(),
        family,
        declarative_safe,
        has_flatpak,
        has_flathub_user,
        has_packagekit,
        has_fwupd,
        native_manager,
        aur_helper,
        default_source,
    }
}

/// Generates strictly declarative, copy-ready NixOS snippets without mutating `/etc/nixos`.
pub fn generate_nix_snippet(
    app_id: &str,
    flatpak_id: Option<&str>,
    nix_attr: Option<&str>,
) -> NixSnippet {
    let fp = flatpak_id.unwrap_or(app_id);
    let flatpak_snippet = format!(
        "# Add to your NixOS / Home Manager configuration (nix-flatpak):\nservices.flatpak.packages = [\n  \"{fp}\"\n];"
    );

    let configuration_nix_snippet = if let Some(attr) = nix_attr {
        format!(
            "# Add to /etc/nixos/configuration.nix (or your flake module):\nenvironment.systemPackages = with pkgs; [\n  {attr}\n];"
        )
    } else {
        format!(
            "# Enable Flatpak in /etc/nixos/configuration.nix (declarative-safe):\nservices.flatpak.enable = true;\n# Then install per-user without mutating system flakes:\n# flatpak install --user flathub {fp}"
        )
    };

    let profile_command = nix_attr.map(|attr| format!("nix profile install nixpkgs#{attr}"));

    NixSnippet {
        app_id: app_id.to_owned(),
        flatpak_snippet,
        configuration_nix_snippet,
        profile_command,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_major_distros_accurately() {
        let nix = parse_os_release("ID=nixos\nPRETTY_NAME=\"NixOS 25.05\"");
        assert_eq!(classify_distro(&nix), DistroFamily::Nixos);

        let cachy = parse_os_release("ID=cachyos\nID_LIKE=arch\nPRETTY_NAME=\"CachyOS\"");
        assert_eq!(classify_distro(&cachy), DistroFamily::Arch);

        let silverblue = parse_os_release("ID=fedora\nVARIANT_ID=silverblue");
        assert_eq!(classify_distro(&silverblue), DistroFamily::Immutable);

        let ubuntu = parse_os_release("ID=ubuntu\nID_LIKE=debian");
        assert_eq!(classify_distro(&ubuntu), DistroFamily::DebianUbuntu);
    }

    #[test]
    fn generates_declarative_nix_snippets() {
        let snip = generate_nix_snippet("org.blender.Blender", Some("org.blender.Blender"), Some("blender"));
        assert!(snip.flatpak_snippet.contains("org.blender.Blender"));
        assert!(snip.configuration_nix_snippet.contains("blender"));
        assert_eq!(
            snip.profile_command.as_deref(),
            Some("nix profile install nixpkgs#blender")
        );
    }
}
