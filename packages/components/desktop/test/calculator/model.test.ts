/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  NO_CODE,
  pressCode,
  showCode,
  turnBit,
  type Code,
} from '../../src/programs/calculator/model/code.js';
import { showTokens } from '../../src/programs/calculator/model/expression.js';
import { readNumber, showNumber } from '../../src/programs/calculator/model/numbers.js';
import { lowered, NO_STACK, pressStack } from '../../src/programs/calculator/model/stack.js';
import { NO_SUM, pressKey, worth } from '../../src/programs/calculator/model/sum.js';
import { convertUnits, KINDS, pairOf, unitsOf } from '../../src/programs/calculator/model/units.js';

const STYLE = { places: 15, commas: true };
const after = (keys: string, rad = false) =>
  keys.split(' ').reduce((sum, key) => pressKey(sum, key, rad), NO_SUM);
const line = (keys: string) => showTokens(after(keys).tokens, STYLE);
const result = (keys: string, rad = false) => showNumber(worth(after(keys, rad), rad), STYLE);

describe('a line of the calculator', () => {
  it('counts products before sums, and brackets before both', () => {
    expect(result('2 + 3 × 4 =')).toBe('14');
    expect(result('( 2 + 3 ) × 4 =')).toBe('20');
    expect(result('2 × ( 3 + 4 =')).toBe('14');
    expect(result('. 1 + . 2 =')).toBe('0.3');
  });

  it('does the last step again on `=`, also with a new number', () => {
    expect(result('1 × 2 =')).toBe('2');
    expect(result('1 × 2 = =')).toBe('4');
    expect(result('1 × 2 = = =')).toBe('8');
    expect(result('1 0 0 + 1 5 % =')).toBe('115');
    expect(result('1 0 0 + 1 5 % = 1 5 0 =')).toBe('172.5');
  });

  it('takes a share of a product as it is', () => {
    expect(result('2 0 0 × 1 5 % =')).toBe('30');
  });

  it('puts another sign in the place of the last', () => {
    expect(line('5 + × 2')).toBe('5 × 2');
  });

  it('turns the sign of the last number only', () => {
    expect(line('5 + 3 ±')).toBe('5 + −3');
    expect(line('5 + 3 ± ±')).toBe('5 + 3');
    expect(result('5 × 3 ± =')).toBe('−15');
    expect(result('3 ± x² ='.replace('x²', '²'))).toBe('9');
  });

  it('takes back a figure, the last number, or everything', () => {
    expect(line('1 2 + 3 4 ⌫')).toBe('12 + 3');
    expect(line('1 2 + 3 4 C')).toBe('12 +');
    expect(line('1 2 + 3 4 AC')).toBe('');
  });

  it('knows the functions, in degrees and in radians', () => {
    expect(line('3 0 sin')).toBe('sin(30)');
    expect(result('3 0 sin =')).toBe('0.5');
    expect(result('9 0 cos =')).toBe('0');
    expect(result('9 0 tan =')).toBe('Undefined');
    expect(result('π sin =', true)).toBe('0');
    expect(result('1 tan⁻¹ =')).toBe('45');
    expect(result('5 ! =')).toBe('120');
    expect(result('2 π =')).toBe(showNumber(2 * Math.PI, STYLE));
    expect(result('8 ʸ√ 3 =')).toBe('2');
    expect(result('8 logᵧ 2 =')).toBe('3');
    expect(result('3 10ˣ =')).toBe('1,000');
    expect(result('1 . 5 EE 3 =')).toBe('1,500');
    expect(result('1 EE 3 ± =')).toBe('0.001');
  });

  it('raises from the right, and a minus stays outside of a power', () => {
    expect(result('2 ^ 3 ^ 2 =')).toBe('512');
    expect(line('2 ^ 1 0')).toBe('2¹⁰');
  });

  it('says that there is no such number', () => {
    expect(result('1 ÷ 0 =')).toBe('Undefined');
    expect(result('4 ± √ =')).toBe('Undefined');
  });
});

describe('numbers', () => {
  it('are rounded for the eye only', () => {
    expect(showNumber(2 / 3, { places: 2, commas: true })).toBe('0.67');
    expect(showNumber(1234567.5, { places: 2, commas: false })).toBe('1234567.5');
    expect(showNumber(1e21, STYLE)).toBe('1e21');
  });

  it('are read from the clipboard', () => {
    expect(readNumber('−1,234.5')).toBe(-1234.5);
    expect(readNumber('1,234,567')).toBe(1234567);
    expect(readNumber('2,5')).toBe(2.5);
    expect(readNumber('abc')).toBeNull();
  });
});

describe('a stack', () => {
  const stack = (keys: string) =>
    lowered(keys.split(' ').reduce((made, key) => pressStack(made, key), NO_STACK));

  it('takes the two lowest numbers', () => {
    expect(stack('3 = 4 + 2 ×')).toEqual([14]);
    expect(stack('1 0 = 4 −')).toEqual([6]);
  });

  it('is turned, swapped and shortened', () => {
    expect(stack('1 = 2 = 3 swap')).toEqual([1, 3, 2]);
    expect(stack('1 = 2 = 3 up')).toEqual([2, 3, 1]);
    expect(stack('1 = 2 = 3 down')).toEqual([3, 1, 2]);
    expect(stack('1 = 2 = 3 drop')).toEqual([1, 2]);
    expect(stack('5 = =')).toEqual([5, 5]);
  });
});

describe('whole numbers', () => {
  const code = (keys: string, start: Code = NO_CODE) =>
    keys.split(' ').reduce<Code>((made, key) => pressCode(made, key) ?? made, start);
  const shown = (keys: string, base: Code['base'] = 10) =>
    showCode(code(keys, { ...NO_CODE, base }).value, base);

  it('drop what is behind the point', () => {
    expect(shown('9 9 ÷ 1 0 =')).toBe('9');
    expect(shown('2 + 3 × 4 =')).toBe('14');
  });

  it('work on bits', () => {
    expect(shown('F F AND 0 F =', 16)).toBe('F');
    expect(shown('1 X<<Y 8 =', 16)).toBe('100');
    expect(shown('0 NOT', 16)).toBe('FFFFFFFFFFFFFFFF');
    expect(shown('1 RoR', 16)).toBe('8000000000000000');
    expect(shown('1 2 3 4 flip₈', 16)).toBe('3412');
    expect(code('9', { ...NO_CODE, base: 8 }).value).toBe(0n);
    expect(turnBit(NO_CODE, 4).value).toBe(16n);
  });

  it('keep what is in brackets together', () => {
    expect(shown('2 × ( 3 + 4 ) =')).toBe('14');
    expect(shown('2 × ( 3 + 4 =')).toBe('14');
    expect(shown('( 2 + 3 ) × 4 =')).toBe('20');
  });

  it('stand one above the other when that is wished', () => {
    const stack = (keys: string) =>
      keys.split(' ').reduce<Code>((made, key) => pressCode(made, key, true) ?? made, NO_CODE);
    expect(stack('3 = 4 +').value).toBe(7n);
    expect(stack('3 = 4 + 2 ×').value).toBe(14n);
    expect(stack('1 = 2 = 3 down')).toMatchObject({ value: 2n, above: [3n, 1n] });
    expect(stack('1 = 2 = 3 swap')).toMatchObject({ value: 2n, above: [1n, 3n] });
    expect(stack('1 = 2 drop')).toMatchObject({ value: 1n, above: [] });
  });

  it('are not divided by zero, and do not outgrow their bits', () => {
    expect(pressCode(code('5 ÷ 0'), '=')).toBeNull();
    expect(shown('FF FF FF FF FF FF FF FF F', 16)).toBe('FFFFFFFFFFFFFFFF');
  });
});

describe('units', () => {
  const to = (value: number, kind: string, from: string, other: string) =>
    convertUnits(value, { kind, from, to: other }, null);

  it('convert both ways', () => {
    expect(to(1, 'Length', 'Miles', 'Kilometres')).toBeCloseTo(1.609344, 9);
    expect(to(100, 'Temperature', 'Celsius', 'Fahrenheit')).toBeCloseTo(212, 9);
    expect(to(32, 'Temperature', 'Fahrenheit', 'Kelvin')).toBeCloseTo(273.15, 9);
  });

  it('have a pair in each kind, and currencies only with rates', () => {
    for (const kind of KINDS) expect(pairOf(kind).from).not.toBe('');
    const rates = { at: 0, of: { USD: 1, EUR: 0.5, UAH: 40 } };
    const pair = { kind: 'Currency', from: 'EUR', to: 'UAH' };
    expect(convertUnits(2, pair, null)).toBeNull();
    expect(convertUnits(2, pair, rates)).toBe(160);
    expect(unitsOf('Currency', rates).map(({ id }) => id)).toEqual(['USD', 'EUR', 'UAH']);
  });
});
