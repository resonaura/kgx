/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  renameSpace,
  setSeparate,
  setTiled,
  spaceOn,
  type DesktopSettings,
  type DesktopState,
} from '@kgx/spaces';
import type { AppEntry, Port } from './ports.js';
import type { DesktopShell } from './shell.js';
import { readWishes, WISHES, type Wishes } from './wishes.js';

/** What the person can set, for a program that may be another process than the shell. */
export interface SettingsState {
  readonly canLock?: boolean;
  /** The colours of the whole screen can be changed. */
  readonly canColor?: boolean;
  /** The programs there are, by name. */
  readonly apps?: readonly { readonly id: string; readonly name: string }[];
  readonly wishes: Wishes;
  readonly spaces: DesktopSettings;
  /** The desktop that the person is on. */
  readonly desktop: { readonly name: string; readonly tiled: boolean; readonly full: boolean };
}

export interface SettingsChange {
  readonly previewLock?: boolean;
  readonly wishes?: Partial<Wishes>;
  readonly spaces?: Partial<DesktopSettings>;
  readonly desktop?: { readonly name?: string; readonly tiled?: boolean };
}

export interface SettingsPort extends Port<SettingsState> {
  readonly applyTimeLocale?: (
    before: Wishes['timeLocale'],
    next: Wishes['timeLocale'],
  ) => Promise<Wishes['timeLocale']>;
  readonly change: (change: SettingsChange) => void;
}

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
const MOST_GAP = 64;
const LONGEST_NAME = 80;

function readSpaces(value: unknown, or: DesktopSettings): DesktopSettings {
  const { separate, gap, edges, bar, held, follow, magnetic } = fields(value);
  const flag = (wanted: unknown, now: boolean): boolean =>
    typeof wanted === 'boolean' ? wanted : now;
  return {
    separate: flag(separate, or.separate),
    gap: typeof gap === 'number' && gap >= 0 && gap <= MOST_GAP ? gap : or.gap,
    edges: flag(edges, or.edges),
    follow: flag(follow, or.follow),
    magnetic: flag(magnetic, or.magnetic),
    bar: flag(bar, or.bar),
    held: flag(held, or.held),
  };
}

function readDesktop(value: unknown): NonNullable<SettingsChange['desktop']> {
  const { name, tiled } = fields(value);
  return {
    ...(typeof name === 'string' ? { name: name.slice(0, LONGEST_NAME) } : {}),
    ...(typeof tiled === 'boolean' ? { tiled } : {}),
  };
}

function readApp(value: unknown): NonNullable<SettingsState['apps']> {
  const { id, name } = fields(value);
  return typeof id === 'string' && typeof name === 'string' ? [{ id, name }] : [];
}

/** The whole state from what another process sent, with `or` for all that is not good. */
export function readSettings(value: unknown, or: SettingsState): SettingsState {
  const { wishes, spaces, desktop, canLock, canColor, apps } = fields(value);
  const full = fields(desktop).full;
  return {
    ...(canLock === true ? { canLock: true } : {}),
    ...(canColor === true ? { canColor: true } : {}),
    ...(Array.isArray(apps) ? { apps: apps.flatMap(readApp) } : {}),
    wishes: readWishes(wishes, or.wishes),
    spaces: readSpaces(spaces, or.spaces),
    desktop: {
      ...or.desktop,
      ...readDesktop(desktop),
      full: typeof full === 'boolean' ? full : or.desktop.full,
    },
  };
}

/** Before the shell has told anything. */
export const SETTINGS: SettingsState = {
  wishes: WISHES,
  spaces: {
    separate: true,
    gap: 0,
    edges: true,
    bar: true,
    held: true,
    follow: true,
    magnetic: true,
  },
  desktop: { name: '', tiled: false, full: false },
};

/** The settings of a shell. Changes may come from another process, so nothing bad gets in. */
export function settingsOf(shell: DesktopShell): SettingsPort {
  let from:
    | {
        readonly wishes: Wishes;
        readonly desktop: DesktopState;
        readonly installed: readonly AppEntry[];
      }
    | undefined;
  let apps: SettingsState['apps'] = [];
  let last = SETTINGS;
  const state = (): SettingsState => {
    const { wishes, desktop } = shell.calm();
    const { installed } = shell.ports.apps.state();
    if (from?.wishes === wishes && from.desktop === desktop && from.installed === installed)
      return last;
    if (from?.installed !== installed) apps = installed.map(({ id, name }) => ({ id, name }));
    from = { wishes, desktop, installed };
    const space = spaceOn(desktop, desktop.screen);
    const next: SettingsState = {
      ...(shell.ports.session.can.includes('lock') ? { canLock: true } : {}),
      ...(shell.ports.display.setColors ? { canColor: true } : {}),
      apps,
      wishes,
      spaces: desktop.settings,
      desktop: {
        name: space?.name ?? '',
        tiled: space?.tiled === true,
        full: space?.kind !== 'desktop',
      },
    };
    const same =
      last.wishes === next.wishes &&
      last.apps === next.apps &&
      last.spaces === next.spaces &&
      last.desktop.name === next.desktop.name &&
      last.desktop.tiled === next.desktop.tiled &&
      last.desktop.full === next.desktop.full;
    if (!same) last = next;
    return last;
  };
  return {
    state,
    subscribe: shell.subscribeCalm,
    change: ({ wishes, spaces, desktop, previewLock }) => {
      if (previewLock === true && shell.ports.session.can.includes('lock'))
        shell.leaveSession('lock');
      if (wishes) {
        const now = shell.state().wishes;
        shell.wish(readWishes({ ...now, ...wishes }, now));
      }
      const { name, tiled } = readDesktop(desktop);
      shell.act((before) => {
        const settings = readSpaces(spaces, before.settings);
        let next =
          settings.separate === before.settings.separate
            ? before
            : setSeparate(before, settings.separate);
        if (spaces) next = { ...next, settings: { ...next.settings, ...settings } };
        const space = spaceOn(next, next.screen);
        if (space && name !== undefined) next = renameSpace(next, space.id, name);
        if (space?.kind === 'desktop' && tiled !== undefined)
          next = setTiled(next, space.id, tiled);
        return next;
      });
    },
  };
}
