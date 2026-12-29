/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linearOf, codeOf, type Curve } from '../color/spaces.js';
import type { Triple } from '../color/matrix.js';
import { dateAt, IccReader, type IccTag } from './read.js';

/** One line of a device: a formula, points between 0 and 1, or nothing at all. */
export type IccCurve =
  | { readonly kind: 'formula'; readonly type: number; readonly numbers: readonly number[] }
  | { readonly kind: 'points'; readonly points: readonly number[] };

export interface Grid {
  /** How many points there are for each colour that goes in. */
  readonly points: readonly number[];
  readonly out: number;
  readonly values: Float32Array;
}
/** The steps from one side to the other, in the order in which they are done. */
export type Stage =
  | { readonly kind: 'curves'; readonly curves: readonly IccCurve[] }
  | { readonly kind: 'matrix'; readonly rows: readonly number[]; readonly add: Triple }
  | { readonly kind: 'grid'; readonly grid: Grid };

export type TagValue =
  | { readonly kind: 'xyz'; readonly values: readonly Triple[] }
  | { readonly kind: 'curve'; readonly curve: IccCurve }
  | { readonly kind: 'text'; readonly texts: readonly { language: string; text: string }[] }
  | { readonly kind: 'numbers'; readonly numbers: readonly number[] }
  | { readonly kind: 'word'; readonly word: string }
  | { readonly kind: 'date'; readonly date: Date | null }
  | {
      readonly kind: 'table';
      readonly into: number;
      readonly out: number;
      readonly stages: readonly Stage[];
      /** Tables of two bytes from before version 4 count Lab in another way. */
      readonly old: boolean;
    }
  | { readonly kind: 'other'; readonly type: string };

/** How many numbers each formula has (ICC.1:2022, 10.18). */
export const FORMULA_NUMBERS = [1, 3, 4, 5, 7] as const;

const LINE: IccCurve = { kind: 'points', points: [] };
const MOST_POINTS = 16_777_216;

/** A curve, and how many bytes it takes. */
export function curveAt(reader: IccReader, at: number): { curve: IccCurve; size: number } {
  const type = reader.ascii(at, 4);
  if (type === 'para') {
    const formula = reader.u16(at + 8);
    const count = FORMULA_NUMBERS[formula];
    if (count === undefined) throw new Error('Parametric curve type isn’t correct.');
    return {
      curve: {
        kind: 'formula',
        type: formula,
        numbers: Array.from({ length: count }, (_, one) => reader.fixed(at + 12 + one * 4)),
      },
      size: 12 + count * 4,
    };
  }
  if (type !== 'curv') throw new Error('Curve type is not correct.');
  const count = reader.u32(at + 8);
  if (at + 12 + count * 2 > reader.size) throw new Error('Curve data overruns tag length.');
  const size = 12 + count * 2;
  if (count === 1)
    return { curve: { kind: 'formula', type: 0, numbers: [reader.u16(at + 12) / 256] }, size };
  return {
    curve: {
      kind: 'points',
      points: Array.from({ length: count }, (_, one) => reader.u16(at + 12 + one * 2) / 65_535),
    },
    size,
  };
}

function curvesAt(reader: IccReader, from: number, count: number): Stage {
  const curves: IccCurve[] = [];
  let at = from;
  for (let one = 0; one < count; one += 1) {
    const { curve, size } = curveAt(reader, at);
    curves.push(curve);
    at += Math.ceil(size / 4) * 4;
  }
  return { kind: 'curves', curves };
}

/** Curves that lie one after another as plain points. */
function rowsAt(reader: IccReader, from: number, count: number, length: number, wide: boolean) {
  const curves = Array.from({ length: count }, (_, row): IccCurve => ({
    kind: 'points',
    points: Array.from({ length }, (__, one) =>
      wide
        ? reader.u16(from + (row * length + one) * 2) / 65_535
        : reader.u8(from + row * length + one) / 255,
    ),
  }));
  return {
    stage: { kind: 'curves', curves } satisfies Stage,
    size: count * length * (wide ? 2 : 1),
  };
}

function gridAt(
  reader: IccReader,
  at: number,
  points: readonly number[],
  out: number,
  wide: boolean,
): Grid {
  const count = points.reduce((all, one) => all * one, out);
  if (points.some((one) => one < 2) || count > MOST_POINTS)
    throw new Error('Gridpoints value is not correct.');
  if (at + count * (wide ? 2 : 1) > reader.size) throw new Error('Data overruns tag length.');
  const values = new Float32Array(count);
  for (let one = 0; one < count; one += 1)
    values[one] = wide ? reader.u16(at + one * 2) / 65_535 : reader.u8(at + one) / 255;
  return { points, out, values };
}

const matrixAt = (reader: IccReader, at: number): readonly number[] =>
  Array.from({ length: 9 }, (_, one) => reader.fixed(at + one * 4));
const isPlain = (rows: readonly number[]): boolean =>
  rows.every((one, at) => Math.abs(one - (at % 4 === 0 ? 1 : 0)) < 1e-5);

/** `mft1` and `mft2`: a matrix, curves, a grid and curves again. */
function oldTable(reader: IccReader, wide: boolean): TagValue {
  const [into, out, points] = [reader.u8(8), reader.u8(9), reader.u8(10)];
  const rows = matrixAt(reader, 12);
  const [before, after] = wide ? [reader.u16(48), reader.u16(50)] : [256, 256];
  const first = rowsAt(reader, wide ? 52 : 48, into, before, wide);
  let at = (wide ? 52 : 48) + first.size;
  const grid = gridAt(
    reader,
    at,
    Array.from({ length: into }, () => points),
    out,
    wide,
  );
  at += grid.values.length * (wide ? 2 : 1);
  const last = rowsAt(reader, at, out, after, wide);
  return {
    kind: 'table',
    into,
    out,
    old: wide,
    stages: [
      ...(into === 3 && !isPlain(rows) ? [{ kind: 'matrix', rows, add: [0, 0, 0] } as const] : []),
      first.stage,
      { kind: 'grid', grid },
      last.stage,
    ],
  };
}

/** `mAB` goes A, grid, M, matrix, B; `mBA` the other way around. Each but B may be left out. */
function newTable(reader: IccReader, toPcs: boolean): TagValue {
  const [into, out] = [reader.u8(8), reader.u8(9)];
  const at = [12, 16, 20, 24, 28].map((one) => reader.u32(one));
  const [b = 0, matrix = 0, m = 0, table = 0, a = 0] = at;
  // The matrix and the curves around it are always at the side of the connection space.
  const near = toPcs ? out : into;
  const far = toPcs ? into : out;
  const stages: Stage[] = [];
  if (a) stages.push(curvesAt(reader, a, far));
  if (table) {
    const points = Array.from({ length: into }, (_, one) => reader.u8(table + one));
    const wide = reader.u8(table + 16) === 2;
    stages.push({ kind: 'grid', grid: gridAt(reader, table + 20, points, out, wide) });
  }
  if (m) stages.push(curvesAt(reader, m, near));
  if (matrix)
    stages.push({ kind: 'matrix', rows: matrixAt(reader, matrix), add: reader.xyz(matrix + 36) });
  stages.push(b ? curvesAt(reader, b, near) : { kind: 'curves', curves: [LINE, LINE, LINE] });
  return { kind: 'table', into, out, old: false, stages: toPcs ? stages : stages.toReversed() };
}

function textsOf(reader: IccReader): TagValue {
  const count = reader.u32(8);
  const each = reader.u32(12);
  return {
    kind: 'text',
    texts: Array.from({ length: Math.min(count, 256) }, (_, one) => {
      const at = 16 + one * each;
      const language = [reader.ascii(at, 2), reader.ascii(at + 2, 2)]
        .map((part) => part.replaceAll('\0', ''))
        .filter(Boolean)
        .join('-');
      return { language, text: reader.wide(reader.u32(at + 8), reader.u32(at + 4)) };
    }),
  };
}
const plain = (text: string): TagValue => ({
  kind: 'text',
  texts: [{ language: '', text: text.replace(/\0[^]*$/, '') }],
});

/** What a tag says. Throws what is wrong with one that cannot be read. */
export function readTag(bytes: Uint8Array, { at, size, type }: IccTag): TagValue {
  if (type === '' || at + size > bytes.length) throw new Error('Data overruns tag length.');
  const reader = new IccReader(bytes.subarray(at, at + size));
  switch (type) {
    case 'XYZ':
      return {
        kind: 'xyz',
        values: Array.from({ length: Math.floor((size - 8) / 12) }, (_, one) =>
          reader.xyz(8 + one * 12),
        ),
      };
    case 'curv':
    case 'para':
      return { kind: 'curve', curve: curveAt(reader, 0).curve };
    case 'mluc':
      return textsOf(reader);
    case 'desc':
      return plain(reader.ascii(12, Math.min(reader.u32(8), size - 12)));
    case 'text':
      return plain(reader.ascii(8, size - 8));
    case 'sf32':
      return {
        kind: 'numbers',
        numbers: Array.from({ length: (size - 8) >> 2 }, (_, one) => reader.fixed(8 + one * 4)),
      };
    case 'cicp':
      return { kind: 'numbers', numbers: [8, 9, 10, 11].map((one) => reader.u8(one)) };
    case 'sig':
      return { kind: 'word', word: reader.ascii(8, 4).trim() };
    case 'dtim':
      return { kind: 'date', date: dateAt(reader, 8) };
    case 'mft1':
    case 'mft2':
      return oldTable(reader, type === 'mft2');
    case 'mAB':
    case 'mBA':
      return newTable(reader, type === 'mAB');
    default:
      return { kind: 'other', type };
  }
}

/** The five formulas as the one that they all are, and what is added at the end. */
function formulaOf(
  type: number,
  [g = 1, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0]: readonly number[],
) {
  const start = a === 0 ? 0 : -b / a;
  if (type === 0) return { curve: { g }, high: 0, low: 0 };
  if (type === 1) return { curve: { g, a, b, d: start }, high: 0, low: 0 };
  if (type === 2) return { curve: { g, a, b, d: start }, high: c, low: c };
  return { curve: { g, a, b, c, d }, high: e, low: f };
}
export function curveValue(curve: IccCurve, value: number): number {
  if (curve.kind === 'formula') {
    const { curve: one, high, low } = formulaOf(curve.type, curve.numbers);
    return linearOf(one, value) + (value >= (one.d ?? 0) ? high : low);
  }
  const { points } = curve;
  if (points.length < 2) return value;
  const at = Math.min(1, Math.max(0, value)) * (points.length - 1);
  const from = Math.floor(at);
  const one = points[from] ?? 0;
  return one + ((points[from + 1] ?? one) - one) * (at - from);
}
/** What goes in for this to come out. The curves of devices go one way only. */
export function curveBack(curve: IccCurve, light: number): number {
  if (curve.kind === 'formula' && curve.type !== 2 && curve.type !== 4) {
    const one: Curve = formulaOf(curve.type, curve.numbers).curve;
    return codeOf(one, light);
  }
  if (curve.kind === 'points' && curve.points.length < 2) return light;
  const rises = curveValue(curve, 1) >= curveValue(curve, 0);
  let [low, high] = [0, 1];
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (curveValue(curve, middle) < light === rises) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
