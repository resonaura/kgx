/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import {
  paperOfRegion,
  type PrintingPort,
  type PrintSource,
  type PrintTicket,
} from '../../core/printing.js';
import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import type { FilterBook } from '../filters/filter.js';
import { impose } from './paper/impose.js';
import { fileSource, htmlSource } from './source.js';
import {
  layOut,
  readPresets,
  usualChoice,
  writePresets,
  type LaidOut,
  type Preset,
  type PrintChoice,
} from './sheet/choice.js';

export interface PrintDeskHost {
  /** Where the presets stay. */
  readonly store?: StorePort;
  /** What a print can be seen through. */
  readonly filters?: FilterBook;
  readonly region: () => string;
  /** The window that has the keyboard, where many are drawn in one place. */
  readonly window?: () => number | null;
  /** Asks where to; false when the person changed their mind. */
  readonly save?: (name: string, pdf: Uint8Array) => Promise<boolean>;
  /** Shows it in Viewer; gives back what brings it to the front, for when the sheet is gone. */
  readonly show?: (name: string, pdf: Uint8Array) => Promise<() => void>;
  /** Through the printers of the browser that the page is in. */
  readonly browser?: (pdf: Uint8Array) => void;
  /** Opens Print Center. */
  readonly center?: () => void;
}

export interface Asked {
  readonly source: PrintSource;
  readonly window: number | null;
}
export interface DeskState {
  readonly asked: Asked | null;
  readonly presets: readonly Preset[];
  /** What was printed with last, until the computer is started anew. */
  readonly last: PrintChoice | null;
}

const WHY = 'This document cannot be printed.';
export const reasonOf = (error: unknown): Said => (error instanceof Error ? error.message : WHY);
export const pdfNameOf = (title: string): string =>
  `${
    title
      .replace(/\.[^.]{1,8}$/, '')
      .replace(/[/\\:]/g, '-')
      .trim() || 'Document'
  }.pdf`;

/** Where all programs bring what they want to have printed. */
export class PrintDesk {
  readonly view;

  constructor(
    readonly port: PrintingPort,
    readonly host: PrintDeskHost,
  ) {
    this.view = createValue<DeskState>({
      asked: null,
      presets: readPresets(host.store?.load() ?? null, this.paper()),
      last: null,
    });
  }

  private paper() {
    return paperOfRegion(this.host.region());
  }
  usual(): PrintChoice {
    return usualChoice(this.paper());
  }

  /** Prints a file at once, with the printer that is used by itself. */
  readonly printFile = async (name: string, bytes: Uint8Array): Promise<void> => {
    const source = fileSource(name, bytes);
    if (!source) throw new Error('Only PDF documents, pictures and texts can be printed.');
    await this.port.refresh();
    const { printers } = this.port.state();
    const printer = printers.find(({ standard }) => standard) ?? printers[0];
    if (!printer) throw new Error('No printer is added yet.');
    await this.send(printer.id, source);
  };

  /** Shows the sheet for it. */
  readonly ask = (source: PrintSource): void => {
    const window = this.host.window?.() ?? null;
    this.view.set((state) => ({ ...state, asked: { source, window } }));
    void this.port.refresh();
  };
  /** The same for a text with its looks, as programs of texts have it. */
  readonly askHtml = (html: string, title: string): void => this.ask(htmlSource(html, title));
  close(): void {
    this.view.set((state) => ({ ...state, asked: null }));
  }

  keep(name: string, choice: PrintChoice): void {
    this.presets([
      ...this.view.state().presets.filter((one) => one.name !== name),
      { name, choice },
    ]);
  }
  forget(name: string): void {
    this.presets(this.view.state().presets.filter((one) => one.name !== name));
  }
  private presets(presets: readonly Preset[]): void {
    this.view.set((state) => ({ ...state, presets }));
    this.host.store?.save(writePresets(presets));
  }

  async print(printer: string, title: string, laid: LaidOut, choice: PrintChoice): Promise<string> {
    const { copies, paper, color } = choice;
    // A lying sheet is turned over its short edge to be read as a book.
    const sides: PrintTicket['sides'] =
      choice.sides === 'one' || !laid.sheets[0] || laid.sheets[0].width <= laid.sheets[0].height
        ? choice.sides
        : choice.sides === 'long'
          ? 'short'
          : 'long';
    const data = await impose(laid.model, laid.sheets, { forPrinter: true });
    const job = await this.port.submit(
      printer,
      { name: title, data, sheets: laid.sheets.length },
      { copies, paper, sides, color },
    );
    this.view.set((state) => ({ ...state, last: choice }));
    return job;
  }

  /** Prints without a question, as a file that was let go over a printer. */
  async send(printer: string, source: PrintSource): Promise<string> {
    const known = this.port.state().printers.find(({ id }) => id === printer);
    const usual = this.usual();
    const paper =
      known && known.papers.length > 0 && !known.papers.includes(usual.paper)
        ? (known.papers[0] ?? usual.paper)
        : usual.paper;
    const choice = { ...usual, paper, color: known?.color ?? true };
    const laid = await layOut(source, choice, '', this.host.filters);
    if (!laid || laid.sheets.length === 0) throw new Error(WHY);
    return this.print(printer, source.title, laid, choice);
  }
}
