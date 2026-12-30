/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useLocalize } from '../locale/i18n.js';
import type { ClientWindowState, ModelWindow } from '@kgx/spaces';
import type { DesktopShell, ShellState } from '../core/shell.js';
import type { IconLook, Port } from '../core/ports.js';
import { iconLook } from '../core/wishes.js';
import type { AppEntry } from '../core/ports.js';
import type { ShellIcon } from '@kgx/shell';

const ShellContext = React.createContext<DesktopShell | null>(null);
export const useOptionalShell = () => React.useContext(ShellContext);
export const ShellProvider = ShellContext.Provider;

export function useShell(): DesktopShell {
  const shell = React.useContext(ShellContext);
  if (!shell) throw new Error('This part belongs inside a Desktop.');
  return shell;
}

/** The state of the shell. It does not follow each step of a window in the hand. */
export function useShellState(): ShellState {
  const shell = useShell();
  return React.useSyncExternalStore(shell.subscribeCalm, shell.calm, shell.calm);
}

/**
 * Selects a slice of calm shell state, returning the previous reference while `equal` holds so
 * unrelated shell changes (menu bar, search, banners, other windows) trigger zero re-renders.
 */
export function useShellSelector<Part>(
  select: (state: ShellState) => Part,
  equal: (a: Part, b: Part) => boolean = Object.is,
): Part {
  const shell = useShell();
  const selectRef = React.useRef(select);
  const equalRef = React.useRef(equal);
  selectRef.current = select;
  equalRef.current = equal;
  const cache = React.useRef<{ readonly value: Part } | null>(null);
  const read = React.useCallback((): Part => {
    const next = selectRef.current(shell.calm());
    if (cache.current !== null && equalRef.current(cache.current.value, next)) {
      return cache.current.value;
    }
    cache.current = { value: next };
    return next;
  }, [shell]);
  return React.useSyncExternalStore(shell.subscribeCalm, read, read);
}

/** Selects a slice of a port's state with cached snapshot stability. */
export function usePortSelector<State, Part>(
  port: Port<State>,
  select: (state: State) => Part,
  equal: (a: Part, b: Part) => boolean = Object.is,
): Part {
  const selectRef = React.useRef(select);
  const equalRef = React.useRef(equal);
  selectRef.current = select;
  equalRef.current = equal;
  const cache = React.useRef<{ readonly value: Part } | null>(null);
  const read = React.useCallback((): Part => {
    const next = selectRef.current(port.state());
    if (cache.current !== null && equalRef.current(cache.current.value, next)) {
      return cache.current.value;
    }
    cache.current = { value: next };
    return next;
  }, [port]);
  return React.useSyncExternalStore(port.subscribe, read, read);
}

/**
 * What `pick` takes of a window as it is at this moment, also while it is moved or resized. It
 * draws anew only when that is another value.
 */
export function useLiveWindow<Part>(
  id: number,
  pick: (window: ModelWindow | undefined) => Part,
): Part {
  const shell = useShell();
  const pickRef = React.useRef(pick);
  pickRef.current = pick;
  const subscribe = React.useCallback(
    (listener: () => void) => shell.subscribeWindow(id, listener),
    [shell, id],
  );
  const read = React.useCallback(
    (): Part => pickRef.current(shell.state().desktop.windows[id]),
    [shell, id],
  );
  return React.useSyncExternalStore(subscribe, read, read);
}

type ClientLook = Pick<
  ClientWindowState,
  'wantsFrame' | 'fullscreen' | 'backdrop' | 'backdropLook' | 'note'
>;

// A compositor publishes one immutable list to all the frames. Index it once per update.
const clients = new WeakMap<readonly ClientWindowState[], Map<number, ClientWindowState>>();

function clientOf(list: readonly ClientWindowState[], id: number): ClientWindowState | undefined {
  let index = clients.get(list);
  if (!index) {
    index = new Map();
    for (const client of list) index.set(client.id, client);
    clients.set(list, index);
  }
  return index.get(id);
}

function sameLook(a: ClientLook, b: ClientLook): boolean {
  if (
    a.wantsFrame !== b.wantsFrame ||
    a.fullscreen !== b.fullscreen ||
    a.backdropLook !== b.backdropLook ||
    a.note !== b.note
  )
    return false;
  if (a.backdrop === b.backdrop) return true;
  if ((a.backdrop?.length ?? 0) !== (b.backdrop?.length ?? 0)) return false;
  return (
    a.backdrop?.every(({ x, y, width, height }, i) => {
      const other = b.backdrop?.[i];
      return other?.x === x && other.y === y && other.width === width && other.height === height;
    }) ?? true
  );
}

/** What a program asks its frame to look like. A compositor tells it anew at every move. */
export function useClientLook(id: number): ClientLook | undefined {
  const { windows } = useShell().ports;
  const read = React.useMemo(() => {
    let known: ClientLook | undefined;
    return (): ClientLook | undefined => {
      const now = clientOf(windows.state().windows, id);
      if (now !== known && (!now || !known || !sameLook(now, known))) known = now;
      return known;
    };
  }, [windows, id]);
  return React.useSyncExternalStore(windows.subscribe, read, read);
}

export const usePort = <State>(port: Port<State>): State =>
  React.useSyncExternalStore(port.subscribe, port.state, port.state);

export interface AppView extends AppEntry {
  readonly icon?: ShellIcon;
}

const sameIconLook = (a: IconLook, b: IconLook): boolean =>
  a.appearance === b.appearance && a.tint === b.tint && a.dark === b.dark && a.wash === b.wash;

/** The programs with their icons as the person wants them. */
export function useApps(): {
  readonly all: readonly AppView[];
  readonly of: (id: string) => AppView;
} {
  const { ports } = useShell();
  const localize = useLocalize();
  const installed = usePortSelector(ports.apps, (state) => state.installed);
  const look = useShellSelector((state) => iconLook(state.wishes), sameIconLook);
  return React.useMemo(() => {
    // One that brings no icon, or none for this look, has the sheet that icons are drawn on.
    const icon = (id: string): ShellIcon | undefined =>
      ports.apps.icon(id, look) ?? ports.apps.icon('generic', look);
    const all = installed.map((app) => ({
      ...app,
      name: localize(app.name),
      icon: icon(app.id),
    }));
    const byId = new Map(all.map((app) => [app.id, app]));
    return {
      all,
      of: (id) => byId.get(id) ?? { id, name: id, icon: icon(id) },
    };
  }, [installed, localize, look, ports.apps]);
}
