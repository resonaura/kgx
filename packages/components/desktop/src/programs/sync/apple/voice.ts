/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';
import {
  createICloudDriveFolder,
  downloadICloudDriveFile,
  ICLOUD_DRIVE_ROOT,
  listICloudDriveFolder,
  renameICloudDriveItem,
  trashICloudDriveItem,
  uploadICloudDriveFile,
  type ICloudDriveItem,
} from './drive.js';

const VOICE_FOLDER_NAME = 'Voice Memos';
const AUDIO_EXT = /\.(m4a|wav|mp3|aac|caf|ogg|flac)$/i;

export interface AppleVoiceMemoItem {
  readonly drivewsid: string;
  readonly docwsid: string;
  readonly zone: string;
  readonly name: string;
  readonly title: string;
  readonly folderName?: string;
  readonly folderDriveId?: string;
  readonly modified: number;
  readonly created: number;
  readonly size: number;
  readonly etag?: string;
}

const stripExt = (name: string): string => name.replace(/\.[^.]+$/, '').trim() || name;

/** Finds or creates the `Voice Memos` folder in the user's iCloud Drive root. */
export async function ensureVoiceMemosDriveFolder(
  account: Pick<AppleAccount, 'ask'>,
  createIfMissing = false,
): Promise<ICloudDriveItem | null> {
  const root = await listICloudDriveFolder(account, ICLOUD_DRIVE_ROOT);
  const existing = root.items.find(
    (item) =>
      (item.type === 'FOLDER' || item.type === 'APP_LIBRARY') &&
      item.name.trim().toLowerCase() === VOICE_FOLDER_NAME.toLowerCase(),
  );
  if (existing) return existing;
  if (!createIfMissing) return null;
  return createICloudDriveFolder(account, ICLOUD_DRIVE_ROOT, VOICE_FOLDER_NAME);
}

/**
 * Lists audio recordings stored in `iCloud Drive/Voice Memos` and its first-level subfolders
 * (mapping subfolders 1:1 with Voice Memos folders).
 */
export async function listAppleVoiceMemos(
  account: Pick<AppleAccount, 'ask'>,
  createIfMissing = false,
): Promise<{
  readonly folderId: string | null;
  readonly subfolders: ReadonlyMap<string, string>;
  readonly items: readonly AppleVoiceMemoItem[];
}> {
  const folder = await ensureVoiceMemosDriveFolder(account, createIfMissing);
  if (!folder) return { folderId: null, subfolders: new Map(), items: [] };
  const listed = await listICloudDriveFolder(account, folder.drivewsid);
  const items: AppleVoiceMemoItem[] = [];
  const subfolders = new Map<string, string>();

  const pushFiles = (
    entries: readonly ICloudDriveItem[],
    folderName?: string,
    folderDriveId?: string,
  ): void => {
    for (const item of entries) {
      if (item.type !== 'FILE' || !item.docwsid || !AUDIO_EXT.test(item.name)) continue;
      items.push({
        drivewsid: item.drivewsid,
        docwsid: item.docwsid,
        zone: item.zone,
        name: item.name,
        title: stripExt(item.name),
        ...(folderName ? { folderName, folderDriveId } : {}),
        modified: item.modified,
        created: item.created,
        size: item.size,
        ...(item.etag ? { etag: item.etag } : {}),
      });
    }
  };

  pushFiles(listed.items);

  // Pull recordings inside first-level subfolders too so custom Voice Memos folders stay synced.
  const dirs = listed.items.filter((item) => item.type === 'FOLDER' && item.drivewsid);
  for (const dir of dirs) {
    subfolders.set(dir.name.trim(), dir.drivewsid);
    try {
      const sub = await listICloudDriveFolder(account, dir.drivewsid);
      pushFiles(sub.items, dir.name.trim(), dir.drivewsid);
    } catch {
      // Skip unreadable subfolder without aborting sync.
    }
  }

  return { folderId: folder.drivewsid, subfolders, items };
}

/** Downloads an iCloud Drive Voice Memo audio file. */
export function downloadAppleVoiceMemo(
  account: Pick<AppleAccount, 'ask' | 'load'>,
  item: Pick<AppleVoiceMemoItem, 'zone' | 'docwsid'>,
): Promise<Uint8Array> {
  return downloadICloudDriveFile(account, item.zone, item.docwsid);
}

/** Uploads a recording into `iCloud Drive/Voice Memos` (or a named subfolder) so it syncs across devices. */
export async function uploadAppleVoiceMemo(
  account: Pick<AppleAccount, 'ask' | 'reach'>,
  filename: string,
  bytes: Uint8Array,
  mime: string,
  folderId?: string | null,
  subfolderName?: string | null,
): Promise<{ readonly documentId: string; readonly drivewsid: string; readonly folderId: string } | null> {
  const rootFolderId =
    folderId || (await ensureVoiceMemosDriveFolder(account, true))?.drivewsid || null;
  if (!rootFolderId) return null;
  let targetFolderId = rootFolderId;
  if (subfolderName && subfolderName.trim()) {
    const cleanFolder = subfolderName.trim();
    const listed = await listICloudDriveFolder(account, rootFolderId).catch(() => null);
    const existing = listed?.items.find(
      (i) => i.type === 'FOLDER' && i.name.trim().toLowerCase() === cleanFolder.toLowerCase(),
    );
    if (existing) {
      targetFolderId = existing.drivewsid;
    } else {
      const created = await createICloudDriveFolder(account, rootFolderId, cleanFolder).catch(
        () => null,
      );
      if (created) targetFolderId = created.drivewsid;
    }
  }
  const safeName = filename.replaceAll(/[/\\:*?"<>|\p{Cc}]/gu, ' ').trim() || 'Voice Memo.m4a';
  const uploaded = await uploadICloudDriveFile(account, targetFolderId, safeName, bytes, mime);
  return uploaded ? { ...uploaded, folderId: rootFolderId } : null;
}

/** Renames an iCloud Voice Memo file in place. */
export function renameAppleVoiceMemo(
  account: Pick<AppleAccount, 'ask'>,
  item: Pick<AppleVoiceMemoItem, 'drivewsid' | 'etag'>,
  nextFilename: string,
): Promise<void> {
  return renameICloudDriveItem(account, item, nextFilename);
}

/** Moves an iCloud Voice Memo file to iCloud Drive Trash. */
export function deleteAppleVoiceMemo(
  account: Pick<AppleAccount, 'ask'>,
  item: Pick<AppleVoiceMemoItem, 'drivewsid' | 'etag'>,
): Promise<void> {
  return trashICloudDriveItem(account, item);
}
