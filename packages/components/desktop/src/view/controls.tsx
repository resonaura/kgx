/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LayoutMenu } from '@kgx/shell';
import { focusWindow, minimizeWindow, runCommand } from '@kgx/spaces';
import type { WindowControlsProps } from '@kgx/ui';
import { useLocalize } from '../locale/i18n.js';
import { useShell, useShellSelector } from './context.js';

const SHORTCUTS = [
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'fill',
  'center',
  'back',
  'left-right',
  'right-left',
  'top-bottom',
  'bottom-top',
  'quarters',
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
  const localize = useLocalize();
  const { active, zoomed, resizable, hasZone } = useShellSelector<ControlSlice>(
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
  const { keyMap } = shell;
  const shortcuts = React.useMemo(
    () => Object.fromEntries(SHORTCUTS.map((command) => [command, keyMap.label(command)])),
    [keyMap],
  );
  const choose = React.useCallback(
    (command: string): void => shell.act((state) => runCommand(focusWindow(state, id), command)),
    [shell, id],
  );
  const onClose = React.useCallback(() => shell.ports.windows.close(id), [shell, id]);
  const onMinimize = React.useCallback(
    () => shell.act((state) => minimizeWindow(state, id)),
    [shell, id],
  );
  const onZoom = React.useMemo(
    () => (resizable ? () => choose('full-screen') : undefined),
    [resizable, choose],
  );
  const zoomMenu = React.useCallback(
    (close: () => void) => (
      <LayoutMenu
        shortcuts={shortcuts}
        localize={localize}
        disabled={hasZone ? [] : ['back']}
        onChoose={(layout) => {
          close();
          choose(layout);
        }}
      />
    ),
    [shortcuts, localize, hasZone, choose],
  );
  return React.useMemo<WindowControlsProps>(
    () => ({ active, zoomed, onClose, onMinimize, onZoom, zoomMenu }),
    [active, zoomed, onClose, onMinimize, onZoom, zoomMenu],
  );
}
