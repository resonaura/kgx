/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopState } from '@kgx/spaces';
import type { ShellState } from './shell.js';

/** The same value, or lists and records whose entries are the same. */
function alike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.keys(a);
  return (
    left.length === Object.keys(b).length &&
    left.every(
      (key) => Object.hasOwn(b, key) && Object.is(Reflect.get(a, key), Reflect.get(b, key)),
    )
  );
}

/** Where the window in the hand is does not count here, only what else has changed. */
function sameDesktop(a: DesktopState, b: DesktopState, held: number): boolean {
  if (a === b) return true;
  for (const key of Object.keys(a)) {
    if (key !== 'windows' && !alike(Reflect.get(a, key), Reflect.get(b, key))) return false;
  }
  if (a.windows === b.windows) return true;
  const [before, after] = [Object.values(a.windows), b.windows];
  return (
    before.length === Object.keys(after).length &&
    before.every((window) => {
      const other = after[window.id];
      if (window.id !== held || !other) return window === other;
      return alike(
        { ...window, rect: null, free: null, limits: null },
        { ...other, rect: null, free: null, limits: null },
      );
    })
  );
}

/**
 * The state for all that does not follow the window in the hand. A window that is moved changes
 * the state with every step of the pointer, and the menu bar, the dock and the other windows look
 * the same all the while: they keep the state from before until something else changes.
 */
export function calmState(before: ShellState, now: ShellState): ShellState {
  const { held } = now;
  if (held === null || before.held?.window !== held.window) return now;
  if (!alike(before.held.preview, held.preview)) return now;
  const parts = { held: null, desktop: null };
  const same =
    alike({ ...before, ...parts }, { ...now, ...parts }) &&
    sameDesktop(before.desktop, now.desktop, held.window);
  return same ? before : now;
}

/** Reads the saved shell layout + wishes JSON safely. */
export function readSavedShell(text: string | null): { desktop: string; wishes: unknown } | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || !('desktop' in value)) return null;
    if (typeof value.desktop !== 'string') return null;
    return { desktop: value.desktop, wishes: 'wishes' in value ? value.wishes : undefined };
  } catch {
    return null;
  }
}
