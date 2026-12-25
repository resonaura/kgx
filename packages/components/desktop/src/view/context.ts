/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ClientWindowState, ModelWindow } from '@kgx/spaces';
import type { DesktopShell, ShellState } from '../core/shell.js';
import type { Port } from '../core/ports.js';
import { iconLook } from '../core/wishes.js';
import type { AppEntry } from '../core/ports.js';
import type { ShellIcon } from '@kgx/shell';

const ShellContext = React.createContext<DesktopShell | null>(null);
export const ShellProvider = ShellContext.Provider;

export function useShell(): DesktopShell {
  const shell = React.useContext(ShellContext);
  if (!shell) throw new Error('This part belongs inside a Desktop.');
  return shell;
}

/** The state of the shell. It does not follow each step of a window in the hand. */
export function useShellState(): ShellState {
  const shell = useShell();
  return React.useSyncExternalStore(shell.subscribe, shell.calm, shell.calm);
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
  const read = (): Part => pick(shell.state().desktop.windows[id]);
  return React.useSyncExternalStore(shell.subscribe, read, read);
}

type ClientLook = Pick<
  ClientWindowState,
  'wantsFrame' | 'fullscreen' | 'backdrop' | 'backdropLook'
>;

const lookOf = ({ wantsFrame, fullscreen, backdrop, backdropLook }: ClientLook): string =>
  [
    wantsFrame,
    fullscreen,
    backdropLook,
    ...(backdrop ?? []).flatMap(({ x, y, width, height }) => [x, y, width, height]),
  ].join(' ');

/** What a program asks its frame to look like. A compositor tells it anew at every move. */
export function useClientLook(id: number): ClientLook | undefined {
  const { windows } = useShell().ports;
  const read = React.useMemo(() => {
    let known: ClientLook | undefined;
    return (): ClientLook | undefined => {
      const now = windows.state().windows.find((window) => window.id === id);
      if (!now || !known || lookOf(now) !== lookOf(known)) known = now;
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

/** The programs with their icons as the person wants them. */
export function useApps(): {
  readonly all: readonly AppView[];
  readonly of: (id: string) => AppView;
} {
  const { ports } = useShell();
  const { wishes } = useShellState();
  const { installed } = usePort(ports.apps);
  const look = iconLook(wishes);
  const all = installed.map((app) => ({ ...app, icon: ports.apps.icon(app.id, look) }));
  return {
    all,
    of: (id) => all.find((app) => app.id === id) ?? { id, name: id },
  };
}
