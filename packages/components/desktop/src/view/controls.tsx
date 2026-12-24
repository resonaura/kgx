/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LayoutMenu } from '@kgx/shell';
import { focusWindow, minimizeWindow, runCommand } from '@kgx/spaces';
import type { WindowControlsProps } from '@kgx/ui';
import { useShell, useShellState } from './context.js';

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

/** The buttons of a window: for its frame, or for a program that draws its title itself. */
export function useWindowControls(id: number): WindowControlsProps {
  const shell = useShell();
  const { desktop } = useShellState();
  const window = desktop.windows[id];
  const choose = (command: string): void =>
    shell.act((state) => runCommand(focusWindow(state, id), command));
  return {
    active: desktop.focused === id,
    zoomed: window?.zone === 'fill',
    onClose: () => shell.ports.windows.close(id),
    onMinimize: () => shell.act((state) => minimizeWindow(state, id)),
    onZoom: window?.resizable === true ? () => choose('full-screen') : undefined,
    zoomMenu: (close) => (
      <LayoutMenu
        shortcuts={Object.fromEntries(
          SHORTCUTS.map((command) => [command, shell.keyMap.label(command)]),
        )}
        disabled={window?.zone == null ? ['back'] : []}
        onChoose={(layout) => {
          close();
          choose(layout);
        }}
      />
    ),
  };
}
