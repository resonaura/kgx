/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createElement } from 'react';
import { ClientWindow } from '@kgx/compositor';
import type { WindowsPort } from '@kgx/desktop';
import { superellipseToContinuousRadiusRatio } from '@kgx/ir';
import { FRAME } from '@kgx/shell';
import type { ClientWindowState, Compositor } from '@kgx/spaces';
import type { Program } from '@kgx/yuzu-registry';
import { DIALOG_APP_ID_SUFFIX } from '../host/dialogs.js';
import { STICKIES, type Papers } from '../programs/stickies.js';

export interface SystemWindowsPortOptions {
  readonly compositor: Compositor;
  readonly programs: () => readonly Program[];
  readonly owner: (appId: string | undefined) => string;
  readonly ownerOf: (window: ClientWindowState) => string;
  /** What the notes on the desktop ask of their windows. */
  readonly papers?: Papers;
}

const isDialogWindow = (appId: string | undefined): boolean =>
  appId !== undefined && appId.endsWith(DIALOG_APP_ID_SUFFIX);

const isShapedWindow = (appId: string | undefined): boolean =>
  appId !== undefined && (appId === 'phone-mirror' || appId.endsWith('.phone-mirror'));

/**
 * Wraps the Wayland compositor into `WindowsPort`:
 * - Strips server frames for bundled apps that render their own chrome (`manifest.window.title`).
 * - Styles floating `.dialog` windows as frameless vibrancy panels with full-surface drag, that
 *   open over the window of their program.
 * - Matches client surface corner radius to `WindowFrame`'s superellipse rim.
 */
export function createSystemWindowsPort({
  compositor,
  programs,
  owner,
  ownerOf,
  papers,
}: SystemWindowsPortOptions): WindowsPort {
  const ownChrome = (appId: string | undefined): boolean =>
    programs().find(({ id }) => id === owner(appId))?.manifest?.window.title !== undefined;

  let cachedRaw: ReturnType<typeof compositor.state> | null = null;
  let cachedAdjusted: ReturnType<typeof compositor.state> | null = null;
  let cachedHints: ReturnType<Papers['state']> | undefined;
  /** Over which window a dialog was opened. It stays with that one, whichever is in front later. */
  const over = new Map<number, number | undefined>();
  const parentOf = (
    dialog: ClientWindowState,
    all: readonly ClientWindowState[],
  ): { readonly parent?: number } => {
    if (!over.has(dialog.id)) {
      const mine = all.filter(
        (w) => !isDialogWindow(w.appId) && owner(w.appId) === owner(dialog.appId),
      );
      over.set(dialog.id, (mine.find(({ focused }) => focused) ?? mine.at(-1))?.id);
    }
    const parent = over.get(dialog.id);
    return parent !== undefined && all.some(({ id }) => id === parent) ? { parent } : {};
  };
  const isPaper = (w: ClientWindowState): boolean =>
    papers !== undefined && !isDialogWindow(w.appId) && owner(w.appId) === STICKIES;

  const readWindows = (): ReturnType<typeof compositor.state> => {
    const raw = compositor.state();
    const hints = papers?.state();
    if (raw === cachedRaw && hints === cachedHints && cachedAdjusted !== null)
      return cachedAdjusted;
    cachedRaw = raw;
    cachedHints = hints;
    papers?.keep(raw.windows);
    for (const id of over.keys()) if (!raw.windows.some((w) => w.id === id)) over.delete(id);
    const needsAdjust = raw.windows.some(
      (w) =>
        isDialogWindow(w.appId) ||
        isShapedWindow(w.appId) ||
        isPaper(w) ||
        (w.wantsFrame && ownChrome(w.appId)),
    );
    cachedAdjusted = needsAdjust
      ? {
          ...raw,
          windows: raw.windows.map((w) => {
            if (isDialogWindow(w.appId)) {
              return {
                ...w,
                ...parentOf(w, raw.windows),
                wantsFrame: false,
                backdropLook: 'vibrancy' as const,
              };
            }
            if (isShapedWindow(w.appId)) {
              return {
                ...w,
                wantsFrame: false,
                backdropLook: 'vibrancy' as const,
              };
            }
            if (papers && isPaper(w)) return papers.of(w);
            return w.wantsFrame && ownChrome(w.appId) ? { ...w, wantsFrame: false } : w;
          }),
        }
      : raw;
    return cachedAdjusted;
  };

  return {
    ...compositor,
    state: readWindows,
    subscribe: (listener) => {
      const stops = [compositor.subscribe(listener), papers?.subscribe(listener)];
      return () => stops.forEach((stop) => stop?.());
    },
    gripOf: (windowId: number) => {
      const state = readWindows().windows.find(({ id }) => id === windowId);
      if (!state || state.wantsFrame || state.fullscreen || isDialogWindow(state.appId)) return 0;
      const appId = ownerOf(state);
      return programs().find(({ id }) => id === appId)?.manifest?.window.title ?? 0;
    },
    content: (window: number) => {
      const state = readWindows().windows.find(({ id }) => id === window);
      const shaped = state !== undefined && ownerOf(state).endsWith('.phone-mirror');
      const radius =
        state?.fullscreen === true || shaped
          ? 0
          : Number((FRAME.radius * superellipseToContinuousRadiusRatio(1.4)).toFixed(2));
      return createElement(ClientWindow, {
        window,
        // Match `WindowFrame`'s `corners(FRAME.radius, 'superellipse', 1.4)` continuous radius
        // exactly so the client surface clip hugs the 0.5px frame border with zero gap and
        // prunes the offscreen corner-clip layer on both bare and framed windows.
        radius,
        smoothing: 1,
        bottomOnly: state?.wantsFrame === true,
      });
    },
  };
}
