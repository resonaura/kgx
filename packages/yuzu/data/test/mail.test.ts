/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstMail, openKeptMail, textBlock } from '@kgx/desktop/data';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openMailData } from '../src/index.js';

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-mail-'));
  file = join(folder, 'mail/mail.db');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const open = () => {
  const data = openMailData({ file });
  const store = openKeptMail(
    {
      load: async () => data.load(),
      save: async (change) => data.save(change),
      close: async () => data.close(),
    },
    () => firstMail(Date.UTC(2026, 11, 29)),
  );
  return { data, store };
};

it('keeps all of the mail, and nothing of what is gone', async () => {
  const store = await open().store;
  await store.flush();
  const [first, second] = store.state().messages;
  store.set((library) => ({
    ...library,
    messages: library.messages.flatMap((one) =>
      one.id === first?.id
        ? []
        : one.id === second?.id
          ? [{ ...one, flag: 'blue' as const }]
          : [one],
    ),
  }));
  const kept = store.state();
  await store.flush();
  await store.close?.();
  const reader = openMailData({ file, readOnly: true });
  expect(reader.accounts()).toEqual(kept.accounts);
  reader.close();
  const again = await open().store;
  expect(again.state()).toEqual(kept);
  expect(again.state().messages.find(({ id }) => id === second?.id)?.flag).toBe('blue');

  // An empty mail stays empty: the letters of the beginning do not come again.
  again.set((library) => ({ ...library, messages: [] }));
  await again.flush();
  await again.close?.();
  const last = await open().store;
  expect(last.state().messages).toEqual([]);
  await last.close?.();
});

it('keeps texts and drafts, finds words in them, and forgets them', async () => {
  const data = openMailData({ file });
  const draft = {
    blocks: [textBlock('body', 'Hello')],
    quote: '<p>Before</p>',
    signature: null,
    of: { id: 'x', how: 'answer' as const },
  };
  data.write('a', { text: 'Café am Freitag', html: '<p>Café</p>' });
  data.write('b', { text: 'Встречаемся в пятницу', html: null, draft });
  expect(data.body('a')).toEqual({ text: 'Café am Freitag', html: '<p>Café</p>' });
  expect(data.body('b')).toMatchObject({ draft: { quote: '<p>Before</p>', of: draft.of } });
  expect(data.body('b')?.draft?.blocks).toHaveLength(1);
  expect(data.body('c')).toBeNull();
  expect(data.search('cafe fre')).toEqual(['a']);
  expect(data.search('пятн')).toEqual(['b']);
  data.write('a', { text: 'Tea', html: null });
  expect(data.search('cafe')).toEqual([]);
  expect(data.search('"*(')).toEqual([]);
  data.forget(['a']);
  expect(data.body('a')).toBeNull();
  expect(data.search('tea')).toEqual([]);
  data.close();
});
