/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type Volume, type VolumesPort } from '@kgx/desktop';
import { FsError, type FsService } from '@kgx/yuzu-host';

/** A disk that is not there: its files are in a folder of the disk of the page. */
export interface FakeVolume extends Omit<Volume, 'path'> {
  readonly folder: string;
}

/** Disks and servers for a page. Whoever connects to an address gets an empty shared folder. */
export function createFakeVolumes(fs: FsService, first: readonly FakeVolume[]): VolumesPort {
  const folders = new Map(first.map(({ id, folder }) => [id, folder]));
  const { state, subscribe, set } = createValue<readonly Volume[]>(
    first.map(({ folder, ...volume }) => ({ ...volume, path: folder })),
  );
  return {
    state,
    subscribe,
    mount: async (id) => {
      const path = folders.get(id);
      if (path === undefined) throw new Error('This disk is not there any more.');
      set((all) => all.map((volume) => (volume.id === id ? { ...volume, path } : volume)));
      return path;
    },
    eject: async (id) =>
      set((all) =>
        all.flatMap((volume) =>
          volume.id !== id
            ? [volume]
            : volume.kind === 'network'
              ? []
              : [{ ...volume, path: undefined }],
        ),
      ),
    connect: async (address) => {
      const url = URL.parse(address);
      if (!url || url.hostname === '')
        throw new Error('Write an address such as smb://server/share.');
      const share = decodeURIComponent(url.pathname.split('/').find(Boolean) ?? url.hostname);
      const path = `/media/${share}`;
      await fs.makeFolder(path).catch((error: unknown) => {
        if (!(error instanceof FsError) || error.code !== 'exists') throw error;
      });
      const id = url.href;
      folders.set(id, path);
      set((all) => [
        ...all.filter((volume) => volume.id !== id),
        { id, name: share, kind: 'network', path, ejectable: true, address: url.href },
      ]);
      return path;
    },
  };
}
