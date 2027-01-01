/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { ICLOUD_DRIVE_ROOT, type ICloudDriveItem } from '@kgx/desktop/programs';
import { ICLOUD_DRIVE } from '@kgx/yuzu-files';
export interface FolderCacheEntry {
  readonly name: string;
  readonly items: readonly ICloudDriveItem[];
  readonly at: number;
}

export const FOLDER_TTL_MS = 30_000;
export const entryIdOf = (drivewsid: string): string =>
  drivewsid === ICLOUD_DRIVE_ROOT
    ? ICLOUD_DRIVE
    : `${ICLOUD_DRIVE}/${encodeURIComponent(drivewsid)}`;

export const drivewsidOf = (id: string): string => {
  if (id === ICLOUD_DRIVE || id === `${ICLOUD_DRIVE}/`) return ICLOUD_DRIVE_ROOT;
  return decodeURIComponent(id.slice(ICLOUD_DRIVE.length + 1));
};

export const safeFileName = (name: string): string =>
  name
    .replaceAll(/[/\\\0]/g, '_')
    .trim()
    .replace(/^(?:\.{1,2}|\.etag)$/, '_$&') || 'file';
export const docDirOf = (cacheDir: string, docwsid: string): string =>
  join(cacheDir, 'files', docwsid.replaceAll(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.{1,2}$/, '_$&'));

export const cachedFile = (cacheDir: string, item: ICloudDriveItem): boolean => {
  if (!item.docwsid) return false;
  const dir = docDirOf(cacheDir, item.docwsid);
  const filePath = join(dir, safeFileName(item.name));
  if (!existsSync(filePath)) return false;
  try {
    const etagPath = join(dir, '.etag');
    const cachedEtag = existsSync(etagPath) ? readFileSync(etagPath, 'utf8').trim() : '';
    return !item.etag || cachedEtag === item.etag;
  } catch {
    return false;
  }
};
