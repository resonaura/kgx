/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface Size {
  readonly width: number;
  readonly height: number;
}
/** A page on a sheet: where its lower left corner is, and how large it is there. */
export interface Placed {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}
export interface Sheet extends Size {
  readonly pages: readonly Placed[];
}
export const PER_SHEET = [1, 2, 4, 6, 9, 16] as const;
export type PerSheet = (typeof PER_SHEET)[number];

export interface Arrangement {
  /** The sheet as it lies in the printer: higher than wide. */
  readonly paper: Size;
  readonly landscape: boolean;
  readonly perSheet: PerSheet;
  /** As large as the sheet allows, or in percent of what the page is. */
  readonly scale: 'fit' | number;
  /** Which pages, from 0. */
  readonly pages: readonly number[];
}

/** What printers cannot reach at the edges, with a little more. */
export const MARGIN = 14;
const GAP = 10;

/** `1-3, 5` as places from 0, in the order of the document. Null where it says nothing. */
export function readRange(text: string, count: number): readonly number[] | null {
  if (text.trim() === '') return Array.from({ length: count }, (_, at) => at);
  const found = new Set<number>();
  for (const piece of text.split(/[,;\s]+(?![-–—])/).filter(Boolean)) {
    const [, from = '', dash, to = ''] = /^(\d*)\s*([-–—])?\s*(\d*)$/.exec(piece) ?? [];
    if (from === '' && to === '') return null;
    const first = from === '' ? 1 : Number(from);
    const last = dash === undefined ? first : to === '' ? count : Number(to);
    if (first < 1 || last < first) return null;
    for (let at = first; at <= Math.min(last, count); at += 1) found.add(at - 1);
  }
  return found.size === 0 ? null : [...found].sort((a, b) => a - b);
}

/** The table of pages that shows them as large as they can be, on the sheet as it lies better. */
function tableFor(perSheet: number, page: Size, paper: Size) {
  const lying = { width: paper.height, height: paper.width };
  const all = [paper, lying].flatMap((sheet) =>
    Array.from({ length: perSheet }, (_, at) => at + 1)
      .filter((columns) => perSheet % columns === 0)
      .map((columns) => {
        const rows = perSheet / columns;
        const width = (sheet.width - 2 * MARGIN - (columns - 1) * GAP) / columns;
        const height = (sheet.height - 2 * MARGIN - (rows - 1) * GAP) / rows;
        const scale = Math.min(width / page.width, height / page.height);
        return { sheet, columns, width, height, scale };
      }),
  );
  return all.reduce((best, one) => (one.scale > best.scale + 1e-6 ? one : best));
}

/** Puts the pages of a document on sheets. */
export function arrange(sizes: readonly Size[], how: Arrangement): readonly Sheet[] {
  const { paper, landscape, perSheet, scale, pages } = how;
  const known = pages.flatMap((page) => {
    const size = sizes[page];
    return size ? [{ page, size }] : [];
  });
  if (perSheet === 1) {
    const sheet = landscape ? { width: paper.height, height: paper.width } : paper;
    return known.map(({ page, size }) => {
      const room = Math.min(
        (sheet.width - 2 * MARGIN) / size.width,
        (sheet.height - 2 * MARGIN) / size.height,
      );
      // What was laid out for this sheet has its margins in it.
      const same =
        Math.abs(size.width - sheet.width) < 2 && Math.abs(size.height - sheet.height) < 2;
      const by = scale === 'fit' ? (same ? 1 : room) : scale / 100;
      const x = (sheet.width - size.width * by) / 2;
      const y = (sheet.height - size.height * by) / 2;
      return { ...sheet, pages: [{ page, x, y, scale: by }] };
    });
  }
  const sheets: Sheet[] = [];
  for (let from = 0; from < known.length; from += perSheet) {
    const some = known.slice(from, from + perSheet);
    const [first] = some;
    if (!first) break;
    const { sheet, columns, width, height } = tableFor(perSheet, first.size, paper);
    sheets.push({
      ...sheet,
      pages: some.map(({ page, size }, at) => {
        const by = Math.min(width / size.width, height / size.height);
        const left = MARGIN + (at % columns) * (width + GAP);
        const top = MARGIN + Math.floor(at / columns) * (height + GAP);
        return {
          page,
          x: left + (width - size.width * by) / 2,
          y: sheet.height - top - height + (height - size.height * by) / 2,
          scale: by,
        };
      }),
    });
  }
  return sheets;
}
