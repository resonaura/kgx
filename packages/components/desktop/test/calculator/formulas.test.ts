/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { answer } from '../../src/programs/calculator/formulas/lines.js';
import {
  FIRST_VIEW,
  pathAround,
  pathOf,
  stepOf,
  ticks,
  toPlane,
  zoom,
} from '../../src/programs/calculator/formulas/plot.js';
import { marksOf } from '../../src/programs/calculator/formulas/work.js';

const answers = (...lines: string[]) => answer(lines).map((one) => one.answer);
const number = (...lines: string[]) => {
  const last = answers(...lines).at(-1);
  return last?.kind === 'number' ? last.value : last;
};
const roots = (line: string) => {
  const [found] = answers(line);
  return found?.kind === 'roots' ? found.roots : found;
};
const curve = (...lines: string[]) => {
  const last = answers(...lines).at(-1);
  if (last?.kind !== 'curve') throw new Error(JSON.stringify(last));
  return last.curve;
};

describe('a line with a formula', () => {
  it('is counted as it is written on paper', () => {
    expect(number('2 + 3 * 4')).toBe(14);
    expect(number('2(3 + 4)')).toBe(14);
    expect(number('-3^2')).toBe(-9);
    expect(number('2^-1')).toBe(0.5);
    expect(number('2^3^2')).toBe(512);
    expect(number('√16 + 3²')).toBe(13);
    expect(number('|2 - 5|')).toBe(3);
    expect(number('5!')).toBe(120);
    expect(number('sin(90°)')).toBe(1);
    expect(number('sin²(1) + cos²(1)')).toBeCloseTo(1, 12);
    expect(number('log(1000)')).toBeCloseTo(3, 12);
    expect(number('log(8, 2)')).toBeCloseTo(3, 12);
    expect(number('max(1, 7, 3)')).toBe(7);
    expect(number('1,200 * 2')).toBe(2400);
    expect(number('17 mod 5')).toBe(2);
  });

  it('knows shares', () => {
    expect(number('200 + 15%')).toBeCloseTo(230, 9);
    expect(number('200 - 15%')).toBeCloseTo(170, 9);
    expect(number('15% * 200')).toBeCloseTo(30, 9);
  });

  it('knows what the lines above have named', () => {
    expect(number('rent = 1200', 'food = 300', 'rent + food')).toBe(1500);
    expect(number('Rent: 1200', 'Food: 300', 'total')).toBe(1500);
    expect(number('6 * 7', 'ans / 2')).toBe(21);
    expect(number('f(x) = x^2 + 1', 'f(3)')).toBe(10);
    expect(number('g(t) = 2t', 'g(4)')).toBe(8);
  });

  it('converts units', () => {
    expect(number('5 km in m')).toBe(5000);
    expect(number('1 mile to kilometers')).toBeCloseTo(1.609344, 9);
    expect(number('(1 + 2) kg in g')).toBeCloseTo(3000, 9);
    expect(number('100 c to f')).toBeCloseTo(212, 9);
  });

  it('solves an equation', () => {
    expect(roots('2x + 3 = 7')).toEqual([2]);
    expect(roots('x^2 = 4')).toEqual([-2, 2]);
    expect(roots('x^2 - 2x + 1 = 0')).toEqual([1]);
    expect(roots('x^2 = -1')).toEqual([]);
    expect(roots('1/x = 0')).toEqual([]);
    expect(roots('3x = 30000')).toEqual([10000]);
    expect(roots('5a - 10 = 0')).toEqual([2]);
    expect(answers('2 + 2 = 5')[0]).toEqual({ kind: 'truth', yes: false });
  });

  it('says in words what is wrong', () => {
    expect(answers('rent * 2')[0]).toEqual({
      kind: 'problem',
      said: { text: '“{name}” is not known yet', values: { name: 'rent' } },
    });
    expect(answers('2 +')[0]).toEqual({
      kind: 'problem',
      said: { text: 'Something is missing at the end' },
    });
    expect(answers('sin(1, 2)')[0]?.kind).toBe('problem');
    expect(answers('('.repeat(500))[0]?.kind).toBe('problem');
    expect(answers('', '# a note')).toEqual([{ kind: 'none' }, { kind: 'none' }]);
  });
});

describe('a curve', () => {
  it('is what has an x, with or without a name', () => {
    for (const line of ['x^2', 'y = x^2', 'f(x) = x^2', 'h = x^2']) {
      const made = curve(line);
      expect(made.kind === 'line' && made.work(3)).toBe(9);
    }
    expect(curve('x^2 + y^2 = 4').kind).toBe('around');
  });

  it('gives letters without a number a slider', () => {
    const [made] = answer(['y = ax + b'], { a: 3 });
    expect(made?.free).toEqual(['a', 'b']);
    expect(
      made?.answer.kind === 'curve' &&
        made.answer.curve.kind === 'line' &&
        made.answer.curve.work(2),
    ).toBe(7);
    expect(answer(['a = 2', 'y = ax'])[1]?.free).toEqual([]);
  });

  it('is cut where it jumps, and not where it is steep', () => {
    const size = { width: 400, height: 300 };
    const pieces = (work: (x: number) => number) =>
      pathOf(work, FIRST_VIEW, size).split('M').length - 1;
    expect(pieces((x) => x * x)).toBe(1);
    expect(pieces((x) => 1 / x)).toBe(2);
    expect(pathOf(() => NaN, FIRST_VIEW, size)).toBe('');
    const around = curve('x^2 + y^2 = 4');
    if (around.kind !== 'around') throw new Error('no circle');
    expect(pathAround(around.work, FIRST_VIEW, size).length).toBeGreaterThan(200);
  });

  it('is marked where it is nought and where it turns', () => {
    expect(marksOf((x) => x * x - 4, -10, 10)).toEqual([
      { x: -2, y: 0, what: 'zero' },
      { x: 2, y: 0, what: 'zero' },
      { x: 0, y: -4, what: 'turn' },
    ]);
    expect(marksOf(() => 3, -10, 10)).toEqual([]);
  });

  it('stays under the pointer while it grows', () => {
    const size = { width: 400, height: 300 };
    const before = toPlane(FIRST_VIEW, size, 90, 40);
    const after = toPlane(zoom(FIRST_VIEW, size, 0.5, 90, 40), size, 90, 40);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(stepOf(0.05)).toBe(5);
    expect(ticks(-0.25, 0.25, 0.1)).toEqual([-0.2, -0.1, 0, 0.1, 0.2]);
  });
});
