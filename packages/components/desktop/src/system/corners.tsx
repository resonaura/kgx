/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import type { Screen } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { runControlAction } from '../controls/actions.js';
import type { DesktopShell } from '../core/shell.js';
import { CORNERS, isHeld, type Corner, type CornerAction, type HeldKeys } from './desk.js';
import { useShell, useShellSelector } from '../view/context.js';

/** The pointer that only brushes a corner does nothing. */
export const DWELL_MS = 180;
const SIZE = 3;

export function runCorner(shell: DesktopShell, action: CornerAction, screen: string): void {
  switch (action) {
    case 'none':
      return;
    case 'overview':
    case 'app-windows':
    case 'launchpad':
      return shell.command(action);
    case 'show-desktop':
      return shell.pressDesktop();
    case 'notifications': {
      const open = shell.state().bar?.id === 'clock';
      return shell.set({ bar: open ? null : { screen, id: 'clock' }, view: 'desk' });
    }
    case 'lock':
      return shell.leaveSession('lock');
    default:
      runControlAction(action, shell);
  }
}

const HotCorner = React.memo(function HotCorner({
  corner,
  screen,
}: {
  readonly corner: Corner;
  readonly screen: string;
}) {
  const shell = useShell();
  const rest = React.useRef<{ timer?: ReturnType<typeof setTimeout>; done: boolean }>({
    done: false,
  });
  const leave = React.useCallback(() => {
    clearTimeout(rest.current.timer);
    rest.current = { done: false };
  }, []);
  React.useEffect(() => leave, [leave]);
  const move = React.useCallback(
    (held: HeldKeys & { readonly buttons: number }) => {
      const now = rest.current;
      const { action, key } = shell.state().wishes.desk.corners[corner];
      // With a button down the person drags something, and does not ask for this.
      if (now.done || now.timer !== undefined || held.buttons !== 0 || !isHeld(key, held)) return;
      now.timer = setTimeout(() => {
        now.done = true;
        if (!shell.state().held) runCorner(shell, action, screen);
      }, DWELL_MS);
    },
    [shell, corner, screen],
  );
  const [top, left] = [corner.startsWith('top'), corner.endsWith('Left')];
  return (
    <Box
      ariaHidden
      dataKind="hot-corner"
      dataAttrs={{ 'data-corner': corner }}
      onPointerMoveEvent={move}
      onPointerLeave={leave}
      style={{
        layout: {
          position: 'absolute',
          inset: { [top ? 'top' : 'bottom']: px(0), [left ? 'left' : 'right']: px(0) },
          width: px(SIZE),
          height: px(SIZE),
          zIndex: 7700,
        },
        pointerEvents: 'auto',
      }}
    />
  );
});

/** The corners of a screen that do something. */
export const HotCorners = React.memo(function HotCorners({ screen }: { readonly screen: Screen }) {
  const corners = useShellSelector((state) => state.wishes.desk.corners);
  return (
    <>
      {CORNERS.filter((corner) => corners[corner].action !== 'none').map((corner) => (
        <HotCorner key={corner} corner={corner} screen={screen.id} />
      ))}
    </>
  );
});

/** The pointer has to stay at the edge: on its way to a corner it only passes by. */
export const CALL_MS = 350;

/** The lower edge of a screen without the dock. The pointer that is pushed there brings it. */
export const DockCall = React.memo(function DockCall({ screen }: { readonly screen: string }) {
  const shell = useShell();
  const wanted = useShellSelector(
    ({ view, wishes }) => view === 'desk' && wishes.dock.side === 'bottom',
  );
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = React.useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  React.useEffect(() => leave, [leave, wanted]);
  const move = React.useCallback(
    ({ buttons }: { readonly buttons: number }) => {
      if (timer.current !== undefined || buttons !== 0) return;
      timer.current = setTimeout(() => {
        if (!shell.state().held) shell.set({ dockScreen: screen });
      }, CALL_MS);
    },
    [shell, screen],
  );
  if (!wanted) return null;
  return (
    <Box
      ariaHidden
      dataKind="dock-call"
      onPointerMoveEvent={move}
      onPointerLeave={leave}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), bottom: px(0) },
          height: px(SIZE),
          zIndex: 7600,
        },
        pointerEvents: 'auto',
      }}
    />
  );
});
