// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Unified `MusicProvider` trait and cross-source catalog aggregator.
//! `rsnra.link` is always pinned first and active out-of-the-box with zero login wall.

pub mod local;
pub mod rsnra;
pub mod spotify;
pub mod subsonic;
pub mod web_sources;

use anyhow::Result;
use async_trait::async_trait;

use crate::models::{
    CatalogBundle, MusicAlbum, MusicArtist, MusicSource, MusicTrack, ProviderStatus,
};

#[async_trait]
#[allow(dead_code)]
pub trait MusicProvider: Send + Sync {
    fn source(&self) -> MusicSource;
    fn status(&self) -> ProviderStatus;
    async fn home(&self) -> Result<CatalogBundle>;
    async fn search(&self, query: &str, limit: usize) -> Result<CatalogBundle>;
    async fn artist(&self, id_or_slug: &str) -> Result<(MusicArtist, Vec<MusicAlbum>, Vec<MusicTrack>)>;
    async fn album(&self, id_or_slug: &str) -> Result<MusicAlbum>;
    async fn resolve_stream_url(&self, track: &MusicTrack) -> Result<String>;
}
