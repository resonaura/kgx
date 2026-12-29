/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorageReport, StorageUse, StorageVolume } from '@kgx/desktop';
import type { FsService } from '@kgx/yuzu-host';
import { filesIn } from './walk.js';

/** So many files at most are looked at, for so long. What is left then is told of as unknown. */
const MOST = 50_000;
const LONGEST_MS = 4000;

const ENDINGS: readonly (readonly [StorageUse, RegExp])[] = [
  ['pictures', /\.(jpe?g|png|gif|webp|avif|heic|tiff?|bmp|svg|ico|icns|raw|dng)$/i],
  ['videos', /\.(mp4|mov|mkv|webm|avi|m4v)$/i],
  ['music', /\.(mp3|m4a|flac|ogg|opus|wav|aiff?)$/i],
  ['documents', /\.(txt|md|pdf|docx?|xlsx?|pptx?|odt|ods|rtf|csv|json|html?)$/i],
];

export type OwnPlaces = Readonly<
  Record<'downloads' | 'pictures' | 'music' | 'videos' | 'documents', string>
>;

/** What a file is for: on the disk of the system its folder says that, elsewhere its ending. */
export function useOf(places: OwnPlaces, path: string, own: boolean): StorageUse {
  const kinds = ['downloads', 'pictures', 'music', 'videos', 'documents'] as const;
  const folder = own ? kinds.find((kind) => path.startsWith(`${places[kind]}/`)) : undefined;
  return folder ?? ENDINGS.find(([, ending]) => ending.test(path))?.[0] ?? 'other';
}

/** What takes the room of a volume, from its files. */
export async function reportOf(
  fs: FsService,
  volume: StorageVolume,
  signal: AbortSignal,
): Promise<StorageReport> {
  const uses = new Map<StorageUse, number>();
  const count = (use: StorageUse, bytes: number): void => {
    if (bytes > 0) uses.set(use, (uses.get(use) ?? 0) + bytes);
  };
  const { places } = fs;
  const root = volume.system ? places.home : (volume.path ?? '/');
  const until = performance.now() + LONGEST_MS;
  let seen = 0;
  let complete = true;
  for await (const { path, size = 0 } of filesIn(fs, root, signal)) {
    if (seen >= MOST || performance.now() > until) {
      complete = false;
      break;
    }
    seen += 1;
    count(useOf(places, path, volume.system === true), size);
  }
  if (volume.system) for (const { entry } of await fs.trashed()) count('trash', entry.size ?? 0);
  const known = [...uses.values()].reduce((sum, bytes) => sum + bytes, 0);
  // The rest is the system itself: its programs, their data and what the browser keeps for it.
  if (volume.used !== undefined) count(volume.system ? 'system' : 'other', volume.used - known);
  return {
    uses: [...uses].map(([use, bytes]) => ({ use, bytes })).sort((a, b) => b.bytes - a.bytes),
    complete,
  };
}
