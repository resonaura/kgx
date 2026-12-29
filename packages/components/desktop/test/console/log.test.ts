/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, test, vi } from 'vitest';
import type { LogEntry, LogPort, LogWatcher } from '../../src/core/log/types.js';
import { OsLog } from '../../src/core/log/bus.js';
import { LogBook, lineText } from '../../src/programs/console/log/book.js';
import { matcher, readTyped, shapeOf } from '../../src/programs/console/log/query.js';
import { readReport, writeReport } from '../../src/programs/console/log/report.js';
import { consoleText, fileOf, PageLog } from '../../src/programs/console/page/oslog.js';
import { ConsoleSession } from '../../src/programs/console/session.js';

const entry = (patch: Partial<LogEntry> = {}): LogEntry => ({
  level: 'default',
  time: 0,
  process: 'Mail',
  subsystem: 'com.kazumigx',
  category: 'net',
  message: 'Read 5 letters',
  ...patch,
});
const ALL = { tokens: [], query: '', info: true, debug: true, errors: false };

test('words for one place are alternatives, and every place has to fit', () => {
  const fits = matcher({
    ...ALL,
    tokens: [
      { field: 'process', text: 'mail' },
      { field: 'process', text: 'notes' },
      { field: 'category', text: 'net', not: true },
    ],
  });
  expect(fits(entry())).toBe(false);
  expect(fits(entry({ category: 'ui' }))).toBe(true);
  expect(fits(entry({ category: 'ui', process: 'Notes' }))).toBe(true);
  expect(fits(entry({ category: 'ui', process: 'Clock' }))).toBe(false);
  expect(matcher({ ...ALL, info: false })(entry({ level: 'info' }))).toBe(false);
  expect(matcher({ ...ALL, errors: true })(entry())).toBe(false);
  expect(readTyped(' -process: Mail App ')).toEqual({
    field: 'process',
    text: 'Mail App',
    not: true,
  });
  expect(readTyped('http://x')).toEqual({ field: 'any', text: 'http://x' });
});

test('messages with other numbers in them are the same', () => {
  expect(shapeOf(entry())).toBe(shapeOf(entry({ message: 'Read 812 letters' })));
  expect(shapeOf(entry())).not.toBe(shapeOf(entry({ message: 'Sent 5 letters' })));
});

test('a long stream is cut, and what is shown is cut with it', () => {
  const book = new LogBook(({ pid = 0 }) => pid % 2 === 0, 1000);
  for (let from = 0; from < 5000; from += 100)
    book.add(Array.from({ length: 100 }, (_, at) => entry({ pid: from + at })));
  expect(book.size).toBeLessThanOrEqual(1500);
  expect(book.shown.length).toBe(Math.floor(book.size / 2));
  expect(book.shown.at(-1)?.pid).toBe(4998);
  const line = book.shown[7];
  expect(book.at(line?.id ?? 0)).toBe(7);
  expect(book.at(-1)).toBe(-1);
});

test('a hundred thousand messages are taken and searched quickly', () => {
  const book = new LogBook(matcher(ALL));
  const many = Array.from({ length: 100_000 }, (_, at) => entry({ message: `Message ${at}` }));
  const begin = performance.now();
  book.add(many);
  book.want(matcher({ ...ALL, query: 'message 99' }));
  expect(book.shown.length).toBe(1111);
  expect(performance.now() - begin).toBeLessThan(2000);
});

test('a report is read back as it was written', () => {
  const report = {
    facts: [
      ['Process', 'Mail'],
      ['Date', '2026-12-29'],
    ] as const,
    parts: [{ title: 'Thread 0 Crashed', lines: ['0   read (mail.ts:4)', '', '1   run'] }],
  };
  expect(readReport(writeReport(report))).toEqual(report);
  expect(readReport('only words\nand more')).toEqual({
    facts: [],
    parts: [{ title: '', lines: ['only words', 'and more'] }],
  });
});

test('a page is heard, and its errors become reports', () => {
  const log = new OsLog();
  const said: unknown[][] = [];
  const own = {
    ...console,
    error: (...all: unknown[]) => void said.push(all),
    warn: (...all: unknown[]) => void all,
  };
  const target = new EventTarget();
  let kept = '';
  const store = { load: () => kept || null, save: (text: string) => void (kept = text) };
  const home = { target: target as Window, console: own, store, log, now: () => 1_800_000_000_000 };
  const page = new PageLog(home);
  const stop = page.start();
  own.error('%cHello %s', 'color: red', 'you', 7);
  own.warn('13:48:07.395  INF  [shaders]    Ready');
  expect(said).toEqual([['%cHello %s', 'color: red', 'you', 7]]);
  expect(log.recent()).toMatchObject([
    { level: 'error', category: 'console', message: 'Hello you 7' },
    { level: 'info', category: 'shaders', message: 'Ready' },
  ]);
  const event = Object.assign(new Event('error'), { error: new TypeError('no such thing') });
  target.dispatchEvent(event);
  const [report] = page.reports();
  expect(report).toMatchObject({ kind: 'crash', process: 'YuzuOS' });
  expect(readReport(report?.text ?? '').facts).toContainEqual(['Exception Type', 'TypeError']);
  expect(new PageLog(home).reports()).toHaveLength(1);
  stop();
  own.error('later');
  expect(log.recent()).toHaveLength(3);
});

test('words of a console and files of a stack', () => {
  expect(consoleText(['100%', { a: 1 }])).toBe('100% {"a":1}');
  expect(
    fileOf('Error\n at x (http://a/oslog.ts?t=1:3:4)\n at y (http://a/mail.tsx?t=2:9:1)', /oslog/),
  ).toBe('mail.tsx');
});

test('the session takes a stream, pauses it and hides what is alike', async () => {
  vi.useFakeTimers();
  let watcher: LogWatcher | undefined;
  const port: LogPort = {
    device: { name: 'Here', kind: 'computer' },
    follow: (one) => {
      watcher = one;
      return () => void (watcher = undefined);
    },
    reports: () => Promise.resolve([]),
    read: () => Promise.resolve(''),
  };
  const copied: string[] = [];
  const session = new ConsoleSession(port, { copy: (text) => void copied.push(text) });
  session.start();
  watcher?.entries([
    entry(),
    entry({ message: 'Read 6 letters' }),
    entry({ message: 'Bye', pid: 4 }),
  ]);
  expect(session.book.shown).toHaveLength(0);
  vi.advanceTimersByTime(200);
  expect(session.book.shown).toHaveLength(3);
  const [first] = session.book.shown;
  if (!first) throw new Error('There is none.');
  session.hideSimilar(first);
  expect(session.book.shown.map(({ message }) => message)).toEqual(['Bye']);
  expect(session.view.state().hidden).toBe(1);
  session.showHidden();
  session.want({ query: 'pid:4' });
  session.keepTyped();
  expect(session.view.state()).toMatchObject({ query: '', tokens: [{ field: 'pid', text: '4' }] });
  session.step(1);
  if (session.line) session.copy(session.line);
  expect(copied[0]).toContain('Mail[4]  [com.kazumigx:net]  Bye');
  expect(copied[0]).toBe(lineText(session.book.shown[0] ?? entry()));
  session.pause();
  expect(watcher).toBeUndefined();
  vi.useRealTimers();
});
