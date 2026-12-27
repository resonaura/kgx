/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { base64ToBytes, resolveAppleUrl, type AppleICloudSession } from './apple-srp.js';
import type { PhotoRecord } from './photo-dedup.js';
import { buildProxiedHeaders } from './proxy.js';

/**
 * iCloud Photos CloudKit client querying `com.apple.photos.cloud/production/private` on zone
 * `PrimarySync` with `CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted`, pairing `CPLAsset` and
 * `CPLMaster` records and mapping them directly into `PhotoRecord` items for cross-provider dedup.
 */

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

/** Parses raw CloudKit `CPLAsset` + `CPLMaster` records into unified `PhotoRecord` objects. */
export function parseICloudPhotoRecords(
  records: readonly CkRecord[],
  proxyUrl?: string,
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
    const thumbRes =
      (mf.resJPEGThumbRes?.value as CkAssetValue | undefined) ??
      (mf.resJPEGMedRes?.value as CkAssetValue | undefined) ??
      origRes;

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
      ...(thumbRes?.downloadURL
        ? { thumbnailUrl: resolveAppleUrl(thumbRes.downloadURL, proxyUrl) }
        : {}),
      ...(origRes?.downloadURL
        ? { originalUrl: resolveAppleUrl(origRes.downloadURL, proxyUrl) }
        : {}),
    });
  }

  return out;
}

export class ICloudPhotosClient {
  private readonly fetchFn: typeof fetch;

  constructor(
    readonly session: AppleICloudSession,
    fetchFn?: typeof fetch,
  ) {
    this.fetchFn = fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  /** Lists non-hidden, non-deleted photos & videos from iCloud `PrimarySync` zone. */
  async listPhotos(options?: {
    readonly offset?: number;
    readonly limit?: number;
  }): Promise<readonly PhotoRecord[]> {
    const base = `${this.session.ckDatabaseWsUrl}/database/1/com.apple.photos.cloud/production/private/records/query`;
    const res = await this.fetchFn(resolveAppleUrl(base, this.session.proxyUrl), {
      method: 'POST',
      headers: buildProxiedHeaders(
        {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: 'https://www.icloud.com',
          Referer: 'https://www.icloud.com/',
          ...(this.session.cookies ? { Cookie: this.session.cookies } : {}),
        },
        this.session.proxyUrl,
      ),
      body: JSON.stringify({
        zoneID: { zoneName: 'PrimarySync' },
        resultsLimit: options?.limit ?? 200,
        desiredKeys: [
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
        ],
        query: {
          recordType: 'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted',
          filterBy: [
            {
              fieldName: 'startRank',
              comparator: 'EQUALS',
              fieldValue: { value: options?.offset ?? 0, type: 'INT64' },
            },
            {
              fieldName: 'direction',
              comparator: 'EQUALS',
              fieldValue: { value: 'ASCENDING', type: 'STRING' },
            },
          ],
        },
      }),
    });
    if (!res.ok) {
      throw new Error(`iCloud Photos CloudKit query failed (${res.status})`);
    }
    const data = (await res.json()) as { readonly records?: readonly CkRecord[] };
    return parseICloudPhotoRecords(data.records ?? [], this.session.proxyUrl);
  }
}
