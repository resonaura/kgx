/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { apply, inverse, type Matrix3, type Triple } from '../color/matrix.js';
import { D50, labToXyz, xyzToLab } from '../color/spaces.js';
import type { Profile } from './profile.js';
import {
  curveBack,
  curveValue,
  type Grid,
  type IccCurve,
  type Stage,
  type TagValue,
} from './tags.js';

export const INTENTS = ['perceptual', 'relative', 'saturation', 'absolute'] as const;
export type Intent = (typeof INTENTS)[number];

/** XYZ of the connection space is counted up to this. */
const MOST_XYZ = 1 + 32_767 / 32_768;

/** The value between the points of a grid, along every colour that goes in. */
export function inGrid({ points, out, values }: Grid, given: readonly number[]): readonly number[] {
  const result = Array.from({ length: out }, () => 0);
  const places = points.map((count, one) => {
    const at = Math.min(1, Math.max(0, given[one] ?? 0)) * (count - 1);
    const from = Math.min(count - 2, Math.floor(at));
    return { from, part: at - from };
  });
  for (let corner = 0; corner < 1 << points.length; corner += 1) {
    let weight = 1;
    let index = 0;
    for (const [one, { from, part }] of places.entries()) {
      const far = (corner >> one) & 1;
      weight *= far ? part : 1 - part;
      index = index * (points[one] ?? 1) + from + far;
    }
    if (weight === 0) continue;
    for (let to = 0; to < out; to += 1)
      result[to] = (result[to] ?? 0) + weight * (values[index * out + to] ?? 0);
  }
  return result;
}

function through(stages: readonly Stage[], given: readonly number[]): readonly number[] {
  return stages.reduce<readonly number[]>((value, stage) => {
    if (stage.kind === 'curves')
      return value.map((one, at) => {
        const curve = stage.curves[at];
        return curve ? curveValue(curve, one) : one;
      });
    if (stage.kind === 'grid') return inGrid(stage.grid, value);
    const { rows, add } = stage;
    return [0, 1, 2].map(
      (row) =>
        [0, 1, 2].reduce((sum, one) => sum + (rows[row * 3 + one] ?? 0) * (value[one] ?? 0), 0) +
        (add[row] ?? 0),
    );
  }, given);
}

type Table = Extract<TagValue, { kind: 'table' }>;
const three = ([a = 0, b = 0, c = 0]: readonly number[]): Triple => [a, b, c];

function labOfPcs(value: Triple, pcs: string, old: boolean): Triple {
  if (pcs === 'XYZ') return xyzToLab(three(value.map((one) => one * MOST_XYZ)));
  const more = old ? 65_535 / 65_280 : 1;
  return [value[0] * 100 * more, value[1] * 255 * more - 128, value[2] * 255 * more - 128];
}
function pcsOfLab([l, a, b]: Triple, pcs: string, old: boolean): readonly number[] {
  if (pcs === 'XYZ') return labToXyz([l, a, b]).map((one) => one / MOST_XYZ);
  const less = old ? 65_280 / 65_535 : 1;
  return [(l / 100) * less, ((a + 128) / 255) * less, ((b + 128) / 255) * less];
}

/**
 * The two ways between the colours of a device and Lab under D50. Nothing where the profile only
 * goes one way, as many of cameras and scanners do.
 */
export interface Ways {
  readonly toLab?: (device: readonly number[]) => Triple;
  readonly fromLab?: (lab: Triple) => readonly number[];
}

function curvesOf(profile: Profile, names: readonly string[]): readonly IccCurve[] | null {
  const found = names.map((name) => {
    const value = profile.tag(name);
    return value?.kind === 'curve' ? value.curve : null;
  });
  return found.every((one) => one !== null) ? found : null;
}

/** What each kind of space has for its own values, as parts from 0 to 1. */
const labSpace: Ways = {
  toLab: ([l = 0, a = 0, b = 0]) => [l * 100, a * 255 - 128, b * 255 - 128],
  fromLab: ([l, a, b]) => [l / 100, (a + 128) / 255, (b + 128) / 255],
};
const xyzSpace: Ways = {
  toLab: (value) => xyzToLab(three(value)),
  fromLab: (lab) => labToXyz(lab),
};

export function waysOf(profile: Profile, intent: Intent = 'relative'): Ways {
  const { space, pcs } = profile.header;
  const white = profile.white;
  // Only the absolute one tells of the paper: all others take it for white.
  const paper = (lab: Triple, back: boolean): Triple => {
    if (intent !== 'absolute') return lab;
    const xyz = labToXyz(lab);
    const part = (at: 0 | 1 | 2) => (back ? D50[at] / white[at] : white[at] / D50[at]);
    return xyzToLab([xyz[0] * part(0), xyz[1] * part(1), xyz[2] * part(2)]);
  };
  const table = (side: 'A2B' | 'B2A'): Table | null => {
    const at = intent === 'perceptual' ? 0 : intent === 'saturation' ? 2 : 1;
    for (const one of [at, 0]) {
      const value = profile.tag(`${side}${one}`);
      if (value?.kind === 'table') return value;
    }
    return null;
  };
  const there = table('A2B');
  const back = table('B2A');
  if (there)
    return {
      toLab: (device) =>
        paper(labOfPcs(three(through(there.stages, device)), pcs, there.old), false),
      ...(back
        ? { fromLab: (lab) => through(back.stages, pcsOfLab(paper(lab, true), pcs, back.old)) }
        : {}),
    };
  const columns = ['rXYZ', 'gXYZ', 'bXYZ'].map((name) => {
    const value = profile.tag(name);
    return value?.kind === 'xyz' ? value.values[0] : undefined;
  });
  const [r, g, b] = columns;
  const curves = curvesOf(profile, ['rTRC', 'gTRC', 'bTRC']);
  if (r && g && b && curves) {
    const matrix: Matrix3 = [
      [r[0], g[0], b[0]],
      [r[1], g[1], b[1]],
      [r[2], g[2], b[2]],
    ];
    const other = inverse(matrix);
    return {
      toLab: (device) => {
        const light = curves.map((curve, at) => curveValue(curve, device[at] ?? 0));
        return paper(xyzToLab(apply(matrix, three(light))), false);
      },
      fromLab: (lab) => {
        const light = apply(other, labToXyz(paper(lab, true)));
        return curves.map((curve, at) => {
          const one = light[at] ?? 0;
          return one < 0 ? -curveBack(curve, -one) : curveBack(curve, one);
        });
      },
    };
  }
  const [gray] = curvesOf(profile, ['kTRC']) ?? [];
  if (gray)
    return {
      toLab: ([value = 0]) => {
        const y = curveValue(gray, value);
        return paper(xyzToLab([D50[0] * y, y, D50[2] * y]), false);
      },
      fromLab: (lab) => [curveBack(gray, labToXyz(paper(lab, true))[1])],
    };
  if (space === 'Lab') return labSpace;
  if (space === 'XYZ') return xyzSpace;
  return {};
}
