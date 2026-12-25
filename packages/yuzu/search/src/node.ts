/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from '@kgx/yuzu-data/client';
import type { FoundFile } from './host.js';
import type { FileIndex, IndexCount, IndexOptions } from './index/data.js';

export { openIndex, type FileIndex, type IndexCount, type IndexOptions } from './index/data.js';

const OWN = new URL(import.meta.resolve('@kgx/yuzu-search/worker'));

/** The index in a thread of its own, so that neither windows nor keys wait for the disk. */
export type IndexLine = {
  readonly [Key in keyof FileIndex]: (
    ...args: Parameters<FileIndex[Key]>
  ) => Promise<Awaited<ReturnType<FileIndex[Key]>>>;
};

export async function connectIndex(options: IndexOptions, script: URL = OWN): Promise<IndexLine> {
  const { ask, close } = await connect(options, script);
  return {
    // The other end is this package itself, and has read and checked what it sends.
    refresh: async () => (await ask('refresh')) as IndexCount,
    search: async (queries, most) => (await ask('search', queries, most)) as readonly FoundFile[],
    close,
  };
}
