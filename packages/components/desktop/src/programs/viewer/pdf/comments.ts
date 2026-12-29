/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { toPaper } from '../select/words.js';
import type { PdfRef, PdfValue } from './objects.js';
import { encodePdfText } from './text.js';
import type { MarkupPoint, PdfPageModel, TextMark } from './types.js';

const SUBTYPES: Readonly<Record<TextMark, string>> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strike: 'StrikeOut',
};

/** Whether anything is written that other programs should list. */
export const hasComments = ({ markup }: PdfPageModel): boolean =>
  markup.some(
    (item) => (item.kind === 'note' && item.text !== '') || (item.kind === 'mark' && item.note),
  );

/**
 * What was written about words and places, in the way that other programs list it. The marks
 * themselves are drawn into the page, so `blank` stands for the look of these.
 */
export function commentsOf(page: PdfPageModel, blank: PdfRef): readonly PdfValue[] {
  const inFile = (seen: MarkupPoint): readonly [number, number] => {
    const { x, y } = toPaper(page, seen);
    return [x + (page.origin?.x ?? 0), page.height - y + (page.origin?.y ?? 0)];
  };
  const comment = (
    subtype: string,
    text: string,
    places: readonly (readonly [number, number])[],
    more: Readonly<Record<string, PdfValue>> = {},
  ): PdfValue => {
    const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)];
    return {
      kind: 'dict',
      entries: {
        Type: { kind: 'name', name: 'Annot' },
        Subtype: { kind: 'name', name: subtype },
        Rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        Contents: encodePdfText(text),
        F: 4,
        AP: { kind: 'dict', entries: { N: blank } },
        ...more,
      },
    };
  };
  return page.markup.flatMap((item) => {
    if (item.kind === 'note' && item.text !== '') {
      const [x, y] = inFile(item);
      return [
        comment('Text', item.text, [
          [x, y],
          [x + 20, y - 20],
        ]),
      ];
    }
    if (item.kind !== 'mark' || !item.note) return [];
    const quads = item.quads.map((quad) => quad.map(inFile));
    // The file names the corners in rows: the upper two, and then the lower two.
    const rows = quads.flatMap(([a, b, c, d]) =>
      a && b && c && d ? [...a, ...b, ...d, ...c] : [],
    );
    return [comment(SUBTYPES[item.style], item.note, quads.flat(), { QuadPoints: rows })];
  });
}
