/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostBounds } from '@kgx/host';
import { isOver, type Printer, type PrintingPort, type PrintJob } from '../../core/printing.js';
import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import { reasonOf, type PrintDesk } from './desk.js';
import { fileSource, textSource } from './source.js';

export type PrintDialog = 'info' | 'add' | 'remove' | 'settings';
export interface PrintLook {
  readonly chosen: string | null;
  readonly job: string | null;
  readonly query: string;
  readonly searching: boolean;
  readonly sidebar: boolean;
  readonly dialog: PrintDialog | null;
  readonly trouble: Said | null;
  /** The printer that files are held over. */
  readonly over: string | null;
}

export interface PrintHost {
  /** Files that the person chooses. */
  readonly open?: () => Promise<readonly string[]>;
  readonly read?: (path: string) => Promise<Uint8Array>;
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export class PrintSession {
  readonly view = createValue<PrintLook>({
    chosen: null,
    job: null,
    query: '',
    searching: false,
    sidebar: true,
    dialog: null,
    trouble: null,
    over: null,
  });
  /** Where printers can be dropped upon, and which of them stands there. */
  readonly targets = new Map<string, { readonly bounds: HostBounds; readonly printer: string }>();

  constructor(
    readonly desk: PrintDesk,
    readonly host: PrintHost = {},
  ) {}

  get port(): PrintingPort {
    return this.desk.port;
  }
  set(patch: Partial<PrintLook>): void {
    this.view.set((state) => ({ ...state, ...patch }));
  }

  /** The printer whose queue is shown: the usual one until another is chosen. */
  get printer(): Printer | undefined {
    const { printers } = this.port.state();
    return (
      printers.find(({ id }) => id === this.view.state().chosen) ??
      printers.find(({ standard }) => standard) ??
      printers[0]
    );
  }
  get job(): PrintJob | undefined {
    return this.port.state().jobs.find(({ id }) => id === this.view.state().job);
  }
  jobsOf(printer: string): readonly PrintJob[] {
    const { query } = this.view.state();
    const wanted = query.trim().toLowerCase();
    return this.port
      .state()
      .jobs.filter(
        (job) =>
          job.printer === printer && `${job.name}\n${job.user}`.toLowerCase().includes(wanted),
      );
  }
  waiting(printer: string): number {
    return this.port.state().jobs.filter((job) => job.printer === printer && !isOver(job)).length;
  }

  attempt(work: () => Promise<unknown>): void {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: reasonOf(error) }));
  }

  togglePause(printer: Printer): void {
    this.attempt(() =>
      printer.state === 'paused' ? this.port.resume(printer.id) : this.port.pause(printer.id),
    );
  }
  toggleHold(job: PrintJob): void {
    this.attempt(() => (job.state === 'held' ? this.port.release(job.id) : this.port.hold(job.id)));
  }

  /** Prints files as they are, without asking how. */
  async printFiles(
    printer: string,
    files: readonly { readonly name: string; readonly bytes: Uint8Array }[],
  ): Promise<void> {
    for (const { name, bytes } of files) {
      const source = fileSource(name, bytes);
      if (!source) throw new Error('Only PDF documents, pictures and texts can be printed.');
      await this.desk.send(printer, source);
    }
  }
  async printPaths(paths: readonly string[], printer = this.printer?.id): Promise<void> {
    const { read } = this.host;
    if (!read) return;
    if (printer === undefined) throw new Error('No printer is added yet.');
    for (const path of paths)
      await this.printFiles(printer, [{ name: nameOf(path), bytes: await read(path) }]);
  }
  async choose(): Promise<void> {
    await this.printPaths((await this.host.open?.()) ?? []);
  }

  /** Files are held at this place, or let go there. Tells whether a printer takes them. */
  over(
    at: { readonly x: number; readonly y: number } | null,
    paths: readonly string[],
    dropped: boolean,
  ): boolean {
    const hit =
      at &&
      [...this.targets.values()].find(
        ({ bounds: { x, y, width, height } }) =>
          at.x >= x && at.x < x + width && at.y >= y && at.y < y + height,
      );
    const over = hit && !dropped ? hit.printer : null;
    if (over !== this.view.state().over) this.set({ over });
    if (hit && dropped) this.attempt(() => this.printPaths(paths, hit.printer));
    return Boolean(hit);
  }

  /** A page that shows whether all is well. */
  async test(printer: Printer, title: string, lines: readonly string[]): Promise<void> {
    await this.desk.send(printer.id, textSource([title, '', ...lines].join('\n'), title));
  }
}
