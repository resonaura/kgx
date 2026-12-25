/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepText, type Kept } from '../../keep/kept.js';
import { aged } from './change.js';
import { readLibrary } from './read.js';
import { EMPTY, type Library } from './types.js';

export type NotesStore = Kept<Library>;

/** The library over a place that keeps a text. */
export const openNotes = (
  port: StorePort,
  first: () => Library = () => EMPTY,
  now: () => number = Date.now,
): NotesStore =>
  keepText(port, {
    read: readLibrary,
    write: (library) => JSON.stringify(library),
    first,
    empty: EMPTY,
    unread: 'The saved notes cannot be read. They are left alone, and new notes are not kept.',
    begin: (library) => aged(library, now()),
  });
