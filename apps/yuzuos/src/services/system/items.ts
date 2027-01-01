/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Compositor } from '@kgx/spaces';
import { desktopOperations } from './operations.js';
import { basename } from 'node:path';
import { cacheFolder } from '../../apps/folders.js';
import { createLinuxImageThumbPath } from '../photos/thumbs.js';
import { volumeNames } from './labels.js';
import { openAudio } from '../photos/sound.js';
import { openMovie, moviePoster } from '../photos/video.js';
import { readMounts, type LocalFiles, type Mount } from '@kgx/yuzu-host/node';
import type { DesktopPorts } from '@kgx/desktop';
import { remembered, type Recents, type Opening } from '@kgx/yuzu-files';
import { isRemote } from '../shares.js';

type Port = NonNullable<DesktopPorts['items']>;
type Item = Awaited<ReturnType<Port['list']>>[number];

export function drives(
  mounts: readonly Mount[],
  open: (path: string) => void,
  names: ReadonlyMap<string, string> = new Map(),
): Item[] {
  const result: Item[] = [
    {
      id: '/',
      name: names.get('/') ?? 'Yuzu HD',
      kind: 'drive',
      design: 'system',
      open: async () => open('/'),
    },
  ];
  const seen = new Set(['/']);
  for (const mount of mounts) {
    const { path, type } = mount;
    if (seen.has(path) || !/^\/(?:media|mnt|run\/media)\//.test(path)) continue;
    seen.add(path);
    const name = names.get(path) ?? basename(path);
    const design =
      /^(macos|macintosh hd)$/i.test(name) || /^(apfs|hfsplus)$/.test(type)
        ? 'macOS'
        : /^windows(?:\s|$)/i.test(name)
          ? 'Windows'
          : /^(linux|ubuntu|debian|arch|fedora|mint|manjaro)(?:\s|$)/i.test(name)
            ? 'Linux'
            : 'external';
    result.push({
      id: path,
      name,
      design: isRemote(mount) ? 'network' : design,
      kind: isRemote(mount) ? 'network' : design === 'external' ? 'external' : 'drive',
      open: async () => open(path),
    });
  }
  return result;
}

/** No recursive scan or file decoding. Watch the folder and compare only mounted volume paths. */
export function desktopItems(
  files: LocalFiles,
  opening: Opening,
  open: (path: string) => void,
  report: (message: string) => void,
  compositor?: Compositor,
  recents?: Recents | null,
): Port {
  const path = files.places.desktop;
  const opener = recents ? remembered(opening, recents, report) : opening;
  // First observation is the best available timestamp on filesystems without a date-added field.
  let added: Map<string, number> | undefined;
  const labels = volumeNames(report);
  const listDrives = async () => {
    const mounts = await readMounts();
    return drives(mounts, open, await labels(mounts));
  };
  let volumes: Item[] = [];
  return {
    ...(compositor ? { actions: desktopOperations(files, compositor, report) } : {}),
    media: {
      sharing: {
        handoff: async (target, id) => {
          if (target === 'photos') {
            await files.copy(id, files.places.pictures + '/' + basename(id), 'keep-both');
            await opening.open('com.kazumigx.yuzuos.photos', []);
            return;
          }
          await opening.open('com.kazumigx.yuzuos.' + target, [id]);
        },
      },
      openAudio,
      openMovie,
      moviePoster,
      thumbPath: createLinuxImageThumbPath(cacheFolder(process.env) + '/thumbnails'),
      read: (id) => files.read(id),
      moviePath: (id) => (id.startsWith('/') ? id : undefined),
    },
    async list(signal) {
      const [current, recent] = await Promise.all([
        listDrives(),
        recents?.list().catch((error: unknown) => {
          report('Recents: ' + String(error));
          return [];
        }),
      ]);
      const opened = new Map(recent?.map(({ path, when }) => [path, when]));
      if (signal.aborted) return [];
      volumes = current;
      const entries = await files.list(path).catch((error: unknown) => {
        report('Desktop: ' + String(error));
        return [];
      });
      if (signal.aborted) return [];
      const now = Date.now();
      const dates = new Map(
        entries.map(({ path, created }) => [path, added ? (added.get(path) ?? now) : created]),
      );
      added = dates;
      return [
        ...current,
        ...entries
          .filter((entry) => !entry.name.startsWith('.'))
          .map(({ path: id, name, kind, created, tags, modified, size }): Item => ({
            entry: {
              id,
              name,
              type: kind === 'folder' ? 'directory' : 'file',
              parentId: path,
              created,
              added: dates.get(id) ?? created,
              ...(opened.has(id) ? { opened: opened.get(id) ?? 0 } : {}),
              tags,
              modified,
              ...(size === undefined ? {} : { size }),
            },
            id,
            name,
            kind,
            open: async () => {
              if (kind === 'folder') return open(id);
              const [app] = await opening.appsFor(await opening.typeOf(id));
              if (!app) return open(path);
              await opener.open(app.id, [id]);
            },
          })),
      ];
    },
    subscribe(changed) {
      const stop = files.watch(path, changed);
      const stopRecent = recents?.subscribe(changed);
      let active = true,
        checking = false;
      const timer = setInterval(async () => {
        if (checking) return;
        checking = true;
        try {
          const now = await listDrives();
          if (
            active &&
            (now.length !== volumes.length ||
              now.some(
                ({ id, kind, name }, i) =>
                  volumes[i]?.name !== name || volumes[i]?.id !== id || volumes[i]?.kind !== kind,
              ))
          )
            changed();
        } catch (error) {
          report('Volumes: ' + String(error));
        } finally {
          checking = false;
        }
      }, 5000);
      return () => {
        active = false;
        clearInterval(timer);
        stopRecent?.();
        stop();
      };
    },
  };
}
