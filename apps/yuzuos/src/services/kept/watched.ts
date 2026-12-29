/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { stat } from 'node:fs/promises';
import { orNothing } from '@kgx/yuzu-registry/node';

/** What tells one state of a file from another; empty where there is none. */
export async function markOf(path: string): Promise<string> {
  const found = await orNothing(stat(path));
  return found ? `${found.ino}:${found.size}:${found.mtimeMs}` : '';
}

/** Data that can be read once and let go of. */
export interface Reader<Data> {
  readonly load: () => Promise<Data | null>;
  readonly close: () => Promise<void>;
}

/** Reads what another program writes, and only when it changed. Null while there is no file. */
export function openReader<Data>(
  file: string,
  connect: (file: string) => Promise<Reader<Data>>,
): () => Promise<Data | null> {
  let known: { readonly mark: string; readonly data: Data | null } | undefined;
  return async () => {
    const main = await markOf(file);
    if (main === '') return null;
    // What was written last is in the file beside, until it is taken over.
    const mark = `${main} ${await markOf(`${file}-wal`)}`;
    if (known?.mark === mark) return known.data;
    const line = await connect(file);
    try {
      const data = await line.load();
      known = { mark, data };
      return data;
    } finally {
      await line.close();
    }
  };
}
