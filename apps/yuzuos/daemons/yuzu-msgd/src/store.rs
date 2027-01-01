// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Encrypted SQLite + FTS5 message store (`~/.local/share/yuzu-msgd/messages.db`) with E.164
//! thread unification, Tapbacks/custom emoji, inline replies, edits/unsends, and AES-256-GCM
//! attachment caching.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use anyhow::{Context, Result, anyhow, bail};
use rand::RngCore;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

const LOCK_FILE: &str = "msgd.lock";
const KEY_FILE: &str = "store.key";
const ATT_MAGIC: &[u8; 4] = b"YMA1";

pub struct DaemonLock {
    _file: File,
}

impl DaemonLock {
    pub fn acquire(dir: &Path) -> Result<Self> {
        ensure_private_dir(dir)?;
        let path = dir.join(LOCK_FILE);
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .mode(0o600)
            .open(&path)
            .with_context(|| format!("opening {}", path.display()))?;
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            bail!("another yuzu-msgd instance already holds {}", path.display());
        }
        Ok(Self { _file: file })
    }
}

/// Normalizes phone numbers to E.164 (`+16045550192`) and emails to lowercase for thread merging.
pub fn normalize_handle(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.contains('@') {
        return trimmed.to_ascii_lowercase();
    }
    let has_plus = trimmed.starts_with('+');
    let digits: String = trimmed.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() >= 7 {
        if has_plus {
            format!("+{digits}")
        } else if digits.len() == 10 {
            format!("+1{digits}")
        } else {
            format!("+{digits}")
        }
    } else {
        trimmed.to_ascii_lowercase()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Participant {
    pub handle: String,
    pub display_name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Reaction {
    pub kind: String,
    #[serde(default)]
    pub emoji: Option<String>,
    pub sender: String,
    pub from_me: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct AttachmentMeta {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub size: usize,
    #[serde(default)]
    pub sha256: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ChatRecord {
    pub guid: String,
    pub service: String,
    pub display_name: String,
    pub participants: Vec<Participant>,
    pub is_group: bool,
    pub last_text: String,
    pub last_date: i64,
    pub unread_count: i64,
    pub pinned: bool,
    pub muted: bool,
    pub contact_silenced: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MessageRecord {
    pub guid: String,
    pub chat_guid: String,
    pub service: String,
    pub sender: String,
    pub sender_name: String,
    pub is_from_me: bool,
    pub text: String,
    pub sent_at: i64,
    pub status: String,
    pub read_at: i64,
    #[serde(default)]
    pub reply_to_guid: Option<String>,
    #[serde(default)]
    pub edited_at: Option<i64>,
    #[serde(default)]
    pub unsent: bool,
    #[serde(default)]
    pub attachments: Vec<AttachmentMeta>,
    #[serde(default)]
    pub reactions: Vec<Reaction>,
}

pub struct MessageStore {
    dir: PathBuf,
    conn: Connection,
    att_key: [u8; 32],
}

impl MessageStore {
    pub fn default_dir() -> PathBuf {
        if let Ok(custom) = std::env::var("YUZU_MSGD_DIR") {
            if !custom.trim().is_empty() {
                return PathBuf::from(custom);
            }
        }
        let base = std::env::var("XDG_DATA_HOME")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_owned());
                PathBuf::from(home).join(".local/share")
            });
        base.join("yuzu-msgd")
    }

    pub fn open(dir: PathBuf) -> Result<Self> {
        ensure_private_dir(&dir)?;
        ensure_private_dir(&dir.join("attachments"))?;
        let db_path = dir.join("messages.db");
        let conn = Connection::open(&db_path)
            .with_context(|| format!("opening SQLite {}", db_path.display()))?;
        let _ = fs::set_permissions(&db_path, fs::Permissions::from_mode(0o600));
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS chats (
                guid TEXT PRIMARY KEY,
                service TEXT NOT NULL,
                display_name TEXT NOT NULL,
                participants_json TEXT NOT NULL,
                is_group INTEGER NOT NULL DEFAULT 0,
                last_text TEXT NOT NULL DEFAULT '',
                last_date INTEGER NOT NULL DEFAULT 0,
                unread_count INTEGER NOT NULL DEFAULT 0,
                pinned INTEGER NOT NULL DEFAULT 0,
                muted INTEGER NOT NULL DEFAULT 0,
                contact_silenced INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS messages (
                rowid INTEGER PRIMARY KEY AUTOINCREMENT,
                guid TEXT UNIQUE NOT NULL,
                chat_guid TEXT NOT NULL,
                service TEXT NOT NULL,
                sender TEXT NOT NULL,
                sender_name TEXT NOT NULL,
                is_from_me INTEGER NOT NULL,
                text TEXT NOT NULL,
                sent_at INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'sent',
                read_at INTEGER NOT NULL DEFAULT 0,
                reply_to_guid TEXT,
                edited_at INTEGER,
                unsent INTEGER NOT NULL DEFAULT 0,
                attachments_json TEXT NOT NULL DEFAULT '[]',
                reactions_json TEXT NOT NULL DEFAULT '[]'
            );
            CREATE INDEX IF NOT EXISTS idx_messages_chat_time ON messages(chat_guid, sent_at DESC);
            CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
                guid UNINDEXED,
                chat_guid UNINDEXED,
                sender_name,
                text,
                content='messages',
                content_rowid='rowid'
            );
            CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
                INSERT INTO messages_fts(rowid, guid, chat_guid, sender_name, text)
                VALUES (new.rowid, new.guid, new.chat_guid, new.sender_name, new.text);
            END;
            CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
                INSERT INTO messages_fts(messages_fts, rowid, guid, chat_guid, sender_name, text)
                VALUES ('delete', old.rowid, old.guid, old.chat_guid, old.sender_name, old.text);
            END;
            CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
                INSERT INTO messages_fts(messages_fts, rowid, guid, chat_guid, sender_name, text)
                VALUES ('delete', old.rowid, old.guid, old.chat_guid, old.sender_name, old.text);
                INSERT INTO messages_fts(rowid, guid, chat_guid, sender_name, text)
                VALUES (new.rowid, new.guid, new.chat_guid, new.sender_name, new.text);
            END;
            ",
        )?;
        let att_key = load_or_create_key(&dir)?;
        Ok(Self { dir, conn, att_key })
    }

    pub fn get_kv(&self, key: &str) -> Option<String> {
        self.conn
            .query_row("SELECT value FROM kv WHERE key = ?1", params![key], |r| r.get(0))
            .optional()
            .ok()
            .flatten()
    }

    pub fn set_kv(&self, key: &str, value: Option<&str>) -> Result<()> {
        match value {
            Some(v) => {
                self.conn.execute(
                    "INSERT INTO kv(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![key, v],
                )?;
            }
            None => {
                self.conn.execute("DELETE FROM kv WHERE key = ?1", params![key])?;
            }
        }
        Ok(())
    }

    /// Finds an existing 1-on-1 chat matching a normalized E.164 phone or email handle so IDS and
    /// Bluetooth MAP SMS unify seamlessly into a single thread.
    pub fn find_chat_by_handle(&self, raw_handle: &str) -> Option<ChatRecord> {
        let norm = normalize_handle(raw_handle);
        self.list_chats(200).ok()?.into_iter().find(|c| {
            !c.is_group && c.participants.iter().any(|p| normalize_handle(&p.handle) == norm)
        })
    }

    pub fn upsert_chat(&self, chat: &ChatRecord) -> Result<()> {
        self.conn.execute(
            "INSERT INTO chats(guid, service, display_name, participants_json, is_group, last_text, last_date, unread_count, pinned, muted, contact_silenced)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(guid) DO UPDATE SET
               service = excluded.service,
               display_name = CASE WHEN excluded.display_name != '' THEN excluded.display_name ELSE chats.display_name END,
               participants_json = excluded.participants_json,
               is_group = excluded.is_group,
               last_text = excluded.last_text,
               last_date = MAX(chats.last_date, excluded.last_date),
               unread_count = excluded.unread_count,
               contact_silenced = excluded.contact_silenced",
            params![
                chat.guid,
                chat.service,
                chat.display_name,
                serde_json::to_string(&chat.participants)?,
                chat.is_group as i64,
                chat.last_text,
                chat.last_date,
                chat.unread_count,
                chat.pinned as i64,
                chat.muted as i64,
                chat.contact_silenced as i64,
            ],
        )?;
        Ok(())
    }

    pub fn get_chat(&self, guid: &str) -> Result<Option<ChatRecord>> {
        self.conn
            .query_row(
                "SELECT guid, service, display_name, participants_json, is_group, last_text, last_date, unread_count, pinned, muted, contact_silenced
                 FROM chats WHERE guid = ?1",
                params![guid],
                row_to_chat,
            )
            .optional()
            .map_err(Into::into)
    }

    pub fn list_chats(&self, limit: i64) -> Result<Vec<ChatRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT guid, service, display_name, participants_json, is_group, last_text, last_date, unread_count, pinned, muted, contact_silenced
             FROM chats ORDER BY pinned DESC, last_date DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], row_to_chat)?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn update_chat_flags(&self, guid: &str, pinned: Option<bool>, muted: Option<bool>, unread: Option<i64>) -> Result<()> {
        if let Some(p) = pinned {
            self.conn.execute("UPDATE chats SET pinned = ?1 WHERE guid = ?2", params![p as i64, guid])?;
        }
        if let Some(m) = muted {
            self.conn.execute("UPDATE chats SET muted = ?1 WHERE guid = ?2", params![m as i64, guid])?;
        }
        if let Some(u) = unread {
            self.conn.execute("UPDATE chats SET unread_count = ?1 WHERE guid = ?2", params![u, guid])?;
        }
        Ok(())
    }

    pub fn rename_chat(&self, guid: &str, name: &str) -> Result<()> {
        self.conn.execute("UPDATE chats SET display_name = ?1 WHERE guid = ?2", params![name, guid])?;
        Ok(())
    }

    pub fn set_contact_silenced(&self, raw_handle: &str, silenced: bool) -> Result<usize> {
        let norm = normalize_handle(raw_handle);
        let chats = self.list_chats(300)?;
        let mut touched = 0usize;
        for c in chats {
            if c.participants.iter().any(|p| normalize_handle(&p.handle) == norm) {
                self.conn.execute(
                    "UPDATE chats SET contact_silenced = ?1 WHERE guid = ?2",
                    params![silenced as i64, c.guid],
                )?;
                touched += 1;
            }
        }
        Ok(touched)
    }

    pub fn upsert_message(&self, msg: &MessageRecord) -> Result<()> {
        self.conn.execute(
            "INSERT INTO messages(guid, chat_guid, service, sender, sender_name, is_from_me, text, sent_at, status, read_at, reply_to_guid, edited_at, unsent, attachments_json, reactions_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
             ON CONFLICT(guid) DO UPDATE SET
               text = excluded.text,
               status = excluded.status,
               read_at = excluded.read_at,
               edited_at = excluded.edited_at,
               unsent = excluded.unsent,
               reactions_json = excluded.reactions_json",
            params![
                msg.guid,
                msg.chat_guid,
                msg.service,
                msg.sender,
                msg.sender_name,
                msg.is_from_me as i64,
                msg.text,
                msg.sent_at,
                msg.status,
                msg.read_at,
                msg.reply_to_guid,
                msg.edited_at,
                msg.unsent as i64,
                serde_json::to_string(&msg.attachments)?,
                serde_json::to_string(&msg.reactions)?,
            ],
        )?;
        let preview = if msg.unsent {
            "Message unsent".to_owned()
        } else if !msg.text.is_empty() {
            msg.text.clone()
        } else if let Some(att) = msg.attachments.first() {
            format!("Attachment: {}", att.name)
        } else {
            String::new()
        };
        self.conn.execute(
            "UPDATE chats SET last_text = ?1, last_date = MAX(last_date, ?2), service = ?3 WHERE guid = ?4",
            params![preview, msg.sent_at, msg.service, msg.chat_guid],
        )?;
        Ok(())
    }

    pub fn list_messages(&self, chat_guid: &str, limit: i64) -> Result<Vec<MessageRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT guid, chat_guid, service, sender, sender_name, is_from_me, text, sent_at, status, read_at, reply_to_guid, edited_at, unsent, attachments_json, reactions_json
             FROM messages WHERE chat_guid = ?1 ORDER BY sent_at DESC LIMIT ?2",
        )?;
        let mut list: Vec<MessageRecord> = stmt
            .query_map(params![chat_guid, limit], row_to_message)?
            .filter_map(Result::ok)
            .collect();
        list.reverse();
        Ok(list)
    }

    /// Full-text search across all stored messages using SQLite FTS5.
    pub fn search_messages(&self, query: &str, limit: i64) -> Result<Vec<MessageRecord>> {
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
            "SELECT m.guid, m.chat_guid, m.service, m.sender, m.sender_name, m.is_from_me, m.text, m.sent_at, m.status, m.read_at, m.reply_to_guid, m.edited_at, m.unsent, m.attachments_json, m.reactions_json
             FROM messages_fts f
             JOIN messages m ON m.rowid = f.rowid
             WHERE messages_fts MATCH ?1 AND m.unsent = 0
             ORDER BY m.sent_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![clean, limit], row_to_message)?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn edit_message(&self, guid: &str, new_text: &str, now_ms: i64) -> Result<Option<MessageRecord>> {
        self.conn.execute(
            "UPDATE messages SET text = ?1, edited_at = ?2 WHERE guid = ?3 AND unsent = 0",
            params![new_text, now_ms, guid],
        )?;
        self.get_message(guid)
    }

    pub fn unsend_message(&self, guid: &str, now_ms: i64) -> Result<Option<MessageRecord>> {
        self.conn.execute(
            "UPDATE messages SET text = '', unsent = 1, edited_at = ?1 WHERE guid = ?2",
            params![now_ms, guid],
        )?;
        self.get_message(guid)
    }

    pub fn toggle_reaction(
        &self,
        guid: &str,
        kind: &str,
        emoji: Option<String>,
        sender: &str,
        from_me: bool,
        remove: bool,
    ) -> Result<Option<MessageRecord>> {
        let Some(mut msg) = self.get_message(guid)? else {
            return Ok(None);
        };
        msg.reactions.retain(|r| !(r.from_me == from_me && r.sender == sender && r.kind == kind && r.emoji == emoji));
        if !remove {
            msg.reactions.push(Reaction {
                kind: kind.to_owned(),
                emoji,
                sender: sender.to_owned(),
                from_me,
            });
        }
        self.conn.execute(
            "UPDATE messages SET reactions_json = ?1 WHERE guid = ?2",
            params![serde_json::to_string(&msg.reactions)?, guid],
        )?;
        Ok(Some(msg))
    }

    pub fn get_message(&self, guid: &str) -> Result<Option<MessageRecord>> {
        self.conn
            .query_row(
                "SELECT guid, chat_guid, service, sender, sender_name, is_from_me, text, sent_at, status, read_at, reply_to_guid, edited_at, unsent, attachments_json, reactions_json
                 FROM messages WHERE guid = ?1",
                params![guid],
                row_to_message,
            )
            .optional()
            .map_err(Into::into)
    }

    pub fn chat_count(&self) -> i64 {
        self.conn
            .query_row("SELECT COUNT(*) FROM chats", [], |r| r.get(0))
            .unwrap_or(0)
    }

    /// Stores an encrypted attachment blob on disk (`AES-256-GCM`) and returns its metadata.
    pub fn store_attachment(&self, name: &str, mime: &str, bytes: &[u8]) -> Result<AttachmentMeta> {
        let id = Uuid::new_v4().to_string();
        let sha = hex::encode(Sha256::digest(bytes));
        let cipher = Aes256Gcm::new_from_slice(&self.att_key)
            .map_err(|_| anyhow!("attachment cipher init"))?;
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let ct = cipher
            .encrypt(Nonce::from_slice(&nonce_bytes), bytes)
            .map_err(|_| anyhow!("encrypting attachment"))?;
        let mut out = Vec::with_capacity(4 + 12 + ct.len());
        out.extend_from_slice(ATT_MAGIC);
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ct);
        write_atomic_private(&self.dir.join("attachments").join(format!("{id}.enc")), &out)?;
        Ok(AttachmentMeta {
            id,
            name: name.to_owned(),
            mime: mime.to_owned(),
            size: bytes.len(),
            sha256: sha,
        })
    }

    pub fn read_attachment(&self, id: &str) -> Result<Vec<u8>> {
        if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            bail!("invalid attachment id");
        }
        let raw = fs::read(self.dir.join("attachments").join(format!("{id}.enc")))?;
        if raw.len() < 4 + 12 + 16 || &raw[..4] != ATT_MAGIC {
            bail!("corrupt encrypted attachment");
        }
        let cipher = Aes256Gcm::new_from_slice(&self.att_key)
            .map_err(|_| anyhow!("attachment cipher init"))?;
        cipher
            .decrypt(Nonce::from_slice(&raw[4..16]), &raw[16..])
            .map_err(|_| anyhow!("decrypting attachment"))
    }
}

fn row_to_chat(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChatRecord> {
    let p_json: String = row.get(3)?;
    Ok(ChatRecord {
        guid: row.get(0)?,
        service: row.get(1)?,
        display_name: row.get(2)?,
        participants: serde_json::from_str(&p_json).unwrap_or_default(),
        is_group: row.get::<_, i64>(4)? != 0,
        last_text: row.get(5)?,
        last_date: row.get(6)?,
        unread_count: row.get(7)?,
        pinned: row.get::<_, i64>(8)? != 0,
        muted: row.get::<_, i64>(9)? != 0,
        contact_silenced: row.get::<_, i64>(10)? != 0,
    })
}

fn row_to_message(row: &rusqlite::Row<'_>) -> rusqlite::Result<MessageRecord> {
    let att_json: String = row.get(13)?;
    let react_json: String = row.get(14)?;
    Ok(MessageRecord {
        guid: row.get(0)?,
        chat_guid: row.get(1)?,
        service: row.get(2)?,
        sender: row.get(3)?,
        sender_name: row.get(4)?,
        is_from_me: row.get::<_, i64>(5)? != 0,
        text: row.get(6)?,
        sent_at: row.get(7)?,
        status: row.get(8)?,
        read_at: row.get(9)?,
        reply_to_guid: row.get(10)?,
        edited_at: row.get(11)?,
        unsent: row.get::<_, i64>(12)? != 0,
        attachments: serde_json::from_str(&att_json).unwrap_or_default(),
        reactions: serde_json::from_str(&react_json).unwrap_or_default(),
    })
}

fn load_or_create_key(dir: &Path) -> Result<[u8; 32]> {
    let path = dir.join(KEY_FILE);
    let raw = if path.exists() {
        fs::read(&path)?
    } else {
        let mut s = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut s);
        write_atomic_private(&path, &s)?;
        s.to_vec()
    };
    let mut h = Sha256::new();
    h.update(b"yuzu-msgd:store-key:v1:");
    h.update(&raw);
    let d = h.finalize();
    let mut key = [0u8; 32];
    key.copy_from_slice(&d);
    Ok(key)
}

pub fn ensure_private_dir(dir: &Path) -> Result<()> {
    if !dir.exists() {
        fs::create_dir_all(dir)?;
    }
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
    Ok(())
}

pub fn write_atomic_private(path: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        ensure_private_dir(parent)?;
    }
    let tmp = path.with_extension(format!("tmp.{}", Uuid::new_v4()));
    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(&tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
    fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fts5_search_edit_unsend_reactions_and_encrypted_attachments() {
        let tmp = tempfile::tempdir().unwrap();
        let store = MessageStore::open(tmp.path().to_path_buf()).unwrap();
        store
            .upsert_chat(&ChatRecord {
                guid: "iMessage;-;+16045550123".into(),
                service: "imessage".into(),
                display_name: "Nadia".into(),
                participants: vec![Participant {
                    handle: "+1 (604) 555-0123".into(),
                    display_name: "Nadia".into(),
                }],
                is_group: false,
                last_text: String::new(),
                last_date: 1000,
                unread_count: 1,
                pinned: true,
                muted: false,
                contact_silenced: false,
            })
            .unwrap();

        // E.164 normalization unifies SMS & iMessage handles
        assert!(store.find_chat_by_handle("604-555-0123").is_some());

        let att = store.store_attachment("photo.png", "image/png", b"PNGDATA123").unwrap();
        assert_eq!(store.read_attachment(&att.id).unwrap(), b"PNGDATA123");

        store
            .upsert_message(&MessageRecord {
                guid: "m1".into(),
                chat_guid: "iMessage;-;+16045550123".into(),
                service: "imessage".into(),
                sender: "+16045550123".into(),
                sender_name: "Nadia".into(),
                is_from_me: false,
                text: "Meet at Victoria Harbour sunset".into(),
                sent_at: 2000,
                status: "delivered".into(),
                read_at: 0,
                reply_to_guid: None,
                edited_at: None,
                unsent: false,
                attachments: vec![att],
                reactions: vec![],
            })
            .unwrap();

        // FTS5 search finds the message
        let found = store.search_messages("Victoria", 10).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].guid, "m1");

        // Custom emoji reaction
        let reacted = store
            .toggle_reaction("m1", "custom", Some("🔥".into()), "me", true, false)
            .unwrap()
            .unwrap();
        assert_eq!(reacted.reactions.len(), 1);
        assert_eq!(reacted.reactions[0].emoji.as_deref(), Some("🔥"));

        // Edit updates FTS5 index
        store.edit_message("m1", "Meet at Beacon Hill Park", 2500).unwrap();
        assert!(store.search_messages("Victoria", 10).unwrap().is_empty());
        assert_eq!(store.search_messages("Beacon", 10).unwrap().len(), 1);

        // Unsend removes from FTS5 search
        store.unsend_message("m1", 3000).unwrap();
        assert!(store.search_messages("Beacon", 10).unwrap().is_empty());
    }
}
