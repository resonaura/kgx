/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Desktop, type DesktopShell, type ShellState } from '../src/index.js';
import { createMockSystem } from '../src/mocks/index.js';
import { useShellSelector } from '../src/view/context.js';
import { screen } from './fixtures/screen.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function open() {
  const select = vi.fn((state: ShellState) => state.desktop.focused);
  function Program() {
    return <span>{useShellSelector(select)}</span>;
  }
  const system = createMockSystem({ startMs: 0, content: () => <Program /> });
  const gripOf = vi.fn(system.ports.windows.gripOf);
  const ports = { ...system.ports, windows: { ...system.ports.windows, gripOf } };
  const frame = { x: 0, y: 0, width: 1280, height: 800 };
  const ref = React.createRef<DesktopShell>();
  const page = screen(
    <Desktop
      ports={ports}
      screens={[{ id: 'main', frame, scale: 1 }]}
      onShell={(shell) => {
        ref.current = shell;
      }}
    />,
  );
  const shell = ref.current;
  if (!shell) throw new Error('missing desktop');
  act(() => {
    for (const app of ['photos', 'settings', 'notes']) shell.open(app);
    vi.advanceTimersByTime(50);
  });
  const [back, middle, front] = shell.state().desktop.order;
  if (back === undefined || middle === undefined || front === undefined)
    throw new Error('missing windows');
  const node = (id: number) => {
    const element = page.all(`[data-window="${id}"]`)[0];
    if (!element) throw new Error('missing window');
    return element;
  };
  return { page, shell, select, gripOf, compositor: system.compositor, back, middle, front, node };
}

it('raises the back window while keeping the frame between it and the front one', () => {
  const { page, shell, gripOf, back, middle, front, node } = open();
  const layer = node(middle).parentElement?.parentElement;
  expect(layer?.style.zIndex).toBe('4');
  gripOf.mockClear();
  act(() => shell.open('photos'));
  expect(shell.state().desktop.focused).toBe(back);
  expect(layer?.style.zIndex).toBe('2');
  expect(node(back).parentElement?.parentElement?.style.zIndex).toBe('6');
  expect(gripOf).toHaveBeenCalledWith(front);
  expect(gripOf).toHaveBeenCalledWith(back);
  expect(gripOf).not.toHaveBeenCalledWith(middle);
  page.close();
});

it('skips calm selectors during live motion but follows snap previews and the drop', () => {
  const { page, shell, select, front } = open();
  const from = { x: 600, y: 200 };
  const send = (phase: 'start' | 'move' | 'end', x: number) =>
    act(() => shell.drag(front, { phase, from, to: { x, y: 200 }, alt: false, free: false }));
  send('start', 605);
  select.mockClear();
  for (let x = 610; x < 640; x++) send('move', x);
  expect(select).not.toHaveBeenCalled();
  send('move', 0);
  expect(select).toHaveBeenCalled();
  expect(page.all('[data-kgx-kind="snap-preview"]')).toHaveLength(1);
  select.mockClear();
  send('end', 0);
  expect(select).toHaveBeenCalled();
  expect(page.all('[data-kgx-kind="snap-preview"]')).toHaveLength(0);
  page.close();
});

it('keeps equal glass regions stable and updates only the changed window', () => {
  const { page, compositor, gripOf, middle, front, node } = open();
  const part = { x: 0, y: 0, width: 120, height: 200 };
  const change = (width: number) =>
    act(() => compositor.change(middle, { backdrop: [{ ...part, width }] }));
  const width = () =>
    node(middle).querySelector<HTMLElement>('[data-kgx-kind="window-backdrop"]')?.style.width;
  change(120);
  expect(width()).toBe('120px');
  gripOf.mockClear();
  change(120);
  expect(gripOf).not.toHaveBeenCalled();
  change(150);
  expect(width()).toBe('150px');
  expect(gripOf).not.toHaveBeenCalledWith(front);
  act(() => compositor.change(middle, { backdrop: [] }));
  expect(width()).toBeUndefined();
  page.close();
});

it('uses the wallpaper for inactive vibrancy and restores the live backdrop on focus', () => {
  const { compositor, front, back, shell, page, node } = open();
  const area = { x: 0, y: 0, width: 90, height: 120 };
  act(() => {
    for (const id of [front, back]) compositor.change(id, { backdrop: [area] });
  });
  const style = (id: number) =>
    node(id).querySelector<HTMLElement>('[data-kgx-kind="window-backdrop"]')?.style;
  expect(style(front)?.backdropFilter).toContain('blur(');
  expect(style(back)?.backdropFilter).toBeFalsy();
  expect(style(back)?.cssText).toContain('linear-gradient');
  act(() => shell.open('photos'));
  expect(style(back)?.backdropFilter).toContain('blur(');
  expect(style(front)?.backdropFilter).toBeFalsy();
  act(() => shell.wish({ material: 'solid' }));
  expect(style(front)?.cssText).not.toContain('linear-gradient');
  page.close();
});

it('holds the glass through a missing client update only during the drag', () => {
  const { compositor, front, shell, page, node } = open();
  const from = { x: 600, y: 200 };
  const glass = () => node(front).querySelector('[data-kgx-kind="window-backdrop"]');
  const drag = (phase: 'start' | 'end') =>
    act(() => shell.drag(front, { phase, from, to: { x: 630, y: 220 }, alt: false, free: true }));
  act(() => compositor.change(front, { backdrop: [{ x: 0, y: 0, width: 100, height: 180 }] }));
  expect(glass()).toBeTruthy();
  drag('start');
  act(() => compositor.change(front, { backdrop: [] }));
  expect(glass()).toBeTruthy();
  drag('end');
  expect(glass()).toBeNull();
  page.close();
});
