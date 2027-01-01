/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopState, ModelWindow, Rect } from '@kgx/spaces';
import type { ShellNotification } from '@kgx/shell';
import type { FocusPort } from '../continuity/types.js';
import type { ShellState } from './shell.js';

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** The same value, or lists and records whose entries are the same. */
function alike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!Object.is(a[i], b[i])) return false;
    }
    return true;
  }
  const left = Object.keys(a);
  if (left.length !== Object.keys(b).length) return false;
  for (let i = 0; i < left.length; i += 1) {
    const key = left[i]!;
    if (!Object.hasOwn(b, key) || !Object.is(Reflect.get(a, key), Reflect.get(b, key))) {
      return false;
    }
  }
  return true;
}

function sameWindowIgnoringGeometry(a: ModelWindow, b: ModelWindow): boolean {
  return (
    a.id === b.id &&
    a.app === b.app &&
    a.title === b.title &&
    a.space === b.space &&
    a.minimized === b.minimized &&
    a.resizable === b.resizable &&
    a.floating === b.floating &&
    a.zone === b.zone &&
    a.parent === b.parent &&
    a.home === b.home &&
    a.away === b.away
  );
}

/** Where the window in the hand is does not count here, only what else has changed. */
function sameDesktop(a: DesktopState, b: DesktopState, held: number): boolean {
  if (a === b) return true;
  if (
    a.focused !== b.focused ||
    a.screen !== b.screen ||
    a.bare !== b.bare ||
    !alike(a.screens, b.screens) ||
    !alike(a.spaces, b.spaces) ||
    !alike(a.current, b.current) ||
    !alike(a.order, b.order) ||
    !alike(a.apps, b.apps) ||
    !alike(a.hidden, b.hidden) ||
    !alike(a.assigned, b.assigned) ||
    !alike(a.settings, b.settings)
  ) {
    return false;
  }
  if (a.windows === b.windows) return true;
  let aCount = 0;
  for (const key in a.windows) {
    if (!Object.hasOwn(a.windows, key)) continue;
    aCount += 1;
    const window = a.windows[Number(key)];
    if (!window) continue;
    const other = b.windows[window.id];
    if (window === other) continue;
    if (!other || window.id !== held || !sameWindowIgnoringGeometry(window, other)) return false;
  }
  let bCount = 0;
  for (const key in b.windows) {
    if (Object.hasOwn(b.windows, key)) bCount += 1;
  }
  return aCount === bCount;
}

/**
 * The state for all that does not follow the window in the hand. A window that is moved changes
 * the state with every step of the pointer, and the menu bar, the dock and the other windows look
 * the same all the while: they keep the state from before until something else changes.
 */
export function calmState(before: ShellState, now: ShellState): ShellState {
  const { held } = now;
  if (held === null || before.held?.window !== held.window) return now;
  if (!sameRect(before.held.preview, held.preview)) return now;
  if (
    before.wishes !== now.wishes ||
    before.view !== now.view ||
    before.search !== now.search ||
    before.emojiPicker !== now.emojiPicker ||
    before.widgetGallery !== now.widgetGallery ||
    before.bar !== now.bar ||
    before.switching !== now.switching ||
    before.level !== now.level ||
    before.dockScreen !== now.dockScreen ||
    before.starting !== now.starting ||
    before.asking !== now.asking ||
    before.banners !== now.banners
  ) {
    return now;
  }
  return sameDesktop(before.desktop, now.desktop, held.window) ? before : now;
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

export function initialShellState(desktop: DesktopState, wishes: ShellState['wishes']): ShellState {
  return {
    desktop,
    wishes,
    view: 'desk',
    search: false,
    emojiPicker: false,
    widgetGallery: null,
    bar: null,
    switching: null,
    held: null,
    level: null,
    dockScreen: null,
    starting: [],
    asking: null,
    banners: [],
  };
}

/** Per-window live listener registry so dragging one window never wakes untouched windows. */
export class WindowSubscribers {
  private readonly buckets = new Map<number, Set<() => void>>();

  readonly subscribe = (id: number, listener: () => void): (() => void) => {
    let bucket = this.buckets.get(id);
    if (!bucket) {
      bucket = new Set();
      this.buckets.set(id, bucket);
    }
    bucket.add(listener);
    return () => {
      const current = this.buckets.get(id);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.buckets.delete(id);
    };
  };

  notifyChanged(before: DesktopState['windows'], after: DesktopState['windows']): void {
    if (before === after || this.buckets.size === 0) return;
    for (const [id, bucket] of this.buckets) {
      if (after[id] !== before[id]) {
        for (const listener of bucket) listener();
      }
    }
  }
}

/** Computes visible notification banner IDs under active Focus and quiet rules. */
export function nextBanners(
  notes: readonly ShellNotification[],
  seen: ReadonlySet<string>,
  banners: readonly string[],
  quiet: boolean,
  focus?: FocusPort,
): readonly string[] {
  const all = notes.map(({ id }) => id);
  const allowed = notes
    .filter(({ id }) => !seen.has(id))
    .filter((n) =>
      focus
        ? focus.shouldAllowNotification(n.appId, n.sender, n.critical === true)
        : !quiet || n.critical === true,
    )
    .map(({ id }) => id);
  return [...allowed, ...banners.filter((id) => all.includes(id))];
}
