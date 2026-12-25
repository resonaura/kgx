/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type MouseTracking = 'none' | 'x10' | 'vt200' | 'drag' | 'any';

export interface MouseReport {
  readonly kind: 'press' | 'release' | 'move' | 'wheel';
  /** 0 left, 1 middle, 2 right; for a wheel 0 up, 1 down, 2 left, 3 right. None is held without it. */
  readonly button?: number;
  /** From zero, in cells. */
  readonly col: number;
  readonly row: number;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly ctrl?: boolean;
}

/** What a program hears of the mouse, or nothing when it did not ask for this. */
export function encodeMouse(
  report: MouseReport,
  tracking: MouseTracking,
  sgr: boolean,
): string | undefined {
  const { kind, button, col, row } = report;
  if (tracking === 'none' || col < 0 || row < 0) return undefined;
  if (tracking === 'x10' && kind !== 'press') return undefined;
  if (kind === 'move' && tracking !== 'any' && (tracking !== 'drag' || button === undefined))
    return undefined;
  let code = button ?? 3;
  if (kind === 'wheel') code += 64;
  if (kind === 'move') code += 32;
  if (tracking !== 'x10')
    code += (report.shift ? 4 : 0) + (report.alt ? 8 : 0) + (report.ctrl ? 16 : 0);
  if (sgr) return `\x1b[<${code};${col + 1};${row + 1}${kind === 'release' ? 'm' : 'M'}`;
  // The old way has one byte for a place, and does not say which button went up.
  if (col > 222 || row > 222) return undefined;
  const old = kind === 'release' ? (code & ~3) | 3 : code;
  return `\x1b[M${String.fromCharCode(32 + old, 33 + col, 33 + row)}`;
}
