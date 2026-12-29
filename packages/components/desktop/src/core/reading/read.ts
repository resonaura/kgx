/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScreenPicture } from '../screen/port.js';
import { samplesOf, type Draw, type Sample, type Script } from './faces.js';
import { enlarged, grayOf, inkOf, type Gray, type Ink } from './ink.js';
import { joined } from './paragraphs.js';
import type { TextLine, TextPort } from './port.js';
import { rowsOf, type RowOfInk } from './rows.js';
import { settled } from './settle.js';
import { Reader } from './words.js';

/** Small letters are told from each other well from this height on. */
const WANTED = 17;
/** Lines that are read worse than this are no writing. */
const DOUBT = 0.125;
/** How much larger than the other lines a single sign may be. */
const LONE_MOST = 2;
/** Work goes on for this long before others get their turn. */
const SLICE = 12;

type Samples = Readonly<Record<Script, readonly Sample[]>>;

interface Found extends TextLine {
  readonly doubt: number;
}

const rest = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function smallIn(gray: Gray): number {
  const all = [false, true].flatMap((light) => rowsOf(inkOf(gray, light)));
  const letters = all.filter(({ blots }) => blots.length > 2);
  const heights = letters
    .flatMap(({ small, blots }) => blots.map(() => small))
    .sort((a, b) => a - b);
  // Rather the small writing than the headings.
  return heights[Math.floor(heights.length * 0.25)] ?? WANTED;
}

const crossed = (a: TextLine, b: TextLine): boolean => {
  const [p, q] = [a.place, b.place];
  const wide = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
  const high = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
  return wide > 0 && high > Math.min(p.height, q.height) * 0.4;
};

/** Reads printed text by comparing each sign with what it looks like in the faces of the computer. */
export function createTextReader(draw: Draw): TextPort {
  let known: Promise<Samples> | undefined;
  const samples = (): Promise<Samples> =>
    (known ??= samplesOf(draw, rest).then((all) => ({
      latin: all.filter(({ script }) => script !== 'cyrillic'),
      cyrillic: all.filter(({ script }) => script !== 'latin'),
    })));
  const line = (row: RowOfInk, ink: Ink, all: Samples, by: number, before: Script) => {
    const { words: found, script } = new Reader(ink, row, all).words(before);
    const words = found.filter((one) => one.text !== '');
    const signs = words.reduce((sum, one) => sum + one.text.length, 0);
    if (signs === 0) return null;
    const doubt = words.reduce((sum, one) => sum + one.doubt * one.text.length, 0) / signs;
    // One or two signs are easily seen in a drawing.
    if (doubt > (signs < 3 ? DOUBT * 0.8 : DOUBT)) return null;
    const text = settled(words.map((one) => one.text));
    if (!/[\p{L}\d]/u.test(text)) return null;
    const { x, y, width, height } = row;
    return {
      text,
      script,
      doubt,
      place: { x: x / by, y: y / by, width: width / by, height: height / by },
    };
  };
  return {
    read: async (picture: ScreenPicture, signal?: AbortSignal) => {
      const all = await samples();
      signal?.throwIfAborted();
      const plain = grayOf(picture);
      const by = Math.min(4, Math.max(1, WANTED / Math.max(3, smallIn(plain))));
      const gray = by > 1.15 ? enlarged(plain, by) : plain;
      const scale = gray.width / plain.width;
      const found: Found[] = [];
      let since = performance.now();
      for (const light of [false, true]) {
        const ink = inkOf(gray, light);
        let script: Script = 'latin';
        for (const row of rowsOf(ink)) {
          const read = line(row, ink, all, scale, script);
          if (read) {
            found.push(read);
            script = read.script;
          }
          if (performance.now() - since < SLICE) continue;
          await rest();
          signal?.throwIfAborted();
          since = performance.now();
        }
      }
      // The insides of light letters are dark: what is read with less doubt is what is written.
      const kept: Found[] = [];
      for (const one of [...found].sort(
        (a, b) => a.doubt - b.doubt || b.text.length - a.text.length,
      ))
        if (!kept.some((other) => crossed(one, other))) kept.push(one);
      // A lone sign that is far larger than the writing is a drawing, such as a dot or a ring.
      const heights = kept.filter(({ text }) => text.length > 2).map(({ place }) => place.height);
      const usual = heights.sort((a, b) => a - b)[heights.length >> 1];
      return joined(
        kept.filter(
          ({ text, place }) =>
            usual === undefined || text.length > 1 || place.height < usual * LONE_MOST,
        ),
      );
    },
  };
}
