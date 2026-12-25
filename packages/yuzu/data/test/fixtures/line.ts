/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMPTY, textBlock, type Note } from '@kgx/desktop/data';
import { connectNotes } from '../../src/index.js';

const folder = process.argv.at(-1) ?? '';
const file = join(folder, 'notes.db');
const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const note: Note = {
  id: 'tea',
  folder: 'notes',
  created: 1,
  edited: 2,
  pinned: false,
  blocks: [textBlock('title', 'Sencha')],
};

const notes = await connectNotes({ file });
const empty = await notes.load();
await notes.save({ folders: EMPTY.folders, notes: [note] });
const found = (await notes.search('sen')).map(({ title }) => title);
await notes.close();
const closed = await notes.load().then(() => 'open', reason);
const next = await connectNotes({ file });
const again = (await next.load())?.notes.length;
await next.close();
const before = join(folder, 'half.json');
writeFileSync(before, '{');
const broken = await connectNotes({ file: join(folder, 'other.db'), before }).then(
  () => 'open',
  reason,
);
console.log(JSON.stringify({ empty, found, closed, again, broken }));
process.exit(0);
