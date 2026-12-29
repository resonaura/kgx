/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, rgba, SolidMaterial } from '@kgx/ir';
import { AppIcon, FRAME } from '@kgx/shell';
import type { ModelWindow, Point, Spread } from '@kgx/spaces';
import { Box, Text } from '@kgx/ui';
import { useLocalize } from '../locale/i18n.js';
import type { AppView } from './context.js';
import { usePress, type Travel } from './press.js';

/** The name below a window of the overview. */
function Caption({ title, app, width }: { title: string; app: AppView; width: number }) {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(width / 2 - 150), bottom: px(-32) },
          width: px(300),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(6),
        },
        pointerEvents: 'none',
      }}
    >
      <AppIcon icon={app.icon} name={app.name} size={20} />
      <Text
        size={13}
        weight={600}
        style={{ typography: { color: rgba(255, 255, 255), whiteSpace: 'nowrap' } }}
      >
        {title}
      </Text>
    </Box>
  );
}

export interface ShieldProps {
  readonly window: ModelWindow;
  readonly spread: Spread;
  readonly app: AppView;
  /** Chosen with the keys or the pointer. */
  readonly chosen: boolean;
  readonly onNear: () => void;
  readonly onPick: () => void;
  readonly onClose: () => void;
  /** A window in the hand, in the points of the screen; `null` when it is let go or taken away. */
  readonly onCarry: (at: Point) => void;
  readonly onDrop: (at: Point | null) => void;
}

/** Lies over the picture of a window in the overview, to press or to drag. */
export function Shield({
  window,
  spread,
  app,
  chosen,
  onNear,
  onPick,
  onClose,
  onCarry,
  onDrop,
}: ShieldProps): React.ReactElement {
  const [by, setBy] = React.useState<Travel | null>(null);
  const { rect } = spread;
  const at = ({ x, y, dx, dy }: Travel): Point => ({ x: rect.x + x + dx, y: rect.y + y + dy });
  const press = usePress({
    onPress: onPick,
    onMove: (travel) => {
      setBy(travel);
      onCarry(at(travel));
    },
    onEnd: (travel) => {
      setBy(null);
      onDrop(travel && at(travel));
    },
  });
  const localize = useLocalize();
  const title = window.title ? localize(window.title) : app.name;
  return (
    <Box
      role="button"
      tabIndex={0}
      ariaLabel={title === app.name ? title : `${title}, ${app.name}`}
      dataKind="overview-window"
      dataAttrs={{ 'data-window': String(window.id) }}
      onPointerEnter={onNear}
      onFocusCapture={onNear}
      onKeyDown={(event) => {
        if (event.key !== 'Delete') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      {...press}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(rect.x + (by?.dx ?? 0)), top: px(rect.y + (by?.dy ?? 0)) },
          width: px(rect.width),
          height: px(rect.height),
          ...(by ? { zIndex: 4 } : {}),
        },
        corners: corners(FRAME.radius * spread.scale + 3, 'round'),
        cursor: 'default',
        ...(by ? { material: new SolidMaterial(colorToken('accent', 0.28)) } : {}),
        ...(chosen && !by
          ? {
              shadows: [
                {
                  offsetX: 0,
                  offsetY: 0,
                  blurRadius: 0,
                  spreadRadius: 4,
                  color: colorToken('accent'),
                },
              ],
            }
          : {}),
      }}
    >
      {chosen && !by && <Caption title={title} app={app} width={rect.width} />}
    </Box>
  );
}
