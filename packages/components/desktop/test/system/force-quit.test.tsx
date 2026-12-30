/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShellProvider } from '../../src/view/context.js';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { ForceQuitApplications } from '../../src/system/force-quit.js';
import { screen } from '../fixtures/screen.js';
import { howOf, pick, type Picked } from '../../src/system/picked.js';

const all = ['a', 'b', 'c', 'd'];
const ids = ({ ids: chosen }: Picked): string => [...chosen].toSorted().join('');
const none: Picked = { ids: new Set(), anchor: null };

describe('choosing in a list', () => {
  it('takes one, adds and takes away one, and takes all up to a line', () => {
    const one = pick(none, all, 'b', 'one');
    expect(ids(one)).toBe('b');
    expect(ids(pick(one, all, 'd', 'toggle'))).toBe('bd');
    expect(ids(pick(one, all, 'b', 'toggle'))).toBe('');
    const range = pick(one, all, 'd', 'range');
    expect(ids(range)).toBe('bcd');
    // The range turns around the line that it began at.
    expect(ids(pick(range, all, 'a', 'range'))).toBe('ab');
  });

  it('takes one line if what a range began at is gone', () => {
    expect(ids(pick({ ids: new Set(['x']), anchor: 'x' }, all, 'c', 'range'))).toBe('c');
  });

  it('hears both keys that add a line', () => {
    expect(howOf({ metaKey: true })).toBe('toggle');
    expect(howOf({ ctrlKey: true })).toBe('toggle');
    expect(howOf({ shiftKey: true })).toBe('range');
    expect(howOf({})).toBe('one');
  });
});

describe('Force Quit Applications', () => {
  const closing: (() => void)[] = [];
  afterEach(() => {
    for (const close of closing.splice(0)) close();
  });

  it('ends every program that is chosen, and closes with Escape', () => {
    const { ports, compositor } = createMockSystem({ content: () => null, startMs: 0 });
    const ended: string[] = [];
    const shell = new DesktopShell(
      {
        ...ports,
        apps: {
          ...ports.apps,
          subscribe: (listener) => ports.apps.subscribe(listener),
          state: () => ports.apps.state(),
          forceQuit: (id) => void ended.push(id),
        },
      },
      [
        {
          id: 'main',
          scale: 1,
          frame: { x: 0, y: 0, width: 1280, height: 800 },
          insets: { top: 24, right: 0, bottom: 0, left: 0 },
        },
      ],
    );
    closing.push(shell.start());
    act(() => {
      for (const appId of ['files', 'notes', 'music'])
        compositor.open({ appId, title: appId, width: 420, height: 300 });
    });
    const onClose = vi.fn();
    const view = screen(
      <ShellProvider value={shell}>
        <ForceQuitApplications onClose={onClose} />
      </ShellProvider>,
    );
    closing.push(() => view.close());
    const lines = view.all('[role="option"]');
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const chosen = () =>
      view.all('[role="option"][aria-selected="true"]').map((line) => lines.indexOf(line));
    const press = (at: number, init: MouseEventInit = {}) =>
      act(() => void lines[at]?.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init })));

    press(1);
    expect(chosen()).toEqual([1]);
    press(2, { shiftKey: true });
    expect(chosen()).toEqual([1, 2]);
    press(1, { metaKey: true });
    expect(chosen()).toEqual([2]);
    const ground = view.all('[role="listbox"]')[0] ?? view.root;
    view.key(ground, 'a', { metaKey: true });
    expect(chosen()).toHaveLength(lines.length);
    view.key(ground, 'Enter');
    expect(ended).toHaveLength(lines.length);
    view.key(ground, 'Escape');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
