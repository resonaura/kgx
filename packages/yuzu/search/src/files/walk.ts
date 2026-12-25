/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { matchName, plainText } from '@kgx/shell/match';
import type { FoundFile } from '../host.js';
import { excerptAt, isText } from './text.js';
import { wordsIn } from '../words.js';

export interface WalkEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  readonly link?: boolean;
  readonly size?: number;
  readonly modified?: number;
  readonly tags?: readonly string[];
}

/** A disk that is small enough to be read anew for each search, as that of a page. */
export interface WalkDisk {
  readonly list: (path: string) => Promise<readonly WalkEntry[]>;
  readonly readText: (path: string) => Promise<string>;
}

const MOST_FOLDERS = 2000;
const LARGEST_TEXT = 262_144;
/** Looks through folders: names, tags, and what is in texts. Hidden things are left out. */
export async function walk(
  disk: WalkDisk,
  root: string,
  query: string,
  most: number,
  signal: AbortSignal,
): Promise<readonly FoundFile[]> {
  const words = wordsIn(query);
  const found: { readonly file: FoundFile; readonly score: number }[] = [];
  const folders = [root];
  for (let at = 0; at < folders.length && at < MOST_FOLDERS; at += 1) {
    if (signal.aborted) return [];
    const folder = folders[at] ?? root;
    // A folder that cannot be read has nothing to show; the rest of the disk has.
    const entries = await disk.list(folder).catch(() => []);
    for (const entry of entries) {
      const { path, name, kind, tags = [], size = 0 } = entry;
      if (name.startsWith('.')) continue;
      if (kind === 'folder' && entry.link !== true) folders.push(path);
      const score = matchName(query, name, tags);
      if (score > 0) {
        found.push({ file: entry, score });
        continue;
      }
      if (kind !== 'file' || words.length === 0 || size > LARGEST_TEXT || !isText(name)) continue;
      const text = await disk.readText(path).catch(() => '');
      if (signal.aborted) return [];
      const plain = plainText(text);
      if (words.every((word) => plain.includes(word)))
        found.push({ file: { ...entry, excerpt: excerptAt(text, words) }, score: 0.3 });
    }
  }
  return found
    .toSorted((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ file }) => file);
}
