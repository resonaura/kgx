/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LogLevel, LogReport } from '../../../core/log/types.js';
import { osLog, type OsLog } from '../../../core/log/bus.js';
import type { StorePort } from '../../../core/ports.js';
import { writeReport } from '../log/report.js';

const REPORTS = 40;
const LONGEST = 4000;
/** So long the page is not to be busy with one thing. */
const SPIN = 1000;
export const PAGE = 'YuzuOS';

export interface KeptReport extends LogReport {
  readonly text: string;
}

const LEVELS = {
  error: 'error',
  warn: 'error',
  log: 'default',
  info: 'info',
  debug: 'debug',
} as const;
/** `13:48:07.395  INF  [shaders]    words`, as the parts of KazumiGX write. */
const OWN = /^\d\d:\d\d:\d\d\.\d{3}\s+(DBG|INF|WRN|ERR)\s+\[([^\]]+)\]\s+([\s\S]*)$/;
const TAGS: Readonly<Record<string, LogLevel>> = {
  DBG: 'debug',
  INF: 'info',
  WRN: 'error',
  ERR: 'error',
};

function wordOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack ?? String(value);
  if (typeof value !== 'object' || value === null) return String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    // Something that has itself in it.
    return Object.prototype.toString.call(value);
  }
}

/** As consoles show it: `%s` takes the next word, and `%c` one with colors that are of no use here. */
export function consoleText(values: readonly unknown[]): string {
  const [first, ...rest] = values;
  if (typeof first !== 'string' || !first.includes('%'))
    return values.map(wordOf).join(' ').slice(0, LONGEST);
  const text = first.replace(/%([sdifoOc%])/g, (whole, sign: string) => {
    if (sign === '%') return '%';
    if (rest.length === 0) return whole;
    const next = rest.shift();
    return sign === 'c' ? '' : wordOf(next);
  });
  return [text, ...rest.map(wordOf)].join(' ').slice(0, LONGEST);
}

/** The file that a line of a stack is in. */
export function fileOf(stack: string | undefined, skip: RegExp): string | undefined {
  for (const line of (stack ?? '').split('\n').slice(1)) {
    const file = /([\w.@+-]+\.(?:[cm]?[jt]sx?))(?:\?[^:)]*)?:\d+/.exec(line)?.[1];
    if (file && !skip.test(line)) return file;
  }
  return undefined;
}

export interface PageWatch {
  readonly target: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  readonly console: Console;
  readonly store?: StorePort | undefined;
  readonly log?: OsLog;
  readonly now?: () => number;
  readonly about?: () => readonly (readonly [string, string])[];
}

/** Listens to all that a page says and to what goes wrong in it. */
export class PageLog {
  private kept: readonly KeptReport[];
  private readonly listeners = new Set<() => void>();
  private readonly log: OsLog;
  private readonly now: () => number;

  constructor(private readonly home: PageWatch) {
    this.log = home.log ?? osLog;
    this.now = home.now ?? Date.now;
    this.kept = readKept(home.store?.load() ?? null);
  }

  /** Every message still goes where it went. */
  start(): () => void {
    const { target, console: own } = this.home;
    const stops: (() => void)[] = [];
    for (const name of ['error', 'warn', 'log', 'info', 'debug'] as const) {
      const before = own[name];
      let busy = false;
      const heard = (...values: unknown[]): void => {
        before.apply(own, values);
        // What happens while it is written down is not written down again.
        if (busy) return;
        busy = true;
        try {
          this.hear(LEVELS[name], consoleText(values), new Error('here').stack);
        } finally {
          busy = false;
        }
      };
      own[name] = heard;
      stops.push(() => {
        // Somebody may have come after: theirs stays.
        if (own[name] === heard) own[name] = before;
      });
    }
    const failed = (event: ErrorEvent): void => {
      if (event.error instanceof Error) this.crash(event.error, 'Uncaught error');
      else if (event.message) this.hear('fault', event.message, undefined);
    };
    const refused = (event: PromiseRejectionEvent): void => {
      const { reason }: { readonly reason: unknown } = event;
      this.crash(
        reason instanceof Error ? reason : new Error(wordOf(reason)),
        'Unhandled rejection',
      );
    };
    target.addEventListener('error', failed);
    target.addEventListener('unhandledrejection', refused);
    stops.push(
      this.log.onFall((error, process) => this.crash(error, 'The program fell', process)),
      () => target.removeEventListener('error', failed),
      () => target.removeEventListener('unhandledrejection', refused),
      this.watchSpins(),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }

  private hear(level: LogLevel, text: string, stack: string | undefined): void {
    const [, tag = '', part, words] = OWN.exec(text) ?? [];
    const library = fileOf(stack, /oslog\.|logger\.|react-dom|node_modules/);
    this.log.write({
      level: TAGS[tag] ?? level,
      process: PAGE,
      ...(library ? { library } : {}),
      subsystem: part ? 'com.kazumigx' : 'com.kazumigx.yuzuos',
      category: part ?? 'console',
      message: words ?? text,
    });
  }

  /** A program that fell, with where it was. */
  crash(error: Error, why: string, process = PAGE): void {
    const library = fileOf(error.stack, /node_modules/);
    this.log.write({
      level: 'fault',
      process,
      ...(library ? { library } : {}),
      subsystem: 'com.kazumigx.yuzuos',
      category: 'crash',
      message: `${why}: ${error.name}: ${error.message}`,
    });
    const stack = (error.stack ?? '').split('\n').slice(1);
    this.report(
      'crash',
      process,
      [
        ['Exception Type', error.name],
        ['Reason', why],
        ['Message', error.message],
      ],
      [
        {
          title: 'Thread 0 Crashed',
          lines: stack.map(
            (line, at) => `${String(at).padEnd(4)}${line.trim().replace(/^at /, '')}`,
          ),
        },
        ...(error.cause ? [{ title: 'Cause', lines: [wordOf(error.cause)] }] : []),
      ],
    );
  }

  private watchSpins(): () => void {
    if (typeof PerformanceObserver === 'undefined') return () => undefined;
    if (!PerformanceObserver.supportedEntryTypes?.includes('longtask')) return () => undefined;
    const observer = new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) {
        if (duration < SPIN) continue;
        const ms = Math.round(duration);
        this.log.write({
          level: 'error',
          process: PAGE,
          subsystem: 'com.kazumigx.yuzuos',
          category: 'spin',
          message: `The page did not answer for ${ms} ms`,
        });
        this.report(
          'spin',
          PAGE,
          [
            ['Duration', `${ms} ms`],
            ['Reason', 'The page did not answer'],
          ],
          [],
        );
      }
    });
    observer.observe({ type: 'longtask' });
    return () => observer.disconnect();
  }

  report(
    kind: LogReport['kind'],
    process: string,
    facts: readonly (readonly [string, string])[],
    parts: Parameters<typeof writeReport>[0]['parts'],
  ): void {
    const time = this.now();
    // The last words before it are what one looks for.
    const last = this.log
      .recent()
      .slice(-30)
      .map(
        ({ process: from, category, message }) =>
          `${from} [${category}] ${message.split('\n')[0] ?? ''}`,
      );
    const text = writeReport({
      facts: [
        ['Process', process],
        ['Date', new Date(time).toISOString()],
        ...facts,
        ...(this.home.about?.() ?? []),
      ],
      parts: [...parts, { title: 'Last Messages', lines: last }],
    });
    const day = new Date(time).toISOString().slice(0, 19).replaceAll(':', '');
    const id = `${kind}-${time.toString(36)}-${this.kept.length}`;
    this.keep(
      [
        { id, kind, name: `${process}-${day}`, process, time, bytes: text.length, text },
        ...this.kept,
      ].slice(0, REPORTS),
    );
  }
  private keep(reports: readonly KeptReport[]): void {
    this.kept = reports;
    this.home.store?.save(JSON.stringify(reports));
    for (const listener of this.listeners) listener();
  }

  reports(): readonly KeptReport[] {
    return this.kept;
  }
  remove(id: string): void {
    this.keep(this.kept.filter((one) => one.id !== id));
  }
  onReports(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
}

function readKept(text: string | null): readonly KeptReport[] {
  if (text === null) return [];
  try {
    const list: unknown = JSON.parse(text);
    return Array.isArray(list) ? list.flatMap(readOne).slice(0, REPORTS) : [];
  } catch {
    // It was cut off as it was written; reports are no loss.
    return [];
  }
}
function readOne(value: unknown): readonly KeptReport[] {
  if (typeof value !== 'object' || value === null) return [];
  const { id, kind, name, process, time, text }: Record<string, unknown> = { ...value };
  if (typeof id !== 'string' || typeof name !== 'string' || typeof text !== 'string') return [];
  if (kind !== 'crash' && kind !== 'spin' && kind !== 'diagnostic') return [];
  return [
    {
      id,
      kind,
      name,
      text,
      time: typeof time === 'number' ? time : 0,
      bytes: text.length,
      ...(typeof process === 'string' ? { process } : {}),
    },
  ];
}
