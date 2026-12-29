/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LogEntry, LogPort, LogReport, ReportKind } from '../../core/log/types.js';
import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import { LogBook, lineText, type Line } from './log/book.js';
import { matcher, readTyped, shapeOf, type Field, type Token } from './log/query.js';

export const COLUMNS = ['time', 'process', 'library', 'pid', 'subsystem', 'category'] as const;
export type ColumnId = (typeof COLUMNS)[number];

export interface ConsoleLook {
  readonly place: 'device' | ReportKind;
  readonly report: string | null;
  readonly running: boolean;
  /** The newest message stays in sight. */
  readonly now: boolean;
  readonly info: boolean;
  readonly debug: boolean;
  readonly errors: boolean;
  /** Messages of one piece of work are shown as one. */
  readonly activities: boolean;
  readonly tokens: readonly Token[];
  readonly query: string;
  /** How many kinds of messages are hidden. */
  readonly hidden: number;
  readonly line: number | null;
  readonly drawer: number;
  readonly sidebar: boolean;
  readonly columns: readonly ColumnId[];
  readonly trouble: Said | null;
  readonly reports: readonly LogReport[];
  /** Another number whenever there are other messages. */
  readonly turn: number;
  readonly total: number;
}

export interface ConsoleHost {
  readonly copy: (text: string) => void;
  /** Gives a text to the person as a file. */
  readonly save?: (name: string, text: string) => Promise<void>;
  /** Shows a file where it lies. */
  readonly reveal?: (path: string) => void;
}

/** How often the list may change: more often nobody can read it. */
const BEAT = 120;
const reasonOf = (error: unknown): Said =>
  error instanceof Error ? error.message : 'This report cannot be read.';

export class ConsoleSession {
  readonly view = createValue<ConsoleLook>({
    place: 'device',
    report: null,
    running: false,
    now: true,
    info: true,
    debug: false,
    errors: false,
    activities: false,
    tokens: [],
    query: '',
    hidden: 0,
    line: null,
    drawer: 210,
    sidebar: true,
    columns: COLUMNS,
    trouble: null,
    reports: [],
    turn: 0,
    total: 0,
  });
  readonly book: LogBook;
  private readonly shapes = new Set<string>();
  private readonly works = new Set<string>();
  private waiting: LogEntry[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopStream: (() => void) | undefined;
  private readonly stopReports: (() => void) | undefined;
  private readonly texts = new Map<string, Promise<string>>();

  constructor(
    readonly port: LogPort,
    readonly host: ConsoleHost,
  ) {
    this.book = new LogBook(this.fits());
    this.stopReports = port.onReports?.(() => this.look());
    this.look();
  }

  set(patch: Partial<ConsoleLook>): void {
    this.view.set((state) => ({ ...state, ...patch }));
  }

  private fits(): (entry: LogEntry) => boolean {
    const look = this.view.state();
    const wanted = matcher(look);
    this.works.clear();
    return (entry) => {
      if (!wanted(entry) || (this.shapes.size > 0 && this.shapes.has(shapeOf(entry)))) return false;
      if (!look.activities || entry.activity === undefined) return true;
      if (this.works.has(entry.activity)) return false;
      this.works.add(entry.activity);
      return true;
    };
  }
  /** Goes through all messages with what is wanted now. */
  want(
    patch: Partial<
      Pick<ConsoleLook, 'info' | 'debug' | 'errors' | 'activities' | 'tokens' | 'query'>
    >,
  ) {
    this.set(patch);
    this.book.want(this.fits());
    this.changed();
  }
  private changed(patch: Partial<ConsoleLook> = {}): void {
    this.view.set((state) => ({
      ...state,
      ...patch,
      hidden: this.shapes.size,
      turn: state.turn + 1,
      total: this.book.size,
    }));
  }

  start(): void {
    if (this.stopStream) return;
    // The stream begins with what was said lately: it is not to be there twice.
    this.book.clear();
    this.set({ running: true, trouble: null, line: null });
    this.stopStream = this.port.follow({
      entries: (entries) => {
        for (const entry of entries) this.waiting.push(entry);
        this.timer ??= setTimeout(() => this.beat(), BEAT);
      },
      trouble: (trouble) => this.set({ trouble }),
    });
  }
  pause(): void {
    this.stopStream?.();
    this.stopStream = undefined;
    this.beat();
    this.set({ running: false });
  }
  toggle(): void {
    if (this.view.state().running) this.pause();
    else this.start();
  }
  private beat(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.waiting.length === 0) return;
    this.book.add(this.waiting);
    this.waiting = [];
    this.changed();
  }
  stop(): void {
    this.pause();
    this.stopReports?.();
  }

  clear(): void {
    this.waiting = [];
    this.book.clear();
    this.changed({ line: null });
  }

  get line(): Line | undefined {
    const { line } = this.view.state();
    return line === null ? undefined : this.book.shown[this.book.at(line)];
  }
  /** Goes up or down in the list. */
  step(by: number): void {
    const { shown } = this.book;
    const { line } = this.view.state();
    const at = line === null ? -1 : this.book.at(line);
    const next =
      at < 0 ? (by < 0 ? shown.length - 1 : 0) : Math.max(0, Math.min(shown.length - 1, at + by));
    this.set({ line: shown[next]?.id ?? null, now: false });
  }

  /** What was typed becomes a wish of its own. */
  keepTyped(): void {
    const { query, tokens } = this.view.state();
    const typed = readTyped(query);
    if (typed) this.want({ tokens: [...tokens, typed], query: '' });
  }
  addToken(token: Token): void {
    const { tokens } = this.view.state();
    if (tokens.some((one) => one.field === token.field && one.text === token.text)) return;
    this.want({ tokens: [...tokens, token] });
  }
  changeToken(at: number, patch: Partial<Token> | null): void {
    const { tokens } = this.view.state();
    this.want({
      tokens: tokens.flatMap((one, index) =>
        index !== at ? one : patch ? { ...one, ...patch } : [],
      ),
    });
  }
  only(field: Field, text: string): void {
    this.addToken({ field, text });
  }
  hideSimilar(line: Line): void {
    this.shapes.add(shapeOf(line));
    this.set({ line: null });
    this.want({});
  }
  showHidden(): void {
    this.shapes.clear();
    this.want({});
  }

  copy(line: Line): void {
    this.host.copy(lineText(line));
  }
  /** All that is shown, as a file of text. */
  async share(): Promise<void> {
    const { place } = this.view.state();
    const { report } = this;
    if (place !== 'device') {
      if (report) await this.host.save?.(fileNameOf(report), await this.text(report));
      return;
    }
    await this.host.save?.('messages.log', `${this.book.shown.map(lineText).join('\n')}\n`);
  }
  attempt(work: () => Promise<unknown>): void {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: reasonOf(error) }));
  }

  look(): void {
    this.port.reports().then(
      (reports) => {
        this.texts.clear();
        this.set({ reports: reports.toSorted((a, b) => b.time - a.time) });
      },
      (error: unknown) => this.set({ trouble: reasonOf(error) }),
    );
  }
  reportsOf(kind: ReportKind): readonly LogReport[] {
    return this.view.state().reports.filter((one) => one.kind === kind);
  }
  get report(): LogReport | undefined {
    const { place, report } = this.view.state();
    if (place === 'device') return undefined;
    const list = this.reportsOf(place);
    return list.find(({ id }) => id === report) ?? list[0];
  }
  text(report: LogReport): Promise<string> {
    const known = this.texts.get(report.id);
    if (known) return known;
    const read = this.port.read(report);
    this.texts.set(report.id, read);
    return read;
  }
  go(place: ConsoleLook['place']): void {
    this.set({ place, report: null, trouble: null });
  }
}

export const fileNameOf = ({ name }: LogReport): string =>
  /\.[a-z]{2,5}$/i.test(name) ? name : `${name.replace(/[/\\:]/g, '-')}.txt`;
