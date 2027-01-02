// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `MusicProvider` implementation and catalog mapping for `rsnra.link`.

use std::collections::HashSet;

use anyhow::{Result, anyhow};
use async_trait::async_trait;
use serde::Deserialize;

use crate::models::{
    CatalogBundle, MusicAlbum, MusicArtist, MusicConcert, MusicSocialLink, MusicSource, MusicTrack,
    ProviderStatus,
};
use crate::providers::MusicProvider;

use super::RsnraProvider;
use super::types::{
    ArtistApi, ArtistDetailApi, ConcertApi, ProjectedTrackApi, ReleaseApi, TrackApi,
    quality_from_url,
};

impl RsnraProvider {
    pub(crate) fn map_artist(&self, a: ArtistApi, concerts: Vec<MusicConcert>) -> MusicArtist {
        let social_links = a
            .social_links
            .as_deref()
            .and_then(|s| serde_json::from_str::<Vec<MusicSocialLink>>(s).ok())
            .unwrap_or_default();
        let genres = a
            .genres
            .as_deref()
            .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
            .unwrap_or_default();
        let merch_url = social_links
            .iter()
            .find(|l| {
                let low = l.label.to_ascii_lowercase();
                low.contains("merch")
                    || low.contains("shop")
                    || low.contains("store")
                    || l.icon == "bandcamp"
            })
            .map(|l| l.url.clone())
            .or_else(|| a.website_url.clone());
        MusicArtist {
            id: format!("rsnra:artist:{}", a.slug),
            source: MusicSource::Rsnra,
            source_id: a.id.to_string(),
            name: a.name,
            slug: Some(a.slug.clone()),
            bio: a.bio,
            avatar_url: self.resolve_asset_url(a.avatar_url.as_deref()),
            profile_url: Some(format!("{}/{}", self.web_base, a.slug)),
            merch_url,
            genres,
            social_links,
            concerts,
        }
    }

    pub(crate) fn map_projected_track(
        &self,
        t: ProjectedTrackApi,
        saved: &HashSet<i64>,
    ) -> MusicTrack {
        let stream = self.resolve_asset_url(t.audio_url.as_deref());
        let quality = quality_from_url(stream.as_deref());
        MusicTrack {
            id: format!("rsnra:track:{}", t.id),
            source: MusicSource::Rsnra,
            source_id: t.id.to_string(),
            title: t.title,
            artist: t.artist_name,
            artist_id: Some(format!("rsnra:artist:{}", t.artist_slug)),
            artist_slug: Some(t.artist_slug.clone()),
            album: t.release_title,
            album_id: Some(format!("rsnra:release:{}", t.release_id)),
            track_number: t.number,
            disc_number: 1,
            duration_ms: 0,
            artwork_url: self.resolve_asset_url(t.cover_url.as_deref()),
            stream_url: stream,
            local_path: None,
            quality_badge: Some(quality),
            sample_rate_hz: None,
            bit_depth: None,
            bitrate_kbps: Some(320),
            replay_gain_db: None,
            genre: None,
            year: None,
            liked: saved.contains(&t.id),
            downloaded: false,
            lyrics_offset_ms: 0,
            external_url: Some(format!(
                "{}/{}/{}",
                self.web_base,
                t.artist_slug,
                t.release_slug.unwrap_or_else(|| t.release_id.to_string())
            )),
            rsnra_track_id: Some(t.id),
            rsnra_release_id: Some(t.release_id),
            rsnra_artist_id: Some(t.artist_id),
        }
    }

    pub(crate) fn map_release(
        &self,
        rel: ReleaseApi,
        artist_name: &str,
        artist_slug: &str,
        artist_id: Option<i64>,
        saved: &HashSet<i64>,
    ) -> MusicAlbum {
        let cover = self.resolve_asset_url(
            rel.custom_cover_url
                .as_deref()
                .or(rel.cover_url.as_deref()),
        );
        let rel_url = format!(
            "{}/{}/{}",
            self.web_base,
            artist_slug,
            rel.slug.clone().unwrap_or_else(|| rel.id.to_string())
        );
        let year = rel.release_date.get(..4).and_then(|y| y.parse().ok());
        let tracks = rel
            .tracks
            .unwrap_or_default()
            .into_iter()
            .map(|tr| {
                let audio =
                    self.resolve_asset_url(tr.audio_url.as_deref().or(rel.audio_url.as_deref()));
                let q = quality_from_url(audio.as_deref());
                MusicTrack {
                    id: format!("rsnra:track:{}", tr.id),
                    source: MusicSource::Rsnra,
                    source_id: tr.id.to_string(),
                    title: tr.title,
                    artist: artist_name.to_owned(),
                    artist_id: Some(format!("rsnra:artist:{artist_slug}")),
                    artist_slug: Some(artist_slug.to_owned()),
                    album: rel.title.clone(),
                    album_id: Some(format!("rsnra:release:{}", rel.id)),
                    track_number: tr.number,
                    disc_number: 1,
                    duration_ms: 0,
                    artwork_url: cover.clone(),
                    stream_url: audio,
                    local_path: None,
                    quality_badge: Some(q),
                    sample_rate_hz: None,
                    bit_depth: None,
                    bitrate_kbps: Some(320),
                    replay_gain_db: None,
                    genre: None,
                    year,
                    liked: saved.contains(&tr.id),
                    downloaded: false,
                    lyrics_offset_ms: tr.lyrics_offset_ms.unwrap_or(0),
                    external_url: Some(rel_url.clone()),
                    rsnra_track_id: Some(tr.id),
                    rsnra_release_id: Some(rel.id),
                    rsnra_artist_id: artist_id.or(rel.artist_id),
                }
            })
            .collect();
        MusicAlbum {
            id: format!("rsnra:release:{}", rel.id),
            source: MusicSource::Rsnra,
            source_id: rel.id.to_string(),
            title: rel.title,
            artist: artist_name.to_owned(),
            artist_slug: Some(artist_slug.to_owned()),
            release_type: Some(rel.r#type),
            release_date: Some(rel.release_date),
            artwork_url: cover,
            genres: Vec::new(),
            tracks,
            external_url: Some(rel_url),
        }
    }
}

#[async_trait]
impl MusicProvider for RsnraProvider {
    fn source(&self) -> MusicSource {
        MusicSource::Rsnra
    }

    fn status(&self) -> ProviderStatus {
        let st = self.auth.read().unwrap();
        let account_label = st.profile.as_ref().map(|p| {
            p.display_name
                .clone()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| p.email.clone())
        });
        ProviderStatus {
            source: MusicSource::Rsnra,
            name: "rsnra.link".into(),
            connected: true,
            default_pinned: true,
            account_label,
            detail: Some(if st.token.is_some() {
                "Signed in · Library & Playlists synced".into()
            } else {
                "Connected by default · Public Catalog & My Wave".into()
            }),
        }
    }

    async fn home(&self) -> Result<CatalogBundle> {
        #[derive(Deserialize)]
        struct ArtistsResp {
            data: Vec<ArtistApi>,
        }
        #[derive(Deserialize)]
        struct LatestResp {
            data: Vec<ProjectedTrackApi>,
        }
        let (artists_res, tracks_res) = tokio::join!(
            self.http.get(format!("{}/artists", self.api_base)).send(),
            self.http
                .get(format!("{}/releases/tracks/latest?limit=48", self.api_base))
                .send()
        );
        let saved = self.auth.read().unwrap().saved_ids.clone();
        let artists: Vec<MusicArtist> = match artists_res {
            Ok(r) if r.status().is_success() => r
                .json::<ArtistsResp>()
                .await
                .map(|b| {
                    b.data
                        .into_iter()
                        .filter(|a| a.is_public.unwrap_or(true))
                        .map(|a| self.map_artist(a, Vec::new()))
                        .collect()
                })
                .unwrap_or_default(),
            _ => Vec::new(),
        };
        let tracks: Vec<MusicTrack> = match tracks_res {
            Ok(r) if r.status().is_success() => r
                .json::<LatestResp>()
                .await
                .map(|b| {
                    b.data
                        .into_iter()
                        .map(|t| self.map_projected_track(t, &saved))
                        .collect()
                })
                .unwrap_or_default(),
            _ => Vec::new(),
        };

        let mut seen = HashSet::new();
        let mut albums = Vec::new();
        for t in &tracks {
            if let Some(ref aid) = t.album_id
                && seen.insert(aid.clone())
            {
                let rel_tracks = tracks
                    .iter()
                    .filter(|c| c.album_id.as_deref() == Some(aid.as_str()))
                    .cloned()
                    .collect();
                albums.push(MusicAlbum {
                    id: aid.clone(),
                    source: MusicSource::Rsnra,
                    source_id: t.rsnra_release_id.unwrap_or_default().to_string(),
                    title: t.album.clone(),
                    artist: t.artist.clone(),
                    artist_slug: t.artist_slug.clone(),
                    release_type: Some("release".into()),
                    release_date: None,
                    artwork_url: t.artwork_url.clone(),
                    genres: Vec::new(),
                    tracks: rel_tracks,
                    external_url: t.external_url.clone(),
                });
            }
        }
        let playlists = self.fetch_user_playlists().await;
        Ok(CatalogBundle {
            tracks,
            albums,
            artists,
            playlists,
        })
    }

    async fn search(&self, query: &str, limit: usize) -> Result<CatalogBundle> {
        let q = query.trim().to_ascii_lowercase();
        let mut home = self.home().await?;
        if q.is_empty() {
            return Ok(home);
        }
        home.tracks.retain(|t| {
            t.title.to_ascii_lowercase().contains(&q)
                || t.artist.to_ascii_lowercase().contains(&q)
                || t.album.to_ascii_lowercase().contains(&q)
        });
        home.tracks.truncate(limit);
        home.albums.retain(|a| {
            a.title.to_ascii_lowercase().contains(&q) || a.artist.to_ascii_lowercase().contains(&q)
        });
        home.albums.truncate(limit);
        home.artists.retain(|a| a.name.to_ascii_lowercase().contains(&q));
        home.artists.truncate(limit);
        Ok(home)
    }

    async fn artist(&self, slug: &str) -> Result<(MusicArtist, Vec<MusicAlbum>, Vec<MusicTrack>)> {
        #[derive(Deserialize)]
        struct DetailResp {
            data: ArtistDetailApi,
        }
        #[derive(Deserialize)]
        struct ConcertsResp {
            data: Vec<ConcertApi>,
        }
        let clean = slug.strip_prefix("rsnra:artist:").unwrap_or(slug);
        let detail: DetailResp = self
            .http
            .get(format!("{}/artists/{}", self.api_base, urlencoding::encode(clean)))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let concerts = match self
            .http
            .get(format!(
                "{}/concerts/artist/{}?upcoming=true",
                self.api_base, detail.data.artist.id
            ))
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => r
                .json::<ConcertsResp>()
                .await
                .map(|c| {
                    c.data
                        .into_iter()
                        .map(|x| MusicConcert {
                            id: x.id.to_string(),
                            title: x.title,
                            venue_name: x.venue_name,
                            city: x.city,
                            country: x.country,
                            starts_at: x.starts_at,
                            ticket_url: x.ticket_url,
                        })
                        .collect()
                })
                .unwrap_or_default(),
            _ => Vec::new(),
        };
        let saved = self.auth.read().unwrap().saved_ids.clone();
        let artist_name = detail.data.artist.name.clone();
        let artist_slug = detail.data.artist.slug.clone();
        let artist_id = detail.data.artist.id;
        let artist = self.map_artist(detail.data.artist, concerts);
        let g = detail.data.releases;
        let mut albums = Vec::new();
        let mut tracks = Vec::new();
        for rel in g
            .albums
            .into_iter()
            .chain(g.eps)
            .chain(g.singles)
            .chain(g.featuring)
        {
            let alb = self.map_release(rel, &artist_name, &artist_slug, Some(artist_id), &saved);
            tracks.extend(alb.tracks.clone());
            albums.push(alb);
        }
        Ok((artist, albums, tracks))
    }

    async fn album(&self, id_or_slug: &str) -> Result<MusicAlbum> {
        #[derive(Deserialize)]
        struct Resp {
            data: ReleaseApi,
        }
        let clean = id_or_slug.strip_prefix("rsnra:release:").unwrap_or(id_or_slug);
        let resp: Resp = self
            .http
            .get(format!("{}/releases/{}", self.api_base, urlencoding::encode(clean)))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let saved = self.auth.read().unwrap().saved_ids.clone();
        let name = resp
            .data
            .artist_name
            .clone()
            .unwrap_or_else(|| "Unknown".into());
        let slug = resp
            .data
            .artist_slug
            .clone()
            .unwrap_or_else(|| "artist".into());
        Ok(self.map_release(resp.data, &name, &slug, None, &saved))
    }

    async fn resolve_stream_url(&self, track: &MusicTrack) -> Result<String> {
        if let Some(ref url) = track.stream_url
            && !url.is_empty()
        {
            return Ok(url.clone());
        }
        if let Some(id) = track.rsnra_track_id {
            #[derive(Deserialize)]
            struct TrackResp {
                data: TrackApi,
            }
            let resp: TrackResp = self
                .http
                .get(format!("{}/releases/tracks/{id}", self.api_base))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if let Some(url) = self.resolve_asset_url(resp.data.audio_url.as_deref()) {
                return Ok(url);
            }
        }
        Err(anyhow!("rsnra.link track {} has no audio stream URL", track.title))
    }
}
