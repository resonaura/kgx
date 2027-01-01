/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramFiles } from '../programs.js';
import type { DesktopItemsPort, DesktopEntry } from '../../view/items/list.js';

export function browserItems(files: ProgramFiles, show: () => void): DesktopItemsPort {
  const { disk, volumes, session } = files;
  const folder = async (id: string) => {
    session?.visit(id);
    show();
  };
  const desktop =
    files.places?.flatMap(({ items }) => items).find(({ label }) => label === 'Desktop')?.id ??
    'Desktop';
  let copied: readonly string[] = [];
  const execute = disk.execute?.bind(disk);
  const signal = new AbortController().signal;
  const duplicate = async (ids: readonly string[]) => {
    const made: string[] = [];
    for (const id of ids) {
      const entry = await execute?.(
        { type: 'copy', id, parentId: desktop, conflict: 'keepBoth' },
        signal,
      );
      if (entry) made.push(entry.id);
    }
    return made;
  };
  return {
    ...(execute
      ? {
          actions: {
            async folder(name: string) {
              const entry = await execute(
                { type: 'createDirectory', name, parentId: desktop },
                signal,
              );
              return entry?.id ?? '';
            },
            copy(ids: readonly string[]) {
              copied = ids;
            },
            async paste() {
              return duplicate(
                copied.length ? copied : ((await disk.readClipboard?.())?.ids ?? []),
              );
            },
            duplicate,
            async trash(ids: readonly string[]) {
              for (const id of ids) await execute({ type: 'trash', id }, signal);
            },
            async rename(id: string, name: string) {
              return (await execute({ type: 'rename', id, name }, signal))?.id ?? id;
            },
          },
        }
      : {}),
    ...(files.media ? { media: files.media } : {}),
    disk,
    async list(signal) {
      const disks: DesktopEntry[] = [
        {
          id: disk.rootId,
          name: 'Yuzu HD',
          kind: 'drive',
          design: 'system',
          open: () => folder(disk.rootId),
        },
      ];
      for (const volume of volumes?.state() ?? []) {
        const path = volume.path;
        if (!path || path === disk.rootId) continue;
        disks.push({
          id: path,
          name: volume.name,
          kind: volume.kind === 'network' ? 'network' : 'external',
          design: volume.kind === 'network' ? 'network' : 'external',
          open: () => folder(path),
        });
      }
      const { entries } = await disk.list(desktop, { signal });
      return [
        ...disks,
        ...entries.map((entry): DesktopEntry => ({
          entry,
          id: entry.id,
          name: entry.name,
          kind: entry.type === 'directory' ? 'folder' : 'file',
          open: async () =>
            entry.type === 'directory'
              ? folder(entry.id)
              : disk.open
                ? disk.open(entry, new AbortController().signal)
                : folder(desktop),
        })),
      ];
    },
    subscribe(changed) {
      const stop = disk.subscribe?.(changed);
      const leave = volumes?.subscribe(changed);
      return () => {
        stop?.();
        leave?.();
      };
    },
  };
}
