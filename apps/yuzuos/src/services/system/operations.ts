/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { basename, dirname, join } from 'node:path';
import type { LocalFiles } from '@kgx/yuzu-host/node';
import type { Compositor } from '@kgx/spaces';
import type { DesktopPorts } from '@kgx/desktop';
import { readWaylandFileClipboard, writeWaylandFileClipboard } from './clipboard.js';

export function desktopOperations(
  files: LocalFiles,
  compositor: Compositor,
  report: (message: string) => void,
): NonNullable<NonNullable<DesktopPorts['items']>['actions']> {
  const path = files.places.desktop;
  const env = () => ({
    ...process.env,
    WAYLAND_DISPLAY: compositor.state().socket ?? process.env.WAYLAND_DISPLAY,
  });
  const check = (id: string) => {
    if (dirname(id) !== path || basename(id).startsWith('.'))
      throw new Error('Not a desktop item.');
    return id;
  };
  const copyInto = async (ids: readonly string[]) => {
    if (!ids.length) throw new Error('No files on the clipboard.');
    const results: string[] = [];
    for (const id of new Set(ids)) {
      if (!id.startsWith('/') || id === '/' || id === path || path.startsWith(id + '/'))
        throw new Error('Invalid source.');
      results.push((await files.copy(id, join(path, basename(id)), 'keep-both')).path);
    }
    return results;
  };
  return {
    async folder(name) {
      if (!name || name === '.' || name === '..' || name.includes('/'))
        throw new Error('Invalid name.');
      return (await files.makeFolder(join(path, name))).path;
    },
    copy(ids) {
      const paths = ids.map(check);
      if (compositor.setClipboard) compositor.setClipboard({ files: paths });
      else writeWaylandFileClipboard(paths, env(), report);
    },
    async paste() {
      const ids = compositor.state().clipboard?.files;
      return copyInto(ids?.length ? ids : await readWaylandFileClipboard(env()));
    },
    duplicate: (ids) => copyInto(ids.map(check)),
    async trash(ids) {
      for (const id of ids) await files.trash(check(id));
    },
    async rename(id, name) {
      if (!name || name === '.' || name === '..' || name.includes('/'))
        throw new Error('Invalid name.');
      return (await files.move(check(id), join(path, name))).path;
    },
  };
}
