/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SystemMenuEntry } from '@kgx/host';
import type { Port } from '../core/ports.js';

export interface ActiveSystemMenu {
  readonly id: string;
  /** Calling out-of-process app ID (used to translate window-local coordinates to screen space). */
  readonly appId: string;
  readonly windowKind?: 'main' | 'dialog';
  readonly ariaLabel: string;
  readonly point: { readonly x: number; readonly y: number };
  readonly items: readonly SystemMenuEntry[];
}

export interface PresentSystemMenuOptions extends ActiveSystemMenu {
  readonly onSelect: (entryId: string) => void;
  readonly onClose: () => void;
}

/** OS-level context menu service presenting out-of-process app menus above every window. */
export interface SystemMenusPort extends Port<ActiveSystemMenu | null> {
  readonly present: (options: PresentSystemMenuOptions) => void;
  readonly select: (id: string, entryId: string) => void;
  readonly dismiss: (id?: string) => void;
  /** Closes the menu silently without invoking `onClose` (e.g. when the caller itself closed it). */
  readonly cancel: (id: string) => void;
}

export function createSystemMenus(): SystemMenusPort {
  let active: PresentSystemMenuOptions | null = null;
  let snapshot: ActiveSystemMenu | null = null;
  const listeners = new Set<() => void>();

  const emit = (): void => {
    snapshot = active
      ? {
          id: active.id,
          appId: active.appId,
          ...(active.windowKind ? { windowKind: active.windowKind } : {}),
          ariaLabel: active.ariaLabel,
          point: active.point,
          items: active.items,
        }
      : null;
    for (const listener of listeners) listener();
  };

  return {
    state: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    present: (options) => {
      const prev = active;
      active = options;
      emit();
      if (prev && prev.id !== options.id) prev.onClose();
    },
    select: (id, entryId) => {
      if (!active || active.id !== id) return;
      const chosen = active;
      active = null;
      emit();
      chosen.onSelect(entryId);
    },
    dismiss: (id) => {
      if (!active || (id !== undefined && active.id !== id)) return;
      const prev = active;
      active = null;
      emit();
      prev.onClose();
    },
    cancel: (id) => {
      if (!active || active.id !== id) return;
      active = null;
      emit();
    },
  };
}
