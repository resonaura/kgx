/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Place, TextLine } from './port.js';

const rightOf = ({ x, width }: Place): number => x + width;
const bottomOf = ({ y, height }: Place): number => y + height;

function around(a: Place, b: Place): Place {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return {
    x,
    y,
    width: Math.max(rightOf(a), rightOf(b)) - x,
    height: Math.max(bottomOf(a), bottomOf(b)) - y,
  };
}

/** Parts of one line that something stands between, as an arrow, become one line again. */
export function joined(parts: readonly TextLine[]): readonly TextLine[] {
  const lines: TextLine[] = [];
  for (const { text, place } of [...parts].sort((a, b) => a.place.x - b.place.x)) {
    const at = lines.findIndex(({ place: other }) => {
      const tall = Math.max(place.height, other.height);
      const shared = Math.min(bottomOf(place), bottomOf(other)) - Math.max(place.y, other.y);
      const gap = place.x - rightOf(other);
      return gap >= 0 && gap < tall * 2.2 && shared > Math.min(place.height, other.height) * 0.6;
    });
    const line = lines[at];
    if (line) lines[at] = { text: `${line.text} ${text}`, place: around(line.place, place) };
    else lines.push({ text, place });
  }
  return lines.sort((a, b) => a.place.y - b.place.y || a.place.x - b.place.x);
}

export interface Paragraph {
  readonly text: string;
  /** Larger than the most of the text. */
  readonly heading: boolean;
}

/** What belongs together: lines of one size below each other, and a word that a line has cut. */
export function paragraphsOf(lines: readonly TextLine[]): readonly Paragraph[] {
  const heights = lines.map(({ place }) => place.height).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)] ?? 0;
  const groups: TextLine[][] = [];
  for (const line of lines) {
    const { place } = line;
    const group = groups.findLast((one) => {
      const last = one.at(-1)?.place;
      if (!last) return false;
      const gap = place.y - bottomOf(last);
      const tall = Math.max(place.height, last.height);
      const shared = Math.min(rightOf(place), rightOf(last)) - Math.max(place.x, last.x);
      return (
        gap > -tall * 0.4 &&
        gap < tall * 0.95 &&
        Math.min(place.height, last.height) > tall * 0.6 &&
        Math.abs(place.x - last.x) < tall * 3 &&
        shared > 0
      );
    });
    // A short line ends its paragraph.
    const last = group?.at(-1);
    const widest = Math.max(...(group ?? []).map((one) => one.place.width), place.width);
    const ends =
      last !== undefined && last.place.width < widest * 0.62 && /[.!?:…]$/.test(last.text);
    if (group && !ends) group.push(line);
    else groups.push([line]);
  }
  return groups.map((group) => ({
    text: group.reduce(
      (all, { text }) =>
        all === ''
          ? text
          : /\p{Ll}-$/u.test(all) && /^\p{Ll}/u.test(text)
            ? all.slice(0, -1) + text
            : `${all} ${text}`,
      '',
    ),
    heading:
      group.length < 3 && group.every(({ place }) => place.height > usual * 1.35) && usual > 0,
  }));
}
