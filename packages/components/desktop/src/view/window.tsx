/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import { insets, px } from '@kgx/ir';
import { WindowFrame } from '@kgx/shell';
import {
  focusWindow,
  spaceById,
  zoomWindow,
  type ClientWindowState,
  type ModelWindow,
  type Rect,
  type Spread,
} from '@kgx/spaces';
import { Box, useKgxUi } from '@kgx/ui';
import type { WindowsPort } from '../core/ports.js';
import { mirrorOf } from './backstage.js';
import { useClientLook, useLiveWindow, useShell, useShellState } from './context.js';
import { useWindowControls } from './controls.js';
import { useWindowMaterial } from './material.js';

export interface DesktopWindowProps {
  readonly window: ModelWindow;
  /** The screen, whose corner is the origin of what is drawn. */
  readonly frame: Rect;
  readonly z: number;
  /** Moves it with its desktop while that comes or goes. */
  readonly layer: (handle: HostMotionLayerHandle | null) => void;
  readonly spread?: Spread;
  /** Out of the way: in another view, or aside to show the desktop. */
  readonly away?: 'faded' | 'left' | 'right' | 'dock';
  readonly inert: boolean;
}

/** What the program draws. It is asked for again when its frame changes, not when it moves. */
const Content = React.memo(function Content({
  id,
  windows,
}: Pick<Partial<ClientWindowState>, 'wantsFrame' | 'fullscreen'> & {
  readonly id: number;
  readonly windows: WindowsPort;
}) {
  return <>{windows.content(id)}</>;
});

/** A window in its frame, wherever the view of the shell wants it. */
export function DesktopWindow({
  window: resting,
  frame,
  z,
  layer,
  spread,
  away,
  inert,
}: DesktopWindowProps): React.ReactElement {
  const shell = useShell();
  const { desktop, held, wishes } = useShellState();
  const still = useKgxUi().viewport.reducedMotion;
  const { id } = resting;
  // While it is only moved, `mover` takes it along and nothing is rendered.
  const window =
    useLiveWindow(id, (now) =>
      now?.rect.width === resting.rect.width && now.rect.height === resting.rect.height
        ? resting
        : now,
    ) ?? resting;
  const { rect } = window;
  const { windows } = shell.ports;
  const client = useClientLook(id);
  const full = spaceById(desktop, window.space)?.kind === 'full';
  const mine = held?.window === id;
  const mover = React.useRef<HostMotionLayerHandle>(null);
  React.useLayoutEffect(() => {
    if (!mine) return undefined;
    const follow = (): void => {
      const at = shell.state().desktop.windows[id]?.rect;
      if (at) mover.current?.set({ left: at.x, top: at.y });
    };
    follow();
    const stop = shell.subscribe(follow);
    return () => {
      stop();
      // A drag that is given up ends where it began, and no render would tell.
      follow();
    };
  }, [mine, shell, id]);

  // All transforms count from the corner of the screen, which is where this box is.
  const about = (scale: number, x: number, y: number) => ({
    x: x - rect.x * scale + frame.x * scale,
    y: y - rect.y * scale + frame.y * scale,
    scale,
  });
  const centre = { x: rect.x - frame.x + rect.width / 2, y: rect.y - frame.y + rect.height / 2 };
  const smaller = (scale: number, x = centre.x, y = centre.y) =>
    about(scale, x - (rect.width * scale) / 2, y - (rect.height * scale) / 2);
  const place = spread
    ? { ...about(spread.scale, spread.rect.x, spread.rect.y), opacity: 1 }
    : away === 'dock'
      ? { ...smaller(still ? 1 : 0.08, frame.width / 2, frame.height - 30), opacity: 0 }
      : away === 'faded'
        ? { ...smaller(1), opacity: 0 }
        : away === undefined
          ? { x: 0, y: 0, scale: 1, opacity: 1 }
          : {
              x:
                away === 'left'
                  ? -rect.x + frame.x - rect.width + 6
                  : frame.x + frame.width - rect.x - 6,
              y: 0,
              scale: 1,
              opacity: still ? 0 : 1,
            };

  const controls = useWindowControls(id);
  const material = useWindowMaterial(client?.backdropLook ?? wishes.material);

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          zIndex: z,
          // Screens lie side by side: a window that comes or goes must not pass over another one.
          ...(mine ? {} : { overflow: 'hidden' as const }),
        },
        pointerEvents: 'none',
      }}
    >
      <Box
        motionLayer={{ x: 0 }}
        motionLayerRef={layer}
        style={{ layout: { position: 'absolute', inset: { left: px(0), top: px(0) } } }}
      >
        <Box
          dataKind="desktop-window"
          dataAttrs={{ 'data-window': String(id), 'data-app': window.app }}
          motion={{
            initial: { ...smaller(still ? 1 : 0.92), opacity: 0 },
            animate: place,
            durationMs: still ? 120 : away === 'dock' ? 300 : 260,
            ease: [0.2, 0.8, 0.2, 1],
          }}
          inert={inert}
          style={{
            layout: { position: 'absolute', inset: { left: px(0), top: px(0) } },
            pointerEvents: inert ? 'none' : 'auto',
          }}
        >
          <Box
            style={{
              layout: { position: 'absolute', inset: { left: px(-frame.x), top: px(-frame.y) } },
            }}
          >
            <WindowFrame
              title={window.title}
              rect={rect}
              mover={mover}
              active={desktop.focused === id}
              mirrorName={mirrorOf(id)}
              snapped={window.zone === 'fill'}
              resizable={window.resizable}
              bare={client?.wantsFrame === false}
              full={full}
              backdrop={client?.backdrop}
              material={material}
              grip={shell.ports.windows.gripOf?.(id)}
              onFocus={() => {
                if (desktop.focused !== id) shell.act((state) => focusWindow(state, id));
              }}
              onDrag={(drag) => shell.drag(id, drag)}
              onResize={(resize) => shell.resize(id, resize)}
              onTitleDoublePress={() => shell.act((state) => zoomWindow(state, id))}
              onClose={controls.onClose}
              onMinimize={controls.onMinimize}
              onZoom={controls.onZoom}
              zoomMenu={controls.zoomMenu}
            >
              <Content
                id={id}
                windows={windows}
                wantsFrame={client?.wantsFrame}
                fullscreen={client?.fullscreen}
              />
              {mine && (
                // What is inside must not take the pointer from a window in the hand.
                <Box style={{ layout: { position: 'absolute', inset: insets(0) } }} />
              )}
            </WindowFrame>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
