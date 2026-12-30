/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Desktop, type DesktopShell } from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { screen } from '../fixtures/screen.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('updates the rendered frame mid-swipe and the launchpad mid-pinch without another render of the program', () => {
  const content = vi.fn(() => <span>window</span>);
  const system = createMockSystem({ startMs: 0, content });
  const ref = React.createRef<DesktopShell>();
  const page = screen(
    <Desktop
      ports={system.ports}
      screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
      onShell={(shell) => {
        ref.current = shell;
      }}
    />,
  );
  try {
    const shell = ref.current;
    if (!shell) throw new Error('Missing shell');
    act(() => {
      shell.open('notes');
      shell.open('settings');
      vi.advanceTimersByTime(10);
    });
    act(() => vi.advanceTimersByTime(1300));
    const node = page.all('[data-window]')[0];
    if (!(node instanceof HTMLElement)) throw new Error('Missing window layer');
    const send = system.compositor.gesture;
    act(() => {
      send({ type: 'begin' });
      send({ type: 'swipe', x: 0, y: -60 });
    });
    expect(shell.state().view).toBe('overview');
    const partial = node.style.transform;
    expect(partial).toContain('scale');
    content.mockClear();
    act(() => send({ type: 'swipe', x: 0, y: -60 }));
    expect(node.style.transform).not.toBe(partial);
    expect(content).not.toHaveBeenCalled();
    act(() => send({ type: 'swipe', x: 0, y: 60 }));
    expect(node.style.transform).toBe(partial);
    act(() => {
      send({ type: 'cancel' });
      vi.advanceTimersByTime(1500);
    });
    expect(shell.state().view).toBe('desk');
    act(() => {
      shell.wish({ desk: { ...shell.state().wishes.desk, appsView: 'launchpad' } });
      vi.advanceTimersByTime(100);
    });
    act(() => {
      send({ type: 'begin' });
      send({ type: 'pinch', scale: 0.78 });
    });
    const pad = page.all('[data-kgx-kind="launchpad"]')[0]?.parentElement;
    expect(Number(pad?.style.opacity)).toBeCloseTo(0.5);
    act(() => send({ type: 'pinch', scale: 0.67 }));
    expect(Number(pad?.style.opacity)).toBeCloseTo(0.75);
    act(() => {
      send({ type: 'end' });
      vi.advanceTimersByTime(1500);
    });
    expect(shell.state().view).toBe('launchpad');
  } finally {
    page.close();
  }
});
