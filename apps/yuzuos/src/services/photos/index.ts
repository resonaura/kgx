/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { stat } from 'node:fs/promises';
import type { PhotoCachePort, PhotoRecord } from '@kgx/desktop/programs';

type Provider = 'icloud' | 'immich';
type Coverage = number | 'complete';

export interface LinuxPhotoCache extends PhotoCachePort {
  /** A bounded visible snapshot with the private rows. Never pass this subset to writeIndex. */
  readIndex(source: Provider, scope?: 'recent' | 'full'): Promise<readonly PhotoRecord[]>;
}

/** A missing or out-of-date head cannot vouch for the main index. */
export async function currentHead(index: string, head: string): Promise<boolean> {
  try {
    const [main, recent] = await Promise.all([stat(index), stat(head)]);
    return main.size > 0 && recent.size > 0 && recent.mtimeMs >= main.mtimeMs;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

export function readSnapshot(
  source: Provider,
  text: string,
): {
  rows: PhotoRecord[];
  coverage?: Coverage;
} {
  const parsed: unknown = JSON.parse(text);
  if (Array.isArray(parsed)) return { rows: parsed as PhotoRecord[] };
  if (
    source !== 'icloud' ||
    !parsed ||
    typeof parsed !== 'object' ||
    !('items' in parsed) ||
    !Array.isArray(parsed.items)
  )
    return { rows: [] };
  const rows = parsed.items as PhotoRecord[];
  const rank = 'coverage' in parsed ? parsed.coverage : undefined;
  if (
    rank === 'complete' ||
    (typeof rank === 'number' && Number.isSafeInteger(rank) && rank >= 0 && rank <= rows.length)
  )
    return { rows, coverage: rank };
  return { rows };
}
