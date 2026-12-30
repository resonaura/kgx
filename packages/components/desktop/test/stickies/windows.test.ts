/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it } from 'vitest';
import { reportRect } from '@kgx/spaces';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/system.js';
import { autolink } from '../../src/programs/notes/text/style.js';
import { caret } from '../../src/programs/notes/text/choice.js';
import { textBlock } from '../../src/programs/notes/text/types.js';

const SCREEN = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 32, bottom: 74, left: 0, right: 0 },
  scale: 2,
};

describe('windows of notes', () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  const start = (count: number) => {
    const system = createMockSystem({ content: () => null });
    const shell = new DesktopShell(system.ports, [SCREEN]);
    stop = shell.start();
    const ids = Array.from({ length: count }, (_, at) =>
      system.compositor.open({
        appId: 'stickies',
        title: `Note ${at}`,
        note: true,
        wantsFrame: false,
        width: 260,
        height: 220,
      }),
    );
    return { ids, shell, compositor: system.compositor };
  };

  it('stay in front of others from the moment they ask', () => {
    const { ids, shell, compositor } = start(2);
    const [first = 0, second = 0] = ids;
    compositor.change(first, { above: true });
    const other = compositor.open({ appId: 'mail' });
    expect(shell.state().desktop.order).toEqual([second, other, first]);
    expect(shell.state().desktop.focused).toBe(other);
    compositor.change(first, { above: false });
    compositor.focus(second);
    expect(shell.state().desktop.order.at(-1)).toBe(second);
  });

  it('lie in a row though they ask one after the other, and stay where a hand puts them', () => {
    const { ids, shell, compositor } = start(3);
    const [a = 0, b = 0, c = 0] = ids;
    const at = (id: number) => shell.state().desktop.windows[id]?.rect.y;
    compositor.change(a, { row: { turn: 5, at: 2 } });
    compositor.change(b, { row: { turn: 5, at: 0 } });
    compositor.change(c, { row: { turn: 5, at: 1 } });
    expect([b, c, a].map(at)).toEqual([44, 276, 508]);
    // A hand reaches the model through the shell, which alone moves windows.
    shell.act((desktop) => reportRect(desktop, a, { x: 700, y: 300, width: 260, height: 220 }));
    compositor.change(b, { title: 'Another' });
    expect(shell.state().desktop.windows[a]?.rect.x).toBe(700);
    // The same place for all keeps them in the order that they lie in.
    for (const id of ids) compositor.change(id, { row: { turn: 6, at: 0 } });
    expect([b, c, a].map(at)).toEqual([44, 276, 508]);
  });
});

describe('addresses in a text', () => {
  const write = (words: string) => {
    const block = textBlock('body', [{ text: words, marks: {} }]);
    return autolink({ blocks: [block], choice: caret({ block: block.id, at: words.length }) });
  };

  it('become links when they are written, without the sign after them', () => {
    expect(write('see https://kazumigx.com/a?b=1, ')?.blocks).toMatchObject([
      {
        runs: [
          { text: 'see ', marks: {} },
          { text: 'https://kazumigx.com/a?b=1', marks: { link: 'https://kazumigx.com/a?b=1' } },
          { text: ', ', marks: {} },
        ],
      },
    ]);
    expect(write('www.kazumigx.com')?.blocks).toMatchObject([
      { runs: [{ marks: { link: 'https://www.kazumigx.com' } }] },
    ]);
  });

  it('leaves other words alone', () => {
    for (const words of ['https://', 'nothttps://a.b', 'a.b', 'https://a.b and more'])
      expect(write(words)).toBeNull();
  });
});
