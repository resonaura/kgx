/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Said } from '../locale/phrase.js';
import type { Port } from './ports.js';

/** Sheets that printers know, by the names of the standard for them, in millimetres. */
export const PAPERS = [
  { id: 'iso_a3_297x420mm', name: 'A3', width: 297, height: 420 },
  { id: 'iso_a4_210x297mm', name: 'A4', width: 210, height: 297 },
  { id: 'iso_a5_148x210mm', name: 'A5', width: 148, height: 210 },
  { id: 'iso_a6_105x148mm', name: 'A6', width: 105, height: 148 },
  { id: 'jis_b5_182x257mm', name: 'JIS B5', width: 182, height: 257 },
  { id: 'na_letter_8.5x11in', name: 'US Letter', width: 215.9, height: 279.4 },
  { id: 'na_legal_8.5x14in', name: 'US Legal', width: 215.9, height: 355.6 },
  { id: 'na_ledger_11x17in', name: 'Tabloid', width: 279.4, height: 431.8 },
  { id: 'na_index-4x6_4x6in', name: '4 × 6 in', width: 101.6, height: 152.4 },
  { id: 'na_5x7_5x7in', name: '5 × 7 in', width: 127, height: 177.8 },
] as const;
export type PaperSize = (typeof PAPERS)[number];
export type PaperId = PaperSize['id'];

export type InkHue = 'cyan' | 'magenta' | 'yellow' | 'black' | 'other';
export interface Supply {
  readonly name: string;
  readonly hue: InkHue;
  /** In percent; left out where the printer does not tell. */
  readonly level?: number;
}

export interface Printer {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  /** Where it stands, as somebody wrote it down. */
  readonly place: string;
  readonly address: string;
  readonly kind: 'laser' | 'inkjet' | 'browser';
  readonly state: 'idle' | 'printing' | 'paused' | 'offline';
  /** What it needs: paper, a closed door and so on. */
  readonly trouble?: Said;
  readonly standard: boolean;
  readonly color: boolean;
  readonly duplex: boolean;
  readonly papers: readonly PaperId[];
  readonly supplies: readonly Supply[];
  /** It stands nowhere: the page only shows how one would work. */
  readonly virtual?: boolean;
}

export interface PrintJob {
  readonly id: string;
  readonly printer: string;
  readonly name: string;
  readonly user: string;
  readonly state: 'waiting' | 'held' | 'printing' | 'done' | 'canceled' | 'failed';
  readonly submitted: number;
  /** All sheets with their copies, and how many of them are out; left out where nobody knows. */
  readonly pages?: number;
  readonly printed: number;
  readonly bytes?: number;
  readonly trouble?: Said;
  /** Its document is still there and can be printed again. */
  readonly again: boolean;
}

/** One that was found near and can be added. */
export interface FoundPrinter {
  readonly name: string;
  readonly model: string;
  readonly address: string;
}

export interface PrintingState {
  readonly printers: readonly Printer[];
  /** In the order in which they are printed; those that are over come last. */
  readonly jobs: readonly PrintJob[];
  readonly reading: boolean;
  readonly trouble?: Said;
}

/** What the printer is to do with the sheets, which are ready as they are. */
export interface PrintTicket {
  readonly copies: number;
  readonly paper: PaperId;
  /** Both sides, turned over the long edge as a book or over the short one as a calendar. */
  readonly sides: 'one' | 'long' | 'short';
  readonly color: boolean;
}
export interface PrintDocument {
  readonly name: string;
  /** A PDF whose pages are the sheets. */
  readonly data: Uint8Array;
  readonly sheets: number;
}

/** What a program gives to be printed. */
export interface PrintSource {
  readonly title: string;
  /** Text that is laid out for the sheet it goes on; all else is as large as it is. */
  readonly flows: boolean;
  /** A PDF, for a sheet of this size in points. */
  readonly make: (sheet: {
    readonly width: number;
    readonly height: number;
  }) => Promise<Uint8Array>;
}

/** The printers of the computer and what waits for them. What a host cannot do is left out. */
export interface PrintingPort extends Port<PrintingState> {
  readonly refresh: () => Promise<void>;
  /** Gives the document to a printer and says what the job is called. */
  readonly submit: (
    printer: string,
    document: PrintDocument,
    ticket: PrintTicket,
  ) => Promise<string>;
  readonly hold: (job: string) => Promise<void>;
  readonly release: (job: string) => Promise<void>;
  readonly cancel: (job: string) => Promise<void>;
  readonly again: (job: string) => Promise<void>;
  /** Lets a job go before another one of the same printer. */
  readonly before: (job: string, other: string) => Promise<void>;
  readonly pause: (printer: string) => Promise<void>;
  readonly resume: (printer: string) => Promise<void>;
  readonly setStandard: (printer: string) => Promise<void>;
  readonly look?: (signal: AbortSignal) => Promise<readonly FoundPrinter[]>;
  readonly add?: (found: FoundPrinter) => Promise<void>;
  readonly remove?: (printer: string) => Promise<void>;
}

export const isOver = ({ state }: Pick<PrintJob, 'state'>): boolean =>
  state === 'done' || state === 'canceled' || state === 'failed';

/** Where letters are written on sheets of inches; everywhere else it is A4. */
const INCHES = new Set('BZ CA CL CO CR DO GT HN MX NI PA PH PR SV US VE'.split(' '));
export const paperOfRegion = (region: string): PaperId =>
  INCHES.has(region.toUpperCase()) ? 'na_letter_8.5x11in' : 'iso_a4_210x297mm';
export const paperOf = (id: PaperId): PaperSize => PAPERS.find((one) => one.id === id) ?? PAPERS[1];

/** In points, of which an inch has 72. */
export const sizeOf = ({ width, height }: PaperSize): { width: number; height: number } => ({
  width: Math.round((width / 25.4) * 7200) / 100,
  height: Math.round((height / 25.4) * 7200) / 100,
});
