/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial, type EdgeInsets } from '@kgx/ir';
import { Box, WindowTitleBar } from '@kgx/ui';
import { usePointerHandlers } from '../pointer.js';
import {
  moveFrame,
  resizeFrame,
  snapZone,
  unsnapFrame,
  type FrameEdge,
  type FrameLimits,
  type FrameRect,
  type SnapZone,
} from './geometry.js';

/** What the shell draws around the content of a window. */
export const FRAME = { title: 44, radius: 17, grip: 6 } as const;

export interface WindowFrameProps {
  readonly title: string;
  readonly icon?: React.ReactNode;
  readonly rect: FrameRect;
  /** The screen without the menu bar and the dock. */
  readonly area: FrameRect;
  readonly active: boolean;
  /** Fills the area or a part of it, and goes back to `restore` when it is taken by its title. */
  readonly snapped?: boolean;
  readonly restore?: FrameRect;
  readonly limits?: FrameLimits;
  readonly resizable?: boolean;
  /** A program that draws its own title gets no bar, only the edges to resize it by. */
  readonly bare?: boolean;
  readonly children?: React.ReactNode;
  readonly onFocus: () => void;
  readonly onRectChange: (rect: FrameRect) => void;
  /** The window is over a side of the screen, or was let go of there (`dropped`). */
  readonly onSnap?: (zone: SnapZone | null, dropped: boolean) => void;
  readonly onClose?: () => void;
  readonly onMinimize?: () => void;
  readonly onZoom?: () => void;
}

const LIMITS: FrameLimits = { minWidth: 240, minHeight: 140 };
const EDGES: readonly FrameEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

interface Hold {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  rect: FrameRect;
  moving: boolean;
}

/** Follows a press on the title or an edge, with the rectangle it began with. */
function useHold(steps: {
  readonly begin: () => void;
  readonly move: (hold: Hold, dx: number, dy: number, event: HostSurfacePointerEvent) => void;
  readonly end?: (event: HostSurfacePointerEvent | null) => void;
  readonly rect: FrameRect;
}) {
  const held = React.useRef<Hold | null>(null);
  const finish = (event: HostSurfacePointerEvent | null): void => {
    const moved = held.current?.moving;
    held.current = null;
    if (moved) steps.end?.(event);
  };
  return usePointerHandlers({
    down: (event) => {
      steps.begin();
      if (event.button !== 0) return;
      const { pointerId, clientX: x, clientY: y } = event;
      held.current = { pointerId, x, y, rect: steps.rect, moving: false };
    },
    move: (event) => {
      const hold = held.current;
      if (!hold || hold.pointerId !== event.pointerId) return;
      const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y];
      if (!hold.moving && Math.hypot(dx, dy) < 3) return;
      if (!hold.moving) event.setPointerCapture();
      hold.moving = true;
      steps.move(hold, dx, dy, event);
    },
    up: finish,
    cancel: () => finish(null),
  });
}

function Grip({
  edge,
  ...frame
}: Pick<WindowFrameProps, 'rect' | 'area' | 'onFocus' | 'onRectChange'> & {
  readonly edge: FrameEdge;
  readonly limits: FrameLimits;
}) {
  const { rect, area, limits, onFocus, onRectChange } = frame;
  const handlers = useHold({
    rect,
    begin: onFocus,
    move: ({ rect: from }, dx, dy) => onRectChange(resizeFrame(from, edge, dx, dy, limits, area)),
  });
  const grip = FRAME.grip;
  const corner = edge.length === 2;
  const size = corner ? grip * 2 : grip;
  const inset: EdgeInsets = {
    ...(edge.includes('n')
      ? { top: px(-grip) }
      : edge.includes('s')
        ? { bottom: px(-grip) }
        : { top: px(grip), bottom: px(grip) }),
    ...(edge.includes('w')
      ? { left: px(-grip) }
      : edge.includes('e')
        ? { right: px(-grip) }
        : { left: px(grip), right: px(grip) }),
  };
  const lying = edge === 'n' || edge === 's';
  return (
    <Box
      ariaHidden
      dataKind="window-grip"
      dataAttrs={{ 'data-edge': edge }}
      {...handlers}
      style={{
        layout: {
          position: 'absolute',
          inset,
          ...(corner || !lying ? { width: px(size) } : {}),
          ...(corner || lying ? { height: px(size) } : {}),
        },
      }}
    />
  );
}

/** A window with its title and buttons, moved by the title and resized by its edges. */
export function WindowFrame(props: WindowFrameProps): React.ReactElement {
  const { title, icon, rect, area, active, snapped = false, restore, bare = false } = props;
  const { limits = LIMITS, resizable = true, onFocus, onRectChange, onSnap } = props;
  const zone = React.useRef<SnapZone | null>(null);
  const titleId = React.useId();

  const drag = useHold({
    rect,
    begin: onFocus,
    move: (hold, dx, dy, event) => {
      const pointer = { x: hold.x, y: hold.y };
      const from = snapped && restore ? unsnapFrame(hold.rect, restore, pointer) : hold.rect;
      if (from !== hold.rect) hold.rect = from;
      onRectChange(moveFrame(from, dx, dy, area));
      const next = onSnap ? snapZone(event.clientX, event.clientY, area) : null;
      if (next !== zone.current) onSnap?.(next, false);
      zone.current = next;
    },
    end: (event) => {
      const last = zone.current;
      zone.current = null;
      if (last !== null) onSnap?.(event ? last : null, true);
    },
  });

  return (
    <Box
      role="group"
      ariaLabelledBy={bare ? undefined : titleId}
      ariaLabel={bare ? title : undefined}
      dataKind="window-frame"
      onPointerDown={onFocus}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(rect.x), top: px(rect.y) },
          width: px(rect.width),
          height: px(rect.height),
        },
      }}
    >
      <Box
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            direction: 'column',
            overflow: 'hidden',
          },
          corners: corners(FRAME.radius, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surface')),
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          shadows: [
            {
              offsetX: 0,
              offsetY: active ? 22 : 10,
              blurRadius: active ? 60 : 28,
              color: colorToken('shadow', active ? undefined : 0.3),
            },
          ],
        }}
      >
        {!bare && (
          <Box
            {...drag}
            style={{
              layout: { flexShrink: 0 },
              selectNone: true,
              ...(active ? {} : { opacity: 0.6 }),
            }}
          >
            <WindowTitleBar
              title={title}
              titleId={titleId}
              icon={icon}
              controls={{
                active,
                zoomed: snapped,
                onClose: props.onClose,
                onMinimize: props.onMinimize,
                onZoom: props.onZoom,
              }}
              style={{ layout: { height: px(FRAME.title), padding: insets(0, 14) } }}
            />
          </Box>
        )}
        <Box
          style={{
            layout: { position: 'relative', flexGrow: 1, minHeight: px(0), overflow: 'hidden' },
          }}
        >
          {props.children}
        </Box>
      </Box>
      {resizable &&
        EDGES.map((edge) => (
          <Grip
            key={edge}
            edge={edge}
            rect={rect}
            area={area}
            limits={limits}
            onFocus={onFocus}
            onRectChange={onRectChange}
          />
        ))}
    </Box>
  );
}
