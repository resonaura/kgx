/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { encodeMouse, encodeTerminalKeyEvent, type TerminalKeyModes } from '../src/index.js';

const MODES: TerminalKeyModes = {
  applicationCursorKeysMode: false,
  hasSelection: false,
  isMac: false,
};
/** `ctrl+shift+c`, and what it comes to. */
const key = (keys: string, modes: Partial<TerminalKeyModes> = {}) => {
  const parts = keys.split('+');
  const outcome = encodeTerminalKeyEvent(
    {
      key: parts.at(-1) ?? '',
      ctrl: parts.includes('ctrl'),
      alt: parts.includes('alt'),
      shift: parts.includes('shift'),
      cmd: parts.includes('cmd'),
    },
    { ...MODES, ...modes },
  );
  return outcome.kind === 'data' ? outcome.data : outcome.kind === 'action' ? outcome.action : null;
};

describe('keys of a terminal', () => {
  it('leaves Control to the program, with every layout', () => {
    for (const isMac of [false, true]) {
      expect(key('ctrl+c', { isMac })).toBe('\x03');
      expect(key('ctrl+c', { isMac, hasSelection: true })).toBe('\x03');
      expect(key('ctrl+с', { isMac })).toBe('\x03');
      expect(key('ctrl+я', { isMac })).toBe('\x1a');
      expect(key('ctrl+f', { isMac })).toBe('\x06');
      expect(key('ctrl+v', { isMac })).toBe('\x16');
      expect(key('ctrl+a', { isMac })).toBe('\x01');
      expect(key('ctrl+\\', { isMac })).toBe('\x1c');
      expect(key('ctrl+ ', { isMac })).toBe('\x00');
      expect(key('ctrl+Backspace', { isMac })).toBe('\b');
    }
  });

  it('copies and pastes by the habit of the keyboard', () => {
    expect(key('ctrl+shift+C', { hasSelection: true })).toBe('copy');
    expect(key('ctrl+shift+C')).toBeNull();
    expect(key('ctrl+shift+V')).toBe('paste');
    expect(key('shift+Insert')).toBe('paste');
    expect(key('ctrl+shift+F')).toBe('search');
    expect(key('cmd+c', { isMac: true })).toBe('copy');
    expect(key('cmd+v', { isMac: true })).toBe('paste');
    // Command is of the system on other keyboards, and never types.
    expect(key('cmd+v')).toBeNull();
    expect(key('cmd+t', { isMac: true })).toBeNull();
  });

  it('sends Escape for Alt where it writes no letters of its own', () => {
    expect(key('alt+b')).toBe('\x1bb');
    expect(key('alt+b', { isMac: true })).toBe('b');
    expect(key('alt+b', { isMac: true, altIsMeta: true })).toBe('\x1bb');
    expect(key('alt+Enter')).toBe('\x1b\r');
    expect(key('ctrl+alt+c')).toBe('\x1b\x03');
  });

  it('tells keys apart for programs that ask for it', () => {
    expect(key('shift+Enter')).toBe('\r');
    expect(key('shift+Enter', { kitty: true })).toBe('\x1b[13;2u');
    expect(key('Escape', { kitty: true })).toBe('\x1b[27u');
    expect(key('Enter', { kitty: true })).toBe('\r');
    expect(key('ctrl+i', { kitty: true })).toBe('\x1b[105;5u');
    expect(key('ctrl+c', { kitty: true })).toBe('\x1b[99;5u');
    expect(key('ctrl+Enter', { modifyOtherKeys: 1 })).toBe('\x1b[27;5;13~');
    expect(key('ctrl+c', { modifyOtherKeys: 1 })).toBe('\x03');
    expect(key('ctrl+ArrowLeft')).toBe('\x1b[1;5D');
  });
});

describe('the mouse of a terminal', () => {
  const at = { col: 4, row: 2 } as const;
  it('tells only what was asked for', () => {
    expect(encodeMouse({ kind: 'press', button: 0, ...at }, 'none', true)).toBeUndefined();
    expect(encodeMouse({ kind: 'release', button: 0, ...at }, 'x10', true)).toBeUndefined();
    expect(encodeMouse({ kind: 'move', button: 0, ...at }, 'vt200', true)).toBeUndefined();
    expect(encodeMouse({ kind: 'move', ...at }, 'drag', true)).toBeUndefined();
    expect(encodeMouse({ kind: 'move', button: 0, ...at }, 'drag', true)).toBe('\x1b[<32;5;3M');
    expect(encodeMouse({ kind: 'move', ...at }, 'any', true)).toBe('\x1b[<35;5;3M');
  });
  it('writes the new way and the old one', () => {
    expect(encodeMouse({ kind: 'release', button: 2, ...at }, 'vt200', true)).toBe('\x1b[<2;5;3m');
    expect(encodeMouse({ kind: 'wheel', button: 1, ctrl: true, ...at }, 'vt200', true)).toBe(
      '\x1b[<81;5;3M',
    );
    expect(encodeMouse({ kind: 'press', button: 0, ...at }, 'vt200', false)).toBe('\x1b[M %#');
    expect(encodeMouse({ kind: 'release', button: 0, ...at }, 'vt200', false)).toBe('\x1b[M#%#');
    expect(
      encodeMouse({ kind: 'press', button: 0, col: 300, row: 1 }, 'vt200', false),
    ).toBeUndefined();
  });
});
