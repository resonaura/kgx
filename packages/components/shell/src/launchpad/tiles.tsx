/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  createSpring,
  Glass,
  KgxIcon,
  Text,
  useKgxUi,
  type MenuEntry,
  useSay,
} from '@kgx/ui';
import type { HostMotionLayerHandle } from '@kgx/host';
import {
  AppIcon,
  ICON_TILE,
  IconGlass,
  iconCorner,
  type IconPicture,
  type ShellIcon,
} from '../parts.js';
import { cellCorner, type LaunchpadGrid } from './grid.js';
import { cellId, isFolder, type LaunchpadCell } from './layout.js';
import { rubberBandPage } from './paging.js';

export interface LaunchpadApp {
  readonly id: string;
  readonly name: string;
  readonly icon?: ShellIcon;
  readonly keywords?: readonly string[];
  /** The person may remove it from the computer. */
  readonly removable?: boolean;
}

const WHITE = rgba(255, 255, 255);

/** A folder's picture: its first nine programs on a plate. */
export const FolderIcon = React.memo(function FolderIcon({
  apps,
  size,
}: {
  readonly apps: readonly LaunchpadApp[];
  readonly size: number;
}): React.ReactElement {
  const plate = size * ICON_TILE.part;
  const inset = plate * 0.1;
  const step = (plate - inset * 2) / 3;
  return (
    <Box
      ariaHidden
      style={{
        layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    >
      <Glass
        variant="clear"
        paddingPx={0}
        radiusPx={iconCorner(size)}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px((size - plate) / 2), top: px((size - plate) / 2) },
            width: px(plate),
            height: px(plate),
          },
        }}
      >
        {apps.slice(0, 9).map((app, index) => (
          <Box
            key={app.id}
            style={{
              layout: {
                position: 'absolute',
                inset: {
                  left: px(inset + (index % 3) * step),
                  top: px(inset + Math.floor(index / 3) * step),
                },
              },
            }}
          >
            <AppIcon icon={app.icon} name={app.name} size={step} />
          </Box>
        ))}
      </Glass>
    </Box>
  );
});

export interface CellProps {
  readonly id: string;
  readonly name: string;
  readonly icon: number;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly selected: boolean;
  /** Something is held over it that would go into it. */
  readonly target?: boolean;
  /** It is in the hand of the person, and only its place is kept. */
  readonly absent?: boolean;
  readonly folder?: boolean;
  readonly still: boolean;
  /** The icons are being put in order: they shake, and those that may go have a sign for it. */
  readonly editing?: boolean;
  readonly onRemove?: (() => void) | undefined;
  readonly menu?: readonly MenuEntry[] | undefined;
  readonly onActivate: () => void;
  readonly children: React.ReactNode;
}

/** Deterministic top offset of an icon inside a Launchpad cell, shared with batched plates. */
export const cellIconTop = (cellHeight: number, icon: number): number =>
  Math.max(8, Math.round((cellHeight - 24 - icon) / 2));

/** Deterministic horizontal offset of an icon inside a Launchpad cell. */
export const cellIconLeft = (cellWidth: number, icon: number): number => (cellWidth - icon) / 2;

export function isGlassPicture(icon: ShellIcon | undefined): icon is IconPicture {
  return typeof icon === 'object' && icon !== null && 'src' in icon && icon.glass === true;
}

/**
 * Adjacent `IconGlass` plates painted in one flat layer before all cell artwork so KGX merges
 * every glass icon on a Launchpad page into a single shader batch and backdrop cache entry.
 */
export const LaunchpadPlates = React.memo(function LaunchpadPlates({
  items,
  byId,
  grid,
  excluded,
}: {
  readonly items: readonly LaunchpadCell[];
  readonly byId: ReadonlyMap<string, LaunchpadApp>;
  readonly grid: LaunchpadGrid;
  readonly excluded: ReadonlySet<string>;
}): React.ReactElement | null {
  const iconTop = cellIconTop(grid.cellHeight, grid.icon);
  const iconLeft = cellIconLeft(grid.cellWidth, grid.icon);
  const plates: React.ReactElement[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const cell = items[index]!;
    if (isFolder(cell)) continue;
    const id = cellId(cell);
    if (excluded.has(id)) continue;
    const app = byId.get(id);
    if (!app || !isGlassPicture(app.icon)) continue;
    const { x, y } = cellCorner(grid, index);
    plates.push(
      <IconGlass
        key={id}
        size={grid.icon}
        left={x + iconLeft}
        top={y + iconTop}
        shape={app.icon.glassShape}
      />,
    );
  }
  return plates.length > 0 ? <>{plates}</> : null;
});

/** One cell, laid out at its exact slot and FLIP-animated only when its slot changes. */
export const Cell = React.memo(function Cell(props: CellProps): React.ReactElement {
  const t = useSay();
  const { icon, width, height, x, y, still, target, name, editing = false, menu } = props;
  const wide = Math.min(width, Math.max(icon + 28, width - 12));
  const iconTop = cellIconTop(height, icon);
  const shakes = editing && !still;

  const prevPos = React.useRef({ x, y });
  const movedRef = React.useRef(false);
  const slideLayer = React.useRef<HostMotionLayerHandle | null>(null);
  React.useLayoutEffect(() => {
    const dx = prevPos.current.x - x;
    const dy = prevPos.current.y - y;
    prevPos.current = { x, y };
    if (still || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) {
      if (movedRef.current) {
        slideLayer.current?.set({ x: 0, y: 0 });
        movedRef.current = false;
      }
      return;
    }
    movedRef.current = true;
    const spring = createSpring(0, 320, 34, (p) => {
      const rem = 1 - p;
      const nx = Math.abs(dx * rem) < 0.05 ? 0 : dx * rem;
      const ny = Math.abs(dy * rem) < 0.05 ? 0 : dy * rem;
      slideLayer.current?.set({ x: nx, y: ny });
      if (nx === 0 && ny === 0) movedRef.current = false;
    });
    slideLayer.current?.set({ x: dx, y: dy });
    spring.set(1);
    return () => spring.stop();
  }, [x, y, still]);

  const cell = (
    <Box
      id={props.id}
      role="option"
      ariaLabel={props.folder ? t('{name}, folder', { name }) : name}
      ariaSelected={props.selected}
      dataKind="launchpad-cell"
      onPress={props.onActivate}
      stopPropagation
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(6),
          padding: insets(6, 4),
          width: px(wide),
        },
        corners: corners(18, 'superellipse', 1.4),
        cursor: 'default',
        selectNone: true,
        ...(props.absent ? { opacity: 0 } : {}),
        ...(props.selected ? { material: new SolidMaterial(rgba(255, 255, 255, 0.16)) } : {}),
      }}
    >
      <Box
        {...(shakes
          ? {
              motion: {
                initial: { rotate: -1.4 },
                animate: { rotate: 1.4 },
                durationMs: 130 + (Math.round(x + y) % 5) * 8,
                repeat: 'Infinity' as const,
                repeatType: 'mirror' as const,
                ease: 'easeInOut' as const,
              },
            }
          : {})}
        style={{
          layout: { position: 'relative' },
          corners: corners(icon * 0.25, 'superellipse', 1.5),
          ...(target && !shakes
            ? {
                transitionMs: still ? 0 : 140,
                transform: { scale: 1.12 },
                material: new SolidMaterial(rgba(255, 255, 255, 0.24)),
              }
            : {}),
        }}
      >
        {props.children}
        {editing && props.onRemove && (
          <Box
            role="button"
            ariaLabel={t('Remove {name}', { name })}
            dataKind="launchpad-remove"
            stopPropagation
            onPress={props.onRemove}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(0), top: px(0) },
                width: px(24),
                height: px(24),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(12, 'round'),
              material: new SolidMaterial(rgba(70, 72, 80, 0.95)),
              border: { width: 1.5, style: 'solid', color: rgba(255, 255, 255, 0.85) },
            }}
          >
            <KgxIcon name="close" size={12} strokeWidth={3} color={WHITE} />
          </Box>
        )}
      </Box>
      <Text
        style={{
          layout: { maxWidth: px(wide - 8) },
          typography: {
            size: 13,
            weight: 500,
            lineHeight: 1.25,
            color: WHITE,
            truncate: true,
            align: 'center',
          },
        }}
      >
        {name}
      </Text>
    </Box>
  );
  return (
    <Box
      motionLayer={{ x: 0, y: 0 }}
      motionLayerRef={slideLayer}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(x), top: px(y) },
          width: px(width),
          height: px(height),
          padding: insets(Math.max(0, iconTop - 6), 0, 0, 0),
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
        },
      }}
    >
      {menu ? (
        <ContextMenu aria-label={name} items={menu}>
          {cell}
        </ContextMenu>
      ) : (
        cell
      )}
    </Box>
  );
});

/** The icon in the hand of the person. */
export function Held({
  app,
  folder,
  size,
  layerRef,
}: {
  readonly app?: LaunchpadApp;
  readonly folder?: readonly LaunchpadApp[];
  readonly size: number;
  readonly layerRef: React.Ref<HostMotionLayerHandle>;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      dataKind="launchpad-held"
      motionLayer={{ x: -9999, y: -9999, scale: 1.08 }}
      motionLayerRef={layerRef}
      style={{
        layout: { position: 'absolute', inset: { left: px(0), top: px(0) }, zIndex: 3 },
        pointerEvents: 'none',
        opacity: 0.94,
      }}
    >
      {folder ? (
        <FolderIcon apps={folder} size={size} />
      ) : (
        <AppIcon icon={app?.icon} name={app?.name ?? ''} size={size} />
      )}
    </Box>
  );
}

export function PageDots({
  count,
  page,
  onPage,
}: {
  readonly count: number;
  readonly page: number;
  readonly onPage: (page: number) => void;
}): React.ReactElement | null {
  const t = useSay();
  if (count < 2) return null;
  return (
    <Box
      role="group"
      ariaLabel={t('Pages')}
      style={{
        layout: { display: 'flex', direction: 'row', justifyContent: 'center', gap: px(4) },
      }}
    >
      {Array.from({ length: count }, (_, index) => (
        <Box
          // The dots are all alike, so a page is known by its place.
          key={index}
          role="button"
          ariaLabel={t('Page {number} of {count}', { number: index + 1, count })}
          ariaSelected={index === page}
          stopPropagation
          onPress={() => onPage(index)}
          style={{
            layout: {
              width: px(18),
              height: px(18),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          <Box
            style={{
              layout: { width: px(7), height: px(7) },
              corners: corners(999, 'round'),
              material: new SolidMaterial(rgba(255, 255, 255, index === page ? 0.95 : 0.35)),
            }}
          />
        </Box>
      ))}
    </Box>
  );
}

/** Moves the strip of pages via layout `left` (no offscreen clip layer in KGX; GPU translate3d on DOM). */
export function usePageStrip(page: number, pageCount: number, width: number) {
  const { viewport } = useKgxUi();
  const still = React.useRef(viewport.reducedMotion);
  const layer = React.useRef<HostMotionLayerHandle | null>(null);
  const size = React.useRef(width);
  const count = React.useRef(pageCount);
  const [spring] = React.useState(() =>
    createSpring(
      page,
      260,
      30,
      (value) => layer.current?.set({ left: -value * size.current }),
      () => still.current,
    ),
  );
  React.useLayoutEffect(() => {
    still.current = viewport.reducedMotion;
    size.current = width;
    count.current = pageCount;
    spring.paint();
  }, [spring, viewport.reducedMotion, width, pageCount]);
  React.useEffect(() => spring.set(page), [page, spring]);
  React.useEffect(() => () => spring.set(spring.value, true), [spring]);
  return React.useMemo(
    () => ({
      layerRef: layer,
      pull: (from: number, moved: number) =>
        spring.set(rubberBandPage(from, count.current, moved, size.current), true),
      pullValue: (value: number) => spring.set(value, true),
      settle: (to: number) => spring.set(to),
    }),
    [spring],
  );
}
