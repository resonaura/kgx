// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{
    AccountsState, CubConfig, JellyfinConfig, LampaPluginEntry, MediaItem, RecommenderSignal,
    WatchProgress,
};
use anyhow::{Context, Result};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::{Path, PathBuf};

/// Unified local SQLite store (`~/.local/share/yuzu-mediad/history.db`).
/// Holds cross-source watch progress, watchlist, local recommender behavioral signals,
/// Jellyfin & CUB account credentials, installed Lampa plugin URLs, local media folders,
/// and cached canonical metadata.
pub struct MediaStore {
    conn: Connection,
}

impl MediaStore {
    pub(crate) fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn open_default() -> Result<Self> {
        let base = std::env::var("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| {
                let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
                PathBuf::from(home).join(".local/share")
            });
        let dir = base.join("yuzu-mediad");
        std::fs::create_dir_all(&dir)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }
        Self::open(&dir.join("history.db"))
    }

    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)
            .with_context(|| format!("failed to open media database {}", path.display()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
        }
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS watch_history (
                 imdb_id TEXT NOT NULL,
                 season INTEGER NOT NULL DEFAULT 0,
                 episode INTEGER NOT NULL DEFAULT 0,
                 position_sec REAL NOT NULL DEFAULT 0,
                 duration_sec REAL NOT NULL DEFAULT 0,
                 completion_ratio REAL NOT NULL DEFAULT 0,
                 last_source TEXT NOT NULL DEFAULT 'direct',
                 selected_audio_lang TEXT,
                 selected_subtitle_lang TEXT,
                 updated_at_ms INTEGER NOT NULL,
                 PRIMARY KEY (imdb_id, season, episode)
             );
             CREATE INDEX IF NOT EXISTS idx_history_updated ON watch_history(updated_at_ms DESC);

             CREATE TABLE IF NOT EXISTS watchlist (
                 imdb_id TEXT PRIMARY KEY,
                 added_at_ms INTEGER NOT NULL
             );

             CREATE TABLE IF NOT EXISTS signals (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 imdb_id TEXT NOT NULL,
                 event_type TEXT NOT NULL,
                 value REAL NOT NULL,
                 hour_of_day INTEGER NOT NULL,
                 is_weekend INTEGER NOT NULL,
                 created_at_ms INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_signals_created ON signals(created_at_ms DESC);

             CREATE TABLE IF NOT EXISTS accounts (
                 provider TEXT PRIMARY KEY,
                 config_json TEXT NOT NULL,
                 updated_at_ms INTEGER NOT NULL
             );

             CREATE TABLE IF NOT EXISTS lampa_plugins (
                 url TEXT PRIMARY KEY,
                 name TEXT NOT NULL,
                 enabled INTEGER NOT NULL DEFAULT 1,
                 source TEXT NOT NULL DEFAULT 'manual',
                 added_at_ms INTEGER NOT NULL
             );

             CREATE TABLE IF NOT EXISTS lampa_sessions (
                 scope TEXT PRIMARY KEY,
                 storage TEXT NOT NULL
             );

             CREATE TABLE IF NOT EXISTS local_folders (
                 path TEXT PRIMARY KEY,
                 added_at_ms INTEGER NOT NULL
             );

             CREATE TABLE IF NOT EXISTS catalog_cache (
                 imdb_id TEXT PRIMARY KEY,
                 kind TEXT NOT NULL,
                 item_json TEXT NOT NULL,
                 updated_at_ms INTEGER NOT NULL
             );",
        )?;
        Ok(Self { conn })
    }

    pub fn upsert_progress(&self, p: &WatchProgress) -> Result<()> {
        let ratio = if p.duration_sec > 0.0 {
            (p.position_sec / p.duration_sec).clamp(0.0, 1.0)
        } else {
            p.completion_ratio.clamp(0.0, 1.0)
        };
        let now = if p.updated_at_ms > 0 {
            p.updated_at_ms
        } else {
            Utc::now().timestamp_millis()
        };
        self.conn.execute(
            "INSERT INTO watch_history (
                imdb_id, season, episode, position_sec, duration_sec, completion_ratio,
                last_source, selected_audio_lang, selected_subtitle_lang, updated_at_ms
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(imdb_id, season, episode) DO UPDATE SET
                position_sec = excluded.position_sec,
                duration_sec = excluded.duration_sec,
                completion_ratio = excluded.completion_ratio,
                last_source = excluded.last_source,
                selected_audio_lang = COALESCE(excluded.selected_audio_lang, watch_history.selected_audio_lang),
                selected_subtitle_lang = COALESCE(excluded.selected_subtitle_lang, watch_history.selected_subtitle_lang),
                updated_at_ms = excluded.updated_at_ms",
            params![
                p.imdb_id,
                p.season,
                p.episode,
                p.position_sec,
                p.duration_sec,
                ratio,
                p.last_source,
                p.selected_audio_lang,
                p.selected_subtitle_lang,
                now
            ],
        )?;
        Ok(())
    }

    pub fn list_history(&self, limit: usize) -> Result<Vec<WatchProgress>> {
        let mut stmt = self.conn.prepare(
            "SELECT imdb_id, season, episode, position_sec, duration_sec, completion_ratio,
                    last_source, selected_audio_lang, selected_subtitle_lang, updated_at_ms
             FROM watch_history
             ORDER BY updated_at_ms DESC
             LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit as i64], |r| {
                Ok(WatchProgress {
                    imdb_id: r.get(0)?,
                    season: r.get(1)?,
                    episode: r.get(2)?,
                    position_sec: r.get(3)?,
                    duration_sec: r.get(4)?,
                    completion_ratio: r.get(5)?,
                    last_source: r.get(6)?,
                    selected_audio_lang: r.get(7)?,
                    selected_subtitle_lang: r.get(8)?,
                    updated_at_ms: r.get(9)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn latest_progress_for(&self, imdb_id: &str) -> Result<Option<WatchProgress>> {
        self.conn
            .query_row(
                "SELECT imdb_id, season, episode, position_sec, duration_sec, completion_ratio,
                        last_source, selected_audio_lang, selected_subtitle_lang, updated_at_ms
                 FROM watch_history
                 WHERE imdb_id = ?1
                 ORDER BY updated_at_ms DESC
                 LIMIT 1",
                params![imdb_id],
                |r| {
                    Ok(WatchProgress {
                        imdb_id: r.get(0)?,
                        season: r.get(1)?,
                        episode: r.get(2)?,
                        position_sec: r.get(3)?,
                        duration_sec: r.get(4)?,
                        completion_ratio: r.get(5)?,
                        last_source: r.get(6)?,
                        selected_audio_lang: r.get(7)?,
                        selected_subtitle_lang: r.get(8)?,
                        updated_at_ms: r.get(9)?,
                    })
                },
            )
            .optional()
            .map_err(Into::into)
    }

    pub fn toggle_watchlist(&self, imdb_id: &str) -> Result<bool> {
        let exists: Option<i64> = self
            .conn
            .query_row(
                "SELECT added_at_ms FROM watchlist WHERE imdb_id = ?1",
                params![imdb_id],
                |r| r.get(0),
            )
            .optional()?;
        if exists.is_some() {
            self.conn
                .execute("DELETE FROM watchlist WHERE imdb_id = ?1", params![imdb_id])?;
            Ok(false)
        } else {
            self.conn.execute(
                "INSERT INTO watchlist (imdb_id, added_at_ms) VALUES (?1, ?2)",
                params![imdb_id, Utc::now().timestamp_millis()],
            )?;
            Ok(true)
        }
    }

    pub fn watchlist_ids(&self) -> Result<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT imdb_id FROM watchlist ORDER BY added_at_ms DESC")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn record_signal(&self, sig: &RecommenderSignal) -> Result<()> {
        let now = if sig.created_at_ms > 0 {
            sig.created_at_ms
        } else {
            Utc::now().timestamp_millis()
        };
        self.conn.execute(
            "INSERT INTO signals (imdb_id, event_type, value, hour_of_day, is_weekend, created_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                sig.imdb_id,
                sig.event_type,
                sig.value,
                sig.hour_of_day,
                if sig.is_weekend { 1 } else { 0 },
                now
            ],
        )?;
        Ok(())
    }

    pub fn list_signals(&self, limit: usize) -> Result<Vec<RecommenderSignal>> {
        let mut stmt = self.conn.prepare(
            "SELECT imdb_id, event_type, value, hour_of_day, is_weekend, created_at_ms
             FROM signals
             ORDER BY created_at_ms DESC
             LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit as i64], |r| {
                Ok(RecommenderSignal {
                    imdb_id: r.get(0)?,
                    event_type: r.get(1)?,
                    value: r.get(2)?,
                    hour_of_day: r.get(3)?,
                    is_weekend: r.get::<_, i64>(4)? != 0,
                    created_at_ms: r.get(5)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn set_jellyfin(&self, cfg: Option<&JellyfinConfig>) -> Result<()> {
        match cfg {
            Some(c) => {
                self.conn.execute(
                    "INSERT INTO accounts (provider, config_json, updated_at_ms) VALUES ('jellyfin', ?1, ?2)
                     ON CONFLICT(provider) DO UPDATE SET config_json = excluded.config_json, updated_at_ms = excluded.updated_at_ms",
                    params![serde_json::to_string(c)?, Utc::now().timestamp_millis()],
                )?;
            }
            None => {
                self.conn
                    .execute("DELETE FROM accounts WHERE provider = 'jellyfin'", [])?;
            }
        }
        Ok(())
    }

    pub fn get_jellyfin(&self) -> Result<Option<JellyfinConfig>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT config_json FROM accounts WHERE provider = 'jellyfin'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(s) => Ok(Some(serde_json::from_str(&s)?)),
            None => Ok(None),
        }
    }

    pub fn replace_cub_plugins(&self, plugins: &[LampaPluginEntry]) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        self.conn.execute("DELETE FROM lampa_plugins WHERE source = 'cub'", [])?;
        let manual = self.list_lampa_plugins()?;
        for plugin in plugins {
            if !manual.iter().any(|p| p.url == plugin.url) {
                self.upsert_lampa_plugins(std::slice::from_ref(plugin))?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn lampa_session(&self, scope: &str) -> Result<serde_json::Value> {
        let stored: Option<String> = self.conn.query_row(
            "SELECT storage FROM lampa_sessions WHERE scope=?1", [scope], |row| row.get(0),
        ).optional()?;
        match stored {
            Some(value) => Ok(serde_json::from_str(&value)?),
            None => Ok(serde_json::json!({})),
        }
    }

    pub fn set_lampa_session(&self, scope: &str, value: &serde_json::Value) -> Result<()> {
        let storage = serde_json::to_string(value)?;
        if value.is_object() && storage.len() <= 128 * 1024 {
            self.conn.execute(
                "INSERT INTO lampa_sessions (scope, storage) VALUES (?1, ?2)
                 ON CONFLICT(scope) DO UPDATE SET storage=excluded.storage",
                params![scope, storage],
            )?;
        }
        Ok(())
    }

    pub fn set_cub(&self, cfg: Option<&CubConfig>) -> Result<()> {
        if self.get_cub()?.is_some_and(|old| cfg.is_none_or(|next| old.token != next.token)) {
            self.replace_cub_plugins(&[])?;
        }
        match cfg {
            Some(c) => {
                self.conn.execute(
                    "INSERT INTO accounts (provider, config_json, updated_at_ms) VALUES ('cub', ?1, ?2)
                     ON CONFLICT(provider) DO UPDATE SET config_json = excluded.config_json, updated_at_ms = excluded.updated_at_ms",
                    params![serde_json::to_string(c)?, Utc::now().timestamp_millis()],
                )?;
            }
            None => {
                self.conn
                    .execute("DELETE FROM accounts WHERE provider = 'cub'", [])?;
            }
        }
        Ok(())
    }

    pub fn get_cub(&self) -> Result<Option<CubConfig>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT config_json FROM accounts WHERE provider = 'cub'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(s) => Ok(Some(serde_json::from_str(&s)?)),
            None => Ok(None),
        }
    }

    pub fn upsert_lampa_plugins(&self, plugins: &[LampaPluginEntry]) -> Result<()> {
        let now = Utc::now().timestamp_millis();
        for p in plugins {
            if p.url.trim().is_empty() {
                continue;
            }
            self.conn.execute(
                "INSERT INTO lampa_plugins (url, name, enabled, source, added_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(url) DO UPDATE SET
                   name = excluded.name,
                   enabled = excluded.enabled,
                   source = excluded.source",
                params![p.url.trim(), p.name, if p.enabled { 1 } else { 0 }, p.source, now],
            )?;
        }
        Ok(())
    }

    pub fn replace_lampa_plugins(&self, plugins: &[LampaPluginEntry]) -> Result<()> {
        self.conn.execute("DELETE FROM lampa_plugins", [])?;
        self.upsert_lampa_plugins(plugins)
    }

    pub fn list_lampa_plugins(&self) -> Result<Vec<LampaPluginEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT url, name, enabled, source FROM lampa_plugins ORDER BY added_at_ms ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(LampaPluginEntry {
                    url: r.get(0)?,
                    name: r.get(1)?,
                    enabled: r.get::<_, i64>(2)? != 0,
                    source: r.get(3)?,
                })
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn set_local_folders(&self, folders: &[String]) -> Result<()> {
        self.conn.execute("DELETE FROM local_folders", [])?;
        let now = Utc::now().timestamp_millis();
        for f in folders {
            let trimmed = f.trim();
            if trimmed.is_empty() {
                continue;
            }
            self.conn.execute(
                "INSERT OR IGNORE INTO local_folders (path, added_at_ms) VALUES (?1, ?2)",
                params![trimmed, now],
            )?;
        }
        Ok(())
    }

    pub fn list_local_folders(&self) -> Result<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT path FROM local_folders ORDER BY added_at_ms ASC")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn cache_item(&self, item: &MediaItem) -> Result<()> {
        self.conn.execute(
            "INSERT INTO catalog_cache (imdb_id, kind, item_json, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(imdb_id) DO UPDATE SET
               kind = excluded.kind,
               item_json = excluded.item_json,
               updated_at_ms = excluded.updated_at_ms",
            params![
                item.imdb_id,
                item.kind.as_str(),
                serde_json::to_string(item)?,
                Utc::now().timestamp_millis()
            ],
        )?;
        Ok(())
    }

    pub fn list_cached_items(&self, limit: usize) -> Result<Vec<MediaItem>> {
        let mut stmt = self.conn.prepare(
            "SELECT item_json FROM catalog_cache ORDER BY updated_at_ms DESC LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit as i64], |r| r.get::<_, String>(0))?
            .filter_map(|raw| raw.ok().and_then(|s| serde_json::from_str(&s).ok()))
            .collect();
        Ok(rows)
    }

    pub fn get_cached_item(&self, imdb_id: &str) -> Result<Option<MediaItem>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT item_json FROM catalog_cache WHERE imdb_id = ?1",
                params![imdb_id],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(s) => Ok(serde_json::from_str(&s).ok()),
            None => Ok(None),
        }
    }

    pub fn accounts_state(&self) -> Result<AccountsState> {
        let jf = self.get_jellyfin()?;
        let cub = self.get_cub()?;
        Ok(AccountsState {
            jellyfin_connected: jf.is_some(),
            jellyfin_server: jf.as_ref().map(|c| c.server_url.clone()),
            jellyfin_user: jf.as_ref().map(|c| c.user_name.clone()),
            cub_connected: cub.is_some(),
            cub_mirror: cub.as_ref().and_then(|c| reqwest::Url::parse(&c.base_url).ok()?.host_str().map(str::to_string)),
            cub_fixed: cub.as_ref().is_some_and(|c|c.fixed_mirror),
            cub_email: cub.as_ref().map(|c| c.email.clone()),
            lampa_plugins: self.list_lampa_plugins()?,
            local_folders: self.list_local_folders()?,
        })
    }
}
