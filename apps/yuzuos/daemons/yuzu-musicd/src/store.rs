// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Persistent SQLite library (FTS5 full-text search, cross-source playlists, offline audio cache
//! index, EQ/engine preferences) and AES-256-GCM encrypted credentials store (`~/.local/share/yuzu-musicd/`).

use std::fs::{self, File, OpenOptions};
use std::io::Write as _;
use std::os::unix::fs::OpenOptionsExt as _;
use std::path::{Path, PathBuf};

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use anyhow::{Context, Result, anyhow};
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use rand::RngCore;
use rusqlite::{Connection, OptionalExtension, params};

use crate::models::{EqConfig, MusicPlaylist, MusicSource, MusicTrack};

pub struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    pub fn acquire(dir: &Path) -> Result<Self> {
        fs::create_dir_all(dir)?;
        let path = dir.join("musicd.lock");
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)?;
        #[cfg(unix)]
        {
            use std::os::unix::io::AsRawFd;
            let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
            if rc != 0 {
                return Err(anyhow!("another yuzu-musicd instance holds {}", path.display()));
            }
        }
        Ok(Self { _file: file })
    }
}

pub struct MusicStore {
    conn: Connection,
    #[allow(dead_code)]
    data_dir: PathBuf,
    cache_dir: PathBuf,
    key: [u8; 32],
}

impl MusicStore {
    pub fn default_data_dir() -> PathBuf {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME")
            && !xdg.trim().is_empty()
        {
            return PathBuf::from(xdg).join("yuzu-musicd");
        }
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        PathBuf::from(home).join(".local/share/yuzu-musicd")
    }

    pub fn default_cache_dir() -> PathBuf {
        if let Ok(xdg) = std::env::var("XDG_CACHE_HOME")
            && !xdg.trim().is_empty()
        {
            return PathBuf::from(xdg).join("yuzu-musicd");
        }
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        PathBuf::from(home).join(".cache/yuzu-musicd")
    }

    pub fn open(data_dir: PathBuf, cache_dir: PathBuf) -> Result<Self> {
        fs::create_dir_all(&data_dir)?;
        fs::create_dir_all(&cache_dir)?;
        let key = load_or_create_key(&data_dir.join("master.key"))?;
        let conn = Connection::open(data_dir.join("library.db"))?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS kv (
                k TEXT PRIMARY KEY,
                v TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                genre TEXT NOT NULL DEFAULT '',
                liked INTEGER NOT NULL DEFAULT 0,
                downloaded INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER NOT NULL,
                payload_json TEXT NOT NULL
             );
             CREATE VIRTUAL TABLE IF NOT EXISTS tracks_fts USING fts5(
                id UNINDEXED,
                title,
                artist,
                album,
                genre
             );
             CREATE TABLE IF NOT EXISTS playlists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                artwork_url TEXT,
                created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS playlist_tracks (
                playlist_id TEXT NOT NULL,
                position INTEGER NOT NULL,
                track_id TEXT NOT NULL,
                track_json TEXT NOT NULL,
                PRIMARY KEY (playlist_id, position)
             );
             CREATE TABLE IF NOT EXISTS cache_files (
                track_id TEXT PRIMARY KEY,
                file_path TEXT NOT NULL,
                bytes INTEGER NOT NULL,
                cached_at INTEGER NOT NULL
             );",
        )?;
        Ok(Self {
            conn,
            data_dir,
            cache_dir,
            key,
        })
    }

    #[allow(dead_code)]
    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }

    pub fn get_kv(&self, key: &str) -> Option<String> {
        self.conn
            .query_row("SELECT v FROM kv WHERE k = ?1", [key], |r| r.get(0))
            .optional()
            .ok()
            .flatten()
    }

    pub fn set_kv(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO kv(k, v) VALUES(?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
            params![key, value],
        )?;
        Ok(())
    }

    /// Stores a secret encrypted with AES-256-GCM under the local user's 0600 master key.
    pub fn set_secret(&self, name: &str, plaintext: &str) -> Result<()> {
        let cipher = Aes256Gcm::new_from_slice(&self.key).map_err(|e| anyhow!("{e}"))?;
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let ct = cipher
            .encrypt(Nonce::from_slice(&nonce_bytes), plaintext.as_bytes())
            .map_err(|e| anyhow!("encrypt secret: {e}"))?;
        let mut blob = Vec::with_capacity(12 + ct.len());
        blob.extend_from_slice(&nonce_bytes);
        blob.extend_from_slice(&ct);
        self.set_kv(&format!("secret:{name}"), &B64.encode(blob))
    }

    pub fn get_secret(&self, name: &str) -> Option<String> {
        let raw = self.get_kv(&format!("secret:{name}"))?;
        let blob = B64.decode(raw).ok()?;
        if blob.len() < 13 {
            return None;
        }
        let cipher = Aes256Gcm::new_from_slice(&self.key).ok()?;
        let pt = cipher
            .decrypt(Nonce::from_slice(&blob[..12]), &blob[12..])
            .ok()?;
        String::from_utf8(pt).ok()
    }

    pub fn delete_secret(&self, name: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM kv WHERE k = ?1", [format!("secret:{name}")])?;
        Ok(())
    }

    pub fn load_eq(&self) -> EqConfig {
        self.get_kv("eq_config")
            .and_then(|v| serde_json::from_str(&v).ok())
            .unwrap_or_default()
    }

    pub fn save_eq(&self, eq: &EqConfig) -> Result<()> {
        self.set_kv("eq_config", &serde_json::to_string(eq)?)
    }

    pub fn upsert_track(&self, track: &MusicTrack) -> Result<()> {
        let now = chrono::Utc::now().timestamp_millis();
        let json = serde_json::to_string(track)?;
        let genre = track.genre.as_deref().unwrap_or("");
        self.conn.execute(
            "INSERT INTO tracks(id, source, title, artist, album, genre, liked, downloaded, added_at, payload_json)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               artist = excluded.artist,
               album = excluded.album,
               genre = excluded.genre,
               liked = MAX(tracks.liked, excluded.liked),
               downloaded = MAX(tracks.downloaded, excluded.downloaded),
               payload_json = excluded.payload_json",
            params![
                track.id,
                track.source.as_str(),
                track.title,
                track.artist,
                track.album,
                genre,
                i32::from(track.liked),
                i32::from(track.downloaded),
                now,
                json,
            ],
        )?;
        self.conn
            .execute("DELETE FROM tracks_fts WHERE id = ?1", [&track.id])?;
        self.conn.execute(
            "INSERT INTO tracks_fts(id, title, artist, album, genre) VALUES(?1, ?2, ?3, ?4, ?5)",
            params![track.id, track.title, track.artist, track.album, genre],
        )?;
        Ok(())
    }

    pub fn list_tracks(&self, source: Option<&str>, limit: usize) -> Result<Vec<MusicTrack>> {
        let mut out = Vec::new();
        if let Some(src) = source {
            let mut stmt = self.conn.prepare(
                "SELECT payload_json, liked, downloaded FROM tracks WHERE source = ?1 ORDER BY added_at DESC LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![src, limit as i64], parse_track_row)?;
            for r in rows.flatten() {
                out.push(r);
            }
        } else {
            let mut stmt = self.conn.prepare(
                "SELECT payload_json, liked, downloaded FROM tracks ORDER BY added_at DESC LIMIT ?1",
            )?;
            let rows = stmt.query_map(params![limit as i64], parse_track_row)?;
            for r in rows.flatten() {
                out.push(r);
            }
        }
        Ok(out)
    }

    pub fn search_tracks(&self, query: &str, limit: usize) -> Result<Vec<MusicTrack>> {
        let clean: String = query
            .split_whitespace()
            .filter(|w| !w.is_empty())
            .map(|w| format!("\"{}\"*", w.replace('"', "")))
            .collect::<Vec<_>>()
            .join(" ");
        if clean.is_empty() {
            return Ok(Vec::new());
        }
        let mut stmt = self.conn.prepare(
            "SELECT t.payload_json, t.liked, t.downloaded
             FROM tracks_fts f
             JOIN tracks t ON t.id = f.id
             WHERE tracks_fts MATCH ?1
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![clean, limit as i64], parse_track_row)?;
        Ok(rows.flatten().collect())
    }

    pub fn set_liked(&self, track_id: &str, liked: bool) -> Result<()> {
        self.conn.execute(
            "UPDATE tracks SET liked = ?1 WHERE id = ?2",
            params![i32::from(liked), track_id],
        )?;
        Ok(())
    }

    pub fn record_cache(&self, track_id: &str, path: &Path, bytes: u64) -> Result<()> {
        let now = chrono::Utc::now().timestamp_millis();
        self.conn.execute(
            "INSERT INTO cache_files(track_id, file_path, bytes, cached_at)
             VALUES(?1, ?2, ?3, ?4)
             ON CONFLICT(track_id) DO UPDATE SET file_path = excluded.file_path, bytes = excluded.bytes, cached_at = excluded.cached_at",
            params![track_id, path.to_string_lossy(), bytes as i64, now],
        )?;
        self.conn
            .execute("UPDATE tracks SET downloaded = 1 WHERE id = ?1", [track_id])?;
        Ok(())
    }

    pub fn cached_path(&self, track_id: &str) -> Option<PathBuf> {
        let p: String = self
            .conn
            .query_row(
                "SELECT file_path FROM cache_files WHERE track_id = ?1",
                [track_id],
                |r| r.get(0),
            )
            .optional()
            .ok()
            .flatten()?;
        let pb = PathBuf::from(p);
        pb.exists().then_some(pb)
    }

    pub fn create_playlist(&self, name: &str, description: Option<&str>) -> Result<MusicPlaylist> {
        let id = format!("pl-{}", uuid::Uuid::new_v4().simple());
        let now = chrono::Utc::now().timestamp_millis();
        self.conn.execute(
            "INSERT INTO playlists(id, name, description, created_at) VALUES(?1, ?2, ?3, ?4)",
            params![id, name, description, now],
        )?;
        Ok(MusicPlaylist {
            id,
            source: MusicSource::Local,
            name: name.to_owned(),
            description: description.map(ToOwned::to_owned),
            artwork_url: None,
            tracks: Vec::new(),
            track_count: 0,
            editable: true,
        })
    }

    pub fn add_to_playlist(&self, playlist_id: &str, track: &MusicTrack) -> Result<()> {
        let next_pos: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM playlist_tracks WHERE playlist_id = ?1",
                [playlist_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        self.conn.execute(
            "INSERT INTO playlist_tracks(playlist_id, position, track_id, track_json) VALUES(?1, ?2, ?3, ?4)",
            params![playlist_id, next_pos, track.id, serde_json::to_string(track)?],
        )?;
        Ok(())
    }

    pub fn list_playlists(&self) -> Result<Vec<MusicPlaylist>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, description, artwork_url FROM playlists ORDER BY created_at DESC")?;
        let mut out = Vec::new();
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?;
        for row in rows.flatten() {
            let (id, name, description, artwork_url) = row;
            let mut t_stmt = self.conn.prepare(
                "SELECT track_json FROM playlist_tracks WHERE playlist_id = ?1 ORDER BY position ASC",
            )?;
            let tracks: Vec<MusicTrack> = t_stmt
                .query_map([&id], |r| r.get::<_, String>(0))?
                .flatten()
                .filter_map(|j| serde_json::from_str(&j).ok())
                .collect();
            let art = artwork_url.or_else(|| tracks.first().and_then(|t| t.artwork_url.clone()));
            let count = tracks.len();
            out.push(MusicPlaylist {
                id,
                source: MusicSource::Local,
                name,
                description,
                artwork_url: art,
                tracks,
                track_count: count,
                editable: true,
            });
        }
        Ok(out)
    }
}

fn parse_track_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<MusicTrack> {
    let json: String = r.get(0)?;
    let liked: i32 = r.get(1)?;
    let downloaded: i32 = r.get(2)?;
    let mut track: MusicTrack = serde_json::from_str(&json).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
    })?;
    track.liked = liked != 0;
    track.downloaded = downloaded != 0;
    Ok(track)
}

fn load_or_create_key(path: &Path) -> Result<[u8; 32]> {
    if path.exists() {
        let bytes = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
        if bytes.len() == 32 {
            let mut k = [0u8; 32];
            k.copy_from_slice(&bytes);
            return Ok(k);
        }
    }
    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    let mut file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .mode(0o600)
        .open(path)?;
    file.write_all(&key)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fts5_search_encrypted_secrets_and_cross_source_playlists() {
        let tmp = tempfile::tempdir().unwrap();
        let store = MusicStore::open(tmp.path().join("data"), tmp.path().join("cache")).unwrap();
        store.set_secret("rsnra_jwt", "eyJ.super.secret").unwrap();
        assert_eq!(store.get_secret("rsnra_jwt").as_deref(), Some("eyJ.super.secret"));

        let t1 = MusicTrack {
            id: "rsnra:1".into(),
            source: MusicSource::Rsnra,
            source_id: "1".into(),
            title: "Neon Horizon".into(),
            artist: "Resonaura".into(),
            artist_id: Some("rsnra:resonaura".into()),
            artist_slug: Some("resonaura".into()),
            album: "Midnight Glass".into(),
            album_id: None,
            track_number: 1,
            disc_number: 1,
            duration_ms: 215_000,
            artwork_url: None,
            stream_url: Some("https://api.rsnra.link/uploads/audio/1.flac".into()),
            local_path: None,
            quality_badge: Some("Lossless FLAC".into()),
            sample_rate_hz: Some(48_000),
            bit_depth: Some(24),
            bitrate_kbps: None,
            replay_gain_db: Some(-1.5),
            genre: Some("Electronic".into()),
            year: Some(2026),
            liked: false,
            downloaded: false,
            lyrics_offset_ms: 0,
            external_url: None,
            rsnra_track_id: Some(1),
            rsnra_release_id: Some(10),
            rsnra_artist_id: Some(2),
        };
        store.upsert_track(&t1).unwrap();
        let hits = store.search_tracks("Horizon", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "rsnra:1");

        let pl = store.create_playlist("Mixed Vibe", Some("Cross-source")).unwrap();
        store.add_to_playlist(&pl.id, &t1).unwrap();
        let listed = store.list_playlists().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].track_count, 1);
    }
}
