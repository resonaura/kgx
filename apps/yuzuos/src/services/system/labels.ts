/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { readFile, readdir, readlink, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseMounts, type Mount } from '@kgx/yuzu-host/node';

const directory = '/dev/disk/by-label';
export function decodeLabel(value: string) {
  return value
    .replace(/(?:\\x[0-9a-f]{2})+/gi, (bytes) =>
      Buffer.from(bytes.replaceAll('\\x', ''), 'hex').toString('utf8'),
    )
    .replace(/\p{Cc}/gu, ' ')
    .trim();
}

/** Re-read udev links only when their directory changes. No device access or child process. */
export function volumeNames(report: (message: string) => void) {
  let last = -1,
    root = '';
  let cache = new Map<string, string>();
  return async (mounts: readonly Mount[]) => {
    const names = new Map<string, string>();
    try {
      const { mtimeMs } = await stat(directory);
      if (mtimeMs !== last) {
        const next = new Map<string, string>();
        root =
          parseMounts(await readFile('/proc/self/mountinfo', 'utf8')).find((m) => m.path === '/')
            ?.source ?? '';
        for (const name of await readdir(directory)) {
          const value = decodeLabel(name);
          if (value) next.set(resolve(directory, await readlink(resolve(directory, name))), value);
        }
        cache = next;
        last = mtimeMs;
      }
      const label = cache.get(root);
      if (label) names.set('/', label);
      for (const { path, source } of mounts) {
        const value = cache.get(source);
        if (value) names.set(path, value);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') report(String(error));
    }
    return names;
  };
}

export async function systemVolumeName(report: (message: string) => void) {
  return (await volumeNames(report)([])).get('/') ?? 'Yuzu HD';
}
