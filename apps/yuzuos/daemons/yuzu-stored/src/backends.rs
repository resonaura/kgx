// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Multi-distro `PackageBackend` implementations:
//! 1. `FlatpakUserBackend` (`flatpak --user`, universal across Debian/Fedora/Arch/NixOS/immutable)
//! 2. `YuzuRepoBackend` (signed Ed25519 `index.json` with `dev`/`beta`/`stable` channels)
//! 3. `DistroNativeBackend` (non-destructive `apt`, `dnf5`/`dnf`, `pacman` + optional `paru`/`yay`, NixOS safe read-only / opt-in `nix profile`)
//! 4. `AppImageBackend` (universal AppImage download + `~/Applications` integration)

use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow, bail};
use async_trait::async_trait;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::mpsc;

use crate::bundles::{ProjectedBundleInfo, project_app_bundle, remove_projected_bundle};
use crate::db::StoreDb;
use crate::distro::{command_exists, detect_distro};
use crate::flathub::FlathubClient;
use crate::model::{
    DistroFamily, InstallProgress, InstalledApp, PackageBackend, PackageSource, StoreAppSummary,
};
use crate::yuzu_repo::{YuzuRepoClient, entry_to_summary};

const FLATHUB_REPO_URL: &str = "https://dl.flathub.org/repo/flathub.flatpakrepo";

fn is_safe_pkg_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 180
        && !id.starts_with('-')
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b'+' | b'/'))
}

async fn emit(
    tx: &mpsc::Sender<InstallProgress>,
    app_id: &str,
    source: PackageSource,
    phase: &str,
    progress: f32,
    message: impl Into<String>,
    done: bool,
    error: Option<String>,
) {
    let _ = tx
        .send(InstallProgress {
            app_id: app_id.to_owned(),
            source,
            phase: phase.to_owned(),
            progress: progress.clamp(0.0, 1.0),
            message: message.into(),
            done,
            error,
        })
        .await;
}

/// Primary universal per-user Flatpak backend (`flatpak --user`).
pub struct FlatpakUserBackend {
    flathub: Arc<FlathubClient>,
}

impl FlatpakUserBackend {
    pub fn new(flathub: Arc<FlathubClient>) -> Self {
        Self { flathub }
    }

    pub async fn ensure_flathub_user(&self) -> Result<()> {
        let out = Command::new("flatpak")
            .args([
                "remote-add",
                "--user",
                "--if-not-exists",
                "flathub",
                FLATHUB_REPO_URL,
            ])
            .output()
            .await
            .context("configuring per-user flathub remote")?;
        if !out.status.success() {
            bail!(
                "flatpak remote-add failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            );
        }
        Ok(())
    }

    async fn run_flatpak_streamed(
        &self,
        args: &[&str],
        app_id: &str,
        phase: &str,
        tx: &mpsc::Sender<InstallProgress>,
    ) -> Result<()> {
        let mut child = Command::new("flatpak")
            .args(args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .context("spawning flatpak")?;

        if let Some(stdout) = child.stdout.take() {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(pct) = parse_percent(&line) {
                    emit(
                        tx,
                        app_id,
                        PackageSource::Flatpak,
                        phase,
                        pct,
                        line.trim(),
                        false,
                        None,
                    )
                    .await;
                }
            }
        }
        let status = child.wait().await?;
        if !status.success() {
            let mut err_buf = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                use tokio::io::AsyncReadExt;
                let _ = stderr.read_to_string(&mut err_buf).await;
            }
            bail!(
                "flatpak {} failed: {}",
                args.join(" "),
                err_buf.trim()
            );
        }
        Ok(())
    }
}

#[async_trait]
impl PackageBackend for FlatpakUserBackend {
    fn id(&self) -> &'static str {
        "flatpak-user"
    }

    fn source(&self) -> PackageSource {
        PackageSource::Flatpak
    }

    async fn is_available(&self) -> bool {
        command_exists("flatpak")
    }

    async fn search(&self, query: &str) -> Result<Vec<StoreAppSummary>> {
        self.flathub.search(query, 24).await
    }

    async fn list_installed(&self) -> Result<Vec<InstalledApp>> {
        if !self.is_available().await {
            return Ok(Vec::new());
        }
        let out = Command::new("flatpak")
            .args([
                "list",
                "--user",
                "--app",
                "--columns=application,name,version,size",
            ])
            .output()
            .await?;
        if !out.status.success() {
            return Ok(Vec::new());
        }
        let mut apps = Vec::new();
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            let cols: Vec<&str> = line.split('\t').collect();
            if cols.len() < 2 {
                continue;
            }
            let app_id = cols[0].trim().to_owned();
            let name = cols[1].trim().to_owned();
            let version = cols.get(2).map(|s| s.trim().to_owned()).unwrap_or_default();
            let exec_command = format!("flatpak run --user {app_id}");
            let icon = find_flatpak_icon(&app_id);
            let bundle_path = project_app_bundle(
                &ProjectedBundleInfo {
                    id: app_id.clone(),
                    name: name.clone(),
                    version: version.clone(),
                    source: PackageSource::Flatpak,
                    exec_command: exec_command.clone(),
                    flatpak_id: Some(app_id.clone()),
                    compat_id: None,
                    icon_path: icon.clone(),
                    permissions: vec!["files-and-folders".into()],
                },
                None,
            )
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();

            apps.push(InstalledApp {
                id: app_id.clone(),
                name,
                version,
                source: PackageSource::Flatpak,
                bundle_path,
                icon_path: icon,
                exec_command,
                flatpak_id: Some(app_id),
                compat_id: None,
                size_bytes: 0,
                update_available: None,
            });
        }
        Ok(apps)
    }

    async fn list_updates(&self) -> Result<Vec<(String, String)>> {
        if !self.is_available().await {
            return Ok(Vec::new());
        }
        let out = Command::new("flatpak")
            .args([
                "remote-ls",
                "--user",
                "--updates",
                "--app",
                "--columns=application,version",
            ])
            .output()
            .await?;
        if !out.status.success() {
            return Ok(Vec::new());
        }
        Ok(String::from_utf8_lossy(&out.stdout)
            .lines()
            .filter_map(|line| {
                let mut cols = line.split('\t');
                let id = cols.next()?.trim().to_owned();
                let ver = cols.next().unwrap_or("Latest").trim().to_owned();
                if id.is_empty() { None } else { Some((id, ver)) }
            })
            .collect())
    }

    async fn install(
        &self,
        app_id: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        if !is_safe_pkg_id(app_id) {
            bail!("invalid Flatpak app id: {app_id}");
        }
        emit(&tx, app_id, PackageSource::Flatpak, "prepare", 0.05, "Ensuring Flathub remote…", false, None).await;
        self.ensure_flathub_user().await?;
        emit(&tx, app_id, PackageSource::Flatpak, "downloading", 0.15, format!("Installing {app_id} via Flatpak (--user)…"), false, None).await;
        self.run_flatpak_streamed(
            &["install", "--user", "--noninteractive", "-y", "flathub", app_id],
            app_id,
            "installing",
            &tx,
        )
        .await?;

        let installed = self
            .list_installed()
            .await?
            .into_iter()
            .find(|a| a.id == app_id)
            .unwrap_or_else(|| InstalledApp {
                id: app_id.to_owned(),
                name: app_id.split('.').next_back().unwrap_or(app_id).to_owned(),
                version: "Latest".into(),
                source: PackageSource::Flatpak,
                bundle_path: String::new(),
                icon_path: find_flatpak_icon(app_id),
                exec_command: format!("flatpak run --user {app_id}"),
                flatpak_id: Some(app_id.to_owned()),
                compat_id: None,
                size_bytes: 0,
                update_available: None,
            });
        emit(&tx, app_id, PackageSource::Flatpak, "done", 1.0, "Installed", true, None).await;
        Ok(installed)
    }

    async fn update(
        &self,
        app_id: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        if !is_safe_pkg_id(app_id) {
            bail!("invalid Flatpak app id: {app_id}");
        }
        emit(&tx, app_id, PackageSource::Flatpak, "updating", 0.1, format!("Updating {app_id}…"), false, None).await;
        self.run_flatpak_streamed(
            &["update", "--user", "--noninteractive", "-y", app_id],
            app_id,
            "updating",
            &tx,
        )
        .await?;
        let updated = self
            .list_installed()
            .await?
            .into_iter()
            .find(|a| a.id == app_id)
            .ok_or_else(|| anyhow!("{app_id} not found after update"))?;
        emit(&tx, app_id, PackageSource::Flatpak, "done", 1.0, "Updated", true, None).await;
        Ok(updated)
    }

    async fn remove(&self, app_id: &str) -> Result<()> {
        if !is_safe_pkg_id(app_id) {
            bail!("invalid Flatpak app id: {app_id}");
        }
        let out = Command::new("flatpak")
            .args(["uninstall", "--user", "--noninteractive", "-y", app_id])
            .output()
            .await?;
        if !out.status.success() {
            bail!(
                "flatpak uninstall failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            );
        }
        remove_projected_bundle(app_id);
        Ok(())
    }
}

/// YuzuOS signed `.app` bundle repository (`dev` / `beta` / `stable` channels).
pub struct YuzuRepoBackend {
    db: Arc<StoreDb>,
    client: YuzuRepoClient,
}

impl YuzuRepoBackend {
    pub fn new(db: Arc<StoreDb>) -> Self {
        Self {
            db,
            client: YuzuRepoClient::new(),
        }
    }
}

#[async_trait]
impl PackageBackend for YuzuRepoBackend {
    fn id(&self) -> &'static str {
        "yuzu-repo"
    }

    fn source(&self) -> PackageSource {
        PackageSource::YuzuRepo
    }

    async fn is_available(&self) -> bool {
        true
    }

    async fn search(&self, query: &str) -> Result<Vec<StoreAppSummary>> {
        let index = self
            .client
            .fetch_index(&self.db.repo_url(), self.db.channel())
            .await?;
        let q = query.trim().to_ascii_lowercase();
        Ok(index
            .apps
            .into_iter()
            .filter(|a| {
                q.is_empty()
                    || a.name.to_ascii_lowercase().contains(&q)
                    || a.subtitle.to_ascii_lowercase().contains(&q)
                    || a.id.to_ascii_lowercase().contains(&q)
            })
            .map(entry_to_summary)
            .collect())
    }

    async fn list_installed(&self) -> Result<Vec<InstalledApp>> {
        Ok(crate::bundles::scan_unified_applications()
            .into_iter()
            .filter(|a| a.source == PackageSource::YuzuRepo)
            .collect())
    }

    async fn list_updates(&self) -> Result<Vec<(String, String)>> {
        let installed = self.list_installed().await?;
        if installed.is_empty() {
            return Ok(Vec::new());
        }
        let Ok(index) = self
            .client
            .fetch_index(&self.db.repo_url(), self.db.channel())
            .await
        else {
            return Ok(Vec::new());
        };
        let mut updates = Vec::new();
        for inst in installed {
            if let Some(remote) = index.apps.iter().find(|r| r.id == inst.id) {
                if remote.version != inst.version {
                    updates.push((inst.id, remote.version.clone()));
                }
            }
        }
        Ok(updates)
    }

    async fn install(
        &self,
        app_id: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        emit(&tx, app_id, PackageSource::YuzuRepo, "verifying", 0.1, "Verifying Ed25519 repository index…", false, None).await;
        let index = self
            .client
            .fetch_index(&self.db.repo_url(), self.db.channel())
            .await?;
        let entry = index
            .apps
            .into_iter()
            .find(|a| a.id == app_id)
            .ok_or_else(|| anyhow!("{app_id} not found in yuzu-repo ({})", self.db.channel().as_str()))?;

        emit(&tx, app_id, PackageSource::YuzuRepo, "downloading", 0.4, format!("Downloading {} {}…", entry.name, entry.version), false, None).await;
        let staging = self.db.dir().join("staging");
        let archive = self.client.download_verified_archive(&entry, &staging).await?;

        emit(&tx, app_id, PackageSource::YuzuRepo, "installing", 0.8, "Unpacking into ~/Applications…", false, None).await;
        let apps_dir = crate::bundles::user_applications_dir();
        tokio::fs::create_dir_all(&apps_dir).await?;
        let unpack = Command::new("tar")
            .args([
                "-xzf",
                &archive.to_string_lossy(),
                "-C",
                &apps_dir.to_string_lossy(),
            ])
            .output()
            .await?;
        if !unpack.status.success() {
            bail!(
                "unpacking {} failed: {}",
                entry.name,
                String::from_utf8_lossy(&unpack.stderr).trim()
            );
        }
        let bundle = project_app_bundle(
            &ProjectedBundleInfo {
                id: entry.id.clone(),
                name: entry.name.clone(),
                version: entry.version.clone(),
                source: PackageSource::YuzuRepo,
                exec_command: format!("yuzu-host {}", apps_dir.join(format!("{}.app", entry.name)).display()),
                flatpak_id: None,
                compat_id: None,
                icon_path: None,
                permissions: entry.permissions,
            },
            None,
        )?;
        emit(&tx, app_id, PackageSource::YuzuRepo, "done", 1.0, "Installed", true, None).await;
        Ok(InstalledApp {
            id: entry.id,
            name: entry.name,
            version: entry.version,
            source: PackageSource::YuzuRepo,
            bundle_path: bundle.to_string_lossy().into_owned(),
            icon_path: None,
            exec_command: format!("yuzu-host {}", bundle.display()),
            flatpak_id: None,
            compat_id: None,
            size_bytes: entry.size_bytes,
            update_available: None,
        })
    }

    async fn update(
        &self,
        app_id: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        self.install(app_id, tx).await
    }

    async fn remove(&self, app_id: &str) -> Result<()> {
        remove_projected_bundle(app_id);
        Ok(())
    }
}

/// Non-destructive distro-aware native adapter:
/// - Debian/Ubuntu: `apt` / `pkcon`
/// - Fedora: `dnf5` / `dnf` / `pkcon`
/// - Arch / CachyOS / EndeavourOS: `pacman` + optional non-root `paru`/`yay`
/// - NixOS: NEVER mutates `/etc/nixos`; allows opt-in isolated `nix profile install` only!
pub struct DistroNativeBackend;

#[async_trait]
impl PackageBackend for DistroNativeBackend {
    fn id(&self) -> &'static str {
        "distro-native"
    }

    fn source(&self) -> PackageSource {
        PackageSource::Native
    }

    async fn is_available(&self) -> bool {
        detect_distro().native_manager.is_some()
    }

    async fn search(&self, query: &str) -> Result<Vec<StoreAppSummary>> {
        if query.trim().is_empty() {
            return Ok(Vec::new());
        }
        let distro = detect_distro();
        match distro.family {
            DistroFamily::DebianUbuntu if command_exists("apt-cache") => {
                let out = Command::new("apt-cache")
                    .args(["search", "--", query])
                    .output()
                    .await?;
                Ok(String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .take(15)
                    .filter_map(|line| {
                        let (pkg, desc) = line.split_once(" - ")?;
                        Some(native_summary(pkg.trim(), desc.trim(), "Debian/Ubuntu Repo"))
                    })
                    .collect())
            }
            DistroFamily::Arch if command_exists("pacman") => {
                let out = Command::new("pacman")
                    .args(["-Ss", "--", query])
                    .output()
                    .await?;
                let mut res = Vec::new();
                let text = String::from_utf8_lossy(&out.stdout);
                let mut lines = text.lines();
                while let Some(header) = lines.next() {
                    if header.starts_with(' ') {
                        continue;
                    }
                    let desc = lines.next().unwrap_or("").trim();
                    let pkg = header
                        .split_whitespace()
                        .next()
                        .and_then(|s| s.split('/').next_back())
                        .unwrap_or("");
                    if !pkg.is_empty() {
                        res.push(native_summary(pkg, desc, "Arch / CachyOS Repo"));
                    }
                    if res.len() >= 15 {
                        break;
                    }
                }
                Ok(res)
            }
            DistroFamily::Fedora if command_exists("dnf5") || command_exists("dnf") => {
                let bin = if command_exists("dnf5") { "dnf5" } else { "dnf" };
                let out = Command::new(bin)
                    .args(["search", "-q", query])
                    .output()
                    .await?;
                Ok(String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .filter_map(|l| {
                        let (pkg, desc) = l.split_once(':')?;
                        let name = pkg.split('.').next()?.trim();
                        Some(native_summary(name, desc.trim(), "Fedora Repo"))
                    })
                    .take(15)
                    .collect())
            }
            _ => Ok(Vec::new()),
        }
    }

    async fn list_installed(&self) -> Result<Vec<InstalledApp>> {
        Ok(crate::bundles::scan_unified_applications()
            .into_iter()
            .filter(|a| a.source == PackageSource::Native)
            .collect())
    }

    async fn list_updates(&self) -> Result<Vec<(String, String)>> {
        // OS package updates belong strictly in Settings -> General -> Software Update!
        Ok(Vec::new())
    }

    async fn install(
        &self,
        pkg: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        if !is_safe_pkg_id(pkg) {
            bail!("invalid native package name: {pkg}");
        }
        let distro = detect_distro();
        emit(&tx, pkg, PackageSource::Native, "installing", 0.25, format!("Installing native package {pkg}…"), false, None).await;

        let out = match distro.family {
            DistroFamily::Nixos => {
                // Strictly declarative-safe: NEVER touch /etc/nixos/configuration.nix!
                Command::new("nix")
                    .args(["profile", "install", &format!("nixpkgs#{pkg}")])
                    .output()
                    .await?
            }
            DistroFamily::Arch => {
                if let Some(helper) = distro.aur_helper {
                    // Non-root AUR helper when present.
                    Command::new(helper)
                        .args(["-S", "--needed", "--noconfirm", pkg])
                        .output()
                        .await?
                } else {
                    Command::new("pkexec")
                        .args(["pacman", "-S", "--needed", "--noconfirm", pkg])
                        .output()
                        .await?
                }
            }
            DistroFamily::Fedora => {
                if command_exists("pkcon") {
                    Command::new("pkcon")
                        .args(["install", "-y", pkg])
                        .output()
                        .await?
                } else {
                    let bin = if command_exists("dnf5") { "dnf5" } else { "dnf" };
                    Command::new("pkexec")
                        .args([bin, "install", "-y", pkg])
                        .output()
                        .await?
                }
            }
            DistroFamily::DebianUbuntu => {
                if command_exists("pkcon") {
                    Command::new("pkcon")
                        .args(["install", "-y", pkg])
                        .output()
                        .await?
                } else {
                    Command::new("pkexec")
                        .args(["apt-get", "install", "-y", pkg])
                        .output()
                        .await?
                }
            }
            _ => bail!("no supported native package manager detected on {}", distro.pretty_name),
        };

        if !out.status.success() {
            bail!(
                "native install of {pkg} failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            );
        }

        let bundle = project_app_bundle(
            &ProjectedBundleInfo {
                id: format!("native.{pkg}"),
                name: pkg.to_owned(),
                version: "System".into(),
                source: PackageSource::Native,
                exec_command: pkg.to_owned(),
                flatpak_id: None,
                compat_id: None,
                icon_path: None,
                permissions: vec!["files-and-folders".into()],
            },
            None,
        )?;
        emit(&tx, pkg, PackageSource::Native, "done", 1.0, "Installed", true, None).await;

        Ok(InstalledApp {
            id: format!("native.{pkg}"),
            name: pkg.to_owned(),
            version: "System".into(),
            source: PackageSource::Native,
            bundle_path: bundle.to_string_lossy().into_owned(),
            icon_path: None,
            exec_command: pkg.to_owned(),
            flatpak_id: None,
            compat_id: None,
            size_bytes: 0,
            update_available: None,
        })
    }

    async fn update(
        &self,
        pkg: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        self.install(pkg, tx).await
    }

    async fn remove(&self, pkg: &str) -> Result<()> {
        let clean = pkg.strip_prefix("native.").unwrap_or(pkg);
        if !is_safe_pkg_id(clean) {
            bail!("invalid package name: {pkg}");
        }
        let distro = detect_distro();
        let out = match distro.family {
            DistroFamily::Nixos => {
                Command::new("nix")
                    .args(["profile", "remove", clean])
                    .output()
                    .await?
            }
            DistroFamily::Arch => {
                Command::new("pkexec")
                    .args(["pacman", "-R", "--noconfirm", clean])
                    .output()
                    .await?
            }
            DistroFamily::Fedora => {
                let bin = if command_exists("dnf5") { "dnf5" } else { "dnf" };
                Command::new("pkexec")
                    .args([bin, "remove", "-y", clean])
                    .output()
                    .await?
            }
            DistroFamily::DebianUbuntu => {
                Command::new("pkexec")
                    .args(["apt-get", "remove", "-y", clean])
                    .output()
                    .await?
            }
            _ => bail!("unsupported native removal on {}", distro.pretty_name),
        };
        if !out.status.success() {
            bail!(
                "native remove failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            );
        }
        remove_projected_bundle(pkg);
        Ok(())
    }
}

/// Universal AppImage manager: downloads, sets +x, extracts icon, integrates into `~/Applications`.
pub struct AppImageBackend {
    http: reqwest::Client,
}

impl AppImageBackend {
    pub fn new() -> Self {
        Self {
            http: reqwest::Client::new(),
        }
    }

    pub async fn install_from_url(
        &self,
        app_id: &str,
        name: &str,
        url: &str,
        tx: mpsc::Sender<InstallProgress>,
    ) -> Result<InstalledApp> {
        emit(&tx, app_id, PackageSource::Appimage, "downloading", 0.2, format!("Downloading AppImage for {name}…"), false, None).await;
        let bytes = self.http.get(url).send().await?.error_for_status()?.bytes().await?;
        let apps_dir = crate::bundles::user_applications_dir();
        let store_dir = apps_dir.join(".appimages");
        tokio::fs::create_dir_all(&store_dir).await?;
        let dest = store_dir.join(format!("{name}.AppImage"));
        tokio::fs::write(&dest, &bytes).await?;
        std::fs::set_permissions(&dest, std::fs::Permissions::from_mode(0o755))?;

        let exec_command = format!("\"{}\"", dest.display());
        let bundle = project_app_bundle(
            &ProjectedBundleInfo {
                id: app_id.to_owned(),
                name: name.to_owned(),
                version: "AppImage".into(),
                source: PackageSource::Appimage,
                exec_command: exec_command.clone(),
                flatpak_id: None,
                compat_id: None,
                icon_path: None,
                permissions: vec!["files-and-folders".into()],
            },
            None,
        )?;
        emit(&tx, app_id, PackageSource::Appimage, "done", 1.0, "Installed", true, None).await;

        Ok(InstalledApp {
            id: app_id.to_owned(),
            name: name.to_owned(),
            version: "AppImage".into(),
            source: PackageSource::Appimage,
            bundle_path: bundle.to_string_lossy().into_owned(),
            icon_path: None,
            exec_command,
            flatpak_id: None,
            compat_id: None,
            size_bytes: bytes.len() as u64,
            update_available: None,
        })
    }
}

fn find_flatpak_icon(app_id: &str) -> Option<String> {
    let home = std::env::var("HOME").ok()?;
    let base = PathBuf::from(home).join(".local/share/flatpak/exports/share/icons/hicolor");
    for size in ["128x128", "256x256", "scalable", "64x64"] {
        for ext in ["png", "svg"] {
            let candidate = base.join(size).join("apps").join(format!("{app_id}.{ext}"));
            if candidate.is_file() {
                return Some(candidate.to_string_lossy().into_owned());
            }
        }
    }
    None
}

fn parse_percent(line: &str) -> Option<f32> {
    let idx = line.find('%')?;
    let start = line[..idx]
        .rfind(|c: char| !c.is_ascii_digit())
        .map(|i| i + 1)
        .unwrap_or(0);
    let num: f32 = line[start..idx].parse().ok()?;
    Some((num / 100.0).clamp(0.0, 1.0))
}

fn native_summary(pkg: &str, desc: &str, publisher: &str) -> StoreAppSummary {
    StoreAppSummary {
        id: format!("native.{pkg}"),
        name: pkg.to_owned(),
        subtitle: desc.to_owned(),
        publisher: publisher.to_owned(),
        verified: true,
        icon_url: None,
        composited_icon_path: None,
        categories: vec!["Utility".into()],
        section: "discover".into(),
        source: PackageSource::Native,
        available_sources: vec![PackageSource::Auto, PackageSource::Native],
        compatibility: crate::model::CompatibilityTier::NativeLinux,
        version: "Repo".into(),
        size_bytes: 0,
        rating: 0.0,
        review_count: 0,
        installed: false,
        update_available: None,
        permissions: vec!["files-and-folders".into()],
        flatpak_id: None,
        native_pkg: Some(pkg.to_owned()),
        recipe_id: None,
        nix_attr: Some(pkg.to_owned()),
        license: "Distro Package".into(),
        homepage: None,
        screenshots: Vec::new(),
        description: desc.to_owned(),
        releases: Vec::new(),
        bundle_path: None,
    }
}
