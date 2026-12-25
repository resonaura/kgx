/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { blockText } from '../text/runs.js';
import type { Block } from '../text/types.js';

export interface Hit {
  readonly block: string;
  readonly from: number;
  readonly to: number;
}

const MOST = 500;

/** Where some letters are in a note, whether they are capitals or not. */
export function hitsIn(blocks: readonly Block[], query: string): readonly Hit[] {
  const wanted = query.toLowerCase();
  if (wanted.trim() === '') return [];
  const hits: Hit[] = [];
  for (const block of blocks) {
    const text = blockText(block).toLowerCase();
    let at = text.indexOf(wanted);
    while (at >= 0 && hits.length < MOST) {
      hits.push({ block: block.id, from: at, to: at + wanted.length });
      at = text.indexOf(wanted, at + wanted.length);
    }
  }
  return hits;
}
