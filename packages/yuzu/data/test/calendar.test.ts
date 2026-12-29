/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  firstCalendar,
  openKeptCalendar,
  readCalendar,
  type CalendarLibrary,
  type CalendarStore,
} from '@kgx/desktop/data';
import { CalendarSession, openCalendar, type CalendarHost } from '@kgx/desktop/programs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCalendarData } from '../src/index.js';

const ZONE = 'Europe/Berlin';
const NOW = Date.UTC(2026, 11, 24, 8);
const HOUR = 3_600_000;
const wall = (day: number, hour: number): number => Date.UTC(2026, 11, day, hour);
const first = (): CalendarLibrary => firstCalendar(NOW, ZONE);
let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-calendar-'));
  file = join(folder, 'calendar/calendar.db');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const sqlite = (): Promise<CalendarStore> => {
  const data = openCalendarData({ file });
  return openKeptCalendar(
    {
      load: async () => data.load(),
      save: async (change) => data.save(change),
      close: async () => data.close(),
    },
    first,
  );
};
const page = async (): Promise<CalendarStore> => {
  const path = join(folder, 'page.json');
  return openCalendar(
    {
      load: () => (existsSync(path) ? readFileSync(path, 'utf8') : null),
      save: (text) => writeFileSync(path, text),
    },
    first,
  );
};
const titles = (session: CalendarSession): readonly string[] =>
  session.around().map(({ what, start }) => `${new Date(start).getUTCDate()} ${what.title}`);

/** One rule for each place that keeps events: what was there at the end is there at the start. */
describe.each([
  ['SQLite', sqlite],
  ['the page', page],
] as const)('events in %s', (_name, open) => {
  const host = {
    open: vi.fn<CalendarHost['open']>(async () => []),
    save: vi.fn<CalendarHost['save']>(async () => undefined),
    openLink: vi.fn(),
  };
  const begin = async (): Promise<CalendarSession> =>
    new CalendarSession(await open(), host, () => NOW, ZONE);
  const again = async (session: CalendarSession): Promise<CalendarLibrary> => {
    await session.end();
    await session.store.close?.();
    const next = await open();
    await next.close?.();
    // The order of events says nothing: they are shown by their time.
    const sorted = ({ events, ...rest }: CalendarLibrary) => ({
      ...rest,
      events: events.toSorted((a, b) => a.id.localeCompare(b.id)),
    });
    expect(sorted(next.state())).toEqual(sorted(session.store.state()));
    return next.state();
  };

  it('are the first ones, also after the first start', async () => {
    const session = await begin();
    // The page writes them with the first change, and the days of them are of today until then.
    session.prefer({ view: 'day' });
    expect((await again(session)).events).toHaveLength(4);
  });

  it('keeps single times of an event, its rule and what is chosen', async () => {
    const session = await begin();
    const review = session.around().filter(({ what }) => what.title === 'Review');
    const [, second, third] = review;
    if (!second || !third) throw new Error('It does not come again.');
    session.remove(second, 'this');
    session.place(`${third.event.id}\n${third.at}`, third.start + HOUR, third.end + HOUR);
    const { dialog } = session.view.state();
    if (dialog?.kind !== 'scope' || !dialog.draft) throw new Error('It is not asked which.');
    session.write(dialog.draft, dialog.of, 'this');
    session.toggleList('home');
    session.prefer({ view: 'month' });
    expect(titles(session).slice(0, 2)).toEqual(['24 Review', '7 Review']);
    const kept = await again(session);
    expect(kept.preferences.view).toBe('month');
    expect(kept.lists[0]?.hidden).toBe(true);
    expect(kept.events.find(({ title }) => title === 'Review')?.changed).toHaveLength(1);
  });

  it('keeps nothing of an event or a list that is gone', async () => {
    const session = await begin();
    session.removeList('work');
    expect((await again(session)).events.map(({ title }) => title)).not.toContain('Review');
  });

  it('takes a file in and gives the same out', async () => {
    const session = await begin();
    session.create(wall(28, 9), wall(28, 10));
    const { dialog } = session.view.state();
    if (dialog?.kind !== 'event') throw new Error('Nothing is asked.');
    session.write({ ...dialog.draft, title: 'Dentist' }, null);
    await session.export('home');
    const [name = '', text = ''] = host.save.mock.lastCall ?? [];
    expect(name).toBe('Home.ics');
    session.removeList('home');
    expect(session.store.state().events).toHaveLength(1);
    host.open.mockResolvedValueOnce([{ name, text }]);
    await session.chooseFiles();
    expect(session.view.state().notice).toEqual([
      { text: 'Events added: {count}', values: { count: 4 } },
    ]);
    expect(titles(session)).toContain('28 Dentist');
    await again(session);
  });
});

describe('the database of the calendar', () => {
  it('finds words, also of a single time and with other accents', () => {
    const data = openCalendarData({ file });
    const library = first();
    const [tea] = library.events;
    if (!tea) throw new Error('There are no events.');
    const changed = [{ ...tea, at: tea.start, place: 'Café Zoé' }];
    data.save({ lists: library.lists, events: [{ ...tea, changed }, ...library.events.slice(1)] });
    const found = (text: string) => data.search(text).map(({ title }) => title);
    expect(found('cafe zo')).toEqual(['Tea with Mira']);
    expect(found('review')).toEqual(['Review']);
    expect(found('" OR *')).toEqual([]);
    data.save({ events: [{ ...tea, title: 'Coffee' }] });
    expect(found('cafe')).toEqual([]);
    expect(found('tea')).toEqual(['Coffee']);
    data.save({ goneEvents: [tea.id] });
    expect(found('coffee')).toEqual([]);
    data.close();
  });

  it('is read by the shell while the program writes and after it has closed', () => {
    const writer = openCalendarData({ file });
    writer.save(first());
    const read = () => {
      const reader = openCalendarData({ file, readOnly: true });
      const events = reader.load()?.events.length;
      expect(() => reader.save({ goneEvents: ['x'] })).toThrow();
      reader.close();
      return events;
    };
    expect(read()).toBe(4);
    writer.close();
    expect(read()).toBe(4);
  });

  it('leaves out what is no event', () => {
    expect(readCalendar({ events: [{ id: 'a', start: 'soon' }, 7] })?.events).toEqual([]);
    expect(readCalendar('tea')).toBeNull();
  });
});
