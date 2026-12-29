/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import {
  isOver,
  type FoundPrinter,
  type Printer,
  type PrintDocument,
  type PrintingPort,
  type PrintingState,
  type PrintJob,
  type PrintTicket,
} from '../../../core/printing.js';
import { createValue } from '../../../core/value.js';
import { phrase } from '../../../locale/phrase.js';
import { foundOf, NEAR, PRINTERS } from './printers.js';

const STEP = 200;
/** How long a page takes, in milliseconds. */
const PACE = { laser: 1100, inkjet: 2600, browser: 0 } as const;
/** What a page takes of the ink, in percent. */
const USE = 0.4;
const LOW = 1;
/** Jobs that are over and still shown. */
const KEPT = 40;

interface Held {
  readonly document: PrintDocument;
  readonly ticket: PrintTicket;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

interface Saved {
  /** Which printers there are, which of them stand still, and how full they are. */
  readonly printers: readonly {
    readonly id: string;
    readonly paused: boolean;
    readonly standard: boolean;
    readonly levels: readonly number[];
  }[];
  readonly jobs: readonly PrintJob[];
}

function readSaved(text: string | null): PrintingState {
  const first: PrintingState = { printers: PRINTERS, jobs: [], reading: false };
  if (text === null) return first;
  try {
    const found: unknown = JSON.parse(text);
    if (!isRecord(found) || !Array.isArray(found.printers)) return first;
    const all = [...PRINTERS, ...NEAR];
    const printers = found.printers.flatMap((one: unknown): readonly Printer[] => {
      const known = isRecord(one) ? all.find(({ id }) => id === one.id) : undefined;
      if (!known || !isRecord(one)) return [];
      const levels: readonly unknown[] = Array.isArray(one.levels) ? one.levels : [];
      return [
        {
          ...known,
          state: one.paused === true ? 'paused' : 'idle',
          standard: one.standard === true,
          supplies: known.supplies.map((supply, at) => {
            const level = levels[at];
            return typeof level === 'number' ? { ...supply, level } : supply;
          }),
        },
      ];
    });
    return { printers, jobs: [], reading: false };
  } catch {
    // Written by somebody else: the printers are as they were at first.
    return first;
  }
}

/**
 * Printers of a page. They print nothing, but what is given to them is a real document, which goes
 * through their queue as it would elsewhere.
 */
export class PagePrinting implements PrintingPort {
  private readonly value;
  private readonly held = new Map<string, Held>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private next = 1;

  constructor(
    private readonly user: string,
    private readonly store?: StorePort,
    private readonly now: () => number = Date.now,
  ) {
    this.value = createValue<PrintingState>(readSaved(store?.load() ?? null));
  }

  readonly state = (): PrintingState => this.value.state();
  readonly subscribe = (listener: () => void): (() => void) => this.value.subscribe(listener);
  readonly refresh = (): Promise<void> => Promise.resolve();

  private change(how: (state: PrintingState) => PrintingState): void {
    this.value.set(how);
  }
  private keep(): void {
    const saved: Pick<Saved, 'printers'> = {
      printers: this.state().printers.map(({ id, state, standard, supplies }) => ({
        id,
        paused: state === 'paused',
        standard,
        levels: supplies.map(({ level }) => level ?? 0),
      })),
    };
    this.store?.save(JSON.stringify(saved));
  }
  private setJob(id: string, patch: Partial<PrintJob>): void {
    this.change((state) => ({
      ...state,
      jobs: state.jobs.map((job) => (job.id === id ? { ...job, ...patch } : job)),
    }));
  }
  private setPrinter(id: string, patch: Partial<Printer>): void {
    this.change((state) => ({
      ...state,
      printers: state.printers.map((one) => {
        if (one.id !== id) return one;
        const { trouble: _, ...rest } = one;
        return { ...rest, ...patch };
      }),
    }));
  }
  private job(id: string): PrintJob {
    const found = this.state().jobs.find((one) => one.id === id);
    if (!found) throw new Error('This print job is not there any more.');
    return found;
  }

  readonly submit = (
    printer: string,
    document: PrintDocument,
    ticket: PrintTicket,
  ): Promise<string> => {
    if (!this.state().printers.some(({ id }) => id === printer))
      return Promise.reject(new Error('This printer is not there any more.'));
    const id = `job-${this.next}`;
    this.next += 1;
    this.held.set(id, { document, ticket });
    const job: PrintJob = {
      id,
      printer,
      name: document.name,
      user: this.user,
      state: 'waiting',
      submitted: this.now(),
      pages: document.sheets * ticket.copies,
      printed: 0,
      bytes: document.data.length,
      again: true,
    };
    this.change((state) => {
      const at = state.jobs.findIndex((one) => isOver(one));
      const jobs = [...state.jobs];
      jobs.splice(at < 0 ? jobs.length : at, 0, job);
      return { ...state, jobs };
    });
    this.run();
    return Promise.resolve(id);
  };

  private run(): void {
    this.timer ??= setInterval(() => this.step(), STEP);
  }
  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private step(): void {
    let busy = false;
    for (const printer of this.state().printers) {
      if (printer.state === 'paused' || printer.state === 'offline') continue;
      const job = this.state().jobs.find(
        (one) =>
          one.printer === printer.id && (one.state === 'printing' || one.state === 'waiting'),
      );
      if (!job) {
        if (printer.state !== 'idle') this.setPrinter(printer.id, { state: 'idle' });
        continue;
      }
      const empty = printer.supplies.find(({ level = 100 }) => level < LOW);
      if (empty) {
        this.setJob(job.id, { state: 'waiting' });
        this.setPrinter(printer.id, { state: 'paused', trouble: phrase('The ink is empty.') });
        continue;
      }
      busy = true;
      this.print(printer, job);
    }
    if (!busy) {
      this.stop();
      this.keep();
    }
  }

  private print(printer: Printer, job: PrintJob): void {
    const pages = job.pages ?? 1;
    const share = STEP / PACE[printer.kind === 'laser' ? 'laser' : 'inkjet'];
    const printed = Math.min(pages, job.printed + share);
    const color = this.held.get(job.id)?.ticket.color ?? true;
    this.setPrinter(printer.id, {
      state: 'printing',
      supplies: printer.supplies.map((supply) =>
        !color && supply.hue !== 'black'
          ? supply
          : { ...supply, level: Math.max(0, (supply.level ?? 0) - share * USE) },
      ),
    });
    const done = printed >= pages - 1e-6;
    this.setJob(job.id, { printed: done ? pages : printed, state: done ? 'done' : 'printing' });
    if (done) this.settle(job.id);
  }

  /** One that is over goes below those that are not, and the oldest are forgotten. */
  private settle(id: string): void {
    this.change((state) => {
      const job = state.jobs.find((one) => one.id === id);
      if (!job) return state;
      const rest = state.jobs.filter((one) => one.id !== id);
      const at = rest.findIndex((one) => isOver(one));
      rest.splice(at < 0 ? rest.length : at, 0, job);
      const over = rest.filter((one) => isOver(one));
      for (const { id: gone } of over.slice(KEPT)) this.held.delete(gone);
      const old = new Set(over.slice(KEPT));
      return { ...state, jobs: rest.filter((one) => !old.has(one)) };
    });
  }

  private readonly deed = (work: () => void): Promise<void> => {
    try {
      work();
      this.keep();
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

  readonly hold = (id: string) =>
    this.deed(() => {
      if (!isOver(this.job(id))) this.setJob(id, { state: 'held' });
    });
  readonly release = (id: string) =>
    this.deed(() => {
      if (this.job(id).state === 'held') this.setJob(id, { state: 'waiting' });
      this.run();
    });
  /** One that is over is taken out of the list. */
  readonly cancel = (id: string) =>
    this.deed(() => {
      if (!isOver(this.job(id))) {
        this.setJob(id, { state: 'canceled' });
        this.settle(id);
        return;
      }
      this.held.delete(id);
      this.change((state) => ({ ...state, jobs: state.jobs.filter((one) => one.id !== id) }));
    });
  readonly again = async (id: string): Promise<void> => {
    const { printer } = this.job(id);
    const held = this.held.get(id);
    if (!held) throw new Error('This print job is not there any more.');
    await this.submit(printer, held.document, held.ticket);
  };
  readonly before = (id: string, other: string) =>
    this.deed(() => {
      const [job, next] = [this.job(id), this.job(other)];
      if (job.id === next.id || job.printer !== next.printer || isOver(job) || isOver(next)) return;
      this.change((state) => {
        const rest = state.jobs.filter((one) => one.id !== id);
        // What comes out of the printer already is not overtaken.
        const at = rest.findIndex((one) => one.id === other) + (next.state === 'printing' ? 1 : 0);
        rest.splice(at, 0, job.state === 'printing' ? { ...job, state: 'waiting' } : job);
        return { ...state, jobs: rest };
      });
    });

  readonly pause = (id: string) =>
    this.deed(() => {
      this.setPrinter(id, { state: 'paused' });
      const now = this.state().jobs.find((one) => one.printer === id && one.state === 'printing');
      if (now) this.setJob(now.id, { state: 'waiting' });
    });
  readonly resume = (id: string) =>
    this.deed(() => {
      this.setPrinter(id, { state: 'idle' });
      this.run();
    });
  readonly setStandard = (id: string) =>
    this.deed(() =>
      this.change((state) => ({
        ...state,
        printers: state.printers.map((one) => ({ ...one, standard: one.id === id })),
      })),
    );

  readonly look = (): Promise<readonly FoundPrinter[]> =>
    new Promise((resolve) => {
      setTimeout(() => {
        const known = new Set(this.state().printers.map(({ id }) => id));
        resolve([...PRINTERS, ...NEAR].filter(({ id }) => !known.has(id)).map(foundOf));
      }, 900);
    });
  readonly add = (found: FoundPrinter) =>
    this.deed(() => {
      const printer = [...PRINTERS, ...NEAR].find(({ address }) => address === found.address);
      if (!printer) throw new Error('This printer is not there any more.');
      this.change((state) => ({
        ...state,
        printers: [
          ...state.printers.filter(({ id }) => id !== printer.id),
          { ...printer, standard: state.printers.length === 0 },
        ],
      }));
    });
  readonly remove = (id: string) =>
    this.deed(() =>
      this.change((state) => {
        const rest = state.printers.filter((one) => one.id !== id);
        const standard = rest.some((one) => one.standard);
        return {
          ...state,
          printers: standard ? rest : rest.map((one, at) => ({ ...one, standard: at === 0 })),
          jobs: state.jobs.filter(({ printer }) => printer !== id),
        };
      }),
    );
}
