/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../../core/color/matrix.js';
import { D50, labToXyz, WHITE_D50, xyzToRgb, xyzToXyy } from '../../../core/color/spaces.js';
import type { Profile } from '../../../core/icc/profile.js';
import { waysOf } from '../../../core/icc/transform.js';

export const PLOTS = ['lab', 'xyy'] as const;
export type Plot = (typeof PLOTS)[number];

/** The skin of all colours that a device has, as faces between points. */
export interface Hull {
  /** Lab of each point. */
  readonly labs: readonly Triple[];
  /** What each looks like, in sRGB. */
  readonly colors: readonly Triple[];
  readonly faces: readonly (readonly [number, number, number, number])[];
  /** Points one after another, where a device has only greys. */
  readonly line: readonly number[];
}

const STEPS = 10;
/** The six sides of a cube: which axis stays, and at which of its ends. */
const SIDES = [0, 1, 2].flatMap((axis) => [0, 1].map((end) => [axis, end] as const));

function put(lab: Triple): Triple {
  const [r, g, b] = xyzToRgb('srgb', labToXyz(lab));
  const part = (value: number): number => Math.min(1, Math.max(0, value));
  return [part(r), part(g), part(b)];
}

/** Nothing for a profile that does not say what the colours of its device look like. */
export function hullOf(profile: Profile, steps = STEPS): Hull | null {
  const { toLab } = waysOf(profile);
  if (!toLab) return null;
  const { space } = profile.header;
  const labs: Triple[] = [];
  if (space === 'GRAY') {
    for (let at = 0; at <= steps * 2; at += 1) labs.push(toLab([at / (steps * 2)]));
    return { labs, colors: labs.map(put), faces: [], line: labs.map((_, at) => at) };
  }
  const inks = space === 'CMYK' ? 4 : 3;
  if (!['RGB', 'CMYK', 'CMY', '3CLR'].includes(space)) return null;
  const faces: [number, number, number, number][] = [];
  for (const [axis, end] of SIDES) {
    const from = labs.length;
    for (let row = 0; row <= steps; row += 1)
      for (let column = 0; column <= steps; column += 1) {
        const cube = [row / steps, column / steps];
        cube.splice(axis, 0, end);
        // The darkest side of a press is that with all of its inks, black among them.
        const [c = 0, m = 0, y = 0] = cube;
        const black = Math.max(0, Math.min(c, m, y) * 2 - 1);
        labs.push(toLab(inks === 4 ? [c, m, y, black] : cube));
      }
    const at = (row: number, column: number): number => from + row * (steps + 1) + column;
    for (let row = 0; row < steps; row += 1)
      for (let column = 0; column < steps; column += 1)
        faces.push([
          at(row, column),
          at(row, column + 1),
          at(row + 1, column + 1),
          at(row + 1, column),
        ]);
  }
  return { labs, colors: labs.map(put), faces, line: [] };
}

/** Where a colour lies in the room of a plot, each way about from -1 to 1. The second is up. */
export function placeOf(lab: Triple, plot: Plot): Triple {
  if (plot === 'lab') return [lab[1] / 110, lab[0] / 50 - 1, -lab[2] / 110];
  const [x, y, light] = xyzToXyy(labToXyz(lab));
  return [(x - WHITE_D50[0]) * 2.4, (light / D50[1]) * 2 - 1, -(y - WHITE_D50[1]) * 2.4];
}

/** How much of all colours there is, in cubes of one step of Lab. */
export function volumeOf({ labs, faces }: Hull): number {
  let sum = 0;
  const [l0, a0, b0] = [50, 0, 0];
  const corner = (at: number): Triple => {
    const [l, a, b] = labs[at] ?? [l0, a0, b0];
    return [l - l0, a - a0, b - b0];
  };
  const box = (u: Triple, v: Triple, w: Triple): number =>
    u[0] * (v[1] * w[2] - v[2] * w[1]) -
    u[1] * (v[0] * w[2] - v[2] * w[0]) +
    u[2] * (v[0] * w[1] - v[1] * w[0]);
  faces.forEach(([a, b, c, d], at) => {
    // Every second side is seen from within.
    const sides = faces.length / 6;
    const side = Math.floor(at / sides);
    const [axis, end] = SIDES[side] ?? [0, 0];
    const sign = (axis === 1 ? -1 : 1) * (end === 1 ? 1 : -1);
    const [p, q, r, s] = [corner(a), corner(b), corner(c), corner(d)];
    sum += (sign * (box(p, q, r) + box(p, r, s))) / 6;
  });
  return Math.abs(sum);
}

export interface Camera {
  readonly turn: number;
  readonly tilt: number;
  readonly zoom: number;
}
export const FIRST_CAMERA: Camera = { turn: -0.6, tilt: 0.36, zoom: 1 };
export interface Seen {
  readonly left: number;
  readonly top: number;
  /** The larger, the nearer. */
  readonly near: number;
}
/** How a place is seen in a square of this size. */
export function lookFrom({ turn, tilt, zoom }: Camera, width: number, height: number) {
  const [ct, st, cv, sv] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
  const size = (Math.min(width, height) / 2) * 0.72 * zoom;
  return ([x, y, z]: Triple): Seen => {
    const [side, deep] = [x * ct + z * st, z * ct - x * st];
    const [up, near] = [y * cv - deep * sv, deep * cv + y * sv];
    const far = 4.6 / (4.6 - near);
    return { left: width / 2 + side * size * far, top: height / 2 - up * size * far, near };
  };
}
