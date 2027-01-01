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
  readonly recordChangeTag?: string;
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
  forceHidden = false,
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
    if (af.isDeleted?.value) continue;
    const isHidden = forceHidden || Boolean(af.isHidden?.value);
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
    const previewUrl =
      mediaType === 'image' ? addressOf(picture('resJPEGMedRes'), filename) : undefined;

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
      ...(asset.recordChangeTag ? { changeTag: asset.recordChangeTag } : {}),
      ...(isHidden ? { hidden: true } : {}),
      filename,
      mediaType,
      takenAt,
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(origRes?.size !== undefined ? { fileSize: origRes.size } : {}),
      ...(origRes?.fileChecksum ? { checksum: origRes.fileChecksum } : {}),
      favorite: Boolean(af.isFavorite?.value),
      ...(thumbnailUrl ? { thumbnailUrl: reach(thumbnailUrl) } : {}),
      ...(previewUrl && previewUrl !== thumbnailUrl && previewUrl !== originalUrl
        ? { previewUrl: reach(previewUrl) }
        : {}),
      ...(originalUrl ? { originalUrl: reach(originalUrl) } : {}),
    });
  }

  return out;
}

const DB_ROOT = '/database/1/com.apple.photos.cloud/production/private';
const PATH = `${DB_ROOT}/records/query?remapEnums=true`;
const LOOKUP_PATH = `${DB_ROOT}/records/lookup`;
const MODIFY_PATH = `${DB_ROOT}/records/modify`;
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

type AlbumAccount = Pick<AppleAccount, 'ask' | 'reach'>;

async function* queryAlbum(
  account: AlbumAccount,
  recordType: string,
  forceHidden: boolean,
  direction: 'DESCENDING' | 'ASCENDING',
  stopAfterKnownIds?: ReadonlySet<string>,
  resume = 0,
  onRank?: (rank: number) => void,
): AsyncGenerator<readonly PhotoRecord[], void, void> {
  const read = async (rank: number) => {
    const told = await account.ask('ckdatabasews', PATH, {
      zoneID: { zoneName: 'PrimarySync' },
      resultsLimit: PAGE * 2,
      desiredKeys: KEYS,
      query: {
        recordType,
        filterBy: [
          {
            fieldName: 'startRank',
            comparator: 'EQUALS',
            fieldValue: { value: rank, type: 'INT64' },
          },
          {
            fieldName: 'direction',
            comparator: 'EQUALS',
            fieldValue: { value: direction, type: 'STRING' },
          },
        ],
      },
    });
    const { records = [], continuationMarker } = told as {
      readonly records?: readonly CkRecord[];
      readonly continuationMarker?: string;
    };
    const assets = records.filter((one) => one.recordType === 'CPLAsset');
    return { records, assets, more: Boolean(continuationMarker) || assets.length === PAGE };
  };
  const starts = new Set<string>();
  let rank = 0;
  for (;;) {
    // CloudKit limits the number of records, not the number of assets. Masters can be shared.
    const width = rank && !stopAfterKnownIds ? 3 : 1;
    const pages = await Promise.all(Array.from({ length: width }, (_, i) => read(rank + i * PAGE)));
    for (const { records, assets, more } of pages) {
      const first = assets[0]?.recordName;
      if (!first) return;
      if (starts.has(first)) throw new Error('iCloud Photos repeated a page.');
      starts.add(first);
      const parsed = parseICloudPhotoRecords(records, (url) => account.reach(url), forceHidden);
      onRank?.(rank + assets.length);
      yield parsed;
      if (
        !more ||
        (stopAfterKnownIds &&
          parsed.length &&
          parsed.every((item) => stopAfterKnownIds.has(item.sourceId)))
      )
        return;
      rank += assets.length;
      // Revisit the last saved page in case the head changed while the app was closed.
      if (starts.size === 1 && resume > PAGE * 2) rank = Math.max(rank, resume - PAGE);
      if (assets.length !== PAGE) break;
    }
  }
}

/** The library page by page (rank 0 ASCENDING = newest-first + Hidden album), with incremental cache stop. */
export async function* applePhotos(
  account: AlbumAccount,
  options?: {
    readonly resume?: number;
    readonly onRank?: (rank: number) => void;
    readonly direction?: 'DESCENDING' | 'ASCENDING';
    readonly stopAfterKnownIds?: ReadonlySet<string>;
    readonly knownHiddenIds?: ReadonlySet<string>;
  },
): AsyncGenerator<readonly PhotoRecord[], void, void> {
  // In CloudKit `CPLAssetAndMasterByAssetDate*`, rank 0 is the newest asset, so ASCENDING walks newest-first.
  const direction = options?.direction ?? 'ASCENDING';
  const album = 'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted';
  yield* queryAlbum(
    account,
    album,
    false,
    direction,
    options?.stopAfterKnownIds,
    options?.resume,
    options?.onRank,
  );
  try {
    yield* queryAlbum(
      account,
      'CPLAssetAndMasterHiddenByAssetDate',
      true,
      direction,
      options?.knownHiddenIds ?? options?.stopAfterKnownIds,
    );
  } catch {
    // Accounts without a Hidden index still keep the main library intact.
  }
}

async function modifyApplePhotoFlag(
  account: Pick<AppleAccount, 'ask'>,
  assets: readonly { readonly sourceId: string; readonly changeTag?: string }[],
  fieldName: 'isHidden' | 'isFavorite' | 'isDeleted',
  flag: boolean,
): Promise<ReadonlyMap<string, string>> {
  if (assets.length === 0) return new Map();
  const tags = new Map<string, string>();
  const needLookup: string[] = [];
  for (const item of assets) {
    if (item.changeTag) tags.set(item.sourceId, item.changeTag);
    else needLookup.push(item.sourceId);
  }
  if (needLookup.length > 0) {
    const looked = (await account.ask('ckdatabasews', LOOKUP_PATH, {
      zoneID: { zoneName: 'PrimarySync' },
      records: needLookup.map((recordName) => ({ recordName })),
    })) as { readonly records?: readonly CkRecord[] };
    for (const rec of looked.records ?? []) {
      if (rec.recordChangeTag) tags.set(rec.recordName, rec.recordChangeTag);
    }
  }
  const operations = assets.flatMap(({ sourceId }) => {
    const recordChangeTag = tags.get(sourceId);
    if (!recordChangeTag) return [];
    return [
      {
        operationType: 'update',
        record: {
          recordType: 'CPLAsset',
          recordName: sourceId,
          recordChangeTag,
          fields: {
            [fieldName]: { value: flag ? 1 : 0 },
          },
        },
      },
    ];
  });
  if (operations.length === 0) return new Map();
  const modified = (await account.ask('ckdatabasews', MODIFY_PATH, {
    zoneID: { zoneName: 'PrimarySync' },
    atomic: false,
    operations,
  })) as { readonly records?: readonly CkRecord[] };
  const updated = new Map<string, string>();
  for (const rec of modified.records ?? []) {
    if (rec.recordChangeTag) updated.set(rec.recordName, rec.recordChangeTag);
  }
  return updated;
}

/** Moves iCloud Photos assets into or out of Apple's Hidden album via CloudKit `records/modify`. */
export const setApplePhotoHidden = (
  account: Pick<AppleAccount, 'ask'>,
  assets: readonly { readonly sourceId: string; readonly changeTag?: string }[],
  hidden: boolean,
): Promise<ReadonlyMap<string, string>> =>
  modifyApplePhotoFlag(account, assets, 'isHidden', hidden);

/** Toggles favorite status on iCloud Photos assets via CloudKit `records/modify`. */
export const setApplePhotoFavorite = (
  account: Pick<AppleAccount, 'ask'>,
  assets: readonly { readonly sourceId: string; readonly changeTag?: string }[],
  favorite: boolean,
): Promise<ReadonlyMap<string, string>> =>
  modifyApplePhotoFlag(account, assets, 'isFavorite', favorite);

/** Moves iCloud Photos assets to/from Recently Deleted via CloudKit `records/modify`. */
export const setApplePhotoDeleted = (
  account: Pick<AppleAccount, 'ask'>,
  assets: readonly { readonly sourceId: string; readonly changeTag?: string }[],
  deleted: boolean,
): Promise<ReadonlyMap<string, string>> =>
  modifyApplePhotoFlag(account, assets, 'isDeleted', deleted);

/** Batched CloudKit media-link renewal (2 RPCs for up to 40 expired photos instead of 2 per photo). */
export async function freshApplePhotos(
  account: AlbumAccount,
  sourceIds: readonly string[],
): Promise<ReadonlyMap<string, PhotoRecord>> {
  const unique = [...new Set(sourceIds.filter(Boolean))];
  const out = new Map<string, PhotoRecord>();
  if (unique.length === 0) return out;
  for (let offset = 0; offset < unique.length; offset += 40) {
    const chunk = unique.slice(offset, offset + 40);
    const assetReply = (await account.ask('ckdatabasews', LOOKUP_PATH, {
      zoneID: { zoneName: 'PrimarySync' },
      records: chunk.map((recordName) => ({ recordName })),
      desiredKeys: KEYS,
    })) as { readonly records?: readonly CkRecord[] };
    const assets = (assetReply.records ?? []).filter(
      (one) => one.recordType === 'CPLAsset' && !one.fields?.isDeleted?.value,
    );
    const masterIds = [
      ...new Set(
        assets
          .map(
            (a) =>
              (a.fields?.masterRef?.value as { readonly recordName?: string } | undefined)
                ?.recordName,
          )
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    let masters: readonly CkRecord[] = [];
    if (masterIds.length > 0) {
      const masterReply = (await account.ask('ckdatabasews', LOOKUP_PATH, {
        zoneID: { zoneName: 'PrimarySync' },
        records: masterIds.map((recordName) => ({ recordName })),
        desiredKeys: KEYS,
      })) as { readonly records?: readonly CkRecord[] };
      masters = masterReply.records ?? [];
    }
    const parsed = parseICloudPhotoRecords([...assets, ...masters], (url) => account.reach(url));
    for (const rec of parsed) out.set(rec.sourceId, rec);
  }
  return out;
}

/** CloudKit media links expire independently of the metadata in the disk index. */
export async function freshApplePhoto(
  account: AlbumAccount,
  sourceId: string,
): Promise<PhotoRecord | undefined> {
  return (await freshApplePhotos(account, [sourceId])).get(sourceId);
}
