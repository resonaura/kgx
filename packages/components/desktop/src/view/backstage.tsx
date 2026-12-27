/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { WindowFrame } from '@kgx/shell';
import { rowOf, spaceById, spacesOf, windowsOn, type ModelWindow, type Screen } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { useClientLook, useShell, useShellState } from './context.js';
import { useWindowControls } from './controls.js';
import { useWindowMaterial } from './material.js';

/** The name that the small pictures of a window find it by. */
export const mirrorOf = (id: number): string => `window-${id}`;

const nothing = (): void => undefined;

function Waiting({ window, screen }: { readonly window: ModelWindow; readonly screen: Screen }) {
  const { ports } = useShell();
  const { desktop, wishes } = useShellState();
  const { id, title, rect, space } = window;
  const { frame } = screen;
  const client = useClientLook(id);
  return (
    <WindowFrame
      title={title}
      rect={{ ...rect, x: rect.x - frame.x, y: rect.y - frame.y }}
      active={false}
      resizable={false}
      bare={client?.wantsFrame === false}
      full={spaceById(desktop, space)?.kind === 'full'}
      backdrop={client?.backdrop}
      material={useWindowMaterial(client?.backdropLook ?? wishes.material)}
      mirrorName={mirrorOf(id)}
      onFocus={nothing}
      {...useWindowControls(id)}
    >
      {ports.windows.content(id)}
    </WindowFrame>
  );
}

/**
 * The windows of the desktops that a screen does not show now, behind its wallpaper. There they
 * run and draw, so that the small pictures of the desktops show them as they are.
 */
export function Backstage({ screen }: { readonly screen: Screen }): React.ReactElement {
  const { desktop } = useShellState();
  const { frame } = screen;
  const row = rowOf(desktop, screen.id);
  const away = spacesOf(desktop, row).filter(({ id }) => id !== desktop.current[row]);
  return (
    <Box
      ariaHidden
      inert
      dataKind="backstage"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
        },
        pointerEvents: 'none',
      }}
    >
      {away.map(({ id }) => (
        <Box key={id} style={{ layout: { position: 'absolute', inset: insets(0) } }}>
          {windowsOn(desktop, screen.id, id)
            .filter(({ space }) => space === id)
            .map((window) => (
              <Waiting key={window.id} window={window} screen={screen} />
            ))}
        </Box>
      ))}
    </Box>
  );
}

/**
 * Keeps minimised windows alive backstage behind the wallpaper so `<Mirror>` renders live
 * miniature thumbnails in the Dock and window state is preserved across minimize/restore.
 */
export function MinimizedBackstage({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement | null {
  const { desktop } = useShellState();
  const { frame } = screen;
  const minimized = desktop.order.flatMap((id) => {
    const window = desktop.windows[id];
    if (!window?.minimized) return [];
    const ownerScreen =
      desktop.screens.find((s) => {
        const cx = window.rect.x + window.rect.width / 2;
        const cy = window.rect.y + window.rect.height / 2;
        return (
          cx >= s.frame.x &&
          cx < s.frame.x + s.frame.width &&
          cy >= s.frame.y &&
          cy < s.frame.y + s.frame.height
        );
      }) ?? desktop.screens[0];
    return ownerScreen?.id === screen.id ? [window] : [];
  });
  if (minimized.length === 0) return null;
  return (
    <Box
      ariaHidden
      inert
      dataKind="minimized-backstage"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
        },
        pointerEvents: 'none',
      }}
    >
      {minimized.map((window) => (
        <Waiting key={window.id} window={window} screen={screen} />
      ))}
    </Box>
  );
}
