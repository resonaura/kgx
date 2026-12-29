/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import {
  isOver,
  type FoundPrinter,
  type PrintDocument,
  type PrintingPort,
  type PrintingState,
  type PrintTicket,
} from '@kgx/desktop/programs';
import { field, GROUP, OP, type Answer, type Facts, type Field } from './ipp.js';
import { printersNear, queueName } from './near.js';
import {
  inOrder,
  JOB_FACTS,
  jobOf,
  printerOf,
  PRINTER_FACTS,
  urgencies,
  type CupsJob,
} from './read.js';
import { NO_SERVICE, PrintServer } from './server.js';

const BUSY = 1500;
const CALM = 6000;
/** So many jobs that are over are shown. */
const OLD = 50;
const SIDES = { one: 'one-sided', long: 'two-sided-long-edge', short: 'two-sided-short-edge' };

export interface CupsHome {
  readonly server: Pick<PrintServer, 'ask'>;
  /** Runs a tool of the service and gives what it says. */
  readonly run: (tool: string, args: readonly string[], signal?: AbortSignal) => Promise<string>;
  /** The printer that this person has chosen, whatever the computer has. */
  readonly own: () => Promise<string | null>;
  readonly report: (error: unknown) => void;
}

/** The printers of the computer. It looks again and again only while somebody looks at them. */
export class CupsPrinting implements PrintingPort {
  private readonly value = createValue<PrintingState>({ printers: [], jobs: [], reading: true });
  private jobs: readonly CupsJob[] = [];
  /** How many sheets a job of this program has, as the service does not always count them. */
  private readonly sheets = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watchers = 0;
  private reading: Promise<void> | undefined;

  constructor(private readonly home: CupsHome) {}

  readonly state = (): PrintingState => this.value.state();
  readonly subscribe = (listener: () => void): (() => void) => {
    const stop = this.value.subscribe(listener);
    this.watchers += 1;
    if (this.watchers === 1) this.watch();
    let over = false;
    return () => {
      stop();
      if (over) return;
      over = true;
      this.watchers -= 1;
      if (this.watchers === 0) this.stop();
    };
  };

  private watch(): void {
    void this.refresh().then(() => {
      if (this.watchers === 0) return;
      clearTimeout(this.timer);
      const busy = this.jobs.some((job) => !isOver(job));
      this.timer = setTimeout(() => this.watch(), busy ? BUSY : CALM);
    });
  }
  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Reads all anew. What goes wrong is part of the state. */
  readonly refresh = (): Promise<void> => {
    this.reading ??= this.read()
      .then(
        (state) => this.value.set((before) => (same(before, state) ? before : state)),
        (error: unknown) => {
          const trouble = error instanceof Error ? error.message : NO_SERVICE;
          if (this.state().trouble !== trouble) this.home.report(error);
          this.jobs = [];
          this.value.set(() => ({ printers: [], jobs: [], reading: false, trouble }));
        },
      )
      .finally(() => (this.reading = undefined));
    return this.reading;
  };

  private async read(): Promise<PrintingState> {
    const { server, own } = this.home;
    const wanted = field('keyword', 'requested-attributes', ...PRINTER_FACTS);
    const all = await none(server.ask('/', { op: OP.printers, fields: [wanted] }));
    const found = factsOf(all, GROUP.printer);
    const standard =
      (await own()) ??
      factsOf(
        await none(
          server.ask('/', {
            op: OP.standard,
            fields: [field('keyword', 'requested-attributes', 'printer-name')],
          }),
        ),
        GROUP.printer,
      )[0]?.text('printer-name') ??
      '';
    const jobs = await Promise.all([this.list('not-completed'), this.list('completed')]);
    this.jobs = inOrder(
      jobs.flat().flatMap((facts) => {
        const id = facts.number('job-id');
        return jobOf(facts, this.sheets.get(String(id))) ?? [];
      }),
    );
    return {
      printers: found
        .map((facts) => printerOf(facts, standard))
        .toSorted((a, b) => a.name.localeCompare(b.name)),
      jobs: this.jobs,
      reading: false,
    };
  }

  private async list(which: 'completed' | 'not-completed'): Promise<readonly Facts[]> {
    const answer = await none(
      this.home.server.ask('/', {
        op: OP.jobs,
        fields: [
          field('uri', 'printer-uri', PrintServer.uri('/')),
          ...(which === 'completed' ? [field('integer', 'limit', OLD)] : []),
          field('keyword', 'which-jobs', which),
          field('keyword', 'requested-attributes', ...JOB_FACTS),
        ],
      }),
    );
    return factsOf(answer, GROUP.job);
  }

  readonly submit = async (
    printer: string,
    { name, data, sheets }: PrintDocument,
    { copies, paper, sides, color }: PrintTicket,
  ): Promise<string> => {
    const path = pathOf(printer);
    const answer = await this.home.server.ask(path, {
      op: OP.print,
      fields: [
        field('uri', 'printer-uri', PrintServer.uri(path)),
        field('name', 'job-name', name),
        field('mime', 'document-format', 'application/pdf'),
      ],
      job: [
        field('integer', 'copies', copies),
        field('keyword', 'media', paper),
        field('keyword', 'sides', SIDES[sides]),
        field('keyword', 'print-color-mode', color ? 'color' : 'monochrome'),
        // The sheets are ready as they are.
        field('keyword', 'print-scaling', 'none'),
      ],
      data,
    });
    const id = String(factsOf(answer, GROUP.job)[0]?.number('job-id') ?? '');
    if (id) this.sheets.set(id, sheets * copies);
    await this.refresh();
    return id;
  };

  private async job(op: number, id: string, ...more: readonly Field[]): Promise<void> {
    await this.home.server.ask('/jobs/', {
      op,
      fields: [field('uri', 'job-uri', PrintServer.uri(`/jobs/${id}`)), ...more],
    });
  }
  readonly hold = (id: string) => this.after(this.job(OP.hold, id));
  readonly release = (id: string) => this.after(this.job(OP.release, id));
  readonly again = (id: string) => this.after(this.job(OP.restart, id));
  /** One that is over is taken out of the list, with what is kept of it. */
  readonly cancel = (id: string) => {
    const over = this.jobs.some((job) => job.id === id && isOver(job));
    return this.after(
      this.job(OP.cancel, id, ...(over ? [field('boolean', 'purge-job', true)] : [])),
    );
  };
  readonly before = (id: string, other: string) => this.after(this.move(id, other));
  private async move(id: string, other: string): Promise<void> {
    const job = this.jobs.find((one) => one.id === id);
    if (!job || id === other) return;
    const line = this.jobs.filter(
      (one) =>
        one.printer === job.printer &&
        one.id !== id &&
        (one.state === 'waiting' || one.state === 'held'),
    );
    const at = line.findIndex((one) => one.id === other);
    // What comes out of the printer already is not overtaken.
    line.splice(at < 0 ? 0 : at, 0, job);
    // The most urgent first, so that the order is never worse than before.
    for (const [one, urgency] of urgencies(line).toReversed())
      await this.home.server.ask('/jobs/', {
        op: OP.change,
        fields: [field('uri', 'job-uri', PrintServer.uri(`/jobs/${one}`))],
        job: [field('integer', 'job-priority', urgency)],
      });
  }

  private async printer(op: number, id: string): Promise<void> {
    const path = pathOf(id);
    await this.home.server.ask('/admin/', {
      op,
      fields: [field('uri', 'printer-uri', PrintServer.uri(path))],
    });
  }
  readonly pause = (id: string) => this.after(this.printer(OP.pause, id));
  readonly resume = (id: string) => this.after(this.printer(OP.resume, id));
  readonly remove = (id: string) => this.after(this.printer(OP.remove, id));
  /** For this person only: nobody else's printer changes, and no right is needed. */
  readonly setStandard = (id: string) => this.after(this.home.run('lpoptions', ['-d', id]));

  readonly look = async (signal: AbortSignal): Promise<readonly FoundPrinter[]> => {
    const said = await Promise.all(
      ['_ipp._tcp', '_ipps._tcp'].map((kind) =>
        this.home.run('avahi-browse', ['-rptk', kind], signal),
      ),
    );
    const known = new Set(this.state().printers.map(({ address }) => address));
    return printersNear(said.join('\n')).filter(({ address }) => !known.has(address));
  };
  readonly add = ({ name, address }: FoundPrinter) => {
    const queue = queueName(name, new Set(this.state().printers.map(({ id }) => id)));
    // Printers of today tell by themselves what they can: no driver is asked for.
    return this.after(
      this.home.run('lpadmin', ['-p', queue, '-D', name, '-v', address, '-m', 'everywhere', '-E']),
    );
  };

  private async after(work: Promise<unknown>): Promise<void> {
    try {
      await work;
    } finally {
      // Also after a refusal: what is shown is to be what is there.
      this.reading = undefined;
      await this.refresh();
    }
  }
}

const pathOf = (printer: string): string => `/printers/${encodeURIComponent(printer)}`;
const factsOf = (answer: Answer | null, tag: number): readonly Facts[] =>
  (answer?.groups ?? []).filter((one) => one.tag === tag).map(({ facts }) => facts);

/** The service calls it "not found" when there are none at all. */
async function none(asked: Promise<Answer>): Promise<Answer | null> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof Error && error.cause === 0x0406) return null;
    throw error;
  }
}

const same = (a: PrintingState, b: PrintingState): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
