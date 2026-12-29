/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstReminders, openKeptReminders, type RemindersStore } from '@kgx/desktop/data';
import { RemindersSession } from '@kgx/desktop/programs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openRemindersData } from '../src/index.js';

const NOW = Date.UTC(2026, 11, 24, 8);
let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-reminders-'));
  file = join(folder, 'reminders/reminders.db');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const open = (): Promise<RemindersStore> => {
  const data = openRemindersData({ file });
  return openKeptReminders(
    {
      load: async () => data.load(),
      save: async (change) => data.save(change),
      close: async () => data.close(),
    },
    () => firstReminders(NOW, 'UTC'),
  );
};
const begin = async (): Promise<RemindersSession> =>
  new RemindersSession(
    await open(),
    { openLink: vi.fn(), pickImage: async () => null },
    () => NOW,
    () => 'UTC',
  );

it('keeps what was done with lists and reminders, and nothing of what is gone', async () => {
  const session = await begin();
  session.go('reminders');
  const id = session.add('Pay rent every month tomorrow at 9:00 #money');
  if (id === null) throw new Error('Nothing was added.');
  session.change(id, {
    priority: 3,
    spot: { name: 'Bank', latitude: 52.5, longitude: 13.4, when: 'leaving' },
  });
  const [gone] = session.library.reminders.filter(({ title }) => title === 'Milk');
  if (!gone) throw new Error('There is no milk.');
  session.remove([gone.id]);
  session.prefer({ dayAt: 480 });
  const kept = session.library;
  await session.end();
  await session.store.close?.();

  const again = await open();
  const sorted = (all: typeof kept.reminders) => all.toSorted((a, b) => a.id.localeCompare(b.id));
  const read = again.state();
  expect({ ...read, reminders: sorted(read.reminders) }).toEqual({
    ...kept,
    reminders: sorted(kept.reminders),
  });
  expect(read.reminders.find((one) => one.id === id)?.rule?.every).toBe('monthly');
  await again.close?.();
});

it('finds words of the title, the notes and the place, those still to do first', () => {
  const data = openRemindersData({ file });
  const library = firstReminders(NOW, 'UTC');
  const [one, two] = library.reminders;
  if (!one || !two) throw new Error('There are no reminders.');
  data.save({
    lists: library.lists,
    reminders: [
      { ...one, title: 'Café Zoé', notes: '', tags: [], done: NOW },
      { ...two, title: 'Call', notes: 'about the café', tags: ['family'] },
    ],
  });
  const found = (text: string) => data.search(text).map(({ title }) => title);
  expect(found('cafe')).toEqual(['Call', 'Café Zoé']);
  expect(found('fam')).toEqual(['Call']);
  data.save({ goneReminders: [two.id] });
  expect(found('fam')).toEqual([]);
  data.close();
});

it('is read by the shell while the program writes', () => {
  const writer = openRemindersData({ file });
  const library = firstReminders(NOW, 'UTC');
  writer.save(library);
  const reader = openRemindersData({ file, readOnly: true });
  expect(reader.load()?.reminders).toHaveLength(library.reminders.length);
  expect(() => reader.save({ goneReminders: ['x'] })).toThrow();
  reader.close();
  writer.close();
});
