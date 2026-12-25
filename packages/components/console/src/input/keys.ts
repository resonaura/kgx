/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export interface TerminalKeyInput {
  readonly key: string;
  readonly keyChar?: string;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly cmd: boolean;
}

export interface TerminalKeyModes {
  readonly applicationCursorKeysMode: boolean;
  readonly hasSelection: boolean;
  /** Shortcuts are held with Command, and not with Control and Shift. */
  readonly isMac: boolean;
  /** Alt sends Escape before the key. Left out, it does so where it writes no letters of its own. */
  readonly altIsMeta?: boolean;
  /** The program wants keys without doubt: Escape and combinations as `CSI … u`. */
  readonly kitty?: boolean;
  /** The older way to ask for the same, `CSI > 4 ; n m`. */
  readonly modifyOtherKeys?: number;
}

export type TerminalKeyOutcome =
  | {
      readonly kind: 'action';
      readonly action: 'search' | 'copy' | 'paste' | 'clear' | 'select-all';
    }
  | { readonly kind: 'data'; readonly data: string }
  | { readonly kind: 'ignore' };

function xtermModifierCode(input: TerminalKeyInput): number {
  let code = 1;
  if (input.shift) code += 1;
  if (input.alt) code += 2;
  if (input.ctrl) code += 4;
  return code;
}

/** `CSI 13 ; 2 u`: a key by its number, which older ways cannot tell from another. */
function encodeNumberedKey(
  code: number,
  input: TerminalKeyInput,
  { kitty, modifyOtherKeys = 0 }: TerminalKeyModes,
): string | undefined {
  const mod = xtermModifierCode(input);
  if (kitty === true) return mod > 1 ? `\x1b[${code};${mod}u` : `\x1b[${code}u`;
  return modifyOtherKeys > 0 && mod > 1 ? `\x1b[27;${mod};${code}~` : undefined;
}

function encodeCursorKey(
  letter: 'A' | 'B' | 'C' | 'D' | 'H' | 'F',
  input: TerminalKeyInput,
  appMode: boolean,
): string {
  const mod = xtermModifierCode(input);
  if (mod > 1) return `\x1b[1;${mod}${letter}`;
  return appMode ? `\x1bO${letter}` : `\x1b[${letter}`;
}

function encodeTildeKey(code: number, input: TerminalKeyInput): string {
  const mod = xtermModifierCode(input);
  return mod > 1 ? `\x1b[${code};${mod}~` : `\x1b[${code}~`;
}

function encodeFunctionKey(fnNum: number, input: TerminalKeyInput): string {
  const mod = xtermModifierCode(input);
  if (fnNum >= 1 && fnNum <= 4) {
    const suffix = ['P', 'Q', 'R', 'S'][fnNum - 1] ?? 'P';
    return mod > 1 ? `\x1b[1;${mod}${suffix}` : `\x1bO${suffix}`;
  }
  const codes: Record<number, number> = {
    5: 15,
    6: 17,
    7: 18,
    8: 19,
    9: 20,
    10: 21,
    11: 23,
    12: 24,
  };
  return encodeTildeKey(codes[fnNum] ?? 15, input);
}

const PLACES: ReadonlyMap<string, string> = new Map(
  (
    [
      ['йцукенгшщзхъфывапролджэячсмитьбю', "qwertyuiop[]asdfghjkl;'zxcvbnm,."],
      ['іїє', "s]'"],
    ] as const
  ).flatMap(([from, to]) => [...from].map((letter, index) => [letter, to[index] ?? ''] as const)),
);

/** What Control makes of signs and digits, as terminals always had it. */
const CONTROLS: Readonly<Record<string, string>> = {
  '[': '\x1b',
  '\\': '\x1c',
  ']': '\x1d',
  '^': '\x1e',
  _: '\x1f',
  '-': '\x1f',
  '/': '\x1f',
  '@': '\x00',
  '2': '\x00',
  '3': '\x1b',
  '4': '\x1c',
  '5': '\x1d',
  '6': '\x1e',
  '7': '\x1f',
  '8': '\x7f',
};

/** Encodes a KazumiGX keyboard event into either a terminal UI shortcut action or VT100/xterm PTY bytes. */
export function encodeTerminalKeyEvent(
  input: TerminalKeyInput,
  modes: TerminalKeyModes,
): TerminalKeyOutcome {
  const rawKey = input.key;
  const lower = rawKey.toLowerCase();
  // Ctrl+C interrupts with every layout, so a letter of another alphabet counts by its place.
  const key = input.ctrl || input.alt || input.cmd ? (PLACES.get(lower) ?? lower) : lower;
  const primaryCmd = modes.isMac ? input.cmd : input.ctrl && input.shift;

  // Control alone belongs to the program: Ctrl+F turns a page, Ctrl+C interrupts.
  if (primaryCmd) {
    if (key === 'f') return { kind: 'action', action: 'search' };
    if (key === 'c')
      return modes.hasSelection || modes.isMac
        ? { kind: 'action', action: 'copy' }
        : { kind: 'ignore' };
    if (key === 'v') return { kind: 'action', action: 'paste' };
    if (key === 'k') return { kind: 'action', action: 'clear' };
    if (key === 'a') return { kind: 'action', action: 'select-all' };
  }
  if (!modes.isMac && input.shift && !input.ctrl && !input.alt && key === 'insert')
    return { kind: 'action', action: 'paste' };
  // Ignore unrelated Cmd shortcuts on macOS so OS/app chords don't leak characters into the PTY.
  if (input.cmd) {
    return { kind: 'ignore' };
  }

  const modified = input.ctrl || input.alt || input.shift;
  const special = { enter: 13, return: 13, tab: 9, backspace: 127, escape: 27 }[key];
  if (special !== undefined && (modified || (special === 27 && modes.kitty === true))) {
    const data = encodeNumberedKey(special, input, modes);
    if (data !== undefined) return { kind: 'data', data };
  }

  // Named control & navigation keys
  switch (key) {
    case 'enter':
    case 'return':
      return { kind: 'data', data: input.alt ? '\x1b\r' : '\r' };
    case 'backspace':
      return { kind: 'data', data: `${input.alt ? '\x1b' : ''}${input.ctrl ? '\b' : '\x7f'}` };
    case 'tab':
      return { kind: 'data', data: input.shift ? '\x1b[Z' : '\t' };
    case 'escape':
      return { kind: 'data', data: input.alt ? '\x1b\x1b' : '\x1b' };
    case 'up':
    case 'arrowup':
      return { kind: 'data', data: encodeCursorKey('A', input, modes.applicationCursorKeysMode) };
    case 'down':
    case 'arrowdown':
      return { kind: 'data', data: encodeCursorKey('B', input, modes.applicationCursorKeysMode) };
    case 'right':
    case 'arrowright':
      return { kind: 'data', data: encodeCursorKey('C', input, modes.applicationCursorKeysMode) };
    case 'left':
    case 'arrowleft':
      return { kind: 'data', data: encodeCursorKey('D', input, modes.applicationCursorKeysMode) };
    case 'home':
      return { kind: 'data', data: encodeCursorKey('H', input, modes.applicationCursorKeysMode) };
    case 'end':
      return { kind: 'data', data: encodeCursorKey('F', input, modes.applicationCursorKeysMode) };
    case 'insert':
      return { kind: 'data', data: encodeTildeKey(2, input) };
    case 'delete':
      return { kind: 'data', data: encodeTildeKey(3, input) };
    case 'pageup':
      return { kind: 'data', data: encodeTildeKey(5, input) };
    case 'pagedown':
      return { kind: 'data', data: encodeTildeKey(6, input) };
    case ' ':
    case 'space':
      if (input.ctrl) return { kind: 'data', data: encodeNumberedKey(32, input, modes) ?? '\x00' };
      return { kind: 'data', data: input.alt ? '\x1b ' : ' ' };
    default:
      break;
  }

  const fnMatch = /^f(\d{1,2})$/.exec(key);
  if (fnMatch) {
    const fnNum = Number(fnMatch[1]);
    if (fnNum >= 1 && fnNum <= 12) {
      return { kind: 'data', data: encodeFunctionKey(fnNum, input) };
    }
  }

  const meta = input.alt && (modes.altIsMeta ?? !modes.isMac);
  if (key.length === 1 && (input.ctrl || meta)) {
    const code = key.codePointAt(0) ?? 0;
    if (modes.kitty === true || (modes.modifyOtherKeys ?? 0) > 1) {
      const data = encodeNumberedKey(code, input, modes);
      if (data !== undefined) return { kind: 'data', data };
    }
    if (input.ctrl) {
      const control = code >= 97 && code <= 122 ? String.fromCharCode(code - 96) : CONTROLS[key];
      if (control === undefined) return { kind: 'ignore' };
      return { kind: 'data', data: `${input.alt ? '\x1b' : ''}${control}` };
    }
  }

  // Printable character (prefer OS-resolved keyChar for Shift/Unicode/international layouts)
  if (input.keyChar && input.keyChar.length > 0) {
    if (meta) return { kind: 'data', data: `\x1b${input.keyChar}` };
    return { kind: 'data', data: input.keyChar };
  }

  if (rawKey.length === 1) {
    const ch = input.shift ? rawKey.toUpperCase() : rawKey;
    return { kind: 'data', data: meta ? `\x1b${ch}` : ch };
  }

  return { kind: 'ignore' };
}

/** Wraps pasted text in xterm bracketed-paste sequences when enabled by the running program. */
export function encodeBracketedPaste(text: string, bracketedPasteMode: boolean): string {
  // An Escape in it could end the paste early, and what follows would be run.
  const normalized = text.replaceAll('\x1b', '').replace(/\r?\n/g, '\r');
  if (!bracketedPasteMode) return normalized;
  return `\x1b[200~${normalized}\x1b[201~`;
}
