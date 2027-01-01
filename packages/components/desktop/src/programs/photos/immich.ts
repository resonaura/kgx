/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ImmichClient, PhotoRecord } from '../sync/index.js';

/** Pulls visible + archived Immich assets and albums and maps them to `PhotoRecord` items. */
export async function fetchImmichPhotoRecords(client: ImmichClient): Promise<readonly PhotoRecord[]> {
  const [{ items: visibleItems }, archivedRes, albums] = await Promise.all([
    client.listAssets({ page: 1, size: 250, isArchived: false }),
    client.listAssets({ page: 1, size: 250, isArchived: true }).catch(() => ({ items: [] })),
    client.listAlbums().catch(() => []),
  ]);
  const items = [
    ...visibleItems,
    ...archivedRes.items.map((item) => ({ ...item, isArchived: true })),
  ];
  const albumsByAsset = new Map<string, string[]>();
  for (const album of albums) {
    for (const a of album.assets ?? []) {
      const list = albumsByAsset.get(a.id) ?? [];
      list.push(album.albumName);
      albumsByAsset.set(a.id, list);
    }
  }
  const records: PhotoRecord[] = [];
  for (const item of items) {
    if (item.type !== 'IMAGE' && item.type !== 'VIDEO') continue;
    const parsedTime = Date.parse(
      item.exifInfo?.dateTimeOriginal ?? item.localDateTime ?? item.fileCreatedAt,
    );
    const locationParts = [item.exifInfo?.city, item.exifInfo?.country].filter(Boolean);
    records.push({
      id: `immich:${item.id}`,
      source: 'immich',
      sourceId: item.id,
      filename: item.originalFileName,
      ...(item.originalMimeType ? { mimeType: item.originalMimeType } : {}),
      mediaType: item.type === 'VIDEO' ? 'video' : 'image',
      takenAt: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
      ...(item.exifInfo?.exifImageWidth ? { width: item.exifInfo.exifImageWidth } : {}),
      ...(item.exifInfo?.exifImageHeight ? { height: item.exifInfo.exifImageHeight } : {}),
      ...(item.exifInfo?.fileSizeInByte ? { fileSize: item.exifInfo.fileSizeInByte } : {}),
      ...(item.checksum ? { checksum: item.checksum } : {}),
      ...(item.exifInfo?.make ? { cameraMake: item.exifInfo.make } : {}),
      ...(item.exifInfo?.model ? { cameraModel: item.exifInfo.model } : {}),
      ...(locationParts.length > 0 ? { locationLabel: locationParts.join(', ') } : {}),
      favorite: item.isFavorite,
      ...(item.isArchived ? { hidden: true } : {}),
      albums: albumsByAsset.get(item.id) ?? [],
      thumbnailUrl: client.thumbnailUrl(item.id, 'thumbnail'),
      originalUrl: client.originalUrl(item.id),
    });
  }
  return records;
}
