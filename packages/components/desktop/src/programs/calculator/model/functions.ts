/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const SURE = 1e-15;
const snap = (value: number): number => (Math.abs(value) < SURE ? 0 : value);

const GAMMA = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
] as const;

/** By Lanczos. */
function gamma(value: number): number {
  if (value < 0.5) return Math.PI / (Math.sin(Math.PI * value) * gamma(1 - value));
  const x = value - 1;
  const sum = GAMMA.reduce<number>((all, part, at) => all + (at === 0 ? part : part / (x + at)), 0);
  const t = x + 7.5;
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * sum;
}

export function factorial(value: number): number {
  if (value < 0 && Number.isInteger(value)) return NaN;
  if (value > 170) return Infinity;
  if (!Number.isInteger(value)) return gamma(value + 1);
  let made = 1;
  for (let factor = 2; factor <= value; factor += 1) made *= factor;
  return made;
}

const turn = (rad: boolean): number => (rad ? 1 : Math.PI / 180);
const tan = (angle: number): number => (snap(Math.cos(angle)) === 0 ? NaN : snap(Math.tan(angle)));

/** What stands before its number, in brackets. */
export const FUNCTIONS = {
  sin: (x: number, rad: boolean) => snap(Math.sin(x * turn(rad))),
  cos: (x: number, rad: boolean) => snap(Math.cos(x * turn(rad))),
  tan: (x: number, rad: boolean) => tan(x * turn(rad)),
  'sin⁻¹': (x: number, rad: boolean) => Math.asin(x) / turn(rad),
  'cos⁻¹': (x: number, rad: boolean) => Math.acos(x) / turn(rad),
  'tan⁻¹': (x: number, rad: boolean) => Math.atan(x) / turn(rad),
  sinh: (x: number) => Math.sinh(x),
  cosh: (x: number) => Math.cosh(x),
  tanh: (x: number) => Math.tanh(x),
  'sinh⁻¹': (x: number) => Math.asinh(x),
  'cosh⁻¹': (x: number) => Math.acosh(x),
  'tanh⁻¹': (x: number) => Math.atanh(x),
  ln: (x: number) => (x === 0 ? NaN : Math.log(x)),
  'log₁₀': (x: number) => (x === 0 ? NaN : Math.log10(x)),
  'log₂': (x: number) => (x === 0 ? NaN : Math.log2(x)),
  '√': (x: number) => Math.sqrt(x),
  '∛': (x: number) => Math.cbrt(x),
} as const;
export type FunctionName = keyof typeof FUNCTIONS;
export const isFunction = (name: string): name is FunctionName => Object.hasOwn(FUNCTIONS, name);

/** What stands after its number. */
export const AFTER = {
  '²': (x: number) => x * x,
  '³': (x: number) => x * x * x,
  '⁻¹': (x: number) => (x === 0 ? NaN : 1 / x),
  '!': factorial,
  '%': (x: number) => x / 100,
} as const;
export type AfterName = keyof typeof AFTER;
export const isAfter = (name: string): name is AfterName => Object.hasOwn(AFTER, name);

const root = (x: number, y: number): number =>
  x < 0 && Math.abs(y % 2) === 1 ? -((-x) ** (1 / y)) : x ** (1 / y);

/** What stands between two numbers. The higher `rank` comes first. */
export const BETWEEN = {
  '+': { rank: 1, work: (a: number, b: number) => a + b },
  '−': { rank: 1, work: (a: number, b: number) => a - b },
  '×': { rank: 2, work: (a: number, b: number) => a * b },
  '÷': { rank: 2, work: (a: number, b: number) => (b === 0 ? NaN : a / b) },
  '^': { rank: 4, work: (a: number, b: number) => a ** b },
  /** The second number is the degree of the root, the base of the logarithm, or of the power. */
  'ʸ√': { rank: 4, work: root },
  logᵧ: { rank: 4, work: (a: number, b: number) => Math.log(a) / Math.log(b) },
  ʸˣ: { rank: 4, work: (a: number, b: number) => b ** a },
} as const;
export type BetweenName = keyof typeof BETWEEN;
export const isBetween = (name: string): name is BetweenName => Object.hasOwn(BETWEEN, name);
