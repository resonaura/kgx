/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { BAR, DOCK, type DockItem, type DockSide } from '@kgx/shell';
import type { Screen } from '@kgx/spaces';
import type { IconLook } from '../core/ports.js';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';

/** Between the dock and the edge of the screen. */
export const DOCK_MARGIN = 6;

/** A screen as the system knows it. What the bar and the dock take of it is for the shell. */
export type ScreenLayout = Omit<Screen, 'insets'>;

export function withInsets(
  screens: readonly ScreenLayout[],
  dock: Wishes['dock'],
): readonly Screen[] {
  const tray = Math.round((DOCK.height * dock.tile) / DOCK.tile + DOCK_MARGIN);
  return screens.map((screen, index) => {
    const takes = (side: DockSide): number =>
      index === 0 && !dock.autoHide && dock.side === side ? tray : 0;
    return {
      ...screen,
      insets: {
        top: BAR.height,
        bottom: takes('bottom'),
        left: takes('left'),
        right: takes('right'),
      },
    };
  });
}

/** Reads the dock, and gives the same one back while it takes the same room of the screen. */
export function readDockShape(shell: DesktopShell): () => Wishes['dock'] {
  let kept = shell.calm().wishes.dock;
  return () => {
    const { dock } = shell.calm().wishes;
    if (dock.autoHide !== kept.autoHide || dock.tile !== kept.tile || dock.side !== kept.side)
      kept = dock;
    return kept;
  };
}

export const sameDockItem = (a: DockItem, b: DockItem): boolean =>
  a.id === b.id &&
  a.kind === b.kind &&
  a.label === b.label &&
  a.icon === b.icon &&
  a.preview === b.preview &&
  a.running === b.running &&
  a.bouncing === b.bouncing &&
  a.movable === b.movable &&
  a.badge === b.badge &&
  a.progress === b.progress;

export interface MinimizedView {
  readonly id: number;
  readonly title: string;
  readonly app: string;
  readonly width: number;
  readonly height: number;
}

/** What of the state the dock is drawn from. */
export interface DockSlice {
  readonly dock: Wishes['dock'];
  readonly strength: number;
  readonly starting: readonly string[];
  readonly look: IconLook;
  readonly tintTrash: boolean;
  readonly minimizedKey: string;
  readonly minimized: readonly MinimizedView[];
}

export const sameDockSlice = (a: DockSlice, b: DockSlice): boolean =>
  a.dock === b.dock &&
  a.strength === b.strength &&
  a.starting === b.starting &&
  a.look.appearance === b.look.appearance &&
  a.look.tint === b.look.tint &&
  a.look.dark === b.look.dark &&
  a.look.wash === b.look.wash &&
  a.tintTrash === b.tintTrash &&
  a.minimizedKey === b.minimizedKey;
