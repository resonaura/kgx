/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { firstReminders, type CalendarEvent } from '@kgx/desktop/data';
import { openTimers } from '@kgx/desktop';
import { walk, type SearchHost, type WalkEntry } from '../src/index.js';
import type { SearchProvider } from '../src/provider.js';
import { answers } from '../src/providers/answers.js';
import { create } from '../src/providers/create.js';
import { events, files, notes } from '../src/providers/library.js';
import { reminders } from '../src/providers/reminders.js';
import { addressIn, web } from '../src/providers/web.js';

/** A Friday. */
const NOW = Date.UTC(2026, 11, 25, 13, 20);
const store = () => ({ load: () => null, save: () => undefined });

function hostOf(more: Partial<SearchHost> = {}) {
  const spies = { copy: vi.fn(), openLink: vi.fn(), open: vi.fn() };
  const host: SearchHost = {
    ...spies,
    appOf: (program) => program,
    now: () => NOW,
    zone: 'UTC',
    ...more,
  };
  return { ...spies, host };
}
const ask = async (provider: SearchProvider, query: string) =>
  provider.takes?.(query) === false
    ? []
    : (await provider.search(query, new AbortController().signal, () => undefined)).toSorted(
        (a, b) => b.score - a.score,
      );
const enter = async (provider: SearchProvider, query: string): Promise<void> =>
  (await ask(provider, query))[0]?.actions[0].run();

describe('answers', () => {
  it('copies the number without the spaces that only help to read it', async () => {
    const { host, copy } = hostOf();
    await enter(answers(host), '1000 * 1000');
    expect(copy).toHaveBeenCalledWith('1000000');
  });

  it('says nothing to a word', async () => {
    expect(await ask(answers(hostOf().host), 'calendar')).toEqual([]);
  });
});

describe('new things', () => {
  it('gives a note to the program of the notes', async () => {
    const { host, open } = hostOf();
    await enter(create(host), 'note Buy milk');
    expect(open).toHaveBeenCalledWith('notes', ['yuzu:new-note/Buy%20milk']);
  });

  it('writes a reminder down as it was said', async () => {
    const { host, open } = hostOf();
    const [found] = await ask(create(host), 'remind me to buy milk tomorrow at 18:00');
    expect(found?.title).toBe('buy milk');
    expect(found?.detail).toMatch(/2026/);
    await enter(create(host), 'напомни купить молоко');
    expect(open).toHaveBeenCalledWith('reminders', [
      `yuzu:new-reminder/${encodeURIComponent('купить молоко')}`,
    ]);
  });

  it('reads the time of an event from its words', async () => {
    const { host, open } = hostOf();
    await enter(create(host), 'event Dentist tomorrow at 15:00');
    const [, [link = '']] = open.mock.calls[0] ?? ['', []];
    expect(JSON.parse(decodeURIComponent(link.replace('yuzu:new-event/', '')))).toEqual({
      title: 'Dentist',
      start: Date.UTC(2026, 11, 26, 15),
      end: Date.UTC(2026, 11, 26, 16),
      allDay: false,
    });
  });

  it('starts a timer, shows it and takes it back', async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const ring = vi.fn();
      const timers = openTimers(store(), ring);
      const provider = create(hostOf({ timers }).host);
      await enter(provider, 'timer 10m tea');
      await enter(provider, 'таймер 5 мин');
      expect((await ask(provider, 'timer')).map(({ title }) => title)).toEqual(['tea', 'Timer']);
      timers.cancel(timers.state()[1]?.id ?? '');
      vi.advanceTimersByTime(599_000);
      expect(ring).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(ring).toHaveBeenCalledOnce();
      expect(timers.state()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the library', () => {
  it('never shows the text of a locked note', async () => {
    const noteText = vi.fn(() => Promise.resolve('secret'));
    const note = { id: 'n', title: 'Safe', excerpt: 'secret', edited: NOW, locked: true };
    const { host } = hostOf({ notes: () => Promise.resolve([note]), noteText });
    const [found] = await ask(notes(host), 'safe');
    const { preview } = found ?? {};
    const shown =
      typeof preview === 'function' &&
      (await preview(new AbortController().signal, () => undefined));
    expect(JSON.stringify([found, shown])).not.toContain('secret');
    expect(noteText).not.toHaveBeenCalled();
    expect(found?.actions).toHaveLength(1);
  });

  it('finds the next event, those of a day, and one by its name', async () => {
    const event = (id: string, title: string, start: string, end: string): CalendarEvent => ({
      id,
      calendar: 'home',
      title,
      place: '',
      text: '',
      url: '',
      start,
      end,
      allDay: false,
      zone: 'UTC',
      status: 'confirmed',
      alarms: [],
      extra: [],
      except: [],
      changed: [],
      created: 0,
      edited: 0,
      rest: [],
    });
    const all = [
      event('a', 'Breakfast', '2026-12-25T08:00:00', '2026-12-25T09:00:00'),
      event('b', 'Piano lesson', '2026-12-25T18:00:00', '2026-12-25T19:00:00'),
      event('c', 'Dentist', '2026-12-26T10:00:00', '2026-12-26T11:00:00'),
    ];
    const provider = events(hostOf({ events: () => Promise.resolve(all) }).host);
    const titles = async (query: string) => (await ask(provider, query)).map(({ title }) => title);
    expect(await titles('next meeting')).toEqual(['Piano lesson']);
    expect(await titles('today')).toEqual(expect.arrayContaining(['Breakfast', 'Piano lesson']));
    expect(await titles('завтра')).toEqual(['Dentist']);
    expect(await titles('piano')).toEqual(['Piano lesson']);
  });

  it('finds reminders by a word, a tag or a day, and completes them', async () => {
    const { host, open } = hostOf({
      reminders: () => Promise.resolve(firstReminders(NOW, 'UTC').reminders),
    });
    const provider = reminders(host);
    const [milk] = await ask(provider, 'milk');
    expect(milk?.title).toBe('Milk');
    milk?.actions.find(({ id }) => id === 'complete')?.run();
    expect(open.mock.lastCall?.[1][0]).toMatch(/^yuzu:finish-reminder\//);
    const names = async (query: string) => (await ask(provider, query)).map(({ title }) => title);
    expect(await names('today')).toContain('Water the plants');
    expect(await names('#home')).toContain('Water the plants');
    expect(await names('xyzzy')).toEqual([]);
  });

  it('walks through a disk: names, tags and texts, without hidden things', async () => {
    const texts: Readonly<Record<string, string>> = {
      '/h/Letter.txt': 'Dear Hana, the tree has its first fruit.',
      '/h/.secret/fruit.txt': 'fruit',
      '/h/Garden/Fruit list.md': 'none',
    };
    const entry = (path: string, kind: 'file' | 'folder', tags: readonly string[] = []) =>
      ({ path, name: path.slice(path.lastIndexOf('/') + 1), kind, tags }) satisfies WalkEntry;
    const folders: Readonly<Record<string, readonly WalkEntry[]>> = {
      '/h': [
        entry('/h/Letter.txt', 'file', ['Green']),
        entry('/h/.secret', 'folder'),
        entry('/h/Garden', 'folder'),
        entry('/h/Closed', 'folder'),
      ],
      '/h/Garden': [entry('/h/Garden/Fruit list.md', 'file')],
    };
    const disk = {
      list: (path: string) =>
        folders[path] ? Promise.resolve(folders[path]) : Promise.reject(new Error('closed')),
      readText: (path: string) => Promise.resolve(texts[path] ?? ''),
    };
    const { signal } = new AbortController();
    const found = await walk(disk, '/h', 'fruit', 8, signal);
    expect(found.map(({ name }) => name)).toEqual(['Fruit list.md', 'Letter.txt']);
    expect(found[1]?.excerpt).toContain('first fruit');
    expect((await walk(disk, '/h', 'green', 8, signal)).map(({ name }) => name)).toEqual([
      'Letter.txt',
    ]);
    const search = vi.fn(() => Promise.resolve(found));
    const reveal = vi.fn();
    const provider = files(hostOf({ files: { search, open: vi.fn(), reveal } }).host);
    const [first] = await ask(provider, 'fruit list');
    await first?.actions.find(({ id }) => id === 'reveal')?.run();
    expect(reveal).toHaveBeenCalledWith('/h/Garden/Fruit list.md');
  });
});

describe('the web', () => {
  it('opens addresses of the web and nothing else', () => {
    expect(addressIn('example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(addressIn('http://localhost:3000')).toBe('http://localhost:3000/');
    for (const text of ['notes.txt', 'javascript:alert(1)', 'file:///etc/passwd', 'a b.com'])
      expect(addressIn(text)).toBeNull();
  });

  it('sends the words after a prefix to its site, and the web comes last', async () => {
    const { host, openLink } = hostOf();
    await enter(web(host), 'gh a & b');
    expect(openLink).toHaveBeenCalledWith('https://github.com/search?q=a%20%26%20b');
    const [only] = await ask(web(host), 'constructor x');
    expect(only?.score).toBeLessThan(0.1);
  });
});
