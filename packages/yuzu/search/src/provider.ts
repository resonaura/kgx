/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SearchHit } from '@kgx/desktop';

/** What a provider has found, and how well it is what was sought: from 0 to 1. */
export interface Found extends Omit<SearchHit, 'id' | 'group'> {
  /** Names the thing among those of its provider, the same in every search. */
  readonly key: string;
  readonly score: number;
  readonly group?: string;
}

export interface SearchProvider {
  readonly id: string;
  /** The title over what it finds. */
  readonly group: string;
  /** Of two that match alike and are used alike the higher one comes first. */
  readonly priority: number;
  /** Whether it has anything to say to such a query. Left out: to every one. */
  readonly takes?: (query: string) => boolean;
  /** An answer that comes in parts calls `tell` with all it has so far. */
  readonly search: (
    query: string,
    signal: AbortSignal,
    tell: (found: readonly Found[]) => void,
  ) => readonly Found[] | Promise<readonly Found[]>;
}
