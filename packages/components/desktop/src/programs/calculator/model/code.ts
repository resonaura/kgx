/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type Base = 8 | 10 | 16;
export const BASES: readonly Base[] = [8, 10, 16];

/** Whole numbers of 64 bits without a sign, as a programmer counts. */
export interface Code {
  readonly value: bigint;
  readonly base: Base;
  /** What waits for its second number, each with its sign. */
  readonly waits: readonly { readonly value: bigint; readonly sign: string }[];
  /** Where numbers stand one above the other: those over the lowest one. */
  readonly above: readonly bigint[];
  /** The next figure begins a new number. */
  readonly fresh: boolean;
}

export const NO_CODE: Code = { value: 0n, base: 10, waits: [], above: [], fresh: true };

const BITS = 64n;
const cut = (value: bigint): bigint => BigInt.asUintN(64, value);

const over = (work: (a: bigint, b: bigint) => bigint) => (a: bigint, b: bigint) =>
  b === 0n ? null : work(a, b);
/** The higher `rank` comes first, as in most languages. */
const SIGNS: Readonly<
  Record<string, { readonly rank: number; readonly work: (a: bigint, b: bigint) => bigint | null }>
> = {
  '×': { rank: 6, work: (a, b) => a * b },
  '÷': { rank: 6, work: over((a, b) => a / b) },
  mod: { rank: 6, work: over((a, b) => a % b) },
  '+': { rank: 5, work: (a, b) => a + b },
  '−': { rank: 5, work: (a, b) => a - b },
  'X<<Y': { rank: 4, work: (a, b) => (b >= BITS ? 0n : a << b) },
  'X>>Y': { rank: 4, work: (a, b) => (b >= BITS ? 0n : a >> b) },
  AND: { rank: 3, work: (a, b) => a & b },
  XOR: { rank: 2, work: (a, b) => a ^ b },
  OR: { rank: 1, work: (a, b) => a | b },
  NOR: { rank: 1, work: (a, b) => ~(a | b) },
};
export const isSign = (key: string): boolean => Object.hasOwn(SIGNS, key);

/** The parts of `size` bits in the other order. */
function flip(value: bigint, size: bigint, all: bigint): bigint {
  const mask = (1n << size) - 1n;
  let made = 0n;
  for (let at = 0n; at < all; at += size) made = (made << size) | ((value >> at) & mask);
  return made | ((value >> all) << all);
}

/** At once, on the number that is there. */
const ALONE: Readonly<Record<string, (value: bigint) => bigint>> = {
  NOT: (value) => ~value,
  NEG: (value) => -value,
  '<<': (value) => value << 1n,
  '>>': (value) => value >> 1n,
  RoL: (value) => (value << 1n) | (value >> (BITS - 1n)),
  RoR: (value) => (value >> 1n) | ((value & 1n) << (BITS - 1n)),
  'flip₈': (value) => flip(value, 8n, value >> 32n > 0n ? 64n : value >> 16n > 0n ? 32n : 16n),
  'flip₁₆': (value) => flip(value, 16n, value >> 32n > 0n ? 64n : 32n),
};

/** Works off what waits and comes no later than a sign of this rank, up to an open bracket. */
function settle({ value, waits }: Code, rank: number): Pick<Code, 'value' | 'waits'> | null {
  let right = value;
  let left = [...waits];
  for (let last = left.at(-1); last; last = left.at(-1)) {
    const sign = SIGNS[last.sign];
    if (!sign || sign.rank < rank) break;
    const made = sign.work(last.value, right);
    if (made === null) return null;
    right = cut(made);
    left = left.slice(0, -1);
  }
  return { value: right, waits: left };
}

/** All of the line; brackets that are still open end with it. */
function settleAll(code: Code): Code | null {
  let made: Code = code;
  for (;;) {
    const next = settle(made, 0);
    if (!next) return null;
    made = { ...made, value: next.value, waits: next.waits.slice(0, -1), fresh: true };
    if (next.waits.length === 0) return made;
  }
}

export const showCode = (value: bigint, base: Base): string => value.toString(base).toUpperCase();

/** The keys of numbers one above the other. Undefined for a key that is the same in both ways. */
function pressAbove(code: Code, key: string): Code | null | undefined {
  const { value, above, fresh } = code;
  const last = above.at(-1);
  const under = above.slice(0, -1);
  const set = (next: bigint, rest: readonly bigint[]): Code => ({
    ...code,
    value: next,
    above: rest,
    fresh: true,
  });
  if (/^[0-9A-F]+$/.test(key) && key !== 'AC') {
    // A new number goes under the result that is there; under a nought it takes its place.
    return fresh && value !== 0n
      ? pressFigure({ ...code, above: [...above, value] }, key)
      : undefined;
  }
  const sign = SIGNS[key];
  if (sign) {
    if (last === undefined) return code;
    const made = sign.work(last, value);
    return made === null ? null : set(cut(made), under);
  }
  switch (key) {
    case '=':
      return { ...code, above: [...above, value], value: fresh ? value : 0n, fresh: true };
    case 'swap':
      return last === undefined ? code : set(last, [...under, value]);
    case 'up':
      return above.length === 0 ? code : set(above[0] ?? 0n, [...above.slice(1), value]);
    case 'down':
      return last === undefined ? code : set(last, [value, ...under]);
    case 'drop':
      return set(last ?? 0n, under);
    case '(':
    case ')':
      return code;
    default:
      return undefined;
  }
}

function pressFigure(code: Code, key: string): Code {
  const { value, base, fresh } = code;
  if ([...key].some((one) => Number.parseInt(one, 16) >= base)) return code;
  let made = fresh ? 0n : value;
  for (const one of key) made = made * BigInt(base) + BigInt(Number.parseInt(one, 16));
  // A figure too many is not taken.
  return made === cut(made) ? { ...code, value: made, fresh: false } : code;
}

/** Null where the number is divided by zero. */
export function pressCode(code: Code, key: string, stacked = false): Code | null {
  const { value, base, fresh, waits } = code;
  if (key === 'AC') return { ...NO_CODE, base };
  if (key === 'C') return { ...code, value: 0n, fresh: true };
  if (key === '⌫') return { ...code, value: fresh ? 0n : value / BigInt(base) };
  if (stacked) {
    const made = pressAbove(code, key);
    if (made !== undefined) return made;
  }
  if (/^[0-9A-F]+$/.test(key)) return pressFigure(code, key);
  if (key === '=') return settleAll(code);
  if (key === '(')
    return { ...code, value: 0n, waits: [...waits, { value: 0n, sign: '(' }], fresh: true };
  if (key === ')') {
    const made = waits.some(({ sign }) => sign === '(') ? settle(code, 0) : null;
    if (!made) return waits.some(({ sign }) => sign === '(') ? null : code;
    return { ...code, value: made.value, waits: made.waits.slice(0, -1), fresh: true };
  }
  const alone = ALONE[key];
  if (alone) return { ...code, value: cut(alone(value)), fresh: true };
  const sign = SIGNS[key];
  if (!sign) return code;
  const last = waits.at(-1);
  if (fresh && last && last.sign !== '(' && value === last.value) {
    // Another sign takes the place of the last one.
    return { ...code, waits: [...waits.slice(0, -1), { value, sign: key }] };
  }
  const made = settle(code, sign.rank);
  return (
    made && {
      ...code,
      value: made.value,
      waits: [...made.waits, { value: made.value, sign: key }],
      fresh: true,
    }
  );
}

export const turnBit = (code: Code, bit: number): Code => ({
  ...code,
  value: code.value ^ (1n << BigInt(bit)),
  fresh: true,
});

/** The letter of this number, where it has one that shows. */
export function letterOf(value: bigint, plain: boolean): string {
  const most = plain ? 0x7en : 0x10ffffn;
  if (value < 0x20n || value > most || (value >= 0xd800n && value <= 0xdfffn)) return '';
  return String.fromCodePoint(Number(value));
}
