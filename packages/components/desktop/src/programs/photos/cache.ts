/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PhotoRecord } from '../sync/index.js';

export type PhotoCacheMode = 'optimize' | 'originals';

export interface PhotoCacheConfig {
  readonly mode: PhotoCacheMode;
  /** Maximum disk cache budget in bytes. `0` means unlimited. */
  readonly maxBytes: number;
}

export interface PhotoCacheStats {
  readonly totalBytes: number;
  readonly encryptedBytes: number;
  readonly thumbCount: number;
  readonly originalCount: number;
  readonly encryptedCount: number;
  readonly config: PhotoCacheConfig;
}

export const MIB = 1024 * 1024;
export const GIB = 1024 * MIB;

export const DEFAULT_PHOTO_CACHE_CONFIG: PhotoCacheConfig = {
  mode: 'optimize',
  maxBytes: 2 * GIB,
};

export const PHOTO_CACHE_PRESETS: readonly number[] = [
  256 * MIB,
  512 * MIB,
  1 * GIB,
  2 * GIB,
  5 * GIB,
  10 * GIB,
  20 * GIB,
  0,
];

/**
 * Persistent disk cache contract for Photos (thumbnails, originals, and provider indexes).
 * Hidden assets MUST always be stored encrypted at rest (AES-256-GCM, owner-only permissions).
 */
export interface PhotoCachePort {
  readIndex(source: 'icloud' | 'immich'): Promise<readonly PhotoRecord[]>;
  /** Optional synchronous read of plain (non-hidden) cached index records for frame-0 startup. */
  readonly readIndexSync?: (source: 'icloud' | 'immich') => readonly PhotoRecord[];
  /** Undefined for legacy snapshots. A non-negative rank resumes a partial scan. */
  readonly iCloudCoverage?: () => number | 'complete' | undefined;
  writeIndex(source: 'icloud' | 'immich', records: readonly PhotoRecord[], coverage?: number | 'complete'): Promise<void>;
  /** Returns the on-disk file path of a non-hidden cached asset in O(1), or null if uncached/hidden. */
  readonly peekPath?: (kind: 'thumb' | 'original', key: string, hidden: boolean) => string | null;
  get(
    kind: 'thumb' | 'original',
    key: string,
    hidden: boolean,
  ): Promise<{ readonly bytes: Uint8Array; readonly mime: string } | null>;
  put(
    kind: 'thumb' | 'original',
    key: string,
    bytes: Uint8Array,
    mime: string,
    hidden: boolean,
  ): Promise<void>;
  /** Migrates cached copies between plain and encrypted storage when an asset's hidden flag flips. */
  setHidden(key: string, hidden: boolean): Promise<void>;
  stats(): Promise<PhotoCacheStats>;
  configure(patch: Partial<PhotoCacheConfig>): Promise<PhotoCacheStats>;
  clear(scope?: 'all' | 'originals' | 'hidden'): Promise<PhotoCacheStats>;
}
