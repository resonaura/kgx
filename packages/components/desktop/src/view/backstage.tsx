/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba } from '@kgx/ir';
import { DOCK, WindowFrame } from '@kgx/shell';
import {
  rowOf,
  spaceById,
  spaceOn,
  spacesOf,
  windowsOn,
  type ModelWindow,
  type Screen,
} from '@kgx/spaces';
import { Box, Mirror } from '@kgx/ui';
import { phoneRegion } from '../programs/phone-mirror/geometry.js';
import { isShapedWindowApp } from '../core/bridge.js';
import { useClientLook, useShell, useShellSelector, useShellState } from './context.js';
import { useWindowControls } from './controls.js';
import type { LeavingWindow } from './leaving.js';
import { useFrameMaterial } from './material.js';
import { WindowVisibleContext } from './occlusion.js';

/** The name that the small pictures of a window find it by. */
export const mirrorOf = (id: number): string => `window-${id}`;

const nothing = (): void => undefined;
const EMPTY_WINDOWS: readonly ModelWindow[] = [];

const sameWindowList = (a: readonly ModelWindow[], b: readonly ModelWindow[]): boolean =>
  a === b || (a.length === b.length && a.every((item, index) => item === b[index]));

const Waiting = React.memo(function Waiting({
  window,
  screen,
}: {
  readonly window: ModelWindow;
  readonly screen: Screen;
}) {
  const { ports } = useShell();
  const { id, title, rect, space } = window;
  const full = useShellSelector((state) => spaceById(state.desktop, space)?.kind === 'full');
  const materialWish = useShellSelector((state) => state.wishes.material);
  const { frame } = screen;
  const client = useClientLook(id);
  const controls = useWindowControls(id);
  const material = useFrameMaterial(client?.backdropLook ?? materialWish, false, space);
  const localRect = React.useMemo(
    () => ({ ...rect, x: rect.x - frame.x, y: rect.y - frame.y }),
    [rect, frame.x, frame.y],
  );
  return (
    <WindowFrame
      title={title}
      rect={localRect}
      active={false}
      resizable={false}
      bare={client?.wantsFrame === false}
      chromeless={isShapedWindowApp(window.app)}
      full={full}
      backdrop={
        client?.backdrop?.length
          ? client.backdrop
          : isShapedWindowApp(window.app)
            ? [phoneRegion(rect.width, rect.height)]
            : undefined
      }
      material={material}
      mirrorName={mirrorOf(id)}
      onFocus={nothing}
      {...controls}
    >
      <WindowVisibleContext.Provider value={false}>
        {ports.windows.content(id)}
      </WindowVisibleContext.Provider>
    </WindowFrame>
  );
});

/**
 * The windows of the desktops that a screen does not show now, behind its wallpaper. There they
 * run and draw, so that the small pictures of the desktops show them as they are.
 */
export const Backstage = React.memo(function Backstage({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement {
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
          zIndex: -10,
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
});

/**
 * Keeps minimised windows alive backstage behind the wallpaper so `<Mirror>` renders live
 * miniature thumbnails in the Dock and window state is preserved across minimize/restore.
 */
export const MinimizedBackstage = React.memo(function MinimizedBackstage({
  screen,
  excluding,
}: {
  readonly screen: Screen;
  readonly excluding?: ReadonlyMap<number, LeavingWindow>;
}): React.ReactElement | null {
  const onFullSpace = useShellSelector(
    ({ desktop }) => spaceOn(desktop, screen.id)?.kind === 'full',
  );
  const minimized = useShellSelector<readonly ModelWindow[]>(({ desktop }) => {
    if (spaceOn(desktop, screen.id)?.kind === 'full') return EMPTY_WINDOWS;
    let list: ModelWindow[] | null = null;
    for (const id of desktop.order) {
      const window = desktop.windows[id];
      if (!window?.minimized) continue;
      const cx = window.rect.x + window.rect.width / 2;
      const cy = window.rect.y + window.rect.height / 2;
      const ownerScreen =
        desktop.screens.find(
          (s) =>
            cx >= s.frame.x &&
            cx < s.frame.x + s.frame.width &&
            cy >= s.frame.y &&
            cy < s.frame.y + s.frame.height,
        ) ?? desktop.screens[0];
      if (ownerScreen?.id === screen.id) {
        if (list === null) list = [];
        list.push(window);
      }
    }
    return list ?? EMPTY_WINDOWS;
  }, sameWindowList);
  const ready = excluding?.size
    ? minimized.filter((window) => excluding.get(window.id)?.kind !== 'dock')
    : minimized;
  if (onFullSpace || ready.length === 0) return null;
  const { frame } = screen;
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
          zIndex: -10,
        },
        pointerEvents: 'none',
      }}
    >
      {ready.map((window) => (
        <Waiting key={window.id} window={window} screen={screen} />
      ))}
    </Box>
  );
});

/** Live aspect-ratio miniature preview of a minimised window rendered via `<Mirror>`. */
export function WindowPreview({
  id,
  width,
  height,
  box,
}: {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly box: number;
}): React.ReactElement {
  const aspect = width > 0 && height > 0 ? width / height : 4 / 3;
  const inset = box * 0.94;
  const thumbW = aspect >= 1 ? inset : Math.max(inset * 0.42, inset * aspect);
  const thumbH = aspect >= 1 ? Math.max(inset * 0.38, inset / aspect) : inset;
  const ratio = box / (DOCK.tile * 0.94);
  const radius = 6 * ratio;
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          width: px(thumbW),
          height: px(thumbH),
          position: 'relative',
        },
        corners: corners(radius, 'superellipse', 1.4),
        shadows: [
          { offsetX: 0, offsetY: 1 * ratio, blurRadius: 4 * ratio, color: rgba(0, 0, 0, 0.26) },
          { offsetX: 0, offsetY: 0, blurRadius: 2 * ratio, color: rgba(0, 0, 0, 0.16) },
        ],
      }}
    >
      <Box
        style={{
          layout: {
            width: px(thumbW),
            height: px(thumbH),
            overflow: 'hidden',
            position: 'relative',
          },
          corners: corners(radius, 'superellipse', 1.4),
          border: { width: 0.5 * ratio, style: 'solid', color: colorToken('materialRim') },
        }}
      >
        <Mirror
          source={mirrorOf(id)}
          style={{ layout: { width: px(thumbW), height: px(thumbH) }, pointerEvents: 'none' }}
        />
      </Box>
    </Box>
  );
}
