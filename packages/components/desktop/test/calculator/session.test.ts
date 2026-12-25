/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../src/mocks/index.js';
import { openCalculator } from '../../src/programs/calculator/index.js';
import { pressCalculatorKey } from '../../src/programs/calculator/menus.js';
import type { CalculatorHost } from '../../src/programs/calculator/session.js';

const host = (more: Partial<CalculatorHost> = {}): CalculatorHost => ({
  copy: vi.fn(),
  paste: async () => '',
  ...more,
});
const key = (name: string, more = {}) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  target: null,
  currentTarget: null,
  preventDefault: () => undefined,
  stopPropagation: () => undefined,
  ...more,
});

describe('the calculator', () => {
  it('counts what is typed and keeps it for the next time', async () => {
    const store = createMemoryStore();
    const session = await openCalculator(host(), store);
    for (const one of ['1', '+', '2', '*', '3', 'Enter']) pressCalculatorKey(session, key(one));
    expect(session.text.large).toBe('7');
    expect(session.state.past).toMatchObject([{ value: 7 }]);
    session.formulas.write(1, 'z = a x y');
    session.formulas.slide('a', 2.5);
    await session.end();

    const again = await openCalculator(host(), store);
    expect(again.state.past).toMatchObject([{ value: 7 }]);
    expect(again.formulas.lines).toEqual([{ id: 1, text: 'z = a x y', hidden: false }]);
    expect(again.formulas.answers[0]).toMatchObject({ free: ['a'], answer: { kind: 'curve' } });
    expect(again.state.sliders).toEqual({ a: 2.5 });
    await again.end();
  });

  it('has a stack for numbers and for bits', async () => {
    const session = await openCalculator(host(), createMemoryStore());
    session.turnStacked();
    for (const one of ['9', 'Enter', '4', '-']) pressCalculatorKey(session, key(one));
    expect(session.text.large).toBe('5');
    session.turnTo('programmer');
    for (const one of ['3', '+']) pressCalculatorKey(session, key(one));
    expect(session.text.large).toBe('8');
    expect(session.above).toEqual([]);
    await session.end();
  });

  it('leaves the keys to the lines while formulas are written', async () => {
    const session = await openCalculator(host(), createMemoryStore());
    expect(pressCalculatorKey(session, key('4', { metaKey: true }))).toBe(true);
    expect(session.state.mode).toBe('formulas');
    expect(pressCalculatorKey(session, key('5'))).toBe(false);
    expect(pressCalculatorKey(session, key('z', { metaKey: true }))).toBe(false);
    const { formulas } = session;
    const second = formulas.add(1, 'x');
    expect(formulas.remove(second)).toBe(1);
    expect(formulas.remove(1)).toBe(1);
    expect(formulas.lines).toHaveLength(1);
    await session.end();
  });

  it('asks for the worth of money only when a line is about it', async () => {
    const rates = vi.fn(async () => ({ at: 0, of: { USD: 1, EUR: 0.5 } }));
    const session = await openCalculator(host({ rates }), createMemoryStore());
    session.turnTo('formulas');
    session.formulas.write(1, '5 km in miles');
    expect(rates).not.toHaveBeenCalled();
    session.formulas.write(1, '10 USD in EUR');
    await vi.waitFor(() =>
      expect(session.formulas.answers[0]?.answer).toMatchObject({ value: 5, sign: 'EUR' }),
    );
    expect(rates).toHaveBeenCalledTimes(1);
    await session.end();
  });
});
