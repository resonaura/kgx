/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Curve } from './lines.js';
import type { Size } from './plot.js';

export type Spot = readonly [x: number, y: number, z: number];
export type Face = readonly Spot[];

/** From where a solid is seen, and how far the axes go to each side. */
export interface Camera {
  readonly turn: number;
  readonly tilt: number;
  readonly reach: number;
  /** Separate vertical axis reach for height-field surfaces; defaults to `reach` (isotropic 1:1:1). */
  readonly zReach?: number;
}
export const FIRST_CAMERA: Camera = { turn: -0.62, tilt: 0.5, reach: 5 };

/** Squares along a side. */
const FINE = 64;
const COARSE = 28;
/** Six bodies of four corners fill a cube; the corners are bits of x, y and z. */
const BODIES = [
  [0, 1, 3, 7],
  [0, 1, 5, 7],
  [0, 2, 3, 7],
  [0, 2, 6, 7],
  [0, 4, 5, 7],
  [0, 4, 6, 7],
] as const;

const between = (one: Spot, other: Spot, share: number): Spot => [
  one[0] + (other[0] - one[0]) * share,
  one[1] + (other[1] - one[1]) * share,
  one[2] + (other[2] - one[2]) * share,
];

/** Rounds a positive extent up to a clean axis tick (1, 1.5, 2, 3, 5, 8, 10 × 10^n). */
function niceReach(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1e-6) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / pow;
  const step =
    norm <= 1
      ? 1
      : norm <= 1.5
        ? 1.5
        : norm <= 2
          ? 2
          : norm <= 3
            ? 3
            : norm <= 5
              ? 5
              : norm <= 8
                ? 8
                : 10;
  return Number((step * pow).toPrecision(4));
}

/**
 * Picks an initial XY `reach` that frames localized bumped surfaces (such as off-center Gaussians
 * whose domes extend beyond `[-5, 5]`) without zooming out unbounded or periodic functions.
 */
export function suggestReach(curves: readonly Curve[]): number {
  const surfaces = curves.filter((curve) => curve.kind === 'surface');
  if (surfaces.length === 0 || surfaces.length !== curves.length) return FIRST_CAMERA.reach;

  const probe = (reach: number): { readonly interiorMax: number; readonly edgeMax: number } => {
    const n = 16;
    let interiorMax = 0;
    let edgeMax = 0;
    for (const { work } of surfaces) {
      for (let row = 0; row <= n; row += 1) {
        const y = ((row / n) * 2 - 1) * reach;
        for (let col = 0; col <= n; col += 1) {
          const x = ((col / n) * 2 - 1) * reach;
          const v = Math.abs(work({ x, y }));
          if (!Number.isFinite(v)) continue;
          const onEdge = row === 0 || row === n || col === 0 || col === n;
          if (onEdge) {
            if (v > edgeMax) edgeMax = v;
          } else if (v > interiorMax) {
            interiorMax = v;
          }
        }
      }
    }
    return { interiorMax, edgeMax };
  };

  const base = probe(FIRST_CAMERA.reach);
  const basePeak = Math.max(base.interiorMax, base.edgeMax);
  if (basePeak <= 1e-6 || base.edgeMax <= basePeak * 0.35) return FIRST_CAMERA.reach;

  for (const candidate of [8, 10, 12, 15, 20]) {
    const sample = probe(candidate);
    const peak = Math.max(sample.interiorMax, sample.edgeMax);
    if (peak > 1e-6 && sample.edgeMax < peak * 0.14) return candidate;
  }
  return FIRST_CAMERA.reach;
}

/**
 * Chooses a vertical axis reach for height-field surfaces so shallow functions (`z ∈ [0, 1.1]`
 * across `x, y ∈ [-12, 12]`) retain full 3D relief instead of flattening into a pancake.
 * Implicit 3D shapes (`kind === 'space'`) always stay isotropic (`zReach === reach`).
 */
export function zReachOf(curves: readonly Curve[], reach: number): number {
  if (curves.length === 0 || curves.some((curve) => curve.kind !== 'surface')) return reach;
  const n = 24;
  const values: number[] = [];
  for (const curve of curves) {
    if (curve.kind !== 'surface') continue;
    for (let row = 0; row <= n; row += 1) {
      const y = ((row / n) * 2 - 1) * reach;
      for (let col = 0; col <= n; col += 1) {
        const x = ((col / n) * 2 - 1) * reach;
        const v = Math.abs(curve.work({ x, y }));
        if (Number.isFinite(v)) values.push(v);
      }
    }
  }
  if (values.length === 0) return reach;
  values.sort((a, b) => a - b);
  // 96th percentile resists isolated asymptotic spikes (like `1/x`) while fitting smooth peaks cleanly.
  const p96 = values[Math.min(values.length - 1, Math.floor(values.length * 0.96))] ?? 0;
  const peak = values[values.length - 1] ?? 0;
  const extent = peak <= p96 * 2.5 ? peak : p96 * 1.4;
  if (extent <= 1e-6) return reach;
  // Keep near-isotropic ranges unchanged (`reach * 0.6 .. reach * 1.35`) so standard surfaces feel natural.
  if (extent >= reach * 0.55 && extent <= reach * 1.2) return reach;
  return niceReach(extent / 0.74);
}

/** What of a face is not above a height, or not below it. */
function cut(face: Face, height: number, side: 1 | -1): Face {
  return face.flatMap((spot, index) => {
    const next = face[(index + 1) % face.length] ?? spot;
    const [here, there] = [(height - spot[2]) * side, (height - next[2]) * side];
    return [
      ...(here >= 0 ? [spot] : []),
      ...(here >= 0 !== there >= 0 ? [between(spot, next, here / (here - there))] : []),
    ];
  });
}

function heights(
  work: (x: number, y: number) => number,
  reach: number,
  zReach = reach,
): readonly Face[] {
  const step = (2 * reach) / FINE;
  const spots = Array.from({ length: FINE + 1 }, (_, row) =>
    Array.from({ length: FINE + 1 }, (__, column): Spot => {
      const [x, y] = [column * step - reach, row * step - reach];
      return [x, y, work(x, y)];
    }),
  );
  const faces: Face[] = [];
  for (let row = 0; row < FINE; row += 1) {
    for (let column = 0; column < FINE; column += 1) {
      const face = [
        spots[row]?.[column],
        spots[row]?.[column + 1],
        spots[row + 1]?.[column + 1],
        spots[row + 1]?.[column],
      ].filter((spot) => spot !== undefined && Number.isFinite(spot[2])) as Spot[];
      if (face.length < 3) continue;
      const low = Math.min(...face.map(([, , z]) => z));
      const high = Math.max(...face.map(([, , z]) => z));
      // From one end to the other within a square is a jump, as of `1/x`.
      if (high < -zReach || low > zReach || (low < -zReach && high > zReach)) continue;
      const inside = cut(cut(face, zReach, 1), -zReach, -1);
      if (inside.length > 2) faces.push(inside);
    }
  }
  return faces;
}

function around(work: (x: number, y: number, z: number) => number, reach: number): readonly Face[] {
  const side = COARSE + 1;
  // Not quite in the middle: a corner that is exactly nought would give faces without a size.
  const place = (at: number): number => ((at * 2) / COARSE - 1) * reach + reach * 1e-5;
  const values = new Float64Array(side ** 3);
  for (let at = 0; at < values.length; at += 1) {
    values[at] = work(
      place(at % side),
      place(Math.floor(at / side) % side),
      place(Math.floor(at / side ** 2)),
    );
  }
  const faces: Face[] = [];
  for (let z = 0; z < COARSE; z += 1) {
    for (let y = 0; y < COARSE; y += 1) {
      for (let x = 0; x < COARSE; x += 1) {
        const corner = (bits: number): { readonly spot: Spot; readonly value: number } => {
          const [i, j, k] = [x + (bits & 1), y + ((bits >> 1) & 1), z + (bits >> 2)];
          return {
            spot: [place(i), place(j), place(k)],
            value: values[(k * side + j) * side + i] ?? NaN,
          };
        };
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(corner);
        if (!corners.every(({ value }) => Number.isFinite(value))) continue;
        if (corners.every(({ value }) => value > 0) || corners.every(({ value }) => value <= 0)) {
          continue;
        }
        for (const body of BODIES) {
          const four = body.flatMap((bits) => corners[bits] ?? []);
          const above = four.filter(({ value }) => value > 0);
          const below = four.filter(({ value }) => value <= 0);
          const crossed = above.map((one) =>
            below.map((other) =>
              between(one.spot, other.spot, one.value / (one.value - other.value)),
            ),
          );
          // Two against two is a face of four corners, and they go round.
          const face = crossed.flatMap((row, index) => (index === 1 ? [...row].reverse() : row));
          if (face.length > 2) faces.push(face);
        }
      }
    }
  }
  return faces;
}

/** The faces of a curve in space, within a box around the middle. */
export function facesOf({ kind, work }: Curve, reach: number, zReach = reach): readonly Face[] {
  if (kind === 'surface') return heights((x, y) => work({ x, y }), reach, zReach);
  if (kind === 'space') return around((x, y, z) => work({ x, y, z }), reach);
  return [];
}

export interface Seen {
  readonly left: number;
  readonly top: number;
  /** Larger is nearer to the eye. */
  readonly near: number;
}

/** Puts a place of the box on the screen. What is far is a little smaller. */
export function look(
  { turn, tilt, reach, zReach = reach }: Camera,
  { width, height }: Size,
): (at: Spot) => Seen {
  const [sinTurn, cosTurn, sinTilt, cosTilt] = [
    Math.sin(turn),
    Math.cos(turn),
    Math.sin(tilt),
    Math.cos(tilt),
  ];
  const scale = Math.min(width, height) * 0.3;
  return ([x, y, z]) => {
    const across = (x * cosTurn - y * sinTurn) / reach;
    const away = (x * sinTurn + y * cosTurn) / reach;
    const up = z / zReach;
    const near = up * sinTilt - away * cosTilt;
    const size = (scale * 6) / (6 - near);
    return {
      left: width / 2 + across * size,
      top: height / 2 - (up * cosTilt + away * sinTilt) * size,
      near,
    };
  };
}

const LIGHT: Spot = [0.36, -0.48, 0.8];

/** From 0 to 1: how much of the light a face gets in visual coordinates. Both sides are lit. */
export function lightOf(face: Face, zScale = 1): number {
  const [one, two, three] = face;
  const last = face[3] ?? three;
  if (!one || !two || !three || !last) return 0;
  const [a, b] = [
    [three[0] - one[0], three[1] - one[1], (three[2] - one[2]) * zScale],
    [last[0] - two[0], last[1] - two[1], (last[2] - two[2]) * zScale],
  ] as const;
  const [x, y, z] = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const size = Math.hypot(x, y, z);
  return size === 0 ? 0 : Math.abs(x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]) / size;
}
