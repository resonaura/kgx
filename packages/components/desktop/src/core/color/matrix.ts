/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type Triple = readonly [number, number, number];
/** Three rows. */
export type Matrix3 = readonly [Triple, Triple, Triple];

export const IDENTITY: Matrix3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const apply = ([r, g, b]: Matrix3, value: Triple): Triple => [
  dot(r, value),
  dot(g, value),
  dot(b, value),
];
export const transposed = ([a, b, c]: Matrix3): Matrix3 => [
  [a[0], b[0], c[0]],
  [a[1], b[1], c[1]],
  [a[2], b[2], c[2]],
];
/** `one` after `other`. */
export function multiply(one: Matrix3, other: Matrix3): Matrix3 {
  const [x, y, z] = transposed(other);
  return transposed([apply(one, x), apply(one, y), apply(one, z)]);
}
export function inverse([a, b, c]: Matrix3): Matrix3 {
  const cross = (u: Triple, v: Triple): Triple => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
  const size = dot(a, bc);
  if (Math.abs(size) < 1e-12) throw new Error('This matrix has no inverse.');
  const part = ([x, y, z]: Triple): Triple => [x / size, y / size, z / size];
  return transposed([part(bc), part(ca), part(ab)]);
}
