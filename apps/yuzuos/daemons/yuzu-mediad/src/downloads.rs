// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::rpc::MediaDaemonState;
use crate::store::MediaStore;
use crate::types::MediaItem;
use anyhow::{anyhow, Result};
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::sync::Semaphore;

const MAX_ARTWORK_CACHE_BYTES: u64 = 300 * 1024 * 1024;
const STREAM_UA: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadEntry {
    pub id: String,
    pub imdb_id: String,
    pub season: u32,
    pub episode: u32,
    pub title: String,
    pub quality: String,
    pub file_path: String,
    pub status: String,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub error: Option<String>,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Default)]
pub struct DownloadManager {
    active: Mutex<HashMap<String, tokio::task::AbortHandle>>,
}

impl DownloadManager {
    pub fn cancel_task(&self, id: &str) {
        if let Ok(mut g) = self.active.lock() {
            if let Some(handle) = g.remove(id) {
                handle.abort();
            }
        }
    }
}

pub fn init_schema(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS downloads (
            id TEXT PRIMARY KEY,
            imdb_id TEXT NOT NULL,
            season INTEGER NOT NULL DEFAULT 0,
            episode INTEGER NOT NULL DEFAULT 0,
            title TEXT NOT NULL,
            quality TEXT NOT NULL DEFAULT '1080p',
            file_path TEXT NOT NULL,
            status TEXT NOT NULL,
            bytes_downloaded INTEGER NOT NULL DEFAULT 0,
            total_bytes INTEGER NOT NULL DEFAULT 0,
            error TEXT,
            created_at_ms INTEGER NOT NULL,
            updated_at_ms INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_downloads_imdb ON downloads(imdb_id, season, episode);",
    )?;
    Ok(())
}

fn data_root() -> PathBuf {
    let base = std::env::var("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
            PathBuf::from(home).join(".local/share")
        });
    base.join("yuzu-mediad")
}

pub fn artwork_dir() -> PathBuf {
    data_root().join("artwork")
}

pub fn downloads_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
    PathBuf::from(home).join("Videos").join("Cinema Downloads")
}

pub fn sanitize_id(raw: &str) -> String {
    let out: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(64)
        .collect();
    if out.is_empty() { "item".to_string() } else { out }
}

pub fn artwork_path_for(imdb_id: &str, slot: &str) -> PathBuf {
    let clean_slot = if slot == "backdrop" { "backdrop" } else { "poster" };
    artwork_dir().join(format!("{}-{clean_slot}.jpg", sanitize_id(imdb_id)))
}

/// Rewrites `poster`/`backdrop` to local filesystem paths whenever cached on disk for offline use.
/// Native `ImgElement` loads raw absolute paths directly (without a `file://` prefix).
pub fn apply_cached_artwork(item: &mut MediaItem) {
    if !item.imdb_id.starts_with("tt") {
        return;
    }
    let poster_p = artwork_path_for(&item.imdb_id, "poster");
    if poster_p.is_file() {
        item.poster = Some(poster_p.to_string_lossy().to_string());
    }
    let back_p = artwork_path_for(&item.imdb_id, "backdrop");
    if back_p.is_file() {
        item.backdrop = Some(back_p.to_string_lossy().to_string());
    }
}

/// Downloads missing poster/backdrop images into `~/.local/share/yuzu-mediad/artwork/` in background.
pub async fn warm_artwork_cache(http: &reqwest::Client, items: &[MediaItem]) {
    let dir = artwork_dir();
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let sem = Arc::new(Semaphore::new(4));
    let mut tasks = Vec::new();
    for item in items.iter().take(96) {
        if !item.imdb_id.starts_with("tt") {
            continue;
        }
        for slot in ["poster", "backdrop"] {
            let dest = artwork_path_for(&item.imdb_id, slot);
            if dest.is_file() {
                continue;
            }
            let url = if slot == "poster" {
                format!("https://live.metahub.space/poster/medium/{}/img", sanitize_id(&item.imdb_id))
            } else {
                format!("https://live.metahub.space/background/medium/{}/img", sanitize_id(&item.imdb_id))
            };
            let client = http.clone();
            let permit_sem = Arc::clone(&sem);
            tasks.push(tokio::spawn(async move {
                let Ok(_permit) = permit_sem.acquire().await else { return };
                let _ = fetch_image_atomic(&client, &url, &dest).await;
            }));
        }
    }
    for t in tasks {
        let _ = t.await;
    }
    prune_artwork_cache(&dir, MAX_ARTWORK_CACHE_BYTES);
}

async fn fetch_image_atomic(http: &reqwest::Client, url: &str, dest: &Path) -> Result<()> {
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(8),
        http.get(url).send(),
    )
    .await??;
    if !resp.status().is_success() {
        return Ok(());
    }
    let bytes = tokio::time::timeout(std::time::Duration::from_secs(10), resp.bytes()).await??;
    if bytes.len() < 1024 || bytes.len() > 8 * 1024 * 1024 {
        return Ok(());
    }
    let tmp = dest.with_extension("part");
    std::fs::write(&tmp, &bytes)?;
    std::fs::rename(&tmp, dest)?;
    Ok(())
}

fn prune_artwork_cache(dir: &Path, max_bytes: u64) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<(PathBuf, u64, std::time::SystemTime)> = Vec::new();
    let mut total = 0u64;
    for entry in rd.flatten() {
        let path = entry.path();
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                total = total.saturating_add(meta.len());
                files.push((path, meta.len(), meta.modified().unwrap_or(std::time::UNIX_EPOCH)));
            }
        }
    }
    if total <= max_bytes {
        return;
    }
    files.sort_by_key(|f| f.2);
    for (path, len, _) in files {
        if total <= max_bytes {
            break;
        }
        if std::fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(len);
        }
    }
}

pub fn list_downloads(store: &MediaStore) -> Result<Vec<DownloadEntry>> {
    init_schema(store.conn())?;
    let mut stmt = store.conn().prepare(
        "SELECT id, imdb_id, season, episode, title, quality, file_path, status,
                bytes_downloaded, total_bytes, error, created_at_ms, updated_at_ms
         FROM downloads ORDER BY updated_at_ms DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(DownloadEntry {
                id: r.get(0)?,
                imdb_id: r.get(1)?,
                season: r.get(2)?,
                episode: r.get(3)?,
                title: r.get(4)?,
                quality: r.get(5)?,
                file_path: r.get(6)?,
                status: r.get(7)?,
                bytes_downloaded: r.get::<_, i64>(8)?.max(0) as u64,
                total_bytes: r.get::<_, i64>(9)?.max(0) as u64,
                error: r.get(10)?,
                created_at_ms: r.get(11)?,
                updated_at_ms: r.get(12)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn upsert_download(store: &MediaStore, d: &DownloadEntry) -> Result<()> {
    init_schema(store.conn())?;
    store.conn().execute(
        "INSERT INTO downloads (id, imdb_id, season, episode, title, quality, file_path, status,
                                bytes_downloaded, total_bytes, error, created_at_ms, updated_at_ms)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
         ON CONFLICT(id) DO UPDATE SET
           status=excluded.status,
           bytes_downloaded=excluded.bytes_downloaded,
           total_bytes=excluded.total_bytes,
           error=excluded.error,
           updated_at_ms=excluded.updated_at_ms",
        params![
            d.id, d.imdb_id, d.season, d.episode, d.title, d.quality, d.file_path, d.status,
            d.bytes_downloaded as i64, d.total_bytes as i64, d.error, d.created_at_ms, d.updated_at_ms
        ],
    )?;
    Ok(())
}

pub fn completed_path_for(
    store: &MediaStore,
    imdb_id: &str,
    season: u32,
    episode: u32,
) -> Option<PathBuf> {
    init_schema(store.conn()).ok()?;
    let path: String = store
        .conn()
        .query_row(
            "SELECT file_path FROM downloads
             WHERE imdb_id=?1 AND season=?2 AND episode=?3 AND status='completed'
             ORDER BY updated_at_ms DESC LIMIT 1",
            params![imdb_id, season, episode],
            |r| r.get(0),
        )
        .ok()?;
    let p = PathBuf::from(path);
    if p.is_file() { Some(p) } else { None }
}

pub fn attach_downloads(store: &MediaStore, items: &mut [MediaItem]) {
    let Ok(list) = list_downloads(store) else { return };
    let mut done_map: HashMap<String, String> = HashMap::new();
    for d in list {
        if d.status == "completed" && Path::new(&d.file_path).is_file() {
            done_map.entry(d.imdb_id).or_insert(d.file_path);
        }
    }
    for it in items.iter_mut() {
        if let Some(lp) = done_map.get(&it.imdb_id) {
            it.local_path = Some(lp.clone());
            if !it.available_providers.iter().any(|p| p == "local") {
                it.available_providers.insert(0, "local".to_string());
            }
        }
    }
}

pub fn downloaded_library_items(store: &MediaStore) -> Vec<MediaItem> {
    let Ok(list) = list_downloads(store) else { return Vec::new() };
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for d in list {
        if d.status != "completed" || !Path::new(&d.file_path).is_file() || !seen.insert(d.imdb_id.clone()) {
            continue;
        }
        if let Ok(Some(mut item)) = store.get_cached_item(&d.imdb_id) {
            item.local_path = Some(d.file_path);
            if !item.available_providers.iter().any(|p| p == "local") {
                item.available_providers.insert(0, "local".to_string());
            }
            apply_cached_artwork(&mut item);
            out.push(item);
        }
    }
    out
}

pub async fn handle(state: &Arc<MediaDaemonState>, method: &str, params: &Value) -> Result<Value> {
    match method {
        "downloads.list" => {
            let list = list_downloads(&state.store.lock().unwrap())?;
            Ok(json!({ "downloads": list }))
        }
        "downloads.start" => {
            let imdb_id = params.get("imdbId").and_then(|v| v.as_str()).filter(|s| !s.is_empty())
                .ok_or_else(|| anyhow!("missing imdbId"))?.to_string();
            let url = params.get("url").and_then(|v| v.as_str()).filter(|s| s.starts_with("http://") || s.starts_with("https://"))
                .ok_or_else(|| anyhow!("download requires an http(s) stream URL"))?.to_string();
            let season = params.get("season").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            let episode = params.get("episode").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            let title = params.get("title").and_then(|v| v.as_str()).unwrap_or(&imdb_id).to_string();
            let quality = params.get("quality").and_then(|v| v.as_str()).unwrap_or("1080p").to_string();
            let id = format!("{}:s{}e{}", sanitize_id(&imdb_id), season, episode);
            let dir = downloads_dir();
            std::fs::create_dir_all(&dir)?;
            let fname = if season > 0 && episode > 0 {
                format!("{}-s{:02}e{:02}.mp4", sanitize_id(&imdb_id), season, episode)
            } else {
                format!("{}.mp4", sanitize_id(&imdb_id))
            };
            let dest = dir.join(fname);
            let now = Utc::now().timestamp_millis();
            let entry = DownloadEntry {
                id: id.clone(), imdb_id: imdb_id.clone(), season, episode, title, quality,
                file_path: dest.to_string_lossy().to_string(),
                status: "downloading".to_string(),
                bytes_downloaded: 0, total_bytes: 0, error: None,
                created_at_ms: now, updated_at_ms: now,
            };
            state.downloads.cancel_task(&id);
            upsert_download(&state.store.lock().unwrap(), &entry)?;

            let bg_state = Arc::clone(state);
            let bg_entry = entry.clone();
            let task = tokio::spawn(async move {
                // Warm artwork offline alongside the video download.
                let cached_item = bg_state
                    .store
                    .lock()
                    .ok()
                    .and_then(|s| s.get_cached_item(&bg_entry.imdb_id).ok().flatten());
                if let Some(item) = cached_item {
                    warm_artwork_cache(&bg_state.http, &[item]).await;
                }
                let result = run_download_job(&bg_state, &bg_entry, &url, &dest).await;
                let mut final_entry = bg_entry.clone();
                final_entry.updated_at_ms = Utc::now().timestamp_millis();
                match result {
                    Ok(bytes) => {
                        final_entry.status = "completed".to_string();
                        final_entry.bytes_downloaded = bytes;
                        final_entry.total_bytes = final_entry.total_bytes.max(bytes);
                    }
                    Err(e) => {
                        let _ = std::fs::remove_file(dest.with_extension("part"));
                        final_entry.status = "failed".to_string();
                        final_entry.error = Some(e.to_string());
                    }
                }
                if let Ok(s) = bg_state.store.lock() {
                    let _ = upsert_download(&s, &final_entry);
                }
                if let Ok(mut g) = bg_state.downloads.active.lock() {
                    g.remove(&final_entry.id);
                }
            });
            if let Ok(mut g) = state.downloads.active.lock() {
                g.insert(id, task.abort_handle());
            }
            Ok(json!({ "download": entry }))
        }
        "downloads.remove" => {
            let id = params.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty())
                .ok_or_else(|| anyhow!("missing download id"))?;
            state.downloads.cancel_task(id);
            let s = state.store.lock().unwrap();
            init_schema(s.conn())?;
            if let Ok(path) = s.conn().query_row("SELECT file_path FROM downloads WHERE id=?1", params![id], |r| r.get::<_, String>(0)) {
                let p = PathBuf::from(path);
                let _ = std::fs::remove_file(&p);
                let _ = std::fs::remove_file(p.with_extension("part"));
            }
            s.conn().execute("DELETE FROM downloads WHERE id=?1", params![id])?;
            Ok(json!({ "ok": true }))
        }
        _ => Err(anyhow!("unknown download method '{method}'")),
    }
}

async fn run_download_job(state: &Arc<MediaDaemonState>, entry: &DownloadEntry, url: &str, dest: &Path) -> Result<u64> {
    let part = dest.with_extension("part");
    if url.to_ascii_lowercase().contains(".m3u8") {
        let mut child = Command::new("ffmpeg")
            .kill_on_drop(true)
            .args([
                "-nostdin",
                "-y",
                "-v",
                "error",
                "-user_agent",
                STREAM_UA,
                "-i",
                url,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                "-f",
                "mp4",
            ])
            .arg(&part)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()?;
        let status = loop {
            if let Some(st) = child.try_wait()? {
                break st;
            }
            if let Ok(meta) = std::fs::metadata(&part) {
                let mut upd = entry.clone();
                upd.bytes_downloaded = meta.len();
                upd.updated_at_ms = Utc::now().timestamp_millis();
                if let Ok(s) = state.store.lock() { let _ = upsert_download(&s, &upd); }
            }
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        };
        if !status.success() {
            return Err(anyhow!("ffmpeg remux failed ({})", status));
        }
        std::fs::rename(&part, dest)?;
        return Ok(std::fs::metadata(dest)?.len());
    }

    let mut resp = state.http.get(url).header("User-Agent", STREAM_UA).send().await?.error_for_status()?;
    let total = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&part).await?;
    let mut downloaded = 0u64;
    let mut last_flush = 0u64;
    while let Some(chunk) = resp.chunk().await? {
        file.write_all(&chunk).await?;
        downloaded += chunk.len() as u64;
        if downloaded.saturating_sub(last_flush) >= 1_048_576 {
            last_flush = downloaded;
            let mut upd = entry.clone();
            upd.bytes_downloaded = downloaded;
            upd.total_bytes = total;
            upd.updated_at_ms = Utc::now().timestamp_millis();
            if let Ok(s) = state.store.lock() { let _ = upsert_download(&s, &upd); }
        }
    }
    file.flush().await?;
    drop(file);
    std::fs::rename(&part, dest)?;
    Ok(downloaded)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn download_store_tracks_completed_files_and_sanitizes_paths() {
        assert_eq!(sanitize_id("../tt0088763/evil"), "tt0088763evil");
        let store = MediaStore::open(Path::new(":memory:")).unwrap();
        let tmp = std::env::temp_dir().join(format!("yuzu-dl-test-{}.mp4", Utc::now().timestamp_nanos_opt().unwrap_or(1)));
        std::fs::write(&tmp, b"demo").unwrap();
        let entry = DownloadEntry {
            id: "tt0088763:s0e0".into(), imdb_id: "tt0088763".into(), season: 0, episode: 0,
            title: "Back to the Future".into(), quality: "1080p".into(),
            file_path: tmp.to_string_lossy().into(), status: "completed".into(),
            bytes_downloaded: 4, total_bytes: 4, error: None, created_at_ms: 1, updated_at_ms: 2,
        };
        upsert_download(&store, &entry).unwrap();
        assert_eq!(completed_path_for(&store, "tt0088763", 0, 0).as_deref(), Some(tmp.as_path()));
        let _ = std::fs::remove_file(&tmp);
    }
}
