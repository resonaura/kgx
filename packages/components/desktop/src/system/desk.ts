/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { APPS_LAYOUTS, APPS_VIEWS, type AppsLayout, type AppsView } from './apps.js';

/** The edges of the screen that the dock may be at. */
export const DOCK_SIDES = ['left', 'bottom', 'right'] as const;

export const CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;
export type Corner = (typeof CORNERS)[number];

/** What the pointer in a corner of the screen may do. */
export const CORNER_ACTIONS = [
  'none',
  'overview',
  'app-windows',
  'show-desktop',
  'notifications',
  'launchpad',
  'quick-note',
  'screen-saver',
  'lock',
  'display-sleep',
] as const;
export type CornerAction = (typeof CORNER_ACTIONS)[number];

/** A key that has to be held, so that a corner is not met by accident. */
export const CORNER_KEYS = ['none', 'super', 'shift', 'alt', 'ctrl'] as const;
export type CornerKey = (typeof CORNER_KEYS)[number];

export interface CornerWish {
  readonly action: CornerAction;
  readonly key: CornerKey;
}

export interface DeskWishes {
  readonly disabledShares: readonly string[];
  readonly stacks: boolean;
  readonly groupBy: 'kind' | 'opened' | 'added' | 'created' | 'modified' | 'tags';
  readonly showFiles: boolean;
  readonly showDrives: boolean;
  readonly showExternal: boolean;
  readonly showServers: boolean;
  readonly iconSize: number;
  readonly corners: Readonly<Record<Corner, CornerWish>>;
  /** A press on the bare wallpaper moves the windows aside. */
  readonly reveal: boolean;
  /** Programs that the shell starts with, besides those that were open. */
  readonly login: readonly string[];
  readonly appsView: AppsView;
  readonly appsLayout: AppsLayout;
}

const NOTHING: CornerWish = { action: 'none', key: 'none' };
export const DESK: DeskWishes = {
  corners: { topLeft: NOTHING, topRight: NOTHING, bottomLeft: NOTHING, bottomRight: NOTHING },
  disabledShares: [],
  stacks: false,
  groupBy: 'kind',
  showFiles: true,
  showDrives: true,
  showExternal: true,
  showServers: true,
  iconSize: 56,
  reveal: true,
  login: [],
  appsView: 'apps',
  appsLayout: 'grid',
};

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};

function readCorner(value: unknown, or: CornerWish): CornerWish {
  const { action, key } = fields(value);
  return {
    action: CORNER_ACTIONS.find((name) => name === action) ?? or.action,
    key: CORNER_KEYS.find((name) => name === key) ?? or.key,
  };
}

export function readDesk(value: unknown, or: DeskWishes): DeskWishes {
  if (value === undefined) return or;
  const {
    corners,
    reveal,
    login,
    appsView,
    appsLayout,
    showFiles,
    showDrives,
    showExternal,
    showServers,
    iconSize,
  } = fields(value);
  const { disabledShares, stacks, groupBy } = fields(value);
  const all = fields(corners);
  return {
    corners: {
      topLeft: readCorner(all.topLeft, or.corners.topLeft),
      topRight: readCorner(all.topRight, or.corners.topRight),
      bottomLeft: readCorner(all.bottomLeft, or.corners.bottomLeft),
      bottomRight: readCorner(all.bottomRight, or.corners.bottomRight),
    },
    disabledShares: Array.isArray(disabledShares)
      ? [
          ...new Set(
            disabledShares.filter((id): id is string => typeof id === 'string' && id.length < 64),
          ),
        ].slice(0, 64)
      : or.disabledShares,
    stacks: typeof stacks === 'boolean' ? stacks : or.stacks,
    groupBy:
      groupBy === 'opened' ||
      groupBy === 'added' ||
      groupBy === 'created' ||
      groupBy === 'kind' ||
      groupBy === 'modified' ||
      groupBy === 'tags'
        ? groupBy
        : or.groupBy,
    showFiles: typeof showFiles === 'boolean' ? showFiles : or.showFiles,
    showDrives: typeof showDrives === 'boolean' ? showDrives : or.showDrives,
    showExternal: typeof showExternal === 'boolean' ? showExternal : or.showExternal,
    showServers: typeof showServers === 'boolean' ? showServers : or.showServers,
    iconSize:
      typeof iconSize === 'number' && Number.isFinite(iconSize)
        ? Math.min(96, Math.max(36, Math.round(iconSize)))
        : or.iconSize,
    reveal: typeof reveal === 'boolean' ? reveal : or.reveal,
    login: Array.isArray(login)
      ? login.filter((id): id is string => typeof id === 'string' && id.length < 200).slice(0, 64)
      : or.login,
    appsView: APPS_VIEWS.find((name) => name === appsView) ?? or.appsView,
    appsLayout: APPS_LAYOUTS.find((name) => name === appsLayout) ?? or.appsLayout,
  };
}

export interface HeldKeys {
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

export const isHeld = (key: CornerKey, held: HeldKeys): boolean =>
  key === 'none' ||
  (key === 'super' && held.metaKey === true) ||
  (key === 'shift' && held.shiftKey === true) ||
  (key === 'alt' && held.altKey === true) ||
  (key === 'ctrl' && held.ctrlKey === true);
