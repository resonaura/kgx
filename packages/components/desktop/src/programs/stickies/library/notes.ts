/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Tell } from '../../../locale/phrase.js';
import { addFile, addFolder } from '../../notes/library/change.js';
import type { Library, Note } from '../../notes/library/types.js';
import { newId } from '../../notes/text/types.js';
import { PAPER_NAMES } from '../names.js';
import { isEmpty } from './change.js';
import { PAPERS, type StickiesLibrary } from './types.js';

/** Puts a copy of every note into the library of Notes: a folder for each color. */
export function intoNotes(library: Library, from: StickiesLibrary, t: Tell): Library {
  let next = library;
  for (const paper of PAPERS) {
    const mine = from.stickies.filter((one) => one.paper === paper && !isEmpty(one));
    if (mine.length === 0) continue;
    const name = `${t('Stickies')} — ${t(PAPER_NAMES[paper])}`;
    const [made, folder] = addFolder(next, name);
    next = made;
    for (const { blocks, created, edited } of mine) {
      const copies = blocks.map((block) => {
        const id = newId();
        const file = block.type === 'file' ? from.files[block.file] : undefined;
        if (block.type !== 'file' || !file) return { ...block, id };
        const own = newId();
        next = addFile(next, { ...file, id: own });
        return { ...block, id, file: own };
      });
      const note: Note = { id: newId(), folder, created, edited, pinned: false, blocks: copies };
      next = { ...next, notes: [...next.notes, note] };
    }
  }
  return next;
}
