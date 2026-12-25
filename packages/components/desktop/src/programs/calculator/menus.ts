/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import type { BarMenu } from '@kgx/shell';
import type { Mode } from './kept.js';
import { BASES } from './model/code.js';
import { PLACES } from './model/numbers.js';
import type { CalculatorSession } from './session.js';

const RULE = 'separator' as const;
export const MODE_NAMES: readonly (readonly [Mode, string])[] = [
  ['basic', 'Basic'],
  ['scientific', 'Scientific'],
  ['programmer', 'Programmer'],
  ['formulas', 'Formulas and Graphs'],
];

/** The ways to count, for the bar of the screen and for the key in the display. */
export function modeItems(session: CalculatorSession): BarMenu['items'] {
  const { mode, stacked, converting } = session.state;
  const plain = mode === 'basic' || mode === 'scientific';
  return [
    ...MODE_NAMES.map(([id, label], index) => ({
      label,
      shortcut: `⌘${index + 1}`,
      checked: mode === id,
      onSelect: () => session.turnTo(id),
    })),
    RULE,
    {
      label: 'Convert',
      shortcut: '⌥⌘C',
      checked: converting,
      disabled: !plain,
      onSelect: session.turnConverting,
    },
    {
      label: 'RPN Mode',
      shortcut: '⌘R',
      checked: stacked,
      disabled: mode === 'formulas',
      onSelect: session.turnStacked,
    },
  ];
}

/** The menus of the program in the bar of the screen. */
export function calculatorMenus(session: CalculatorSession): readonly BarMenu[] {
  const { mode, stacked, history, places, commas, bits, plain, rad, past } = session.state;
  const programmer = mode === 'programmer';
  const formulas = mode === 'formulas';
  const stack = stacked && !formulas;
  const press = (key: string) => () => session.press(key);
  const lines: BarMenu['items'] = [
    { label: 'New Line', onSelect: () => void session.formulas.add() },
    { label: 'Clear All', onSelect: session.formulas.clear },
  ];
  const numbers: BarMenu['items'] = [
    { label: 'Undo', shortcut: '⌘Z', disabled: !session.canUndo(), onSelect: session.undo },
    { label: 'Redo', shortcut: '⇧⌘Z', disabled: !session.canRedo(), onSelect: session.redo },
    RULE,
    { label: 'Copy', shortcut: '⌘C', onSelect: session.copy },
    { label: 'Paste', shortcut: '⌘V', onSelect: () => void session.paste() },
    RULE,
    { label: 'Clear', onSelect: press('C') },
    { label: 'Clear All', onSelect: press('AC') },
  ];
  return [
    {
      id: 'edit',
      label: 'Edit',
      items: [
        ...(formulas ? lines : numbers),
        RULE,
        { label: 'Clear History', disabled: past.length === 0, onSelect: session.forgetAll },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...modeItems(session),
        RULE,
        {
          label: history ? 'Hide History' : 'Show History',
          shortcut: '⌃⌘S',
          disabled: programmer || formulas,
          onSelect: session.turnHistory,
        },
        RULE,
        {
          label: 'Show Thousands Separator',
          checked: commas,
          onSelect: () => session.set({ commas: !commas }),
        },
        {
          label: 'Decimal Places',
          disabled: programmer,
          submenu: Array.from({ length: PLACES + 1 }, (_, count) => ({
            label: String(count),
            checked: places === count,
            onSelect: () => session.set({ places: count }),
          })),
        },
        ...(mode === 'scientific'
          ? [
              {
                label: 'Use Radians',
                checked: rad,
                onSelect: () => session.set({ rad: !rad }),
              },
            ]
          : []),
        ...(programmer
          ? [
              RULE,
              {
                label: 'Show Binary',
                checked: bits,
                onSelect: () => session.set({ bits: !bits }),
              },
              {
                label: 'ASCII',
                checked: plain,
                onSelect: () => session.set({ plain: true }),
              },
              {
                label: 'Unicode',
                checked: !plain,
                onSelect: () => session.set({ plain: false }),
              },
            ]
          : []),
      ],
    },
    ...(stack
      ? [
          {
            id: 'stack',
            label: 'Stack',
            items: [
              { label: 'Swap', shortcut: '⌘E', onSelect: press('swap') },
              { label: 'Roll Up', shortcut: '⌘↑', onSelect: press('up') },
              { label: 'Roll Down', shortcut: '⌘↓', onSelect: press('down') },
              { label: 'Drop', shortcut: '⌘⌫', onSelect: press('drop') },
            ],
          },
        ]
      : []),
  ];
}

const KEYS: Readonly<Record<string, string>> = {
  '/': '÷',
  '÷': '÷',
  '*': '×',
  '×': '×',
  '-': '−',
  '+': '+',
  ',': '.',
  '%': '%',
  Enter: '=',
  Backspace: '⌫',
  Delete: '⌫',
  Clear: 'C',
  Escape: 'C',
};
const SCIENTIFIC: Readonly<Record<string, string>> = {
  '(': '(',
  ')': ')',
  '^': '^',
  '!': '!',
  p: 'π',
  π: 'π',
  e: 'ln',
  E: 'EE',
};
const PROGRAMMER: Readonly<Record<string, string>> = {
  '(': '(',
  ')': ')',
  '~': 'NOT',
  '|': 'OR',
  '&': 'AND',
  '^': 'XOR',
  '<': '<<',
  '>': '>>',
  '%': 'mod',
};
const STACK: Readonly<Record<string, string>> = {
  e: 'swap',
  arrowup: 'up',
  arrowdown: 'down',
  backspace: 'drop',
};

function pressCommand(session: CalculatorSession, event: HostKeyEvent): boolean {
  const { mode } = session.state;
  const key = event.key.toLowerCase();
  const plain = mode === 'basic' || mode === 'scientific';
  if (event.ctrlKey && event.metaKey) {
    if (key !== 's' || !plain) return false;
    session.turnHistory();
  } else if (event.altKey) {
    // Another layer of the keyboard writes other letters.
    if (!plain || (key !== 'c' && key !== 'ç')) return false;
    session.turnConverting();
  } else if (mode === 'formulas' && !/^[1234]$/.test(key)) return false;
  else if (key === 'z') (event.shiftKey ? session.redo : session.undo)();
  else if (event.shiftKey) return false;
  else if (key === 'c') session.copy();
  else if (key === 'v') void session.paste();
  else if (key === 'r' && mode !== 'formulas') session.turnStacked();
  else {
    const to = /^[1234]$/.test(key) ? MODE_NAMES[Number(key) - 1]?.[0] : undefined;
    const stack = session.state.stacked ? STACK[key] : undefined;
    if (to) session.turnTo(to);
    else if (stack) session.press(stack);
    else return false;
  }
  return true;
}

/** Tells whether the key was one of the program. */
export function pressCalculatorKey(session: CalculatorSession, event: HostKeyEvent): boolean {
  if (event.metaKey || event.ctrlKey) return pressCommand(session, event);
  const { mode } = session.state;
  const { key } = event;
  // The fields of the formulas take all that is written.
  if (mode === 'formulas') return false;
  if (event.altKey) {
    if (key === 'Escape') session.press('AC');
    else if (key === '-' || key === '–') session.press('±');
    else if (mode === 'scientific' && (key === 'v' || key === '√')) session.press('√');
    else return false;
    return true;
  }
  if (mode === 'programmer') {
    if (key.toLowerCase() === 'r') {
      const { base } = session.work.state().code;
      session.setBase(BASES[(BASES.indexOf(base) + 1) % BASES.length] ?? 10);
      return true;
    }
    const code = PROGRAMMER[key] ?? (/^[a-f]$/i.test(key) ? key.toUpperCase() : undefined);
    if (code) {
      session.press(code);
      return true;
    }
    if (key === '.' || key === ',') return false;
  }
  const word =
    (mode === 'scientific' ? SCIENTIFIC[key] : undefined) ??
    (/^[0-9.=]$/.test(key) ? key : Object.hasOwn(KEYS, key) ? KEYS[key] : undefined);
  if (word === undefined) return false;
  session.press(word);
  return true;
}
