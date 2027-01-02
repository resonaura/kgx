// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! SQLite cache & user review store (`~/.local/share/yuzu-stored/store.db`).

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use anyhow::{Context, Result};
use chrono::Utc;
use rusqlite::{Connection, params};
use uuid::Uuid;

use crate::model::{StoreReview, YuzuChannel};

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS prefs (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_reviews (
    id          TEXT PRIMARY KEY,
    app_id      TEXT NOT NULL,
    author      TEXT NOT NULL,
    rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    summary     TEXT NOT NULL,
    description TEXT NOT NULL,
    date        TEXT NOT NULL,
    version     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_app ON community_reviews (app_id);
CREATE TABLE IF NOT EXISTS app_cache (
    app_id     TEXT PRIMARY KEY,
    json       TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
);
"#;

pub fn default_data_dir() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_STORED_DATA_DIR") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    let data_home = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
            PathBuf::from(home).join(".local").join("share")
        });
    data_home.join("yuzu-stored")
}

pub struct StoreDb {
    path: PathBuf,
    conn: Mutex<Connection>,
}

impl StoreDb {
    pub fn open(path: PathBuf) -> Result<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .with_context(|| format!("creating {}", parent.display()))?;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
        let conn = Connection::open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.execute_batch(SCHEMA_SQL)?;
        Ok(Self {
            path,
            conn: Mutex::new(conn),
        })
    }

    pub fn dir(&self) -> &Path {
        self.path.parent().unwrap_or_else(|| Path::new("."))
    }

    pub fn get_pref(&self, key: &str) -> Option<String> {
        let conn = self.conn.lock().ok()?;
        conn.query_row("SELECT value FROM prefs WHERE key = ?1", params![key], |r| {
            r.get::<_, String>(0)
        })
        .ok()
    }

    pub fn set_pref(&self, key: &str, value: &str) -> Result<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| anyhow::anyhow!("store db lock poisoned"))?;
        conn.execute(
            "INSERT INTO prefs (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn channel(&self) -> YuzuChannel {
        self.get_pref("yuzu_channel")
            .as_deref()
            .map(YuzuChannel::parse)
            .unwrap_or(YuzuChannel::Stable)
    }

    pub fn set_channel(&self, channel: YuzuChannel) -> Result<()> {
        self.set_pref("yuzu_channel", channel.as_str())
    }

    pub fn repo_url(&self) -> String {
        self.get_pref("yuzu_repo_url")
            .or_else(|| std::env::var("YUZU_REPO_URL").ok())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "https://repo.yuzuos.org".to_owned())
    }

    pub fn list_local_reviews(&self, app_id: &str) -> Result<Vec<StoreReview>> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| anyhow::anyhow!("store db lock poisoned"))?;
        let mut stmt = conn.prepare(
            "SELECT id, app_id, author, rating, summary, description, date, version FROM community_reviews WHERE app_id = ?1 ORDER BY date DESC",
        )?;
        let rows = stmt
            .query_map(params![app_id], |r| {
                Ok(StoreReview {
                    id: r.get(0)?,
                    app_id: r.get(1)?,
                    author: r.get(2)?,
                    rating: r.get::<_, i64>(3)?.clamp(1, 5) as u8,
                    summary: r.get(4)?,
                    description: r.get(5)?,
                    date: r.get(6)?,
                    source: "YuzuOS Community".to_owned(),
                    version: r.get(7)?,
                })
            })?
            .flatten()
            .collect();
        Ok(rows)
    }

    pub fn add_local_review(
        &self,
        app_id: &str,
        author: &str,
        rating: u8,
        summary: &str,
        description: &str,
        version: &str,
    ) -> Result<StoreReview> {
        let review = StoreReview {
            id: format!("yuzu-rev-{}", Uuid::new_v4()),
            app_id: app_id.to_owned(),
            author: if author.trim().is_empty() {
                "YuzuOS User".to_owned()
            } else {
                author.trim().to_owned()
            },
            rating: rating.clamp(1, 5),
            summary: summary.trim().to_owned(),
            description: description.trim().to_owned(),
            date: Utc::now().format("%Y-%m-%d").to_string(),
            source: "YuzuOS Community".to_owned(),
            version: version.to_owned(),
        };
        let conn = self
            .conn
            .lock()
            .map_err(|_| anyhow::anyhow!("store db lock poisoned"))?;
        conn.execute(
            "INSERT INTO community_reviews (id, app_id, author, rating, summary, description, date, version) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                review.id,
                review.app_id,
                review.author,
                review.rating as i64,
                review.summary,
                review.description,
                review.date,
                review.version
            ],
        )?;
        Ok(review)
    }
}
