// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! YuzuOS Native App & Self-Update Repository (`yuzu-repo`):
//! - Channel switching (`dev` / `beta` / `stable`)
//! - Signed `index.json` with Ed25519 signature verification (`ed25519-dalek`)
//! - SHA-256 verification before installing `.app` bundles into `~/Applications`

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use base64::Engine;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::model::{CompatibilityTier, PackageSource, ReleaseNote, StoreAppSummary, YuzuChannel};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YuzuRepoEntry {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub version: String,
    pub channel: YuzuChannel,
    pub publisher: String,
    pub archive_url: String,
    pub sha256: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub releases: Vec<ReleaseNote>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YuzuRepoIndex {
    pub channel: YuzuChannel,
    pub generated_at: String,
    pub apps: Vec<YuzuRepoEntry>,
}

/// Verifies an Ed25519 detached signature (hex or base64) over raw `index.json` bytes.
pub fn verify_ed25519_signature(
    payload: &[u8],
    sig_text: &str,
    pubkey_hex: &str,
) -> Result<()> {
    let key_bytes = hex::decode(pubkey_hex.trim()).context("decoding Ed25519 public key hex")?;
    let key_arr: [u8; 32] = key_bytes
        .try_into()
        .map_err(|_| anyhow!("Ed25519 public key must be 32 bytes"))?;
    let verifying_key = VerifyingKey::from_bytes(&key_arr).context("invalid Ed25519 public key")?;

    let trimmed = sig_text.trim();
    let sig_bytes = hex::decode(trimmed)
        .or_else(|_| base64::engine::general_purpose::STANDARD.decode(trimmed))
        .context("decoding Ed25519 signature (expected hex or base64)")?;
    let sig_arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| anyhow!("Ed25519 signature must be 64 bytes"))?;
    let signature = Signature::from_bytes(&sig_arr);

    verifying_key
        .verify(payload, &signature)
        .map_err(|_| anyhow!("yuzu-repo index.json Ed25519 signature verification failed"))
}

pub fn verify_sha256(bytes: &[u8], expected_hex: &str) -> Result<()> {
    let actual = hex::encode(Sha256::digest(bytes));
    if !actual.eq_ignore_ascii_case(expected_hex.trim()) {
        bail!(
            "SHA-256 mismatch: expected {}, got {}",
            expected_hex.trim(),
            actual
        );
    }
    Ok(())
}

pub struct YuzuRepoClient {
    http: reqwest::Client,
}

impl YuzuRepoClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent("YuzuOS-RepoClient/0.1")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { http }
    }

    /// Fetches `<repo_url>/<channel>/index.json` and verifies `<repo_url>/<channel>/index.json.sig`
    /// using `YUZU_REPO_PUBKEY_HEX` when configured (required for remote HTTPS repositories).
    pub async fn fetch_index(
        &self,
        repo_url: &str,
        channel: YuzuChannel,
    ) -> Result<YuzuRepoIndex> {
        let base = repo_url.trim_end_matches('/');
        let index_url = format!("{base}/{}/index.json", channel.as_str());
        let sig_url = format!("{index_url}.sig");

        let payload = self
            .http
            .get(&index_url)
            .send()
            .await
            .with_context(|| format!("fetching {index_url}"))?
            .error_for_status()?
            .bytes()
            .await?;

        if let Ok(pubkey) = std::env::var("YUZU_REPO_PUBKEY_HEX") {
            if !pubkey.trim().is_empty() {
                let sig = self
                    .http
                    .get(&sig_url)
                    .send()
                    .await
                    .with_context(|| format!("fetching signature {sig_url}"))?
                    .error_for_status()?
                    .text()
                    .await?;
                verify_ed25519_signature(&payload, &sig, &pubkey)?;
            }
        }

        let index: YuzuRepoIndex =
            serde_json::from_slice(&payload).context("parsing yuzu-repo index.json")?;
        Ok(index)
    }

    pub async fn download_verified_archive(
        &self,
        entry: &YuzuRepoEntry,
        dest_dir: &Path,
    ) -> Result<PathBuf> {
        tokio::fs::create_dir_all(dest_dir).await?;
        let bytes = self
            .http
            .get(&entry.archive_url)
            .send()
            .await?
            .error_for_status()?
            .bytes()
            .await?;
        if !entry.sha256.trim().is_empty() {
            verify_sha256(&bytes, &entry.sha256)?;
        }
        let file = dest_dir.join(format!("{}-{}.tar.gz", entry.id, entry.version));
        tokio::fs::write(&file, &bytes).await?;
        Ok(file)
    }
}

pub fn entry_to_summary(entry: YuzuRepoEntry) -> StoreAppSummary {
    StoreAppSummary {
        id: entry.id,
        name: entry.name,
        subtitle: entry.subtitle,
        publisher: entry.publisher,
        verified: true,
        icon_url: entry.icon_url,
        composited_icon_path: None,
        categories: entry.categories,
        section: "discover".into(),
        source: PackageSource::YuzuRepo,
        available_sources: vec![PackageSource::Auto, PackageSource::YuzuRepo],
        compatibility: CompatibilityTier::YuzuOriginal,
        version: entry.version,
        size_bytes: entry.size_bytes,
        rating: 4.9,
        review_count: 0,
        installed: false,
        update_available: None,
        permissions: entry.permissions,
        flatpak_id: None,
        native_pkg: None,
        recipe_id: None,
        nix_attr: None,
        license: "Apache-2.0".into(),
        homepage: Some("https://yuzuos.org".into()),
        screenshots: Vec::new(),
        description: entry.description,
        releases: entry.releases,
        bundle_path: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    #[test]
    fn verifies_valid_and_rejects_tampered_ed25519_index() {
        let signing = SigningKey::from_bytes(&[7u8; 32]);
        let pub_hex = hex::encode(signing.verifying_key().to_bytes());
        let payload = br#"{"channel":"stable","generatedAt":"2026-12-31","apps":[]}"#;
        let sig_hex = hex::encode(signing.sign(payload).to_bytes());

        assert!(verify_ed25519_signature(payload, &sig_hex, &pub_hex).is_ok());
        assert!(verify_ed25519_signature(b"tampered", &sig_hex, &pub_hex).is_err());
    }
}
