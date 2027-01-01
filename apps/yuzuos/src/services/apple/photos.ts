/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { applePhotos, type AppleAccount, type PhotoRecord } from '@kgx/desktop/programs';
import type { LinuxPhotoCache } from '../photos/index.js';

/** Compare the same two leading pages as an incremental sync. No writes from a partial index. */
export async function unchangedPhotos(
  account: Pick<AppleAccount, 'ask' | 'reach'>,
  cache: Pick<LinuxPhotoCache, 'readIndex' | 'iCloudCoverage'>,
): Promise<readonly PhotoRecord[] | null> {
  const rows = await cache.readIndex('icloud', 'recent');
  if (!rows.length || cache.iCloudCoverage?.() !== 'complete') return null;
  const known = new Map(rows.map((row) => [row.sourceId, row]));
  const visible = new Set<string>();
  const hidden = new Set<string>();
  for (const row of rows) (row.hidden ? hidden : visible).add(row.sourceId);
  for await (const page of applePhotos(account, {
    stopAfterKnownIds: visible,
    knownHiddenIds: hidden,
  })) {
    for (const row of page) {
      const saved = known.get(row.sourceId);
      if (
        !row.changeTag ||
        saved?.changeTag !== row.changeTag ||
        Boolean(row.hidden) !== Boolean(saved.hidden)
      )
        return null;
    }
  }
  return rows;
}
