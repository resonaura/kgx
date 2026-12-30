// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorePort } from '../../src/core/ports.js';
import { createValue } from '../../src/core/value.js';
import {
  makeMain,
  moveDisplay,
  shared,
  type Display,
  type DisplaysState,
} from '../../src/displays/arrange.js';
import { DisplaysArrangement } from '../../src/displays/page.js';
import { createPageDisplays } from '../../src/mocks/index.js';
import { screen } from '../fixtures/screen.js';

const display = (id: string, x: number, y: number, width = 1000, height = 600): Display => ({
  id,
  frame: { x, y, width, height },
  scale: 2,
});
const PAIR = [display('a', 0, 0), display('b', 1000, 0, 800, 500)];
const places = (displays: readonly Display[]) =>
  Object.fromEntries(displays.map(({ id, frame }) => [id, [frame.x, frame.y]]));
const together = (displays: readonly Display[]) =>
  displays.every(({ id, frame }) =>
    displays.some((other) => other.id !== id && shared(other.frame, frame) > 0),
  );

it('puts a display at the nearest edge, in line with it when that is near', () => {
  expect(places(moveDisplay(PAIR, 'b', { x: -900, y: 20 }))).toEqual({ a: [0, 0], b: [-800, 0] });
  expect(places(moveDisplay(PAIR, 'b', { x: 100, y: -700 }))).toEqual({
    a: [0, 0],
    b: [100, -500],
  });
  // Dropped in the middle of the other, or far away, it still stands beside it.
  for (const to of [
    { x: 300, y: 200 },
    { x: 9000, y: 9000 },
    { x: -4000, y: 0 },
  ]) {
    const [a, b] = moveDisplay(PAIR, 'b', to);
    expect(shared(a!.frame, b!.frame)).toBeGreaterThanOrEqual(80);
  }
});

it('keeps the main display at zero and all of them together', () => {
  const moved = moveDisplay(PAIR, 'a', { x: 1900, y: 0 });
  expect(places(moved)).toEqual({ a: [0, 0], b: [-800, 0] });
  const three = [...PAIR, display('c', 1800, 0)];
  const without = moveDisplay(three, 'b', { x: 0, y: 700 });
  expect(together(without)).toBe(true);
  expect(moveDisplay([PAIR[0]!], 'a', { x: 5, y: 5 })).toEqual([PAIR[0]]);
  expect(places(makeMain(PAIR, 'b'))).toEqual({ b: [0, 0], a: [-1000, 0] });
  expect(makeMain(PAIR, 'a')).toBe(PAIR);
  expect(makeMain(PAIR, 'nobody')).toBe(PAIR);
});

it('really moves the displays of the page, and remembers where they stood', () => {
  let saved: string | null = null;
  const store: StorePort = { load: () => saved, save: (text) => void (saved = text) };
  const { port, layout } = createPageDisplays(PAIR, store);
  const beside = layout(1800, 600);
  expect(beside.map(({ frame }) => frame)).toEqual([
    { x: 0, y: 0, width: 996, height: 600 },
    { x: 1004, y: 0, width: 796, height: 496 },
  ]);
  port.arrange(moveDisplay(port.state().displays, 'b', { x: -900, y: 0 }));
  expect(layout(1800, 600).map(({ id, frame }) => [id, frame.x])).toEqual([
    ['a', 804],
    ['b', 0],
  ]);
  port.setMain('b');
  expect(layout(1800, 600)[0]?.id).toBe('b');
  const again = createPageDisplays(PAIR, store);
  expect(places(again.port.state().displays)).toEqual(places(port.state().displays));
  saved = '[{"id":"a"},7]';
  expect(createPageDisplays(PAIR, store).port.state().displays).toBe(PAIR);
  saved = '{';
  expect(createPageDisplays(PAIR, store).port.state().displays).toBe(PAIR);
});

it('moves a display by the keys, in line with the middle of the other', () => {
  const { port } = createPageDisplays(PAIR);
  const page = screen(<DisplaysArrangement port={port} />);
  const second = () => page.named('Display 2', 'option');
  act(
    () =>
      void second().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      ),
  );
  expect(places(port.state().displays).b).toEqual([1000, 50]);
  expect(page.root.textContent).toContain('800 × 500');
  expect(page.root.textContent).toContain('1600 × 1000');
  page.close();
});

it('has nothing to arrange where there is one display', () => {
  const page = screen(<DisplaysArrangement port={createPageDisplays([PAIR[0]!]).port} />);
  expect(page.root.querySelector('[data-kgx-kind="displays-board"]')).toBeNull();
  expect(page.root.textContent).not.toContain('Main Display');
  page.close();
});

it('changes the picture of the chosen display where the host can', () => {
  const change = vi.fn();
  const { port } = createPageDisplays([
    {
      ...PAIR[0]!,
      scales: [1, 1.5, 2],
      mode: { width: 2000, height: 1200, refresh: 59_940 },
      modes: [
        { width: 1280, height: 720, refresh: 60_000 },
        { width: 2000, height: 1200, refresh: 59_940 },
      ],
    },
  ]);
  const page = screen(<DisplaysArrangement port={{ ...port, change }} />);
  const text = page.root.textContent ?? '';
  for (const shown of ['200%', '2000 × 1200, 59.94 Hz', 'Standard']) expect(text).toContain(shown);
  page.close();
  const { change: _, ...fixed } = port;
  const plain = screen(<DisplaysArrangement port={fixed} />);
  expect(plain.root.textContent).not.toContain('Rotation');
  plain.close();
});

describe('a new resolution', () => {
  const small = { width: 1280, height: 720, refresh: 60_000 };
  const large = { width: 2000, height: 1200, refresh: 60_000 };
  const begin = (accepts = true) => {
    const first: Display = { ...PAIR[0]!, mode: large, modes: [small, large], scales: [2] };
    const value = createValue<DisplaysState>({ displays: [first] });
    const arrange = vi.fn((displays: readonly Display[]) => value.set(() => ({ displays })));
    const page = screen(
      <DisplaysArrangement
        port={{
          ...value,
          arrange,
          setMain: () => undefined,
          change: (_, change) => {
            if (accepts)
              value.set(({ displays }) => ({ displays: [{ ...displays[0]!, ...change }] }));
          },
        }}
      />,
    );
    page.click(page.named('Resolution', 'combobox'));
    const choice = page
      .all('button[role="option"]')
      .find(({ textContent }) => textContent?.includes('1280 × 720'));
    page.click(choice!);
    const asked = () => document.body.textContent?.includes('Keep this resolution?') ?? false;
    return { page, value, arrange, first, asked };
  };
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('stays when the person says so', () => {
    const { page, value, arrange, asked } = begin();
    expect(asked()).toBe(true);
    page.click(page.named('Keep', 'button'));
    wait(60_000);
    page.close();
    expect(asked()).toBe(false);
    expect(value.state().displays[0]?.mode).toEqual(small);
    expect(arrange).not.toHaveBeenCalled();
  });

  it('goes when nobody answers, or the page is left', () => {
    const { page, value, arrange, first, asked } = begin();
    wait(14_000);
    expect(value.state().displays[0]?.mode).toEqual(small);
    wait(1000);
    expect(value.state().displays).toEqual([first]);
    expect(asked()).toBe(false);
    page.close();
    expect(arrange).toHaveBeenCalledOnce();
    const left = begin();
    left.page.close();
    expect(left.value.state().displays).toEqual([left.first]);
  });

  it('is no question when the display did not take it', () => {
    const { page, asked } = begin(false);
    expect(asked()).toBe(false);
    page.close();
  });
});
