/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MailAttachment, MailBodies, MailMessage } from '@kgx/desktop/programs';
import type { MailLine } from '@kgx/yuzu-data/client';

/** Names come from servers, and may be anything: a folder or a file gets one of its own making. */
const named = (id: string): string => createHash('sha256').update(id).digest('hex').slice(0, 40);
const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

type Texts = Pick<MailLine, 'body' | 'write' | 'forget' | 'search'>;

/**
 * Texts of messages in the database, and their files beside it. A file that is not here yet comes
 * from the server when it is opened, and is kept for the next time.
 */
export function bodiesIn(
  texts: Texts,
  folder: string,
  fetch: (message: MailMessage, file: MailAttachment) => Promise<Uint8Array | null>,
): MailBodies {
  const placeOf = (id: string): string => join(folder, named(id));
  const putFile = async (id: string, file: string, bytes: Uint8Array): Promise<void> => {
    const path = join(placeOf(id), named(file));
    await mkdir(placeOf(id), { recursive: true, mode: 0o700 });
    await writeFile(`${path}.new`, bytes, { mode: 0o600 });
    await rename(`${path}.new`, path);
  };
  /** Those that come now: two that ask for one file wait for the same. */
  const coming = new Map<string, Promise<Uint8Array | null>>();
  const bring = async (message: MailMessage, file: MailAttachment): Promise<Uint8Array | null> => {
    const bytes = await fetch(message, file);
    if (bytes) await putFile(message.id, file.id, bytes);
    return bytes;
  };
  return {
    read: ({ id }) => texts.body(id),
    write: texts.write,
    putFile,
    file: async (message, file) => {
      const path = join(placeOf(message.id), named(file.id));
      try {
        return new Uint8Array(await readFile(path));
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
      const before = coming.get(path);
      if (before) return before;
      const next = bring(message, file).finally(() => coming.delete(path));
      coming.set(path, next);
      return next;
    },
    remove: async (ids) => {
      await texts.forget(ids);
      for (const id of ids) await rm(placeOf(id), { recursive: true, force: true });
    },
    find: (words) => texts.search(words),
  };
}
