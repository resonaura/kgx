/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DeduplicationStats, UnifiedPhoto } from '../sync/index.js';
import type { PhotosFilter } from './session.js';

export const EMPTY_STATS: DeduplicationStats = {
  totalInput: 0,
  uniqueCount: 0,
  duplicatesRemoved: 0,
  byReason: { checksum: 0, 'filename-time-dims': 0, 'exif-time-dims': 0 },
  crossProviderDuplicates: 0,
};

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function filterPhotos(
  photos: readonly UnifiedPhoto[],
  filter: PhotosFilter,
  query: string,
): readonly UnifiedPhoto[] {
  const q = query.trim().toLowerCase();
  return photos.filter((photo) => {
    if (filter === 'favorites' && !photo.favorite) return false;
    if (filter === 'videos' && photo.mediaType !== 'video') return false;
    if (filter === 'deduplicated' && photo.sources.length < 2 && photo.matchReasons.length === 0) {
      return false;
    }
    if (filter === 'local' && !photo.sources.includes('local')) return false;
    if (filter === 'immich' && !photo.sources.includes('immich')) return false;
    if (filter === 'icloud' && !photo.sources.includes('icloud')) return false;
    if (filter.startsWith('album:')) {
      const album = filter.slice(6);
      if (!photo.albums.includes(album)) return false;
    }
    if (q !== '') {
      const hay =
        `${photo.filename} ${photo.locationLabel ?? ''} ${photo.cameraModel ?? ''} ${photo.albums.join(' ')} ${photo.sources.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
