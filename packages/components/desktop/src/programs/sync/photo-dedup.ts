/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Multi-tier cross-provider Photo Deduplication Engine uniting Local disk (`/Pictures`),
 * Immich, and iCloud Photos into a single de-duplicated library while preserving every source
 * badge, favorite union, album membership, and highest-resolution download handle.
 */

export type PhotoSourceKind = 'local' | 'immich' | 'icloud';

export interface PhotoSourceRef {
  readonly source: PhotoSourceKind;
  readonly sourceId: string;
  readonly changeTag?: string;
  readonly hidden?: boolean;
  readonly thumbnailUrl?: string;
  readonly previewUrl?: string;
  readonly originalUrl?: string;
  readonly localPath?: string;
  readonly fileSize?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface PhotoRecord {
  readonly id: string;
  readonly source: PhotoSourceKind;
  readonly sourceId: string;
  readonly changeTag?: string;
  readonly hidden?: boolean;
  readonly filename: string;
  readonly mimeType?: string;
  readonly mediaType: 'image' | 'video';
  /** Unix timestamp in milliseconds of capture/creation time. */
  readonly takenAt: number;
  readonly width?: number;
  readonly height?: number;
  readonly fileSize?: number;
  /** Content checksum (SHA-1 / SHA-256 hex or base64) when provided by Immich/iCloud/local. */
  readonly checksum?: string;
  readonly cameraMake?: string;
  readonly cameraModel?: string;
  readonly locationLabel?: string;
  readonly favorite: boolean;
  readonly albums?: readonly string[];
  readonly thumbnailUrl?: string;
  readonly previewUrl?: string;
  readonly originalUrl?: string;
  readonly localPath?: string;
}

export type DedupMatchReason = 'checksum' | 'filename-time-dims' | 'exif-time-dims';

export interface UnifiedPhoto {
  readonly id: string;
  readonly filename: string;
  readonly mediaType: 'image' | 'video';
  readonly mimeType?: string;
  readonly takenAt: number;
  readonly width?: number;
  readonly height?: number;
  readonly fileSize?: number;
  readonly checksum?: string;
  readonly cameraMake?: string;
  readonly cameraModel?: string;
  readonly locationLabel?: string;
  readonly favorite: boolean;
  readonly hidden?: boolean;
  readonly albums: readonly string[];
  /** All deduplicated source kinds containing this exact asset (e.g. `['immich', 'icloud']`). */
  readonly sources: readonly PhotoSourceKind[];
  /** Individual provider references preserved for fallback loading or provenance inspection. */
  readonly refs: readonly PhotoSourceRef[];
  readonly primaryThumbnailUrl?: string;
  readonly primaryOriginalUrl?: string;
  readonly localPath?: string;
  readonly matchReasons: readonly DedupMatchReason[];
}

export interface DeduplicationStats {
  readonly totalInput: number;
  readonly uniqueCount: number;
  readonly duplicatesRemoved: number;
  readonly byReason: Readonly<Record<DedupMatchReason, number>>;
  readonly crossProviderDuplicates: number;
}

export interface DeduplicationResult {
  readonly photos: readonly UnifiedPhoto[];
  readonly stats: DeduplicationStats;
}

const TIMESTAMP_TOLERANCE_MS = 2_000;
const EXIF_TIMESTAMP_TOLERANCE_MS = 1_000;
const SIZE_RATIO_TOLERANCE = 0.04;

/**
 * Normalizes a photo filename to its canonical stem so `IMG_4821.HEIC`, `IMG_4821.JPG`, and
 * `IMG_4821 (1).jpeg` match cleanly when paired with capture time & resolution.
 */
export function normalizeFilenameStem(filename: string): string {
  const base = filename.slice(filename.lastIndexOf('/') + 1).toLowerCase();
  const noExt = base.replace(/\.[a-z0-9]{2,5}$/, '');
  return noExt
    .replace(/\s*\(\d+\)$/, '')
    .replace(/[-_ ]copy$/i, '')
    .trim();
}

/** Normalizes checksum strings (trims whitespace, lowercases hex; keeps base64 case-sensitive). */
export function normalizeChecksum(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  return /^[0-9a-fA-F]{32,128}$/.test(trimmed) ? trimmed.toLowerCase() : trimmed;
}

const sameDimensions = (a: PhotoRecord, b: PhotoRecord): boolean => {
  if (a.width && a.height && b.width && b.height) {
    return (
      (a.width === b.width && a.height === b.height) ||
      (a.width === b.height && a.height === b.width)
    );
  }
  return false;
};

const closeFileSize = (a: number | undefined, b: number | undefined): boolean => {
  if (!a || !b) return false;
  const max = Math.max(a, b);
  return Math.abs(a - b) / max <= SIZE_RATIO_TOLERANCE;
};

const normalizedCamera = (r: PhotoRecord): string | null => {
  const parts = [r.cameraMake, r.cameraModel]
    .map((p) => p?.trim().toLowerCase() ?? '')
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : null;
};

function matchRecords(a: PhotoRecord, b: PhotoRecord): DedupMatchReason | null {
  if (a.mediaType !== b.mediaType) return null;

  // Tier 1: Exact cryptographic checksum match (SHA-1 / SHA-256 / CloudKit fileChecksum).
  const checkA = normalizeChecksum(a.checksum);
  const checkB = normalizeChecksum(b.checksum);
  if (checkA && checkB && checkA === checkB) return 'checksum';

  const dt = Math.abs(a.takenAt - b.takenAt);
  const dimsMatch = sameDimensions(a, b);

  // Tier 2: Normalized filename stem + capture time (±2s) + matching dimensions or file size.
  if (dt <= TIMESTAMP_TOLERANCE_MS) {
    const stemA = normalizeFilenameStem(a.filename);
    const stemB = normalizeFilenameStem(b.filename);
    if (stemA !== '' && stemA === stemB) {
      if (dimsMatch || closeFileSize(a.fileSize, b.fileSize) || (!a.width && !b.width)) {
        return 'filename-time-dims';
      }
    }
  }

  // Tier 3: Camera EXIF signature + exact capture second (±1s) + matching dimensions.
  if (dt <= EXIF_TIMESTAMP_TOLERANCE_MS && dimsMatch) {
    const camA = normalizedCamera(a);
    const camB = normalizedCamera(b);
    if (camA && camB && camA === camB) return 'exif-time-dims';
  }

  return null;
}

const SOURCE_PRIORITY: Readonly<Record<PhotoSourceKind, number>> = {
  local: 3,
  immich: 2,
  icloud: 1,
};

function pickBestRecord(records: readonly PhotoRecord[]): PhotoRecord {
  return [...records].sort((a, b) => {
    const pixelsA = (a.width ?? 0) * (a.height ?? 0);
    const pixelsB = (b.width ?? 0) * (b.height ?? 0);
    if (pixelsA !== pixelsB) return pixelsB - pixelsA;
    const sizeA = a.fileSize ?? 0;
    const sizeB = b.fileSize ?? 0;
    if (sizeA !== sizeB) return sizeB - sizeA;
    return SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
  })[0]!;
}

/** Fast single-record projection avoiding Set/sort overhead for unmatched iCloud items (40k+ libraries). */
function singleUnifiedPhoto(item: PhotoRecord): UnifiedPhoto {
  return {
    id: item.id,
    filename: item.filename,
    mediaType: item.mediaType,
    ...(item.mimeType ? { mimeType: item.mimeType } : {}),
    takenAt: item.takenAt,
    ...(item.width !== undefined ? { width: item.width } : {}),
    ...(item.height !== undefined ? { height: item.height } : {}),
    ...(item.fileSize !== undefined ? { fileSize: item.fileSize } : {}),
    ...(item.checksum ? { checksum: item.checksum } : {}),
    ...(item.cameraMake ? { cameraMake: item.cameraMake } : {}),
    ...(item.cameraModel ? { cameraModel: item.cameraModel } : {}),
    ...(item.locationLabel ? { locationLabel: item.locationLabel } : {}),
    favorite: item.favorite,
    ...(item.hidden ? { hidden: true } : {}),
    albums: item.albums ? [...item.albums] : [],
    sources: [item.source],
    refs: [
      {
        source: item.source,
        sourceId: item.sourceId,
        ...(item.changeTag ? { changeTag: item.changeTag } : {}),
        ...(item.hidden ? { hidden: true } : {}),
        ...(item.previewUrl ? { previewUrl: item.previewUrl } : {}),
        ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
        ...(item.originalUrl ? { originalUrl: item.originalUrl } : {}),
        ...(item.localPath ? { localPath: item.localPath } : {}),
        ...(item.fileSize !== undefined ? { fileSize: item.fileSize } : {}),
        ...(item.width !== undefined ? { width: item.width } : {}),
        ...(item.height !== undefined ? { height: item.height } : {}),
      },
    ],
    ...(item.thumbnailUrl ? { primaryThumbnailUrl: item.thumbnailUrl } : {}),
    ...(item.originalUrl ? { primaryOriginalUrl: item.originalUrl } : {}),
    ...(item.localPath ? { localPath: item.localPath } : {}),
    matchReasons: [],
  };
}

/**
 * Deduplicates photo records across Local, Immich, and iCloud providers into a clean chronological
 * library sorted newest-first, preserving all source badges and exact deduplication telemetry.
 */
export function deduplicatePhotos(input: readonly PhotoRecord[]): DeduplicationResult {
  const buckets: {
    readonly items: PhotoRecord[];
    readonly reasons: Set<DedupMatchReason>;
  }[] = [];

  const checksumIndex = new Map<string, number>();
  // A shared master can have several distinct Apple assets. Match those only to
  // another provider, never collapse two library entries because the bytes agree.
  const appleIds = new Set<string>();
  const timeBucketIndex = new Map<number, number[]>();

  const reasonCounts: Record<DedupMatchReason, number> = {
    checksum: 0,
    'filename-time-dims': 0,
    'exif-time-dims': 0,
  };

  // Process non-iCloud records first so iCloud items only match against them in O(1) without
  // bloating checksum/time indexes or allocating sets across 40,000+ iCloud library entries.
  const nonICloud: PhotoRecord[] = [];
  const icloudOnly: PhotoRecord[] = [];
  for (const record of input) {
    if (record.source === 'icloud') icloudOnly.push(record);
    else nonICloud.push(record);
  }

  for (const record of nonICloud) {
    let matchedIdx = -1;
    let matchedReason: DedupMatchReason | null = null;

    const checksum = normalizeChecksum(record.checksum);
    if (checksum) {
      const idx = checksumIndex.get(checksum);
      if (idx !== undefined && buckets[idx]!.items[0]!.mediaType === record.mediaType) {
        matchedIdx = idx;
        matchedReason = 'checksum';
      }
    }

    if (matchedIdx < 0) {
      const candidates = new Set<number>();
      const secBucket = Math.floor(record.takenAt / 2_000);
      for (let offset = -1; offset <= 1; offset += 1) {
        for (const idx of timeBucketIndex.get(secBucket + offset) ?? []) candidates.add(idx);
      }
      for (const idx of candidates) {
        const rep = buckets[idx]!.items[0]!;
        const reason = matchRecords(rep, record);
        if (reason) {
          matchedIdx = idx;
          matchedReason = reason;
          break;
        }
      }
    }

    if (matchedIdx >= 0 && matchedReason) {
      const bucket = buckets[matchedIdx]!;
      bucket.items.push(record);
      bucket.reasons.add(matchedReason);
      reasonCounts[matchedReason] += 1;
      if (checksum && !checksumIndex.has(checksum)) checksumIndex.set(checksum, matchedIdx);
    } else {
      const newIdx = buckets.length;
      buckets.push({ items: [record], reasons: new Set() });
      if (checksum) checksumIndex.set(checksum, newIdx);
      const secBucket = Math.floor(record.takenAt / 2_000);
      const tArr = timeBucketIndex.get(secBucket) ?? [];
      tArr.push(newIdx);
      timeBucketIndex.set(secBucket, tArr);
    }
  }

  const standaloneICloud: UnifiedPhoto[] = [];
  const hasNonICloud = buckets.length > 0;
  for (const record of icloudOnly) {
    if (appleIds.has(record.sourceId)) continue;
    appleIds.add(record.sourceId);
    if (!hasNonICloud) {
      standaloneICloud.push(singleUnifiedPhoto(record));
      continue;
    }
    let matchedIdx = -1;
    let matchedReason: DedupMatchReason | null = null;
    const checksum = normalizeChecksum(record.checksum);
    if (checksum) {
      const idx = checksumIndex.get(checksum);
      if (
        idx !== undefined &&
        !buckets[idx]!.items.some((item) => item.source === 'icloud') &&
        buckets[idx]!.items[0]!.mediaType === record.mediaType
      ) {
        matchedIdx = idx;
        matchedReason = 'checksum';
      }
    }
    if (matchedIdx < 0) {
      const secBucket = Math.floor(record.takenAt / 2_000);
      for (let offset = -1; offset <= 1 && matchedIdx < 0; offset += 1) {
        const list = timeBucketIndex.get(secBucket + offset);
        if (!list) continue;
        for (const idx of list) {
          if (buckets[idx]!.items.some((item) => item.source === 'icloud')) continue;
          const reason = matchRecords(buckets[idx]!.items[0]!, record);
          if (reason) {
            matchedIdx = idx;
            matchedReason = reason;
            break;
          }
        }
      }
    }
    if (matchedIdx >= 0 && matchedReason) {
      const bucket = buckets[matchedIdx]!;
      bucket.items.push(record);
      bucket.reasons.add(matchedReason);
      reasonCounts[matchedReason] += 1;
    } else {
      standaloneICloud.push(singleUnifiedPhoto(record));
    }
  }

  let crossProviderDuplicates = 0;
  const photos: UnifiedPhoto[] = buckets.map(({ items, reasons }) => {
    if (items.length === 1) return singleUnifiedPhoto(items[0]!);
    const primary = pickBestRecord(items);
    const sourceSet = new Set<PhotoSourceKind>();
    const albumSet = new Set<string>();
    const refs: PhotoSourceRef[] = [];
    let favorite = false;
    let hidden = false;
    let localPath: string | undefined;
    let cameraMake: string | undefined;
    let cameraModel: string | undefined;
    let locationLabel: string | undefined;
    let checksum: string | undefined;

    for (const item of items) {
      sourceSet.add(item.source);
      if (item.favorite) favorite = true;
      if (item.hidden) hidden = true;
      for (const album of item.albums ?? []) albumSet.add(album);
      if (!localPath && item.localPath) localPath = item.localPath;
      if (!cameraMake && item.cameraMake) cameraMake = item.cameraMake;
      if (!cameraModel && item.cameraModel) cameraModel = item.cameraModel;
      if (!locationLabel && item.locationLabel) locationLabel = item.locationLabel;
      if (!checksum && item.checksum) checksum = item.checksum;
      refs.push({
        source: item.source,
        sourceId: item.sourceId,
        ...(item.changeTag ? { changeTag: item.changeTag } : {}),
        ...(item.hidden ? { hidden: true } : {}),
        ...(item.previewUrl ? { previewUrl: item.previewUrl } : {}),
        ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
        ...(item.originalUrl ? { originalUrl: item.originalUrl } : {}),
        ...(item.localPath ? { localPath: item.localPath } : {}),
        ...(item.fileSize !== undefined ? { fileSize: item.fileSize } : {}),
        ...(item.width !== undefined ? { width: item.width } : {}),
        ...(item.height !== undefined ? { height: item.height } : {}),
      });
    }

    if (sourceSet.size > 1) crossProviderDuplicates += 1;

    const primaryThumb = primary.thumbnailUrl ?? items.find((i) => i.thumbnailUrl)?.thumbnailUrl;
    const primaryOrig = primary.originalUrl ?? items.find((i) => i.originalUrl)?.originalUrl;

    return {
      id: primary.id,
      filename: primary.filename,
      mediaType: primary.mediaType,
      ...(primary.mimeType ? { mimeType: primary.mimeType } : {}),
      takenAt: Math.min(...items.map((i) => i.takenAt)),
      ...(primary.width !== undefined ? { width: primary.width } : {}),
      ...(primary.height !== undefined ? { height: primary.height } : {}),
      ...(primary.fileSize !== undefined ? { fileSize: primary.fileSize } : {}),
      ...(checksum ? { checksum } : {}),
      ...(cameraMake ? { cameraMake } : {}),
      ...(cameraModel ? { cameraModel } : {}),
      ...(locationLabel ? { locationLabel } : {}),
      favorite,
      ...(hidden ? { hidden: true } : {}),
      albums: [...albumSet],
      sources: [...sourceSet].sort((a, b) => SOURCE_PRIORITY[b] - SOURCE_PRIORITY[a]),
      refs,
      ...(primaryThumb ? { primaryThumbnailUrl: primaryThumb } : {}),
      ...(primaryOrig ? { primaryOriginalUrl: primaryOrig } : {}),
      ...(localPath ? { localPath } : {}),
      matchReasons: [...reasons],
    };
  });
  for (const photo of standaloneICloud) photos.push(photo);

  photos.sort((a, b) => b.takenAt - a.takenAt);

  return {
    photos,
    stats: {
      totalInput: input.length,
      uniqueCount: photos.length,
      duplicatesRemoved: input.length - photos.length,
      byReason: reasonCounts,
      crossProviderDuplicates,
    },
  };
}
