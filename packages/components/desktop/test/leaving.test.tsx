/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelWindow } from '@kgx/spaces';
import {
  CLOSE_LEAVE_MS,
  MINIMIZE_LEAVE_MS,
  useLeaving,
  useRestoringFromDock,
  type LeavingWindow,
} from '../src/view/leaving.js';

const win = (id: number, minimized = false): ModelWindow => {
  const rect = { x: 40, y: 40, width: 600, height: 400 };
  return {
    id,
    app: `app-${id}`,
    title: `Window ${id}`,
    space: 'main',
    rect,
    free: rect,
    limits: { minWidth: 200, minHeight: 150 },
    floating: false,
    minimized,
    resizable: true,
    zone: null,
  };
};

describe('useLeaving window exit retention', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retains closed windows for close animation and keeps independent timers per window', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    let latest: ReadonlyMap<number, LeavingWindow> = new Map();

    function Probe({
      windows,
      order,
    }: {
      readonly windows: Readonly<Record<number, ModelWindow>>;
      readonly order: readonly number[];
    }) {
      latest = useLeaving(windows, order);
      return null;
    }

    const w1 = win(1);
    const w2 = win(2);
    const w3 = win(3);

    act(() => {
      root.render(<Probe windows={{ 1: w1, 2: w2, 3: w3 }} order={[1, 2, 3]} />);
    });
    expect(latest.size).toBe(0);

    // Close window 1.
    act(() => {
      root.render(<Probe windows={{ 2: w2, 3: w3 }} order={[2, 3]} />);
    });
    expect(latest.get(1)?.kind).toBe('close');
    expect(latest.get(1)?.z).toBe(2);

    // 100ms later, minimize window 2.
    act(() => {
      vi.advanceTimersByTime(100);
      root.render(<Probe windows={{ 2: { ...w2, minimized: true }, 3: w3 }} order={[2, 3]} />);
    });
    expect(latest.get(1)?.kind).toBe('close');
    expect(latest.get(2)?.kind).toBe('dock');

    // After CLOSE_LEAVE_MS for window 1, only window 1 unmounts; window 2 keeps animating to dock.
    act(() => {
      vi.advanceTimersByTime(CLOSE_LEAVE_MS - 100);
    });
    expect(latest.has(1)).toBe(false);
    expect(latest.get(2)?.kind).toBe('dock');

    // Window 2 finishes its dock animation on its own timer.
    act(() => {
      vi.advanceTimersByTime(MINIMIZE_LEAVE_MS);
    });
    expect(latest.size).toBe(0);

    act(() => {
      root.unmount();
    });
  });

  it('retains minimized windows synchronously during render and reports restored ids', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const seen: Array<{ leaving: readonly number[]; restored: readonly number[] }> = [];

    function Probe({
      windows,
      order,
    }: {
      readonly windows: Readonly<Record<number, ModelWindow>>;
      readonly order: readonly number[];
    }) {
      const leaving = useLeaving(windows, order);
      const restored = useRestoringFromDock(windows);
      seen.push({ leaving: [...leaving.keys()], restored: [...restored] });
      return null;
    }

    const w1 = win(1, false);
    act(() => {
      root.render(<Probe windows={{ 1: w1 }} order={[1]} />);
    });
    act(() => {
      root.render(<Probe windows={{ 1: { ...w1, minimized: true } }} order={[1]} />);
    });
    // The VERY render that flips minimized=true must already include window 1 in leaving!
    expect(seen.at(-1)?.leaving).toEqual([1]);
    expect(seen.at(-1)?.restored).toEqual([]);

    // Restoring flips minimized=false and removes from leaving while flagging restored.
    act(() => {
      root.render(<Probe windows={{ 1: { ...w1, minimized: false } }} order={[1]} />);
    });
    expect(seen.at(-1)?.leaving).toEqual([]);
    expect(seen.at(-1)?.restored).toEqual([1]);

    act(() => {
      root.unmount();
    });
  });
});
