// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Persistent zero-trust SQLite policy store (`~/.local/share/yuzu-tccd/tcc.db`) layered with
//! optional read-only system overrides (`/etc/yuzu/tcc/tcc.db`).
//!
//! Zero-trust invariant: no application — including built-in YuzuOS system apps — is pre-granted
//! permissions silently. Any missing record resolves to `AuthValue::Unknown`, triggering the
//! shell's interactive Liquid Glass consent prompt on first use.

use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use anyhow::{Context, Result, bail};
use chrono::Utc;
use rusqlite::{Connection, OpenFlags, params};

use crate::model::{
    AuthReason, AuthValue, ClientType, SetPermissionInput, TccEntry, is_valid_service,
};

pub const SYSTEM_TCC_DB_PATH: &str = "/etc/yuzu/tcc/tcc.db";

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS access (
    service          TEXT NOT NULL,
    client           TEXT NOT NULL,
    client_type      TEXT NOT NULL CHECK (client_type IN ('bundle_id', 'flatpak_id', 'executable_path', 'wine_prefix')),
    auth_value       TEXT NOT NULL CHECK (auth_value IN ('unknown', 'denied', 'allowed', 'limited')),
    auth_reason      TEXT NOT NULL CHECK (auth_reason IN ('user_consent', 'user_set', 'system_set')),
    indirect_object  TEXT NOT NULL DEFAULT '',
    last_modified_at INTEGER NOT NULL,
    expires_at       INTEGER,
    app_name         TEXT,
    PRIMARY KEY (service, client, indirect_object)
);
CREATE INDEX IF NOT EXISTS idx_access_service ON access (service);
CREATE INDEX IF NOT EXISTS idx_access_client ON access (client);
CREATE TABLE IF NOT EXISTS prefs (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"#;

pub fn default_data_dir() -> PathBuf {
    if let Ok(explicit) = std::env::var("YUZU_TCCD_DATA_DIR") {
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
    data_home.join("yuzu-tccd")
}

pub fn default_user_db_path() -> PathBuf {
    default_data_dir().join("tcc.db")
}

fn legacy_user_db_path() -> PathBuf {
    let data_home = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
            PathBuf::from(home).join(".local").join("share")
        });
    data_home.join("yuzu").join("tcc").join("tcc.db")
}

pub struct TccStore {
    user_path: PathBuf,
    system_path: PathBuf,
    user_conn: Mutex<Connection>,
}

impl TccStore {
    pub fn open(user_path: PathBuf, system_path: PathBuf) -> Result<Self> {
        if let Some(parent) = user_path.parent() {
            fs::create_dir_all(parent)
                .with_context(|| format!("creating {}", parent.display()))?;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }

        let conn = Connection::open(&user_path)
            .with_context(|| format!("opening {}", user_path.display()))?;
        let _ = fs::set_permissions(&user_path, fs::Permissions::from_mode(0o600));
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.execute_batch(SCHEMA_SQL)?;

        let store = Self {
            user_path,
            system_path,
            user_conn: Mutex::new(conn),
        };
        store.migrate_legacy_if_empty();
        Ok(store)
    }

    pub fn dir(&self) -> &Path {
        self.user_path.parent().unwrap_or_else(|| Path::new("."))
    }

    pub fn user_path(&self) -> &Path {
        &self.user_path
    }

    /// Migrates user-consented entries from legacy `~/.local/share/yuzu/tcc/tcc.db` only when
    /// the new store is empty, stripping any `system_set` auto-grants so zero-trust holds.
    fn migrate_legacy_if_empty(&self) {
        let legacy = legacy_user_db_path();
        if legacy == self.user_path || !legacy.exists() {
            return;
        }
        let Ok(conn) = self.user_conn.lock() else {
            return;
        };
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM access", [], |row| row.get(0))
            .unwrap_or(0);
        if count > 0 {
            return;
        }
        drop(conn);

        if let Ok(legacy_conn) = Connection::open_with_flags(&legacy, OpenFlags::SQLITE_OPEN_READ_ONLY)
        {
            if let Ok(entries) = query_entries(&legacy_conn, None) {
                for entry in entries {
                    if entry.auth_reason == AuthReason::SystemSet {
                        continue;
                    }
                    let _ = self.upsert(&SetPermissionInput {
                        service: entry.service,
                        client: entry.client,
                        client_type: Some(entry.client_type),
                        auth_value: entry.auth_value,
                        auth_reason: Some(entry.auth_reason),
                        indirect_object: Some(entry.indirect_object),
                        expires_at: entry.expires_at,
                        app_name: entry.app_name,
                    });
                }
            }
        }
    }

    pub fn list(&self, service: Option<&str>) -> Result<Vec<TccEntry>> {
        let mut merged: BTreeMap<(String, String, String), TccEntry> = BTreeMap::new();

        if self.system_path.exists() {
            if let Ok(sys_conn) =
                Connection::open_with_flags(&self.system_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            {
                if let Ok(sys_entries) = query_entries(&sys_conn, service) {
                    for entry in sys_entries {
                        merged.insert(
                            (
                                entry.service.clone(),
                                entry.client.clone(),
                                entry.indirect_object.clone(),
                            ),
                            entry,
                        );
                    }
                }
            }
        }

        let conn = self
            .user_conn
            .lock()
            .map_err(|_| anyhow::anyhow!("tcc db lock poisoned"))?;
        for entry in query_entries(&conn, service)? {
            let key = (
                entry.service.clone(),
                entry.client.clone(),
                entry.indirect_object.clone(),
            );
            if let Some(sys) = merged.get(&key) {
                if sys.auth_reason == AuthReason::SystemSet {
                    continue;
                }
            }
            merged.insert(key, entry);
        }

        Ok(merged.into_values().collect())
    }

    pub fn get(
        &self,
        service: &str,
        client: &str,
        indirect_object: &str,
    ) -> Result<Option<TccEntry>> {
        let entries = self.list(Some(service))?;
        Ok(entries
            .into_iter()
            .find(|e| e.client == client && e.indirect_object == indirect_object))
    }

    pub fn check(
        &self,
        service: &str,
        client: &str,
        indirect_object: &str,
        now_ms: Option<i64>,
    ) -> Result<AuthValue> {
        if !is_valid_service(service) {
            return Ok(AuthValue::Unknown);
        }
        let now = now_ms.unwrap_or_else(|| Utc::now().timestamp_millis());
        Ok(self
            .get(service, client, indirect_object)?
            .map(|e| e.effective_auth(now))
            .unwrap_or(AuthValue::Unknown))
    }

    pub fn upsert(&self, input: &SetPermissionInput) -> Result<TccEntry> {
        if !is_valid_service(&input.service) {
            bail!("unknown TCC service: {}", input.service);
        }
        let indirect = input.indirect_object.clone().unwrap_or_default();
        let existing = self.get(&input.service, &input.client, &indirect)?;
        let entry = TccEntry {
            service: input.service.clone(),
            client: input.client.clone(),
            client_type: input
                .client_type
                .or_else(|| existing.as_ref().map(|e| e.client_type))
                .unwrap_or(ClientType::BundleId),
            auth_value: input.auth_value,
            auth_reason: input.auth_reason.unwrap_or(AuthReason::UserSet),
            indirect_object: indirect,
            last_modified_at: Utc::now().timestamp_millis(),
            expires_at: input
                .expires_at
                .or_else(|| existing.as_ref().and_then(|e| e.expires_at)),
            app_name: input
                .app_name
                .clone()
                .or_else(|| existing.as_ref().and_then(|e| e.app_name.clone())),
        };

        let conn = self
            .user_conn
            .lock()
            .map_err(|_| anyhow::anyhow!("tcc db lock poisoned"))?;
        conn.execute(
            r#"
            INSERT INTO access (
                service, client, client_type, auth_value, auth_reason,
                indirect_object, last_modified_at, expires_at, app_name
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
            ON CONFLICT(service, client, indirect_object) DO UPDATE SET
                client_type = excluded.client_type,
                auth_value = excluded.auth_value,
                auth_reason = excluded.auth_reason,
                last_modified_at = excluded.last_modified_at,
                expires_at = excluded.expires_at,
                app_name = COALESCE(excluded.app_name, access.app_name)
            "#,
            params![
                entry.service,
                entry.client,
                entry.client_type.as_str(),
                entry.auth_value.as_str(),
                entry.auth_reason.as_str(),
                entry.indirect_object,
                entry.last_modified_at,
                entry.expires_at,
                entry.app_name,
            ],
        )?;
        Ok(entry)
    }

    pub fn remove(&self, service: &str, client: &str, indirect_object: &str) -> Result<bool> {
        let conn = self
            .user_conn
            .lock()
            .map_err(|_| anyhow::anyhow!("tcc db lock poisoned"))?;
        let changed = conn.execute(
            "DELETE FROM access WHERE service = ?1 AND client = ?2 AND indirect_object = ?3",
            params![service, client, indirect_object],
        )?;
        Ok(changed > 0)
    }

    pub fn reset(&self, service: &str, client: Option<&str>) -> Result<Vec<TccEntry>> {
        let conn = self
            .user_conn
            .lock()
            .map_err(|_| anyhow::anyhow!("tcc db lock poisoned"))?;
        let before = query_entries(&conn, if service == "all" { None } else { Some(service) })?;
        let target: Vec<TccEntry> = before
            .into_iter()
            .filter(|e| client.map(|c| e.client == c).unwrap_or(true))
            .collect();

        match (service, client) {
            ("all", None) => {
                conn.execute("DELETE FROM access", [])?;
            }
            ("all", Some(c)) => {
                conn.execute("DELETE FROM access WHERE client = ?1", params![c])?;
            }
            (svc, None) => {
                conn.execute("DELETE FROM access WHERE service = ?1", params![svc])?;
            }
            (svc, Some(c)) => {
                conn.execute(
                    "DELETE FROM access WHERE service = ?1 AND client = ?2",
                    params![svc, c],
                )?;
            }
        }
        Ok(target)
    }

    pub fn get_bool_pref(&self, key: &str, fallback: bool) -> bool {
        let Ok(conn) = self.user_conn.lock() else {
            return fallback;
        };
        conn.query_row(
            "SELECT value FROM prefs WHERE key = ?1",
            params![key],
            |row| row.get::<_, String>(0),
        )
        .map(|v| v == "1" || v == "true")
        .unwrap_or(fallback)
    }

    pub fn set_bool_pref(&self, key: &str, value: bool) -> Result<()> {
        let conn = self
            .user_conn
            .lock()
            .map_err(|_| anyhow::anyhow!("tcc db lock poisoned"))?;
        conn.execute(
            "INSERT INTO prefs (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, if value { "1" } else { "0" }],
        )?;
        Ok(())
    }
}

fn query_entries(conn: &Connection, service: Option<&str>) -> Result<Vec<TccEntry>> {
    let mut rows_out = Vec::new();
    let sql = if service.is_some() {
        "SELECT service, client, client_type, auth_value, auth_reason, indirect_object, last_modified_at, expires_at, app_name FROM access WHERE service = ?1 ORDER BY service, client, indirect_object"
    } else {
        "SELECT service, client, client_type, auth_value, auth_reason, indirect_object, last_modified_at, expires_at, app_name FROM access ORDER BY service, client, indirect_object"
    };
    let mut stmt = conn.prepare(sql)?;
    let mapper = |row: &rusqlite::Row<'_>| -> rusqlite::Result<TccEntry> {
        let svc: String = row.get(0)?;
        let client: String = row.get(1)?;
        let ct: String = row.get(2)?;
        let av: String = row.get(3)?;
        let ar: String = row.get(4)?;
        let indirect: String = row.get(5)?;
        let modified: i64 = row.get(6)?;
        let expires: Option<i64> = row.get(7)?;
        let app_name: Option<String> = row.get(8)?;
        Ok(TccEntry {
            service: svc,
            client,
            client_type: ClientType::parse(&ct),
            auth_value: AuthValue::parse(&av),
            auth_reason: AuthReason::parse(&ar),
            indirect_object: indirect,
            last_modified_at: modified,
            expires_at: expires,
            app_name,
        })
    };

    let iter = if let Some(svc) = service {
        stmt.query_map(params![svc], mapper)?
    } else {
        stmt.query_map([], mapper)?
    };
    for row in iter.flatten() {
        if is_valid_service(&row.service) {
            rows_out.push(row);
        }
    }
    Ok(rows_out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn zero_trust_defaults_to_unknown_for_system_apps() {
        let dir = TempDir::new().unwrap();
        let store = TccStore::open(dir.path().join("tcc.db"), dir.path().join("missing.db")).unwrap();
        assert_eq!(
            store.check("app-management", "com.kazumigx.yuzuos.app-store", "", None).unwrap(),
            AuthValue::Unknown
        );
        assert_eq!(
            store.check("speech-recognition", "com.kazumigx.yuzuos.voice", "", None).unwrap(),
            AuthValue::Unknown
        );
        assert_eq!(
            store.check("location", "com.kazumigx.yuzuos.weather", "", None).unwrap(),
            AuthValue::Unknown
        );
    }

    #[test]
    fn system_set_policy_overrides_user_consent() {
        let dir = TempDir::new().unwrap();
        let sys_path = dir.path().join("sys.db");
        let user_path = dir.path().join("user.db");

        let sys = TccStore::open(sys_path.clone(), dir.path().join("none.db")).unwrap();
        sys.upsert(&SetPermissionInput {
            service: "camera".into(),
            client: "com.corp.app".into(),
            client_type: Some(ClientType::BundleId),
            auth_value: AuthValue::Denied,
            auth_reason: Some(AuthReason::SystemSet),
            indirect_object: None,
            expires_at: None,
            app_name: Some("Corp App".into()),
        })
        .unwrap();

        let store = TccStore::open(user_path, sys_path).unwrap();
        store
            .upsert(&SetPermissionInput {
                service: "camera".into(),
                client: "com.corp.app".into(),
                client_type: Some(ClientType::BundleId),
                auth_value: AuthValue::Allowed,
                auth_reason: Some(AuthReason::UserSet),
                indirect_object: None,
                expires_at: None,
                app_name: None,
            })
            .unwrap();
        assert_eq!(
            store.check("camera", "com.corp.app", "", None).unwrap(),
            AuthValue::Denied
        );
    }
}
