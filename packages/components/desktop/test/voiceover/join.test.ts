/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import type { AccessNode } from '@kgx/host';
import { joined, type FrontPlace, type ProgramTree } from '../../src/voiceover/read/join.js';
import { areasOf, itemsOf, windowMark } from '../../src/voiceover/read/walk.js';
import { part, setup } from './screen.js';

it('puts what a program draws by itself into its window', () => {
  const frame = part(
    'group',
    { label: 'Draft', mark: windowMark(1) },
    part('button', { label: 'Close' }),
  );
  const { tree, did } = setup(part(null, {}, frame));
  const inner: AccessNode = {
    id: 'a',
    states: {},
    children: [
      {
        id: 'b',
        role: 'button',
        label: 'Save',
        states: {},
        presses: true,
        box: { x: 5, y: 6, width: 70, height: 20 },
        children: [],
      },
    ],
  };
  const heard: string[] = [];
  const programs: ProgramTree = {
    start: () => () => undefined,
    read: () => inner,
    focused: () => 'b',
    focus: (id) => heard.push(`focus ${id}`),
    press: (id) => heard.push(`press ${id}`) > 0,
    adjust: () => false,
    reveal: () => undefined,
  };
  let at: FrontPlace | null = { window: 1, x: 100, y: 40 };
  const both = joined(tree, programs, () => at);
  const root = both.read();
  if (!root) throw new Error('nothing');
  const [area] = areasOf(root, 1);
  const items = area ? itemsOf(area.node, 'enter') : [];
  const save = items.find(({ name }) => name === 'Save');
  expect(items.map(({ name }) => name)).toEqual(['Close', 'Save']);
  expect(save?.box).toEqual({ x: 105, y: 46, width: 70, height: 20 });
  expect(both.focused()).toBe(save?.id);
  expect(both.press(save?.id ?? '')).toBe(true);
  expect(heard).toEqual(['press b']);
  const [close] = frame.children;
  both.press(close?.id ?? '');
  expect(did, 'the frame is of the shell').toEqual([`press ${close?.id}`]);
  at = null;
  expect(both.read()).toBe(tree.read());
  expect(both.focused()).toBeNull();
});
