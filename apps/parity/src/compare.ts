/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Difference, Shown, TextBox } from './types.ts';

/** What passes without a record: rasterization, not layout. */
export const LIMITS: Difference = { pixels: 0.01, height: 1, text: 1.5, semantics: 0 };

/**
 * The engine has another rasterizer for letters, and the places of texts are those of boxes. It
 * lays everything out in whole pixels of the screen, so each row may add a part of one.
 */
export const ENGINE_LIMITS: Difference = { pixels: 0.035, height: 3, text: 3, semantics: 0 };

export const passes = (found: Difference, limits: Difference = LIMITS): boolean =>
  found.pixels <= limits.pixels &&
  found.height <= limits.height &&
  found.text <= limits.text &&
  found.semantics <= limits.semantics;

const apart = (a: TextBox, b: TextBox): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * The same for a text of which only the box is known and not the letters: wherever they are in it,
 * they begin, end or have their middle where the box does.
 */
function apartInBox(letters: TextBox, box: TextBox): number {
  const sides = [0, 0.5, 1].map((part) =>
    Math.abs(letters.x + letters.width * part - box.x - box.width * part),
  );
  const middle = letters.y + letters.height / 2 - box.y - box.height / 2;
  return Math.max(Math.min(...sides), Math.abs(middle));
}

/**
 * How far text moved between two pictures of one scene. A text is matched with the nearest one of
 * the same words, since a layer comes at another place of the page in each renderer. A text that
 * only one picture has is as bad as one that left the screen.
 */
export function compareTexts(
  expected: readonly TextBox[],
  actual: readonly TextBox[],
  boxes = false,
): { readonly offset: number; readonly lines: readonly string[] } {
  const distance = boxes ? apartInBox : apart;
  const rest = [...actual];
  const lines: string[] = [];
  let worst = 0;
  let missing = false;
  for (const letters of expected) {
    const nearest = placesOf(letters.text, rest, boxes).reduce<Place | undefined>(
      (best, place) =>
        !best || distance(letters, place.box) < distance(letters, best.box) ? place : best,
      undefined,
    );
    if (!nearest) {
      missing = true;
      lines.push(`- text "${letters.text}"`);
      continue;
    }
    rest.splice(nearest.from, nearest.count);
    const moved = distance(letters, nearest.box);
    if (moved > LIMITS.text) lines.push(`~ text "${letters.text}" moved by ${moved.toFixed(1)}`);
    worst = Math.max(worst, moved);
  }
  // The engine names a text also when a page would hide it, and then the picture tells them apart.
  if (!boxes) for (const { text } of rest) lines.push(`+ text "${text}"`);
  return {
    offset: missing || (!boxes && rest.length > 0) ? 999 : Math.round(worst * 10) / 10,
    lines,
  };
}

interface Place {
  readonly from: number;
  readonly count: number;
  readonly box: TextBox;
}

/**
 * Where these words are. The engine lays a line with something among its words out word by word,
 * so there they may be several texts in a row, and it is given the capitals that a page only shows.
 */
function placesOf(text: string, texts: readonly TextBox[], inPieces: boolean): Place[] {
  if (!inPieces)
    return texts.flatMap((box, from) => (box.text === text ? [{ from, count: 1, box }] : []));
  const letters = (words: string) => words.replace(/\s+/g, '').toLowerCase();
  const wanted = letters(text);
  return texts.flatMap((_, from) => {
    let found = '';
    for (let count = 1; from + count <= texts.length; count++) {
      const pieces = texts.slice(from, from + count);
      found += letters(pieces.at(-1)?.text ?? '');
      if (found === wanted) return [{ from, count, box: around(text, pieces) }];
      if (!wanted.startsWith(found)) return [];
    }
    return [];
  });
}

function around(text: string, boxes: readonly TextBox[]): TextBox {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { text, x, y, width: right - x, height: bottom - y };
}

/**
 * What a phone says in other words. It has no role for a list to choose from or for a cell of a
 * grid, no level of a heading, no address of a link and no error or duty of a field, and it calls
 * a pressed button selected. The renderer says each in the nearest way, which is tested there.
 * Scroll bars are not elements to a screen reader there. The snapshot prints the value of a
 * browser's own slider only, and words are compared by their places. A picture without a name says
 * nothing, and the window that a system puts around a dialog has no name of its own.
 */
const PLATFORM_WORDS: readonly (readonly [RegExp, string])[] = [
  [/^- gridcell\b/, '- cell'],
  [/^- listbox\b/, '- list'],
  [/^- option\b/, '- listitem'],
  [/^- menuitemradio\b/, '- radio'],
  [/^- menuitemcheckbox\b/, '- checkbox'],
  [/ \[(?:pressed|selected|level=\d|invalid|required|active|current[^\]]*)\]/g, ''],
  [/^- \/(?:url|placeholder):.*$/, ''],
  [/^- (?:text|code|paragraph|scrollbar)\b.*$/, ''],
  [/^(- slider "[^"]*").*$/, '$1'],
  [/^(- (?:group|status)(?: "[^"]*")?):.*$/, '$1'],
  [/:$/, ''],
  [/^- (?:img|dialog)$/, ''],
];

const inPlatformWords = (line: string): string =>
  PLATFORM_WORDS.reduce((text, [from, to]) => text.replace(from, to), line);

/**
 * Lines of two accessibility trees that have no partner in the other one. A drawing may have the
 * name of the group around it: a phone reads the drawing and not the group, and a browser both.
 */
export function semanticDifference(expected: string, actual: string): string[] {
  const lines = (tree: string) =>
    tree
      .split('\n')
      .map((line) => inPlatformWords(line.trim()))
      .filter(Boolean);
  const rest = lines(actual).filter((line, index, all) => {
    const name = /^- '?img ("[^"]*")/.exec(line)?.[1];
    return !name || !all.some((other, at) => at < index && other.includes(`group ${name}`));
  });
  const missing = lines(expected).filter((line) => {
    const at = rest.indexOf(line);
    if (at < 0) return true;
    rest.splice(at, 1);
    return false;
  });
  return [...missing.map((line) => `- ${line}`), ...rest.map((line) => `+ ${line}`)];
}

export const heightOffset = (expected: Shown, actual: Shown): number =>
  Math.round(Math.abs(expected.height - actual.height) * 10) / 10;
