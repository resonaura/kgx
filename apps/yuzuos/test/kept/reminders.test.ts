/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TIME_LOCALE, type OwnNotice } from '@kgx/desktop';
import { firstReminders, wallAt, writeWall, ownZone } from '@kgx/desktop/data';
import { guestsOfReminders, openReminderRings } from '../../src/services/kept/reminders.js';

const MINUTE = 60_000;
let folder: string;
let file: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-reminders-'));
  file = join(folder, 'reminders.db');
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(folder, { recursive: true, force: true });
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

const libraryAt = (now: number) => {
  const library = firstReminders(now);
  const [one] = library.reminders;
  if (!one) throw new Error('There are no reminders.');
  const due = writeWall(wallAt(now + 5 * MINUTE, ownZone()));
  return { ...library, reminders: [{ ...one, title: 'Call Mira', due, early: null, done: null }] };
};

it('tells of a reminder once, and gives what is chosen to its program', async () => {
  let now = new Date(2026, 11, 24, 9, 0).getTime();
  const library = libraryAt(now);
  const told: OwnNotice[] = [];
  const open = vi.fn();
  const stop = openReminderRings({
    file,
    appId: 'reminders',
    tell: (notice) => told.push(notice),
    open,
    report: vi.fn(),
    system: () => ({ ...TIME_LOCALE, preferredLanguages: ['ru'] }),
    now: () => now,
    everyMs: 1000,
    connect: async () => ({ load: async () => library, close: async () => undefined }),
  });
  const pass = async (minutes: number): Promise<void> => {
    now += minutes * MINUTE;
    vi.advanceTimersByTime(1000);
    await settle();
  };
  await pass(1);
  await writeFile(file, 'a');
  await pass(1);
  expect(told).toEqual([]);
  await pass(4);
  await pass(1);
  expect(told.map(({ title }) => title)).toEqual(['Call Mira']);
  expect(told[0]?.actions?.map(({ label }) => label)).toEqual(['Завершить', 'Напомнить через 1 ч']);
  const [reminder] = library.reminders;
  told[0]?.open('complete');
  told[0]?.open('later');
  told[0]?.open();
  expect(open.mock.calls.map(([, [link]]) => link)).toEqual(
    ['finish-reminder', 'later-reminder', 'reminder'].map((kind) => `yuzu:${kind}/${reminder?.id}`),
  );
  stop();
});

it('shows the calendar what has a day, and asks the program to move it', async () => {
  const library = libraryAt(Date.now());
  await writeFile(file, 'a');
  const ask = vi.fn();
  const { guests, stop } = guestsOfReminders({
    file,
    ask,
    report: vi.fn(),
    connect: async () => ({ load: async () => library, close: async () => undefined }),
  });
  const hear = vi.fn();
  guests.subscribe(hear);
  await settle();
  expect(hear).toHaveBeenCalled();
  const [event] = guests.events();
  expect(event?.title).toBe('Call Mira');
  guests.move(event?.id ?? '', 1000, true);
  expect(ask).toHaveBeenCalledWith('move-reminder', `${event?.id}\n1000\nday`);
  stop();
});
