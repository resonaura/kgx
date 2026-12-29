/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { apply, inverse, multiply, type Matrix3, type Triple } from './matrix.js';

export type Chroma = readonly [x: number, y: number];

/** The white that profiles count from (ICC.1:2022, 7.2.16). */
export const D50: Triple = [0.9642, 1, 0.8249];
export const WHITE_D50: Chroma = [0.3457, 0.3585];
export const WHITE_D65: Chroma = [0.3127, 0.329];
export const WHITE_DCI: Chroma = [0.314, 0.351];

export const xyzOfChroma = ([x, y]: Chroma): Triple => [x / y, 1, (1 - x - y) / y];

const BRADFORD: Matrix3 = [
  [0.8951, 0.2664, -0.1614],
  [-0.7502, 1.7135, 0.0367],
  [0.0389, -0.0685, 1.0296],
];
/** What one white makes a colour of becomes what another one does (Bradford). */
export function adaptation(from: Triple, to: Triple = D50): Matrix3 {
  const [a, b] = [apply(BRADFORD, from), apply(BRADFORD, to)];
  const scale: Matrix3 = [
    [b[0] / a[0], 0, 0],
    [0, b[1] / a[1], 0],
    [0, 0, b[2] / a[2]],
  ];
  return multiply(inverse(BRADFORD), multiply(scale, BRADFORD));
}

/** `(ax + b)^g` from `d` on, and `cx` below: the curves of all the usual spaces. */
export interface Curve {
  readonly g: number;
  readonly a?: number;
  readonly b?: number;
  readonly c?: number;
  readonly d?: number;
}
export const linearOf = ({ g, a = 1, b = 0, c = 0, d = 0 }: Curve, value: number): number =>
  value >= d ? Math.max(0, a * value + b) ** g : c * value;
export const codeOf = ({ g, a = 1, b = 0, c = 0, d = 0 }: Curve, light: number): number => {
  const from = Math.max(0, light);
  const value = (from ** (1 / g) - b) / a;
  return d > 0 && c > 0 && (from < c * d || value < d) ? from / c : value;
};

export interface RgbSpace {
  readonly name: string;
  readonly primaries: readonly [Chroma, Chroma, Chroma];
  readonly white: Chroma;
  readonly curve: Curve;
}
const SRGB_CURVE: Curve = { g: 2.4, a: 1 / 1.055, b: 0.055 / 1.055, c: 1 / 12.92, d: 0.04045 };
const P3: RgbSpace['primaries'] = [
  [0.68, 0.32],
  [0.265, 0.69],
  [0.15, 0.06],
];
const REC709: RgbSpace['primaries'] = [
  [0.64, 0.33],
  [0.3, 0.6],
  [0.15, 0.06],
];
/** The numbers are those of the standards that the names are of. */
export const RGB_SPACES = {
  srgb: {
    name: 'sRGB IEC61966-2.1',
    primaries: REC709,
    white: WHITE_D65,
    curve: SRGB_CURVE,
  },
  p3: { name: 'Display P3', primaries: P3, white: WHITE_D65, curve: SRGB_CURVE },
  adobe: {
    name: 'Adobe RGB (1998)',
    primaries: [
      [0.64, 0.33],
      [0.21, 0.71],
      [0.15, 0.06],
    ],
    white: WHITE_D65,
    curve: { g: 563 / 256 },
  },
  rec2020: {
    name: 'Rec. ITU-R BT.2020-1',
    primaries: [
      [0.708, 0.292],
      [0.17, 0.797],
      [0.131, 0.046],
    ],
    white: WHITE_D65,
    curve: { g: 1 / 0.45, a: 1 / 1.0993, b: 0.0993 / 1.0993, c: 1 / 4.5, d: 0.08145 },
  },
  rec709: {
    name: 'Rec. ITU-R BT.709-5',
    primaries: REC709,
    white: WHITE_D65,
    curve: { g: 1 / 0.45, a: 1 / 1.099, b: 0.099 / 1.099, c: 1 / 4.5, d: 0.081 },
  },
  dci: { name: 'SMPTE RP 431-2 (DCI-P3)', primaries: P3, white: WHITE_DCI, curve: { g: 2.6 } },
  romm: {
    name: 'ROMM RGB: ISO 22028-2:2013',
    primaries: [
      [0.7347, 0.2653],
      [0.1596, 0.8404],
      [0.0366, 0.0001],
    ],
    white: WHITE_D50,
    curve: { g: 1.8, c: 1 / 16, d: 0.031_248 },
  },
  generic: {
    name: 'Generic RGB',
    primaries: [
      [0.625, 0.34],
      [0.28, 0.595],
      [0.155, 0.07],
    ],
    white: WHITE_D65,
    curve: { g: 1.8 },
  },
} as const satisfies Readonly<Record<string, RgbSpace>>;
export type RgbSpaceId = keyof typeof RGB_SPACES;

/** Light of the three colours to XYZ, as seen under D50. */
export function matrixOf({ primaries, white }: Pick<RgbSpace, 'primaries' | 'white'>): Matrix3 {
  const [r, g, b] = [
    xyzOfChroma(primaries[0]),
    xyzOfChroma(primaries[1]),
    xyzOfChroma(primaries[2]),
  ];
  const columns: Matrix3 = [
    [r[0], g[0], b[0]],
    [r[1], g[1], b[1]],
    [r[2], g[2], b[2]],
  ];
  const whole = xyzOfChroma(white);
  const [x, y, z] = apply(inverse(columns), whole);
  const own = multiply(columns, [
    [x, 0, 0],
    [0, y, 0],
    [0, 0, z],
  ]);
  return multiply(adaptation(whole), own);
}

const known = new Map<RgbSpaceId, { readonly to: Matrix3; readonly from: Matrix3 }>();
function matricesOf(id: RgbSpaceId) {
  const had = known.get(id);
  if (had) return had;
  const to = matrixOf(RGB_SPACES[id]);
  const made = { to, from: inverse(to) };
  known.set(id, made);
  return made;
}
const each = ([a, b, c]: Triple, work: (value: number) => number): Triple => [
  work(a),
  work(b),
  work(c),
];
/** Parts from 0 to 1, to XYZ under D50. */
export const rgbToXyz = (id: RgbSpaceId, rgb: Triple): Triple =>
  apply(
    matricesOf(id).to,
    each(rgb, (one) => linearOf(RGB_SPACES[id].curve, one)),
  );
/** What the space does not reach comes out below 0 or above 1. */
export const xyzToRgb = (id: RgbSpaceId, xyz: Triple): Triple =>
  each(apply(matricesOf(id).from, xyz), (one) =>
    one < 0 ? -codeOf(RGB_SPACES[id].curve, -one) : codeOf(RGB_SPACES[id].curve, one),
  );

const E = 216 / 24_389;
const K = 24_389 / 27;
export function xyzToLab(xyz: Triple, white: Triple = D50): Triple {
  const f = (at: 0 | 1 | 2): number => {
    const part = xyz[at] / white[at];
    return part > E ? Math.cbrt(part) : (K * part + 16) / 116;
  };
  const [x, y, z] = [f(0), f(1), f(2)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function labToXyz([l, a, b]: Triple, white: Triple = D50): Triple {
  const y = (l + 16) / 116;
  const back = (part: number): number => (part ** 3 > E ? part ** 3 : (116 * part - 16) / K);
  return [back(y + a / 500) * white[0], back(y) * white[1], back(y - b / 200) * white[2]];
}
/** The place on the horseshoe, and how light it is. Black lies where white does. */
export const xyzToXyy = ([x, y, z]: Triple): Triple => {
  const sum = x + y + z;
  return sum < 1e-9 ? [WHITE_D50[0], WHITE_D50[1], 0] : [x / sum, y / sum, y];
};

export function rgbToHsl([r, g, b]: Triple): Triple {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const light = (most + least) / 2;
  const span = most - least;
  if (span < 1e-9) return [0, 0, light];
  const hue =
    most === r ? ((g - b) / span + 6) % 6 : most === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [hue * 60, span / (1 - Math.abs(2 * light - 1)), light];
}
export function hslToRgb([hue, saturation, light]: Triple): Triple {
  const reach = saturation * Math.min(light, 1 - light);
  const at = (from: number): number => {
    const k = (from + hue / 30) % 12;
    return light - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [at(0), at(8), at(4)];
}

/** How far two colours are from each other for an eye (CIE 1976). */
export const difference = (one: Triple, other: Triple): number =>
  Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]);

export const clamp = (value: number, least = 0, most = 1): number =>
  Math.min(most, Math.max(least, value));
export const toHex = (rgb: Triple): string =>
  `#${rgb
    .map((one) =>
      Math.round(clamp(one) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** `#abc`, `abcdef` and the like; null for anything else. */
export function fromHex(text: string): Triple | null {
  const bare = text.trim().replace(/^#/, '');
  const whole = /^[0-9a-f]{3}$/i.test(bare) ? bare.replace(/./g, '$&$&') : bare;
  if (!/^[0-9a-f]{6}$/i.test(whole)) return null;
  const at = (from: number): number => Number.parseInt(whole.slice(from, from + 2), 16) / 255;
  return [at(0), at(2), at(4)];
}
