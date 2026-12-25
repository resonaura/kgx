/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../src/mocks/index.js';
import {
  CalculatorApp,
  openCalculator,
  type CalculatorSession,
} from '../../src/programs/calculator/index.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen | undefined;
let session: CalculatorSession | undefined;
afterEach(async () => {
  page?.close();
  await session?.end();
});

async function open() {
  const copy = vi.fn();
  const resize = vi.fn();
  session = await openCalculator({ copy, paste: async () => '' }, createMemoryStore());
  const window = { id: 1, width: 780, height: 500, active: true, resize };
  page = screen(<CalculatorApp session={session} window={window} />);
  return { page, session, copy, resize };
}
const press = (on: Screen, ...names: readonly string[]): void =>
  names.forEach((name) => on.click(on.named(name)));

describe('the window of the calculator', () => {
  it('counts by its keys, which have names', async () => {
    const { page: on } = await open();
    press(on, '7', 'Multiply', '6', 'Equals');
    expect(on.named('42', 'status')).toBeDefined();
  });

  it('is as large as what is in it', async () => {
    const { session: own, resize } = await open();
    expect(resize).not.toHaveBeenCalled();
    act(() => own.turnTo('scientific'));
    expect(resize).toHaveBeenLastCalledWith({ width: 674, height: 408 });
    act(() => own.turnHistory());
    expect(resize).toHaveBeenLastCalledWith({ width: 894, height: 408 });
  });

  it('draws flat and solid graphs, and says what a line comes to', async () => {
    const { page: on, session: own, copy } = await open();
    act(() => own.turnTo('formulas'));
    press(on, 'y = ax² − 4');
    expect(on.named('a')).toBeDefined();
    expect(on.all('[data-kgx-kind="calculator-graph"]')).toHaveLength(1);
    act(() => own.formulas.write(1, 'x² + y² + z² = 9'));
    expect(on.all('[data-kgx-kind="calculator-solid"]')).toHaveLength(1);
    act(() => own.formulas.write(1, '2x + 3 = 7'));
    press(on, 'Copy x = 2');
    expect(copy).toHaveBeenCalledWith('x = 2');
  });

  it('leaves the top of a graph to the window', async () => {
    const { page: on, session: own } = await open();
    act(() => own.turnTo('formulas'));
    act(() => own.formulas.write(1, 'x'));
    const [graph] = on.all('[data-kgx-kind="calculator-graph"]');
    if (!graph) throw new Error('There is no graph.');
    const drawn = (): string => graph.innerHTML;
    const drag = (top: number): void => {
      on.pointer(graph, 'pointerdown', 100, top);
      on.pointer(graph, 'pointermove', 160, top + 30);
      on.pointer(graph, 'pointerup', 160, top + 30);
      on.pointer(graph, 'pointerout', 900, 900);
    };
    const first = drawn();
    drag(20);
    expect(drawn()).toBe(first);
    drag(200);
    expect(drawn()).not.toBe(first);
  });
});
