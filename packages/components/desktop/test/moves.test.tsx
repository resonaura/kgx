/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { snapWindow } from '@kgx/spaces';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesktopShell } from '../src/index.js';
import { MockDesktop } from '../src/mocks/index.js';
import { screen } from './fixtures/screen.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const frame = { x: 0, y: 0, width: 1280, height: 800 };
const from = { x: 600, y: 200 };

function open() {
  let made: DesktopShell | null = null;
  const commits = vi.fn();
  const page = screen(
    <React.Profiler id="desktop" onRender={commits}>
      <MockDesktop
        startMs={0}
        screens={[{ id: 'main', frame, scale: 1 }]}
        onReady={(shell) => {
          made = shell;
        }}
      />
    </React.Profiler>,
  );
  const shell = made as DesktopShell | null;
  if (!shell) throw new Error('the desktop is not there');
  act(() => {
    shell.open('notes');
    vi.advanceTimersByTime(1);
  });
  const id = shell.state().desktop.focused ?? -1;
  const drag = (phase: 'start' | 'move' | 'end' | 'cancel', x: number, y: number): void =>
    act(() => shell.drag(id, { phase, from, to: { x, y }, alt: false, free: false }));
  const place = () => shell.state().desktop.windows[id]?.rect ?? frame;
  const box = (): HTMLElement => {
    const found = document.querySelector('[data-kgx-kind="window-frame"]');
    if (!(found instanceof HTMLElement)) throw new Error('the window is not there');
    return found;
  };
  const fill = (): void => act(() => shell.act((state) => snapWindow(state, id, 'left')));
  return { page, commits, drag, place, box, fill };
}

it('takes the window along with the hand without a render', () => {
  const { page, commits, drag, place, box } = open();
  drag('start', 603, 200);
  drag('move', 610, 200);
  commits.mockClear();
  for (let step = 1; step <= 20; step += 1) drag('move', 610 + step, 200 + step);
  expect(commits).not.toHaveBeenCalled();
  // The frame's inset is committed only on drop. While held, the layer translates the difference.
  const dx = place().x - parseFloat(box().style.left);
  const dy = place().y - parseFloat(box().style.top);
  expect(box().style.transform).toBe(`translate3d(${dx}px, ${dy}px, 0)`);
  drag('end', 630, 220);
  expect(box().style.left).toBe(`${place().x}px`);
  expect(box().style.top).toBe(`${place().y}px`);
  expect(box().style.transform).toBe('');
  page.close();
});

it('puts the window back when the drag is given up', () => {
  const { page, drag, place, box } = open();
  const before = box().style.transform;
  const { x, y } = place();
  drag('start', 603, 200);
  drag('move', 680, 260);
  expect(box().style.transform).not.toBe(before);
  drag('cancel', 680, 260);
  expect(place()).toMatchObject({ x, y });
  expect(box().style.transform).toBe(before);
  page.close();
});

it('takes a window out of its zone without a render for each step', () => {
  const { page, commits, drag, place, box, fill } = open();
  fill();
  act(() => vi.advanceTimersByTime(1000));
  const zone = place();
  drag('start', 600, 200);
  drag('move', 610, 300);
  expect(place().width).not.toBe(zone.width);
  commits.mockClear();
  for (let step = 1; step <= 20; step += 1) drag('move', 610 + step, 300 + step);
  expect(commits).not.toHaveBeenCalled();
  const dx = place().x - parseFloat(box().style.left);
  expect(box().style.transform).toContain(`translate3d(${dx}px`);
  drag('end', 630, 320);
  expect(box().style.left).toBe(`${place().x}px`);
  expect(box().style.transform).toBe('');
  page.close();
});
