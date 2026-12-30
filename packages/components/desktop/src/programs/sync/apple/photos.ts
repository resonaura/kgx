/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PhotoRecord } from '../photo-dedup.js';
import type { AppleAccount } from './account.js';
import { base64ToBytes } from './srp.js';

/** The photos of iCloud, from the newest on. */

const decoder = new TextDecoder();

interface CkAssetValue {
  readonly downloadURL?: string;
  readonly fileChecksum?: string;
  readonly size?: number;
}

interface CkField {
  readonly value?: unknown;
}

interface CkRecord {
  readonly recordName: string;
  readonly recordType: string;
  readonly fields?: Readonly<Record<string, CkField>>;
}

const decodeFilenameEnc = (raw: unknown): string => {
  if (typeof raw !== 'string' || raw.trim() === '') return 'IMG.JPG';
  try {
    return decoder.decode(base64ToBytes(raw)).trim() || 'IMG.JPG';
  } catch {
    return raw;
  }
};

const isVideoItemType = (itemType: unknown, filename: string): boolean => {
  if (typeof itemType === 'string' && /movie|video|mpeg-4|quicktime/i.test(itemType)) return true;
  return /\.(mov|mp4|m4v|webm|avi|mkv)$/i.test(filename);
};

/** The address has a gap for a name of the file. */
const addressOf = (one: CkAssetValue | undefined, filename: string): string | undefined =>
  one?.downloadURL?.replace('${f}', encodeURIComponent(filename));

/** Parses raw CloudKit `CPLAsset` + `CPLMaster` records into unified `PhotoRecord` objects. */
export function parseICloudPhotoRecords(
  records: readonly CkRecord[],
  reach: (url: string) => string = (url) => url,
): readonly PhotoRecord[] {
  const masters = new Map<string, CkRecord>();
  const assets: CkRecord[] = [];
  for (const rec of records) {
    if (rec.recordType === 'CPLMaster') masters.set(rec.recordName, rec);
    else if (rec.recordType === 'CPLAsset') assets.push(rec);
  }

  const out: PhotoRecord[] = [];
  for (const asset of assets) {
    const af = asset.fields ?? {};
    if (af.isDeleted?.value || af.isHidden?.value) continue;
    const masterRef = af.masterRef?.value as { readonly recordName?: string } | undefined;
    const master = masterRef?.recordName ? masters.get(masterRef.recordName) : undefined;
    const mf = master?.fields ?? {};

    const filename = decodeFilenameEnc(mf.filenameEnc?.value);
    const mediaType = isVideoItemType(mf.itemType?.value, filename) ? 'video' : 'image';
    const origRes = mf.resOriginalRes?.value as CkAssetValue | undefined;
    // What was changed in a photo is with the asset, and the photo as it was taken with the master.
    const picture = (key: string): CkAssetValue | undefined =>
      (af[key]?.value ?? mf[key]?.value) as CkAssetValue | undefined;
    const thumbRes = picture('resJPEGThumbRes') ?? picture('resJPEGMedRes') ?? origRes;
    const wholeRes =
      mediaType === 'image'
        ? (picture('resJPEGFullRes') ??
          (/heic|heif|raw/i.test(String(mf.itemType?.value))
            ? picture('resJPEGMedRes')
            : undefined) ??
          origRes)
        : origRes;
    const thumbnailUrl = addressOf(thumbRes, filename);
    const originalUrl = addressOf(wholeRes, filename);

    const width =
      typeof mf.resOriginalWidth?.value === 'number' ? mf.resOriginalWidth.value : undefined;
    const height =
      typeof mf.resOriginalHeight?.value === 'number' ? mf.resOriginalHeight.value : undefined;
    const takenAt =
      typeof af.assetDate?.value === 'number'
        ? af.assetDate.value
        : typeof af.addedDate?.value === 'number'
          ? af.addedDate.value
          : Date.now();

    out.push({
      id: `icloud:${asset.recordName}`,
      source: 'icloud',
      sourceId: asset.recordName,
      filename,
      mediaType,
      takenAt,
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(origRes?.size !== undefined ? { fileSize: origRes.size } : {}),
      ...(origRes?.fileChecksum ? { checksum: origRes.fileChecksum } : {}),
      favorite: Boolean(af.isFavorite?.value),
      ...(thumbnailUrl ? { thumbnailUrl: reach(thumbnailUrl) } : {}),
      ...(originalUrl ? { originalUrl: reach(originalUrl) } : {}),
    });
  }

  return out;
}

const PATH = '/database/1/com.apple.photos.cloud/production/private/records/query?remapEnums=true';
/** Photos of one question. Each has two records, and the service gives 200 at most. */
const PAGE = 100;
const KEYS = [
  'resJPEGFullRes',
  'resJPEGMedRes',
  'resJPEGThumbRes',
  'resOriginalRes',
  'resOriginalWidth',
  'resOriginalHeight',
  'filenameEnc',
  'itemType',
  'masterRef',
  'assetDate',
  'addedDate',
  'isFavorite',
  'isHidden',
  'isDeleted',
];

/** The library page by page, so that the first photos are seen at once. */
export async function* applePhotos(
  account: AppleAccount,
): AsyncGenerator<readonly PhotoRecord[], void, void> {
  for (let rank = 0; ; rank += PAGE) {
    const told = await account.ask('ckdatabasews', PATH, {
      zoneID: { zoneName: 'PrimarySync' },
      resultsLimit: PAGE * 2,
      desiredKeys: KEYS,
      query: {
        recordType: 'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted',
        filterBy: [
          {
            fieldName: 'startRank',
            comparator: 'EQUALS',
            fieldValue: { value: rank, type: 'INT64' },
          },
          {
            fieldName: 'direction',
            comparator: 'EQUALS',
            fieldValue: { value: 'ASCENDING', type: 'STRING' },
          },
        ],
      },
    });
    const records = (told as { readonly records?: readonly CkRecord[] }).records ?? [];
    if (records.length === 0) return;
    yield parseICloudPhotoRecords(records, (url) => account.reach(url));
    if (records.length < PAGE) return;
  }
}
