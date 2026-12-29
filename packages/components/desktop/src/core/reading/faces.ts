/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { COLUMNS, ROWS, shapeOf, type Shape } from './shape.js';

/** Letters that belong to a script, or to all of them. */
export type Script = 'latin' | 'cyrillic';
export interface Sample extends Shape {
  readonly sign: string;
  /** Left out by figures and marks, which every script has. */
  readonly script?: Script;
  /** What is rare has to look more like it. */
  readonly rare: number;
}
/** Draws a sign on a square of this side with its base line at `base`; tells how dark its pixels are. */
export type Draw = (
  sign: string,
  face: Face,
  side: number,
  size: number,
  base: number,
) => Uint8Array;
export interface Face {
  readonly family: string;
  readonly weight: 400 | 700;
  readonly italic?: boolean;
}

const LATIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LATIN_RARE = 'äöüßéèêëàâáãåçñóòôõíìîïúùûąćęłńśźżÄÖÜÉÈÀÇÑÓŁŚŻ';
const CYRILLIC = 'абвгдежзийклмнопрстуфхцчшщыьюяАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЫЬЮЯ';
const CYRILLIC_RARE = 'ёіїєґъэЁІЇЄҐЪЭ';
const COMMON = '0123456789.,:;!?-()/%&+=$"\'';
const COMMON_RARE = '–@#*€№«»[]_|<>“”’•©°';

const SANS = 'Inter, "SF Pro Text", "Helvetica Neue", Roboto, "Noto Sans", sans-serif';
const SERIF = '"Times New Roman", "Liberation Serif", "Noto Serif", serif';
const MONO = 'Menlo, "DejaVu Sans Mono", "Liberation Mono", monospace';
export const FACES: readonly Face[] = [
  { family: SANS, weight: 400 },
  { family: SANS, weight: 700 },
  { family: 'Arial, "Liberation Sans", sans-serif', weight: 400 },
  { family: 'Verdana, "DejaVu Sans", sans-serif', weight: 400 },
  { family: SERIF, weight: 400 },
  { family: SERIF, weight: 700 },
  { family: 'Georgia, "DejaVu Serif", serif', weight: 400 },
  { family: MONO, weight: 400 },
];

const SIZE = 48;
const SIDE = 96;
const BASE = 64;

function sampleOf(draw: Draw, sign: string, face: Face, small: number): Shape | null {
  const depth = draw(sign, face, SIDE, SIZE, BASE);
  let [left, right, top, bottom] = [SIDE, -1, SIDE, -1];
  for (let y = 0; y < SIDE; y += 1)
    for (let x = 0; x < SIDE; x += 1) {
      if ((depth[y * SIDE + x] ?? 0) < 90) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (right < left) return null;
  const place = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
  return shapeOf((x, y) => depth[y * SIDE + x] ?? 0, place, BASE, small);
}

/** What every sign looks like in the faces that most is written in. */
export async function samplesOf(
  draw: Draw,
  rest: () => Promise<void>,
  faces: readonly Face[] = FACES,
): Promise<readonly Sample[]> {
  const samples: Sample[] = [];
  for (const face of faces) {
    const x = sampleOf(draw, 'x', face, 1);
    // A face that is not there draws nothing.
    if (!x) continue;
    const small = x.top;
    const add = (signs: Iterable<string>, rare: number, script?: Script): void => {
      for (const sign of signs) {
        const shape = sampleOf(draw, sign, face, small);
        if (shape) samples.push({ ...shape, sign, rare, ...(script ? { script } : {}) });
      }
    };
    add(LATIN, 0, 'latin');
    add(LATIN_RARE, 0.02, 'latin');
    // These are drawn as one sign in many faces, and touch in the others.
    add(['fi', 'fl', 'ff', 'ft', 'tt'], 0.004, 'latin');
    add(CYRILLIC, 0, 'cyrillic');
    add(CYRILLIC_RARE, 0.008, 'cyrillic');
    add(COMMON, 0);
    add(COMMON_RARE, 0.016);
    await rest();
  }
  return samples;
}

export const CELLS = COLUMNS * ROWS;
