/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { MENU_LIMITS, parseAppMenu, parseMenu, parseTrayOptions } from '../src/index.js';

// `depth` levels of submenus under the top: `depth + 1` lists, which `MENU_LIMITS.depth` counts.
const nest = (depth: number): unknown =>
  depth === 0 ? [] : [{ type: 'submenu', label: `Level ${depth}`, items: nest(depth - 1) }];

describe('menu and tray validation', () => {
  it('keeps items, separators and submenus, and only the declared fields', () => {
    expect(
      parseMenu([
        { id: 'a', label: 'A', enabled: false },
        { type: 'separator' },
        { type: 'submenu', label: 'More', items: [{ type: 'item', id: 'b', label: 'B' }] },
      ]),
    ).toEqual([
      { type: 'item', id: 'a', label: 'A', enabled: false },
      { type: 'separator' },
      {
        type: 'submenu',
        label: 'More',
        enabled: undefined,
        items: [{ type: 'item', id: 'b', label: 'B', enabled: undefined }],
      },
    ]);
  });

  it('refuses extra keys, empty or long text, deep nesting and long menus', () => {
    for (const menu of [
      {},
      [{ id: 'a', label: 'A', role: 'quit' }],
      [{ id: '', label: 'A' }],
      [{ id: 'a', label: 'x'.repeat(MENU_LIMITS.text + 1) }],
      [{ type: 'separator', label: 'Line' }],
      [{ type: 'role', role: 'quit' }],
      nest(MENU_LIMITS.depth),
      Array.from({ length: MENU_LIMITS.items + 1 }, (_, index) => ({ id: `${index}`, label: 'A' })),
    ])
      expect(() => parseMenu(menu)).toThrow('Invalid menu.');
    expect(parseMenu(nest(MENU_LIMITS.depth - 1))).toHaveLength(1);
  });

  it('takes known roles and plain accelerators in an application menu', () => {
    expect(
      parseAppMenu([
        { type: 'role', role: 'editMenu' },
        {
          type: 'submenu',
          label: 'File',
          items: [
            { id: 'n', label: 'New', accelerator: 'CmdOrCtrl+Shift+N' },
            { id: 'b', label: 'Bar', checked: false },
            { type: 'role', role: 'quit' },
          ],
        },
      ]),
    ).toEqual([
      { type: 'role', role: 'editMenu', label: undefined },
      {
        type: 'submenu',
        label: 'File',
        enabled: undefined,
        items: [
          {
            type: 'item',
            id: 'n',
            label: 'New',
            enabled: undefined,
            accelerator: 'CmdOrCtrl+Shift+N',
          },
          {
            type: 'item',
            id: 'b',
            label: 'Bar',
            enabled: undefined,
            accelerator: undefined,
            checked: false,
          },
          { type: 'role', role: 'quit', label: undefined },
        ],
      },
    ]);
    const file = (item: unknown) => [{ type: 'submenu', label: 'File', items: [item] }];
    for (const menu of [
      [{ id: 'n', label: 'New' }],
      [{ type: 'separator' }],
      [{ type: 'role', role: 'quit' }],
      file({ type: 'role', role: 'toggleDevTools' }),
      file({ type: 'role', role: 'quit', id: 'q' }),
      file({ id: 'n', label: 'New', accelerator: 'Cmd N' }),
      file({ id: 'n', label: 'New', accelerator: 'x'.repeat(MENU_LIMITS.accelerator + 1) }),
    ])
      expect(() => parseAppMenu(menu)).toThrow('Invalid menu.');
  });

  it('takes tray bytes up to 1 MiB and nothing else', () => {
    const icon = new Uint8Array([137, 80, 78, 71]);
    expect(parseTrayOptions({ icon, title: 'KGX', items: [{ id: 'a', label: 'A' }] })).toEqual({
      icon,
      template: undefined,
      tooltip: undefined,
      title: 'KGX',
      items: [{ type: 'item', id: 'a', label: 'A', enabled: undefined }],
    });
    for (const options of [
      { icon: 'kgx.png' },
      { icon: new Uint8Array() },
      { icon: new Uint8Array(1024 * 1024 + 1) },
      { icon, template: 'yes' },
      { icon, tooltip: 1 },
      { icon, click: true },
    ])
      expect(() => parseTrayOptions(options)).toThrow('Invalid tray.');
    expect(() => parseTrayOptions({ icon, items: [{ id: 'a' }] })).toThrow('Invalid menu.');
  });
});
