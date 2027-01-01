/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Attachment, Library } from '@kgx/desktop/data';
import type { Files } from '../sqlite/files.js';

export interface NotesIndex {
  readonly library: Library;
  readonly files: readonly (Omit<Attachment, 'data' | 'imagePath'> & { readonly sha256: string })[];
}

/** Only metadata crosses the worker boundary. A getter cannot survive structured cloning. */
export function withFiles(index: NotesIndex | null, bytes: Files, native = false): Library | null {
  if (!index) return null;
  const files: [string, Attachment][] = [];
  for (const { id, name, mime, size, sha256 } of index.files) {
    const path = bytes.pathOf(sha256);
    if (!path || !id || !name || !mime) continue;
    const attachment: Attachment = {
      id,
      name,
      mime,
      size,
      get data() {
        const raw = bytes.get(sha256);
        if (!raw) throw new Error('This attachment is no longer available.');
        return `data:${mime};base64,${raw.toString('base64')}`;
      },
    };
    // Local paths must not leak into serialized notes or travel back to the worker.
    if (native) Object.defineProperty(attachment, 'imagePath', { value: path });
    files.push([id, attachment]);
  }
  return { ...index.library, files: Object.fromEntries(files) };
}
