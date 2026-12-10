// @vitest-environment happy-dom
/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PresenceGrid } from '../../src/web/index.js';
import { mount, setReducedMotion } from './mount.js';

const grid = (keys: readonly string[]) => (
  <PresenceGrid className="tiles">
    {keys.map((id) => (
      <button key={id} type="button">
        {id}
      </button>
    ))}
  </PresenceGrid>
);
const items = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-presence-key]')];
const labels = (root: ParentNode) => items(root).map((node) => node.textContent);
const item = (root: ParentNode, id: string) =>
  items(root).find((node) => node.textContent === id) ?? null;

afterEach(() => {
  setReducedMotion(false);
  document.body.replaceChildren();
});

describe('PresenceGrid', () => {
  it('wraps each keyed child and keeps the caller grid class', () => {
    const { container } = mount(grid(['a', 'b', 'c']));
    const root = container.querySelector<HTMLElement>('[data-haus-kind="presence-grid"]');
    expect(root?.className).toBe('tiles');
    expect(root?.style.position).toBe('relative');
    expect(labels(container)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a removed child as an inert, hidden, floating layer while it fades', () => {
    const { container, rerender } = mount(grid(['a', 'b', 'c']));
    rerender(grid(['a', 'c']));
    const leaving = item(container, 'b');
    expect(leaving?.dataset.leaving).toBe('');
    expect(leaving?.hasAttribute('inert')).toBe(true);
    expect(leaving?.getAttribute('aria-hidden')).toBe('true');
    expect(leaving?.style.position).toBe('absolute');
    expect(leaving?.style.pointerEvents).toBe('none');
    expect(leaving?.style.left).toBe('0px');
  });

  it('drops the floating geometry when a leaving child comes back', () => {
    const { container, rerender } = mount(grid(['a', 'b', 'c']));
    rerender(grid(['a', 'c']));
    rerender(grid(['a', 'b', 'c']));
    const back = item(container, 'b');
    expect(back?.dataset.leaving).toBeUndefined();
    expect(back?.style.left).toBe('');
    expect(back?.style.width).toBe('');
    expect(back?.style.position).toBe('');
    expect(back?.style.minWidth).toBe('0px');
  });

  it('removes a child at once under reduced motion', () => {
    setReducedMotion(true);
    const { container, rerender } = mount(grid(['a', 'b', 'c']));
    rerender(grid(['a', 'c']));
    expect(labels(container)).toEqual(['a', 'c']);
  });

  it('moves focus out of a removed child to the first remaining one', () => {
    setReducedMotion(true);
    const { container, rerender } = mount(grid(['a', 'b', 'c']));
    act(() => item(container, 'b')?.querySelector('button')?.focus());
    rerender(grid(['a', 'c']));
    expect(document.activeElement?.textContent).toBe('a');
  });
});
