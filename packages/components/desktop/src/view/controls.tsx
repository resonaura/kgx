/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LayoutMenu } from '@kgx/shell';
import { focusWindow, minimizeWindow, runCommand } from '@kgx/spaces';
import type { WindowControlsProps } from '@kgx/ui';
import { useShell, useShellSelector } from './context.js';

const SHORTCUTS = [
  'left',
  'right',
  'top',
  'bottom',
  'fill',
  'center',
  'back',
  'left-right',
  'right-left',
  'top-bottom',
  'bottom-top',
  'left-quarters',
  'right-quarters',
  'top-quarters',
  'bottom-quarters',
  'full-screen',
] as const;

interface ControlSlice {
  readonly active: boolean;
  readonly zoomed: boolean;
  readonly resizable: boolean;
  readonly hasZone: boolean;
  readonly keys: unknown;
  readonly keyboard: unknown;
}

const sameControlSlice = (a: ControlSlice, b: ControlSlice): boolean =>
  a.active === b.active &&
  a.zoomed === b.zoomed &&
  a.resizable === b.resizable &&
  a.hasZone === b.hasZone &&
  a.keys === b.keys &&
  a.keyboard === b.keyboard;

/** The buttons of a window: for its frame, or for a program that draws its title itself. */
export function useWindowControls(id: number): WindowControlsProps {
  const shell = useShell();
  const { active, zoomed, resizable, hasZone, keys, keyboard } = useShellSelector<ControlSlice>(
    ({ desktop, wishes }) => {
      const window = desktop.windows[id];
      return {
        active: desktop.focused === id,
        zoomed: window?.zone === 'fill',
        resizable: window?.resizable === true,
        hasZone: window?.zone != null,
        keys: wishes.keys,
        keyboard: wishes.keyboard,
      };
    },
    sameControlSlice,
  );
  return React.useMemo<WindowControlsProps>(() => {
    const choose = (command: string): void =>
      shell.act((state) => runCommand(focusWindow(state, id), command));
    const shortcuts = Object.fromEntries(
      SHORTCUTS.map((command) => [command, shell.keyMap.label(command)]),
    );
    const disabled = hasZone ? [] : ['back'];
    return {
      active,
      zoomed,
      onClose: () => shell.ports.windows.close(id),
      onMinimize: () => shell.act((state) => minimizeWindow(state, id)),
      onZoom: resizable ? () => choose('full-screen') : undefined,
      zoomMenu: (close) => (
        <LayoutMenu
          shortcuts={shortcuts}
          disabled={disabled}
          onChoose={(layout) => {
            close();
            choose(layout);
          }}
        />
      ),
    };
  }, [shell, id, active, zoomed, resizable, hasZone, keys, keyboard]);
}
