/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostMotionLayerHandle } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Glass, TextInput, useKgxUi, type MenuEntry, useSay } from '@kgx/ui';
import { movedTo } from '../dock/geometry.js';
import { AppIcon } from '../parts.js';
import { localPoint, usePointerHandlers, useSwallow } from '../pointer.js';
import type { LaunchpadGrid } from './grid.js';
import type { LaunchpadFolder } from './layout.js';
import { Cell, Held, type LaunchpadApp } from './tiles.js';

const PADDING = 24;
const TITLE = 56;
const SLACK = 6;

export const folderColumns = (count: number, columns: number): number =>
  Math.max(1, Math.min(columns, count, 5));

export interface FolderViewProps {
  readonly folder: LaunchpadFolder;
  readonly apps: readonly LaunchpadApp[];
  readonly grid: LaunchpadGrid;
  readonly width: number;
  readonly height: number;
  readonly selected: number;
  readonly cellId: (id: string) => string;
  readonly onLaunch: (id: string) => void;
  readonly onRename: (name: string) => void;
  readonly onOrder: (ids: readonly string[]) => void;
  /** A program dragged out of the folder. */
  readonly onLeave: (id: string) => void;
  readonly onClose: () => void;
  readonly editing: boolean;
  readonly onRemove?: ((id: string) => void) | undefined;
  readonly menuOf?: ((id: string) => readonly MenuEntry[]) | undefined;
}

/** An open folder: its name, which can be changed in place, and its programs. */
export function FolderView(props: FolderViewProps): React.ReactElement {
  const t = useSay();
  const { folder, apps, grid, width, height, selected, onClose } = props;
  const still = useKgxUi().viewport.reducedMotion;
  const [name, setName] = React.useState(folder.name);
  const [held, setHeld] = React.useState<string | null>(null);
  const press = React.useRef<{
    pointerId: number;
    index: number;
    x: number;
    y: number;
    moving: boolean;
  } | null>(null);
  const layer = React.useRef<HostMotionLayerHandle | null>(null);
  const place = React.useRef({ x: 0, y: 0 });
  const { swallow, swallowed } = useSwallow(() => press.current?.moving === true);

  const columns = folderColumns(apps.length, grid.columns);
  const rows = Math.max(1, Math.ceil(apps.length / columns));
  const maxBodyH = Math.max(120, height - PADDING * 2 - TITLE - 32);
  const cellHeight = Math.min(grid.icon + 44, Math.floor(maxBodyH / rows));
  const iconSize = Math.max(36, Math.min(grid.icon, cellHeight - 36));
  const cellWidth = Math.min(
    grid.cellWidth,
    iconSize + 48,
    Math.floor(Math.max(160, width - PADDING * 2 - 32) / columns),
  );
  const wide = columns * cellWidth + PADDING * 2;
  const high = rows * cellHeight + PADDING * 2 + TITLE;
  const left = (width - wide) / 2;
  const top = Math.max(12, (height - high) / 2);

  const indexAt = (x: number, y: number): number | null => {
    const column = Math.floor((x - left - PADDING) / cellWidth);
    const row = Math.floor((y - top - PADDING - TITLE) / cellHeight);
    if (column < 0 || column >= columns || row < 0) return null;
    return row * columns + column;
  };
  const paint = (): void =>
    layer.current?.set({ x: place.current.x - grid.icon / 2, y: place.current.y - grid.icon / 2 });
  React.useLayoutEffect(paint);

  const rename = (): void => {
    const next = name.trim();
    if (next === '') setName(folder.name);
    else if (next !== folder.name) props.onRename(next);
  };

  const handlers = usePointerHandlers({
    down: (event) => {
      event.stopPropagation?.();
      const { x, y } = localPoint(event);
      const index = indexAt(x, y);
      if (event.button !== 0 || index === null || !apps[index]) return;
      press.current = { pointerId: event.pointerId, index, x, y, moving: false };
    },
    move: (event) => {
      const now = press.current;
      if (!now || now.pointerId !== event.pointerId) return;
      const { x, y } = localPoint(event);
      if (!now.moving) {
        if (Math.hypot(x - now.x, y - now.y) < SLACK) return;
        now.moving = true;
        event.setPointerCapture();
        setHeld(apps[now.index]?.id ?? null);
      }
      place.current = { x, y };
      paint();
    },
    up: (event) => {
      const now = press.current;
      press.current = null;
      setHeld(null);
      const app = now?.moving ? apps[now.index] : undefined;
      if (!app) return;
      swallow();
      const { x, y } = localPoint(event);
      if (x < left || x > left + wide || y < top || y > top + high) return props.onLeave(app.id);
      const index = indexAt(x, y);
      if (index === null) return;
      props.onOrder(
        movedTo(
          apps.map(({ id }) => id),
          app.id,
          Math.min(index, apps.length - 1),
        ),
      );
    },
    cancel: () => {
      press.current = null;
      setHeld(null);
    },
  });

  return (
    <Box
      dataKind="launchpad-folder"
      stopPropagation
      onPress={() => {
        if (!swallowed()) onClose();
      }}
      {...handlers}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 2 },
        material: new SolidMaterial(rgba(0, 0, 0, 0.18)),
      }}
    >
      <Box
        motion={{
          initial: still ? { opacity: 0 } : { opacity: 0, scale: 0.86 },
          animate: { opacity: 1, scale: 1 },
          durationMs: 220,
          ease: [0.2, 0.8, 0.2, 1],
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(left), top: px(top) },
            width: px(wide),
            height: px(high),
          },
        }}
      >
        <Glass
          role="dialog"
          ariaLabel={folder.name}
          paddingPx={0}
          radiusPx={36}
          stopPropagation
          onPress={() => undefined}
          style={{ layout: { width: px(wide), height: px(high) } }}
        >
          <Box style={{ layout: { padding: insets(14, PADDING, 0, PADDING) } }}>
            <TextInput
              value={name}
              ariaLabel={t('Folder name')}
              onChange={setName}
              onBlur={rename}
              onKeyDown={(event: HostKeyEvent) => {
                event.stopPropagation();
                if (event.key === 'Enter') rename();
                if (event.key === 'Escape') onClose();
              }}
              style={{
                layout: { height: px(34) },
                material: new SolidMaterial(transparentColor),
                border: { width: 0, style: 'none', color: transparentColor },
                corners: corners(10, 'superellipse', 1.4),
                typography: {
                  size: 20,
                  weight: 600,
                  align: 'center',
                  color: colorToken('textPrimary'),
                },
              }}
            />
          </Box>
          <Box
            role="listbox"
            ariaLabel={folder.name}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(PADDING), top: px(PADDING + TITLE) },
                width: px(columns * cellWidth),
                height: px(rows * cellHeight),
              },
            }}
          >
            {apps.map((app, index) => (
              <Cell
                key={app.id}
                id={props.cellId(app.id)}
                name={app.name}
                icon={iconSize}
                width={cellWidth}
                height={cellHeight}
                x={(index % columns) * cellWidth}
                y={Math.floor(index / columns) * cellHeight}
                selected={index === selected}
                absent={held === app.id}
                still={still}
                editing={props.editing}
                menu={props.menuOf?.(app.id)}
                onRemove={
                  app.removable && props.onRemove ? () => props.onRemove?.(app.id) : undefined
                }
                onActivate={() => {
                  if (!swallowed()) props.onLaunch(app.id);
                }}
              >
                <AppIcon icon={app.icon} name={app.name} size={iconSize} />
              </Cell>
            ))}
          </Box>
        </Glass>
      </Box>
      {held !== null && (
        <Held app={apps.find(({ id }) => id === held)} size={grid.icon} layerRef={layer} />
      )}
    </Box>
  );
}
