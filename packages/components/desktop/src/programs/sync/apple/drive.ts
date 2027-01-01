/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleAccount } from './account.js';

export const ICLOUD_DRIVE_ROOT = 'FOLDER::com.apple.CloudDocs::root';

export interface ICloudDriveItem {
  readonly drivewsid: string;
  readonly docwsid?: string;
  readonly zone: string;
  readonly name: string;
  readonly extension?: string;
  readonly type: 'FILE' | 'FOLDER' | 'APP_LIBRARY';
  readonly size: number;
  readonly modified: number;
  readonly created: number;
  readonly etag?: string;
  readonly parentId?: string;
}

interface RawDriveItem {
  readonly drivewsid?: string;
  readonly docwsid?: string;
  readonly zone?: string;
  readonly name?: string;
  readonly extension?: string;
  readonly type?: string;
  readonly size?: number;
  readonly dateModified?: string;
  readonly dateCreated?: string;
  readonly etag?: string;
  readonly parentId?: string;
  readonly items?: readonly RawDriveItem[];
}

function parseTime(raw: string | undefined): number {
  if (!raw) return Date.now();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toDriveItem(raw: RawDriveItem, fallbackParent: string): ICloudDriveItem | null {
  if (!raw.drivewsid || !raw.name) return null;
  const kind =
    raw.type === 'FOLDER'
      ? 'FOLDER'
      : raw.type === 'APP_LIBRARY'
        ? 'APP_LIBRARY'
        : 'FILE';
  const ext = raw.extension?.trim();
  const fullName =
    kind === 'FILE' && ext && !raw.name.toLowerCase().endsWith(`.${ext.toLowerCase()}`)
      ? `${raw.name}.${ext}`
      : raw.name;
  return {
    drivewsid: raw.drivewsid,
    ...(raw.docwsid ? { docwsid: raw.docwsid } : {}),
    zone: raw.zone || 'com.apple.CloudDocs',
    name: fullName,
    ...(ext ? { extension: ext } : {}),
    type: kind,
    size: typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0,
    modified: parseTime(raw.dateModified),
    created: parseTime(raw.dateCreated ?? raw.dateModified),
    ...(raw.etag ? { etag: raw.etag } : {}),
    parentId: raw.parentId ?? fallbackParent,
  };
}

/** Lists a folder in iCloud Drive via `drivews/retrieveItemDetailsInFolders`. */
export async function listICloudDriveFolder(
  account: Pick<AppleAccount, 'ask'>,
  drivewsid: string = ICLOUD_DRIVE_ROOT,
): Promise<{ readonly name: string; readonly items: readonly ICloudDriveItem[] }> {
  const response = (await account.ask('drivews', '/retrieveItemDetailsInFolders', [
    { drivewsid, partialData: false },
  ])) as readonly RawDriveItem[];
  const folder = Array.isArray(response) ? response[0] : undefined;
  if (!folder) return { name: 'iCloud Drive', items: [] };
  const rawItems = folder.items ?? [];
  const items: ICloudDriveItem[] = [];
  for (const one of rawItems) {
    const parsed = toDriveItem(one, drivewsid);
    if (parsed) items.push(parsed);
  }
  return {
    name: drivewsid === ICLOUD_DRIVE_ROOT ? 'iCloud Drive' : (folder.name ?? 'Folder'),
    items,
  };
}

/** Downloads raw bytes of an iCloud Drive file via `docws` download token. */
export async function downloadICloudDriveFile(
  account: Pick<AppleAccount, 'ask' | 'load'>,
  zone: string,
  docwsid: string,
): Promise<Uint8Array> {
  const safeZone = encodeURIComponent(zone || 'com.apple.CloudDocs');
  const safeDoc = encodeURIComponent(docwsid);
  const info = (await account.ask(
    'docws',
    `/ws/${safeZone}/download/by_id?document_id=${safeDoc}`,
  )) as { readonly data_token?: { readonly url?: string } };
  const url = info?.data_token?.url;
  if (!url) throw new Error('iCloud Drive did not return a download URL.');
  return account.load(url);
}

/** Creates a new folder in iCloud Drive via `drivews/createFolders`. */
export async function createICloudDriveFolder(
  account: Pick<AppleAccount, 'ask'>,
  parentDrivewsid: string,
  name: string,
): Promise<ICloudDriveItem | null> {
  const res = (await account.ask('drivews', '/createFolders', {
    destinationDrivewsId: parentDrivewsid,
    folders: [{ clientId: `yuzu-${Date.now()}`, name }],
  })) as { readonly folders?: readonly RawDriveItem[] };
  const created = res?.folders?.[0];
  return created ? toDriveItem(created, parentDrivewsid) : null;
}

/** Renames an item in iCloud Drive via `drivews/renameItems`. */
export async function renameICloudDriveItem(
  account: Pick<AppleAccount, 'ask'>,
  item: Pick<ICloudDriveItem, 'drivewsid' | 'etag'>,
  name: string,
): Promise<void> {
  await account.ask('drivews', '/renameItems', {
    items: [
      {
        drivewsid: item.drivewsid,
        ...(item.etag ? { etag: item.etag } : {}),
        name,
      },
    ],
  });
}

/** Moves an item in iCloud Drive to Apple's iCloud Trash via `drivews/moveItemsToTrash`. */
export async function trashICloudDriveItem(
  account: Pick<AppleAccount, 'ask'>,
  item: Pick<ICloudDriveItem, 'drivewsid' | 'etag'>,
): Promise<void> {
  await account.ask('drivews', '/moveItemsToTrash', {
    items: [
      {
        drivewsid: item.drivewsid,
        ...(item.etag ? { etag: item.etag } : {}),
      },
    ],
  });
}

/** Uploads a file into an iCloud Drive folder via `docws` web upload + document registration. */
export async function uploadICloudDriveFile(
  account: Pick<AppleAccount, 'ask' | 'reach'>,
  parentDrivewsid: string,
  filename: string,
  bytes: Uint8Array,
  mime = 'application/octet-stream',
  zone = 'com.apple.CloudDocs',
  fetchFn: typeof fetch = fetch,
): Promise<{ readonly documentId: string; readonly drivewsid: string } | null> {
  const safeZone = encodeURIComponent(zone);
  const ticket = (await account.ask('docws', `/ws/${safeZone}/upload/web`, {
    filename,
    type: 'FILE',
    content_type: mime,
    size: bytes.byteLength,
  })) as readonly { readonly document_id?: string; readonly url?: string }[];
  const first = Array.isArray(ticket) ? ticket[0] : undefined;
  const documentId = first?.document_id;
  const uploadUrl = first?.url;
  if (!documentId || !uploadUrl) return null;

  const form = new FormData();
  form.append('files', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), filename);
  const up = await fetchFn(account.reach(uploadUrl), { method: 'POST', body: form });
  if (!up.ok) throw new Error(`iCloud Drive upload failed (${up.status})`);
  const uploaded = (await up.json()) as {
    readonly singleFile?: {
      readonly wrappingKey?: string;
      readonly fileChecksum?: string;
      readonly receipt?: string;
      readonly size?: number;
      readonly referenceChecksum?: string;
    };
  };
  const sf = uploaded.singleFile;
  if (!sf?.fileChecksum || !sf?.receipt) return null;
  const now = Date.now();
  const folderId = parentDrivewsid.split('::').at(-1) ?? parentDrivewsid;
  await account.ask('docws', `/ws/${safeZone}/update/documents`, {
    data: {
      signature: sf.fileChecksum,
      wrapping_key: sf.wrappingKey ?? '',
      reference_signature: sf.referenceChecksum ?? '',
      receipt: sf.receipt,
      size: sf.size ?? bytes.byteLength,
    },
    command: 'add_file',
    document_id: documentId,
    path: { starting_document_id: folderId, path: filename },
    allow_conflict: true,
    file_flags: { is_writable: true, is_executable: false, is_hidden: false },
    mtime: now,
    btime: now,
  });
  return { documentId, drivewsid: `FILE::${zone}::${documentId}` };
}
