/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import type { Kept } from '../keep/kept.js';
import { nextSort, TABS, type Tab } from './model/columns.js';
import { Deriver, withMoment, type Derived, type Moment, type Row } from './model/derive.js';
import { NARROWEST, openKept, WIDEST, type MonitorKept } from './model/kept.js';
import { diagnosticsOf } from './model/diagnostics.js';
import { choose, NOBODY, type Chosen, type ShownRow } from './model/rows.js';
import type { SystemMonitorBackend } from './model/types.js';

export const INSPECTOR_PAGES = ['memory', 'statistics', 'open'] as const;
export type InspectorPage = (typeof INSPECTOR_PAGES)[number];

/** A window beside the main one. A report is a text, such as what the threads of a process do. */
export type MonitorPart =
  | { readonly kind: 'cpu-usage' | 'cpu-history' | 'gpu-history' }
  | {
      readonly kind: 'inspector';
      readonly pid: number;
      readonly title: string;
      readonly page: InspectorPage;
    }
  | { readonly kind: 'report'; readonly title: string; readonly text: string };

export interface MonitorHost {
  readonly backend: SystemMonitorBackend;
  readonly copy: (text: string) => void;
  /** Shows a file where it is. Left out where there is no program for files. */
  readonly reveal?: ((path: string) => void) | undefined;
  /** The dock can draw what its icon shows. Another process has only a picture there. */
  readonly liveIcon?: boolean;
  /** Opens a window beside the main one, or brings the one of the same thing to the front. */
  readonly show: (part: MonitorPart) => void;
}

/** The question before processes end. */
export interface Ending {
  readonly pids: readonly number[];
  /** `asking` for the word of an administrator, `refused` where there is none to have. */
  readonly step: 'sure' | 'asking' | 'working' | 'refused';
  readonly force: boolean;
  /** The last password was not the right one. */
  readonly wrong?: boolean;
  /** The process whose inspector asks; `null` for the main window. */
  readonly at: number | null;
}

export interface MonitorView {
  readonly query: string;
  /** Counted up when the field of the search is to take the keys. */
  readonly searching: number;
  readonly chosen: Chosen;
  readonly closed: ReadonlySet<number>;
  readonly ending: Ending | null;
}

const FIRST_VIEW: MonitorView = {
  query: '',
  searching: 0,
  chosen: NOBODY,
  closed: new Set(),
  ending: null,
};

export const nameAndPid = ({ name, pid }: Pick<Row, 'name' | 'pid'>): string => `${name} (${pid})`;

/** Moments of the graphs: four minutes at the middle period. */
export const MOMENTS = 120;

/**
 * The one monitor behind all of its windows, its widget and its icon. It reads only while somebody
 * looks, and each of them sees the same reading.
 */
export class MonitorSession {
  readonly kept: Kept<MonitorKept>;
  readonly view: Value<MonitorView> = createValue(FIRST_VIEW);
  readonly now: Value<Derived | null> = createValue<Derived | null>(null);
  readonly moments: Value<readonly Moment[]> = createValue<readonly Moment[]>([]);
  /** Whether the program itself runs, and not only its widget. */
  readonly runs: Value<boolean> = createValue(false);
  private readonly deriver = new Deriver();
  private readonly watchers = new Set<symbol>();
  private stop: (() => void) | undefined;
  private period = 0;

  constructor(
    readonly host: MonitorHost,
    store: StorePort,
  ) {
    this.kept = openKept(store);
    this.kept.subscribe(() => {
      if (this.stop && this.period !== this.kept.state().period) this.begin();
    });
  }

  /** Reads until the returned function is called. */
  readonly watch = (): (() => void) => {
    const key = Symbol('watcher');
    this.watchers.add(key);
    if (!this.stop) this.begin();
    return () => {
      if (!this.watchers.delete(key) || this.watchers.size > 0) return;
      this.stop?.();
      this.stop = undefined;
    };
  };

  private begin(): void {
    this.stop?.();
    this.period = this.kept.state().period;
    this.stop = this.host.backend.watch(this.period, (reading) => {
      const first = this.now.state() === null;
      const derived = this.deriver.next(reading);
      // The first reading has nothing to be compared with, so there are no rates to draw.
      if (!first) this.moments.set((all) => withMoment(all, derived.moment, MOMENTS));
      this.now.set(() => derived);
      this.forget(derived);
    });
  }

  /** What has ended is no longer chosen. */
  private forget({ rows }: Derived): void {
    const alive = new Set(rows.map(({ pid }) => pid));
    this.view.set((view) => {
      const pids = [...view.chosen.pids].filter((pid) => alive.has(pid));
      if (pids.length === view.chosen.pids.size) return view;
      return { ...view, chosen: { ...view.chosen, pids: new Set(pids) } };
    });
  }

  keep(change: Partial<MonitorKept>): void {
    this.kept.set((kept) => ({ ...kept, ...change }));
  }

  show(change: Partial<MonitorView>): void {
    this.view.set((view) => ({ ...view, ...change }));
  }

  /** `yuzu://monitor/memory` opens a tab, as the widget does. */
  follow(links: readonly string[]): void {
    const tab = TABS.find((one) => links.includes(`yuzu://monitor/${one}`));
    if (tab) this.setTab(tab);
  }

  setTab(tab: Tab): void {
    this.keep({ tab });
  }

  search(): void {
    this.view.set((view) => ({ ...view, searching: view.searching + 1 }));
  }

  sortBy(column: string): void {
    const { tab, sorts } = this.kept.state();
    this.keep({ sorts: { ...sorts, [tab]: nextSort(tab, sorts[tab], column) } });
  }

  setColumn(id: string, on: boolean): void {
    const { tab, columns } = this.kept.state();
    this.keep({ columns: { ...columns, [`${tab}.${id}`]: on } });
  }

  setWidth(id: string, width: number): void {
    const { tab, widths } = this.kept.state();
    const next = Math.round(Math.min(WIDEST, Math.max(NARROWEST, width)));
    this.keep({ widths: { ...widths, [`${tab}.${id}`]: next } });
  }

  press(shown: readonly ShownRow[], pid: number, how: 'one' | 'range' | 'toggle'): void {
    this.view.set((view) => ({ ...view, chosen: choose(view.chosen, shown, pid, how) }));
  }

  fold(pid: number): void {
    this.view.set((view) => {
      const closed = new Set(view.closed);
      if (!closed.delete(pid)) closed.add(pid);
      return { ...view, closed };
    });
  }

  chosen(): readonly Row[] {
    const { pids } = this.view.state().chosen;
    return this.now.state()?.rows.filter(({ pid }) => pids.has(pid)) ?? [];
  }

  inspect(pid = this.chosen()[0]?.pid, page: InspectorPage = 'memory'): void {
    const row = this.now.state()?.rows.find((one) => one.pid === pid);
    if (row) this.host.show({ kind: 'inspector', pid: row.pid, title: nameAndPid(row), page });
  }

  copyInfo(rows = this.chosen()): void {
    this.host.copy(
      rows.map(({ name, pid, user, command }) => `${name}\t${pid}\t${user}\t${command}`).join('\n'),
    );
  }

  copyPid(rows = this.chosen()): void {
    this.host.copy(rows.map(({ pid }) => pid).join('\n'));
  }

  async sample(row = this.chosen()[0]): Promise<void> {
    if (!row) return;
    const text = await this.host.backend.sample(row.pid);
    this.host.show({ kind: 'report', title: nameAndPid(row), text });
  }

  /** Tells of the whole machine and of what is busy, as a text to keep or to send. */
  diagnose(): void {
    const derived = this.now.state();
    if (derived) this.host.show({ kind: 'report', title: 'YuzuOS', text: diagnosticsOf(derived) });
  }

  askEnd(pids: readonly number[] = [...this.view.state().chosen.pids], at: number | null = null) {
    if (pids.length > 0) this.show({ ending: { pids, at, step: 'sure', force: false } });
  }

  /**
   * Ends what the question is about. What belongs to somebody else stays in the question, which then
   * asks for a password.
   */
  async end(force: boolean, password?: string): Promise<void> {
    const { ending } = this.view.state();
    if (!ending || ending.step === 'working') return;
    const { backend } = this.host;
    this.show({ ending: { ...ending, force, step: 'working', wrong: false } });
    const left: number[] = [];
    let wrong = false;
    for (const pid of ending.pids) {
      const result =
        wrong || (password !== undefined && !backend.endAsAdmin)
          ? 'denied'
          : password !== undefined && backend.endAsAdmin
            ? await backend.endAsAdmin(pid, force, password)
            : await backend.end(pid, force);
      if (result === 'wrong') wrong = true;
      if (result === 'denied' || result === 'wrong') left.push(pid);
    }
    if (left.length === 0) {
      this.show({ ending: null });
      return;
    }
    const step = backend.endAsAdmin && (password === undefined || wrong) ? 'asking' : 'refused';
    this.show({ ending: { pids: left, at: ending.at, force, step, wrong } });
  }
}

export const openMonitor = (host: MonitorHost, store: StorePort): MonitorSession =>
  new MonitorSession(host, store);
