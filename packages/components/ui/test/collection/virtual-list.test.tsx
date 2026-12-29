// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { KgxUiProvider, VirtualList, virtualRange } from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const numbers = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);
let root: Root;
let place: HTMLElement;
const render = (node: ReactNode) =>
  act(() =>
    root.render(
      <KgxUiProvider host={DOM_HOST_ADAPTER} contentHost={DOM_HOST_ADAPTER} mode="dark">
        {node}
      </KgxUiProvider>,
    ),
  );
const list = (count: number, more: Partial<Parameters<typeof VirtualList<string>>[0]> = {}) => (
  <VirtualList
    items={numbers(count)}
    getKey={String}
    rowHeight={40}
    overscan={1}
    renderItem={(item) => <button type="button">{item}</button>}
    {...more}
  />
);
const rows = () => [...place.querySelectorAll('button')].map(({ textContent }) => textContent);
const scroller = () => {
  let at = place.querySelector('[role="list"]')?.parentElement;
  while (at && !/auto|scroll/.test(at.style.overflowY + at.style.overflow)) at = at.parentElement;
  if (!at) throw new Error(place.innerHTML);
  return at;
};
const scroll = (top: number) =>
  act(() => {
    const at = scroller();
    at.scrollTop = top;
    at.dispatchEvent(new Event('scroll'));
  });

beforeEach(() => {
  place = document.createElement('div');
  document.body.append(place);
  root = createRoot(place);
});
afterEach(() => {
  act(() => root.unmount());
  place.remove();
});

describe('virtualRange', () => {
  it('has the rows in sight and some past the edges', () => {
    const at = (offset: number, count = 40) =>
      virtualRange({ count, offset, viewport: 360, stride: 90 });
    expect(at(0)).toEqual([0, 5]);
    expect(at(900)).toEqual([9, 15]);
    expect(at(0, 0)).toEqual([0, -1]);
    expect(at(0, 2)).toEqual([0, 1]);
  });

  it('still fills the view of a list that was scrolled and became shorter', () => {
    expect(virtualRange({ count: 6, offset: 9000, viewport: 360, stride: 90 })).toEqual([1, 5]);
    expect(virtualRange({ count: 1, offset: 9000, viewport: 360, stride: 90 })).toEqual([0, 0]);
  });
});

describe('VirtualList', () => {
  it('draws the rows in sight out of many, and others when it is scrolled', () => {
    render(list(1000));
    expect(rows()[0]).toBe('n0');
    expect(rows().length).toBeLessThan(20);
    expect(place.querySelector<HTMLElement>('[role="list"]')?.style.height).toBe('40000px');
    scroll(20_000);
    expect(rows()[0]).toBe('n499');
    expect(rows().length).toBeLessThan(20);
  });

  it('goes back to the top for another query', () => {
    render(list(1000, { resetKey: 'a' }));
    scroll(20_000);
    render(list(900, { resetKey: 'a' }));
    expect(rows()[0]).toBe('n499');
    render(list(900, { resetKey: 'b' }));
    expect(rows()[0]).toBe('n0');
  });

  it('keeps the row with the focus while it is scrolled away', () => {
    render(list(1000));
    const third = place.querySelectorAll('button')[2]!;
    act(() => third.focus());
    scroll(20_000);
    expect(rows().slice(0, 2)).toEqual(['n2', 'n499']);
    expect(document.activeElement).toBe(third);
    act(() => third.blur());
    expect(rows()[0]).toBe('n499');
  });

  it('asks for more once when its end comes near', () => {
    const onEndReached = vi.fn();
    render(list(100, { onEndReached }));
    expect(onEndReached).not.toHaveBeenCalled();
    scroll(3600);
    scroll(3500);
    expect(onEndReached).toHaveBeenCalledTimes(1);
    render(list(105, { onEndReached }));
    scroll(4000);
    expect(onEndReached).toHaveBeenCalledTimes(2);
  });
});
