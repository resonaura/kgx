/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Difference, Shown, TextBox } from './types.ts';

/** What passes without a record: rasterization, not layout. */
export const LIMITS: Difference = { pixels: 0.01, height: 1, text: 1.5, semantics: 0 };

export const passes = (found: Difference, limits: Difference = LIMITS): boolean =>
  found.pixels <= limits.pixels &&
  found.height <= limits.height &&
  found.text <= limits.text &&
  found.semantics <= limits.semantics;

const apart = (a: TextBox, b: TextBox): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * How far text moved between two pictures of one scene. A text is matched with the nearest one of
 * the same words, since a layer comes at another place of the page in each renderer. A text that
 * only one picture has is as bad as one that left the screen.
 */
export function textOffset(expected: readonly TextBox[], actual: readonly TextBox[]): number {
  const rest = [...actual];
  let worst = 0;
  for (const box of expected) {
    const same = rest.filter((other) => other.text === box.text);
    if (same.length === 0) return 999;
    const nearest = same.reduce((best, other) =>
      apart(box, other) < apart(box, best) ? other : best,
    );
    rest.splice(rest.indexOf(nearest), 1);
    worst = Math.max(worst, apart(box, nearest));
  }
  return rest.length > 0 ? 999 : Math.round(worst * 10) / 10;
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
