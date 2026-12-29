/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PAPERS, paperOf, sizeOf, type PaperId, type PrintSource } from '../../../core/printing.js';
import type { FilterBook } from '../../filters/filter.js';
import { filterPdf } from '../../filters/pdf.js';
import { openPdf } from '../../viewer/pdf/paper.js';
import { effectivePageSize, type PdfDocumentModel } from '../../viewer/pdf/types.js';
import { arrange, PER_SHEET, readRange, type PerSheet, type Sheet } from '../paper/arrange.js';

/** What the person chose in the sheet, apart from the printer and the pages. */
export interface PrintChoice {
  readonly copies: number;
  readonly sides: 'one' | 'long' | 'short';
  readonly color: boolean;
  readonly paper: PaperId;
  /** Null lies as its pages do. */
  readonly landscape: boolean | null;
  readonly scale: 'fit' | number;
  readonly perSheet: PerSheet;
  /** The filter that all colours go through, or none. */
  readonly filter: string | null;
}
export interface Preset {
  readonly name: string;
  readonly choice: PrintChoice;
}

export const MOST_COPIES = 99;
export const SCALES = { min: 10, max: 400 } as const;

export const usualChoice = (paper: PaperId): PrintChoice => ({
  copies: 1,
  sides: 'one',
  color: true,
  paper,
  landscape: null,
  scale: 'fit',
  perSheet: 1,
  filter: null,
});

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;

function readChoice(value: unknown, paper: PaperId): PrintChoice {
  const usual = usualChoice(paper);
  if (!isRecord(value)) return usual;
  const { sides, color, landscape } = value;
  return {
    copies: whole(value.copies, 1, MOST_COPIES) ?? usual.copies,
    sides: sides === 'long' || sides === 'short' ? sides : 'one',
    color: typeof color === 'boolean' ? color : usual.color,
    paper: PAPERS.find(({ id }) => id === value.paper)?.id ?? usual.paper,
    landscape: typeof landscape === 'boolean' ? landscape : null,
    scale: whole(value.scale, SCALES.min, SCALES.max) ?? 'fit',
    perSheet: PER_SHEET.find((one) => one === value.perSheet) ?? usual.perSheet,
    filter: typeof value.filter === 'string' ? value.filter : null,
  };
}

/** The presets that were kept. What cannot be read is left out. */
export function readPresets(text: string | null, paper: PaperId): readonly Preset[] {
  if (text === null) return [];
  try {
    const found: unknown = JSON.parse(text);
    if (!isRecord(found) || !Array.isArray(found.presets)) return [];
    return found.presets.flatMap((one: unknown) =>
      isRecord(one) && typeof one.name === 'string'
        ? [{ name: one.name, choice: readChoice(one.choice, paper) }]
        : [],
    );
  } catch {
    // A text that somebody else has written: the presets begin anew.
    return [];
  }
}
export const writePresets = (presets: readonly Preset[]): string => JSON.stringify({ presets });

export interface LaidOut {
  readonly model: PdfDocumentModel;
  readonly sheets: readonly Sheet[];
  readonly landscape: boolean;
}

/** The document on its sheets. `pages` is what was typed; null where that says nothing. */
export async function layOut(
  source: PrintSource,
  choice: PrintChoice,
  pages: string,
  filters?: FilterBook,
): Promise<LaidOut | null> {
  const paper = sizeOf(paperOf(choice.paper));
  const lying = source.flows && choice.landscape === true && choice.perSheet === 1;
  const made = await source.make(lying ? { width: paper.height, height: paper.width } : paper);
  const filter = filters?.find(choice.filter);
  const bytes = filter ? await filterPdf(made, filter) : made;
  const { pdf: model } = await openPdf(bytes);
  const sizes = model.pages.map((page) => effectivePageSize(page));
  const [first] = sizes;
  const landscape = choice.landscape ?? (first !== undefined && first.width > first.height);
  const range = readRange(pages, sizes.length);
  if (!range) return null;
  const { perSheet, scale } = choice;
  return {
    model,
    landscape,
    sheets: arrange(sizes, { paper, landscape, perSheet, scale, pages: range }),
  };
}
