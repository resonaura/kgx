/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { AppleAccount, type PhotoRecord } from '@kgx/desktop/programs';
import { openYuzuKeyring } from '../../src/services/access/keyring.js';
import { unchangedPhotos } from '../../src/services/apple/photos.js';
import { openLinuxPhotoCache } from '../../src/services/photos/cache.js';

function record(i: number, hidden = false): PhotoRecord {
  return {
    id: 'icloud:' + i,
    source: 'icloud',
    sourceId: String(i),
    changeTag: 'v1',
    filename: 'photo.jpg',
    mediaType: 'image',
    takenAt: i,
    favorite: false,
    hidden,
  };
}

function page(i: number, tag = 'v1') {
  return {
    records: [
      {
        recordName: String(i),
        recordType: 'CPLAsset',
        recordChangeTag: tag,
        fields: { masterRef: { value: { recordName: 'master' } }, assetDate: { value: i } },
      },
      { recordName: 'master', recordType: 'CPLMaster', fields: {} },
    ],
  };
}

it('only skips reading the complete photo index when both albums still match', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recent-photos-'));
  try {
    const keyring = openYuzuKeyring({ dir: join(root, 'keys'), migrateUnlockedLegacy: false });
    const cache = openLinuxPhotoCache({ root, keyring });
    const account = new AppleAccount(
      { secure: false, get: async () => null, set: vi.fn() },
      vi.fn(),
    );
    const ask = vi.spyOn(account, 'ask').mockResolvedValue({ records: [] });
    const all = [...Array.from({ length: 450 }, (_, i) => record(i)), record(450, true)];
    await cache.writeIndex('icloud', all, 120);
    expect(await unchangedPhotos(account, cache)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
    await cache.writeIndex('icloud', all, 'complete');
    ask.mockResolvedValueOnce(page(449)).mockResolvedValueOnce(page(450));
    const current = await unchangedPhotos(account, cache);
    expect(current).toHaveLength(301);
    expect(current?.filter((row) => row.hidden)).toHaveLength(1);
    expect(ask).toHaveBeenCalledTimes(2);
    ask.mockResolvedValueOnce(page(449)).mockResolvedValueOnce(page(450, 'v2'));
    expect(await unchangedPhotos(account, cache)).toBeNull();
    ask.mockResolvedValueOnce(page(451));
    expect(await unchangedPhotos(account, cache)).toBeNull();
    expect(await cache.readIndex('icloud')).toHaveLength(451);
    await utimes(join(root, 'index-icloud-head.json'), 1, 1);
    expect(await unchangedPhotos(account, cache)).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
