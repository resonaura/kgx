// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  sharedPlaceWidth,
  useRailScroll,
  type RailScroll,
} from '../../src/primitives/kit/rail/scroll.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

it('scrolls only when the choices still do not fit, and brings the chosen one into view', () => {
  vi.useFakeTimers();
  const root = createRoot(document.createElement('div'));
  let rail: RailScroll | undefined;
  const bar = document.createElement('div');
  const chosen = document.createElement('button');
  const scrollTo = vi.fn();
  Object.defineProperties(bar, {
    clientWidth: { value: 200 },
    scrollWidth: { value: 480 },
    scrollTo: { value: scrollTo },
  });
  bar.getBoundingClientRect = () => new DOMRect(0, 0, 200, 32);
  chosen.getBoundingClientRect = () => new DOMRect(360, 0, 120, 32);
  bar.append(chosen);
  function Probe({ available }: { readonly available: number }) {
    rail = useRailScroll({ needed: 480, available, selectedIndex: 3, reducedMotion: true });
    React.useLayoutEffect(() => {
      if (!rail) return;
      rail.railRef.current = bar;
      rail.selectedRef.current = chosen;
    });
    return null;
  }
  act(() => root.render(<Probe available={500} />));
  expect(rail?.active).toBe(false);
  // A bar as wide as its words hears of a wider word a moment before its own new width.
  act(() => root.render(<Probe available={200} />));
  act(() => void vi.advanceTimersByTime(20));
  act(() => root.render(<Probe available={500} />));
  act(() => void vi.advanceTimersByTime(200));
  expect(rail?.active).toBe(false);
  act(() => root.render(<Probe available={200} />));
  expect(rail?.active).toBe(false);
  act(() => void vi.advanceTimersByTime(200));
  expect(rail?.active).toBe(true);
  expect(scrollTo.mock.calls.length + bar.scrollLeft).toBeGreaterThan(0);
  act(() => root.unmount());
  vi.useRealTimers();
});

it('shares a bar equally until places get too narrow, then shows half of the next one', () => {
  expect(sharedPlaceWidth(350, 5)).toBe(70);
  const place = sharedPlaceWidth(282, 7);
  expect(place).toBeGreaterThanOrEqual(60);
  expect((282 / place) % 1).toBeCloseTo(0.5);
});
