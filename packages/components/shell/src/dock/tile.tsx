/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostMotionLayerHandle } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Text, type Say, useSay } from '@kgx/ui';
import { AppIcon, Picture, type IconPicture, type ShellIcon } from '../parts.js';
import { turned, type DockSide } from './geometry.js';

export interface DockItem {
  readonly id: string;
  /** A minimised window shows its picture and the small icon of its program. */
  readonly kind?: 'app' | 'window' | 'separator';
  readonly label: string;
  readonly icon?: ShellIcon;
  readonly thumbnail?: ShellIcon;
  /** Live miniature window preview rendered inside a minimised window dock tile (receives live laid-out box size). */
  readonly preview?: React.ReactNode | ((size: number) => React.ReactNode);
  readonly running?: boolean;
  /** The number or word in the corner, such as the count of unread messages. */
  readonly badge?: string | number;
  /** How far something long is, from 0 to 1. */
  readonly progress?: number;
  /** The program is starting, or asks for attention. */
  readonly bouncing?: boolean;
  /** The person can put it elsewhere in the row or drag it out. */
  readonly movable?: boolean;
}

export interface TileProps {
  readonly side: DockSide;
  readonly item: DockItem;
  readonly shared?: IconPicture;
  readonly tile: number;
  readonly max: number;
  readonly left: number;
  readonly top: number;
  readonly tabIndex: number;
  readonly menuOpen: boolean;
  /** It takes what is dragged over it. */
  readonly target: boolean;
  readonly hasMenu: boolean;
  readonly still: boolean;
  readonly layerRef: (handle: HostMotionLayerHandle | null) => void;
  readonly nodeRef: (node: unknown) => void;
  readonly onActivate: (id: string) => void;
  readonly onMenu: (id: string) => void;
  readonly onKeyDown: (id: string, event: HostKeyEvent) => void;
  readonly onFocus: (id: string) => void;
  readonly onBlur: () => void;
}

const spoken = ({ label, badge, progress, running, kind }: DockItem, say: Say): string =>
  [
    say(label),
    kind === 'window' ? say('minimised window') : undefined,
    badge === undefined ? undefined : `${badge}`,
    progress === undefined ? undefined : `${Math.round(progress * 100)} %`,
    running ? say('running') : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(', ');

function Badge({ value, scale }: { readonly value: string | number; readonly scale: number }) {
  const size = 19 * scale;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(-2 * scale), right: px(-3 * scale) },
          minWidth: px(size),
          height: px(size),
          padding: insets(0, 5 * scale),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(999, 'round'),
        material: new SolidMaterial(rgba(255, 59, 48)),
      }}
    >
      <Text
        style={{
          typography: {
            size: 12 * scale,
            weight: 500,
            lineHeight: 1,
            color: rgba(255, 255, 255),
            tabularNums: true,
          },
        }}
      >
        {typeof value === 'number' && value > 99 ? '99+' : value}
      </Text>
    </Box>
  );
}

function Progress({ part, size }: { readonly part: number; readonly size: number }) {
  const line = { height: px(size * 0.09), corners: corners(999, 'round') };
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(size * 0.1), right: px(size * 0.1), bottom: px(size * 0.1) },
          height: line.height,
          padding: insets(size * 0.015),
        },
        corners: line.corners,
        material: new SolidMaterial(rgba(0, 0, 0, 0.55)),
      }}
    >
      <Box
        style={{
          layout: { width: pct(Math.min(1, Math.max(0, part)) * 100), height: pct(100) },
          corners: line.corners,
          material: new SolidMaterial(rgba(255, 255, 255)),
        }}
      />
    </Box>
  );
}

/** Up from the edge of the screen and back. */
const bounce = (side: DockSide, by: number) => {
  const { x, y } = turned(side, 0, -by);
  return { x: [0, x, 0], y: [0, y, 0] };
};
const REST_TILE_MOTION = { initial: false, animate: { x: 0, y: 0 }, durationMs: 160 } as const;

/** One tile, laid out at the largest size it grows to. */
export const Tile = React.memo(function Tile({
  side,
  item,
  shared,
  tile,
  max,
  left,
  top,
  tabIndex,
  menuOpen,
  target,
  hasMenu,
  still,
  layerRef,
  nodeRef,
  onActivate,
  onMenu,
  onKeyDown,
  onFocus,
  onBlur,
}: TileProps): React.ReactElement {
  const say = useSay();
  const full = tile * max;
  const { id, kind, icon, thumbnail, preview, label, badge, progress, bouncing } = item;
  const handleActivate = React.useCallback(() => onActivate(id), [onActivate, id]);
  const handleMenu = React.useCallback(() => onMenu(id), [onMenu, id]);
  const handleKeyDown = React.useCallback(
    (event: HostKeyEvent) => onKeyDown(id, event),
    [onKeyDown, id],
  );
  const handleFocus = React.useCallback(() => onFocus(id), [onFocus, id]);
  return (
    <Box
      motionLayer={{ x: 0, y: 0, scale: 1, scaleDivisor: max }}
      motionLayerRef={layerRef}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(left + (tile - full) / 2), top: px(top + (tile - full) / 2) },
          width: px(full),
          height: px(full),
        },
      }}
    >
      <Box
        motion={
          bouncing && !still
            ? {
                initial: false,
                animate: bounce(side, 22 * max),
                durationMs: 640,
                times: [0, 0.5, 1],
                ease: 'easeInOut',
                repeat: 'Infinity',
              }
            : REST_TILE_MOTION
        }
        style={{ layout: { width: px(full), height: px(full) } }}
      >
        <Pressable
          pressableRef={nodeRef}
          dataKind="dock-tile"
          dataAttrs={{ 'data-dock-id': item.id }}
          ariaLabel={spoken(item, say)}
          ariaBusy={bouncing}
          {...(hasMenu ? { ariaHasPopup: 'menu' as const, ariaExpanded: menuOpen } : {})}
          tabIndex={tabIndex}
          onActivate={handleActivate}
          onSecondaryPress={handleMenu}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={onBlur}
          style={{
            layout: {
              position: 'relative',
              width: px(full),
              height: px(full),
              padding: insets(0),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(12 * max, 'superellipse', 1.5),
            cursor: 'default',
            selectNone: true,
            ...(target ? { opacity: 0.6 } : {}),
            states: {
              focus: {
                shadows: [
                  {
                    offsetX: 0,
                    offsetY: 0,
                    blurRadius: 0,
                    spreadRadius: 2.5 * max,
                    color: colorToken('focusRing'),
                  },
                ],
              },
              pressed: { opacity: 0.72 },
            },
          }}
        >
          {kind === 'window' ? (
            <>
              {preview !== undefined ? (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      width: px(full * 0.94),
                      height: px(full * 0.94),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  }}
                >
                  {typeof preview === 'function' ? (
                    preview(full * 0.94)
                  ) : max !== 1 ? (
                    <Box style={{ transform: { scale: max } }}>{preview}</Box>
                  ) : (
                    preview
                  )}
                </Box>
              ) : (
                <AppIcon name={label} icon={thumbnail ?? icon} size={full * 0.94} />
              )}
              {(preview !== undefined || thumbnail !== undefined) && (
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { right: px(-1 * max), bottom: px(-1 * max) },
                    },
                  }}
                >
                  <AppIcon name={label} icon={icon} size={full * 0.44} />
                </Box>
              )}
            </>
          ) : shared ? (
            <Picture icon={shared} name={label} size={full} separate />
          ) : (
            <AppIcon name={label} icon={icon} size={full} />
          )}
          {progress !== undefined && <Progress part={progress} size={full} />}
          {badge !== undefined && <Badge value={badge} scale={max} />}
        </Pressable>
      </Box>
    </Box>
  );
});
