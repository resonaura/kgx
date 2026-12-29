/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { colorToken, insets, px, rgba, SolidMaterial, BackdropMaterial } from '@kgx/ir';
import { Box, Glass, KgxIcon, Text, TextInput, useKgxUi, type MenuEntry, useSay } from '@kgx/ui';
import { AppIcon, focusNode } from '../parts.js';
import { useLaunchpadDrag } from './drag.js';
import { FolderView, folderColumns } from './folder.js';
import { cellCorner, launchpadGrid } from './grid.js';
import {
  cellId,
  findCell,
  isFolder,
  leaveFolder,
  moveCell,
  reconcile,
  renameFolder,
  searchApps,
  stepCell,
  type CellPlace,
  type LaunchpadCell,
  type LaunchpadPages,
} from './layout.js';
import { Cell, FolderIcon, Held, PageDots, usePageStrip, type LaunchpadApp } from './tiles.js';

export interface LaunchpadProps {
  readonly open: boolean;
  /** The desktop drives the outer layer during a continuous pinch. */
  readonly controlled?: boolean;
  /** The size of the screen it covers. */
  readonly width: number;
  readonly height: number;
  readonly apps: readonly LaunchpadApp[];
  /** The saved order. Programs that are not in it come after it. */
  readonly pages: LaunchpadPages;
  readonly onPagesChange: (pages: LaunchpadPages) => void;
  readonly onLaunch: (id: string) => void;
  readonly onClose: () => void;
  readonly columns?: number;
  readonly rows?: number;
  /** What a dock takes at the bottom of the screen. */
  readonly bottom?: number;
  /** The name of a new folder, for the programs in it. */
  readonly folderName?: string | ((apps: readonly string[]) => string);
  /** Asks to remove a program. Only those that are `removable` have a sign for it. */
  readonly onRemove?: (id: string) => void;
  /** What a second button on a program shows. */
  readonly menuOf?: (id: string) => readonly MenuEntry[];
  readonly 'aria-label'?: string;
}

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const LEAVE_MS = 200;
/** It lies on glass over a dimmed wallpaper in both modes, as the names of the programs do. */
const HINT = rgba(255, 255, 255, 0.9);

/** Keeps the Launchpad there until it has faded. */
function usePresent(open: boolean): boolean {
  const [present, setPresent] = React.useState(open);
  if (open && !present) setPresent(true);
  React.useEffect(() => {
    if (open) return undefined;
    const timer = setTimeout(() => setPresent(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return open || present;
}

/** Every program on pages of icons, with folders and a search. */
export function Launchpad(props: LaunchpadProps): React.ReactElement | null {
  return usePresent(props.open) ? <LaunchpadScreen {...props} /> : null;
}

function LaunchpadScreen({
  open,
  controlled,
  width,
  height,
  apps,
  pages: saved,
  onPagesChange,
  onLaunch,
  onClose,
  columns,
  rows,
  bottom = 0,
  folderName = 'Folder',
  onRemove,
  menuOf,
  'aria-label': ownAriaLabel,
}: LaunchpadProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Launchpad');
  const { viewport } = useKgxUi();
  const still = viewport.reducedMotion;
  const baseId = React.useId();
  const input = React.useRef<unknown>(null);
  const [query, setQuery] = React.useState('');
  const [wanted, setPage] = React.useState(0);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [opened, setOpened] = React.useState<string | null>(null);

  const grid = launchpadGrid(width, height, { columns, rows, bottom });
  const perPage = grid.columns * grid.rows;
  const byId = new Map(apps.map((app) => [app.id, app]));
  const sought = query.trim() !== '';
  const base = sought
    ? reconcile(
        [],
        searchApps(apps, query).map(({ id }) => id),
        perPage,
      )
    : reconcile(
        saved,
        apps.map(({ id }) => id),
        perPage,
      );
  const page = Math.max(0, Math.min(wanted, base.length - 1));
  const strip = usePageStrip(page, width);
  /** The icons shake and can be removed, after one was held for a while. */
  const [editing, setEditing] = React.useState(false);
  const [alt, setAlt] = React.useState(false);
  if (!open && (editing || alt)) {
    setEditing(false);
    setAlt(false);
  }
  const drag = useLaunchpadDrag({
    grid,
    width,
    pages: base,
    page: wanted,
    movable: !sought,
    folderName: (made) => (typeof folderName === 'string' ? folderName : folderName(made)),
    strip,
    onHold: () => setEditing(true),
    onPage: setPage,
    onPages: onPagesChange,
  });
  const pages = drag.pages ?? base;
  const cells = pages.flat();
  const folder = cells.filter(isFolder).find(({ id }) => id === opened);
  const inside = folder?.apps.flatMap((id) => byId.get(id) ?? []) ?? [];

  // Results always have one that Enter opens.
  const first = pages[0]?.[0];
  const selected = chosen ?? (sought && first !== undefined ? cellId(first) : null);
  const domId = (id: string): string => `${baseId}-${id}`;
  const nameOf = (cell: LaunchpadCell): string =>
    isFolder(cell) ? cell.name : (byId.get(cell)?.name ?? cell);

  const activate = (id: string): void => {
    if (cells.some((cell) => isFolder(cell) && cell.id === id)) {
      setOpened(id);
      setChosen(null);
    } else onLaunch(id);
  };
  const closeFolder = (): void => {
    setOpened(null);
    setChosen(folder?.id ?? null);
    focusNode(input.current);
  };
  const go = (to: number): void => {
    setPage(Math.max(0, Math.min(pages.length - 1, to)));
    setChosen(null);
  };

  const canRemove = (id: string | null): id is string =>
    id !== null && onRemove !== undefined && byId.get(id)?.removable === true;
  const remover = (id: string): (() => void) | undefined =>
    canRemove(id) ? () => onRemove?.(id) : undefined;

  const keysInFolder = (event: HostKeyEvent): void => {
    if (!folder) return;
    const at = inside.findIndex(({ id }) => id === chosen);
    if (event.key === 'Escape') closeFolder();
    else if (event.key === 'Enter' && at >= 0) onLaunch(inside[at]?.id ?? '');
    else if (event.altKey && event.key === 'ArrowUp' && at >= 0) {
      onPagesChange(leaveFolder(base, folder.id, inside[at]?.id ?? '', perPage));
      closeFolder();
    } else if (ARROWS.has(event.key)) {
      const columns = folderColumns(inside.length, grid.columns);
      const next =
        at < 0 ? 0 : stepCell([inside], { page: 0, index: at }, event.key, columns).index;
      setChosen(inside[next]?.id ?? null);
    } else return;
    event.preventDefault();
  };

  const keys = (event: HostKeyEvent): void => {
    if (event.key === 'Alt') return setAlt(true);
    if (alt && !event.altKey) setAlt(false);
    if (event.key === 'Escape' && editing) {
      event.preventDefault();
      return setEditing(false);
    }
    if (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) {
      const id = folder ? chosen : selected;
      if ((query === '' || event.metaKey) && canRemove(id)) {
        event.preventDefault();
        onRemove?.(id);
      }
      return;
    }
    if (folder) return keysInFolder(event);
    const at = selected === null ? null : findCell(pages, selected);
    if (event.key === 'Escape') {
      if (query === '') onClose();
      else setQuery('');
    } else if (event.key === 'Enter') {
      if (selected !== null) activate(selected);
    } else if (event.key === 'PageDown') go(page + 1);
    else if (event.key === 'PageUp') go(page - 1);
    else if (ARROWS.has(event.key)) {
      const next: CellPlace = at
        ? stepCell(pages, at, event.key, grid.columns)
        : { page, index: 0 };
      if (event.altKey && at && selected !== null && !sought) {
        onPagesChange(moveCell(base, selected, next, perPage));
      }
      const cell = event.altKey && at ? undefined : pages[next.page]?.[next.index];
      setPage(next.page);
      if (cell !== undefined) setChosen(cellId(cell));
      else if (event.altKey) setChosen(selected);
    } else return;
    event.preventDefault();
  };

  const wheel = useWheelPaging((by) => {
    if (!folder) go(page + by);
  });
  const held = drag.id === null ? undefined : cells.find((cell) => cellId(cell) === drag.id);
  const dark = rgba(18, 20, 28, 0.97);

  return (
    <Box
      role="dialog"
      ariaModal
      ariaLabel={ariaLabel}
      dataKind="launchpad"
      inert={!open}
      onWheelEvent={wheel}
      onPress={() => {
        if (drag.swallowed()) return;
        if (editing) setEditing(false);
        else onClose();
      }}
      {...drag.handlers}
      onPointerMoveEvent={(event) => {
        // No element hears that the key is up again, but every move of the pointer says so.
        if (alt && !event.altKey) setAlt(false);
        drag.handlers.onPointerMoveEvent(event);
      }}
      motion={
        controlled
          ? undefined
          : {
              initial: still ? { opacity: 0 } : { opacity: 0, scale: 1.08 },
              animate: { opacity: open ? 1 : 0, scale: open || still ? 1 : 1.08 },
              durationMs: LEAVE_MS,
              ease: 'easeOut',
            }
      }
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0) },
          width: px(width),
          height: px(height),
          overflow: 'hidden',
        },
        material: viewport.reducedTransparency
          ? new SolidMaterial(dark)
          : new BackdropMaterial({
              blurRadius: 48,
              saturation: 1.5,
              tintColor: rgba(18, 20, 28),
              tintOpacity: 0.42,
            }),
        selectNone: true,
      }}
    >
      <Glass
        variant="clear"
        paddingPx={0}
        radiusPx={16}
        stopPropagation
        onPress={() => focusNode(input.current)}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px((width - 260) / 2), top: px(38) },
            width: px(260),
            height: px(32),
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            padding: insets(0, 12),
            zIndex: 1,
          },
        }}
      >
        <KgxIcon name="search" size={14} color={HINT} />
        <TextInput
          inputRef={input}
          autoFocus
          role="combobox"
          ariaLabel={t('Search')}
          ariaExpanded
          ariaControls={`${baseId}-grid`}
          ariaActiveDescendant={selected === null ? undefined : domId(selected)}
          placeholder={t('Search')}
          placeholderColor={HINT}
          value={query}
          onChange={(next: string) => {
            setQuery(next);
            setChosen(null);
            setPage(0);
          }}
          onKeyDown={keys}
          style={{
            layout: { flexGrow: 1, minWidth: px(0), height: px(28), padding: insets(0) },
            material: new SolidMaterial(rgba(255, 255, 255, 0)),
            border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
            typography: { size: 14, color: rgba(255, 255, 255) },
          }}
        />
      </Glass>
      <Box
        id={`${baseId}-grid`}
        role="listbox"
        ariaLabel={ariaLabel}
        motionLayer={{ x: -page * width }}
        motionLayerRef={strip.layerRef}
        style={{ layout: { position: 'absolute', inset: { left: px(0), top: px(0) } } }}
      >
        {pages.map((items, number) => (
          <Box
            // A page has no name of its own.
            key={number}
            role="group"
            ariaLabel={t('Page {number} of {count}', { number: number + 1, count: pages.length })}
            inert={number !== page || folder !== undefined}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(number * width), top: px(0) },
                width: px(width),
                height: px(height - bottom),
              },
            }}
          >
            {items.map((cell, index) => {
              const id = cellId(cell);
              const app = isFolder(cell) ? undefined : byId.get(cell);
              const { x, y } = cellCorner(grid, index);
              return (
                <Cell
                  key={id}
                  id={domId(id)}
                  name={nameOf(cell)}
                  icon={grid.icon}
                  width={grid.cellWidth}
                  height={grid.cellHeight}
                  x={x}
                  y={y}
                  selected={id === selected}
                  target={id === drag.target}
                  absent={id === drag.id || id === opened}
                  folder={isFolder(cell)}
                  still={still}
                  editing={editing || alt}
                  menu={isFolder(cell) ? undefined : menuOf?.(id)}
                  onRemove={remover(id)}
                  onActivate={() => {
                    if (drag.swallowed()) return;
                    // Among icons that shake a press opens folders and starts nothing.
                    if (!editing || isFolder(cell)) activate(id);
                  }}
                >
                  {isFolder(cell) ? (
                    <FolderIcon
                      apps={cell.apps.flatMap((entry) => byId.get(entry) ?? [])}
                      size={grid.icon}
                    />
                  ) : (
                    <AppIcon icon={app?.icon} name={nameOf(cell)} size={grid.icon} />
                  )}
                </Cell>
              );
            })}
          </Box>
        ))}
      </Box>
      {cells.length === 0 && (
        <Box
          role="status"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(height / 2 - 20) },
              width: px(width),
              display: 'flex',
              direction: 'row',
              justifyContent: 'center',
            },
          }}
        >
          <Text style={{ typography: { size: 20, color: rgba(255, 255, 255, 0.7) } }}>
            {sought ? t('No Results') : t('No Applications')}
          </Text>
        </Box>
      )}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), bottom: px(bottom + 22) },
            width: px(width),
          },
          typography: { color: colorToken('textPrimary') },
        }}
      >
        <PageDots count={pages.length} page={page} onPage={go} />
      </Box>
      {held !== undefined && (
        <Held
          app={isFolder(held) ? undefined : byId.get(held)}
          folder={isFolder(held) ? held.apps.flatMap((id) => byId.get(id) ?? []) : undefined}
          size={grid.icon}
          layerRef={drag.layerRef}
        />
      )}
      {folder && (
        <FolderView
          key={folder.id}
          folder={folder}
          apps={inside}
          grid={grid}
          width={width}
          height={height - bottom}
          selected={inside.findIndex(({ id }) => id === chosen)}
          cellId={domId}
          onLaunch={(id) => {
            if (!editing) onLaunch(id);
          }}
          onClose={closeFolder}
          editing={editing || alt}
          onRemove={onRemove}
          menuOf={menuOf}
          onRename={(name) => onPagesChange(renameFolder(base, folder.id, name))}
          onOrder={(ids) =>
            onPagesChange(
              base.map((cells) =>
                cells.map((cell) =>
                  isFolder(cell) && cell.id === folder.id ? { ...cell, apps: ids } : cell,
                ),
              ),
            )
          }
          onLeave={(id) => {
            onPagesChange(leaveFolder(base, folder.id, id, perPage));
            closeFolder();
          }}
        />
      )}
    </Box>
  );
}

/** One page for each push of the wheel or the touchpad, whose tail does not turn another one. */
function useWheelPaging(turn: (by: 1 | -1) => void): (event: HostSurfaceWheelEvent) => void {
  const push = React.useRef({ way: 0, until: 0 });
  return (event) => {
    if (event.zooms) return;
    const now = performance.now();
    const by = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const state = push.current;
    if (now < state.until) {
      state.until = Math.max(state.until, now + 90);
      return;
    }
    state.way += by;
    if (Math.abs(state.way) < 40) return;
    const way = state.way > 0 ? 1 : -1;
    push.current = { way: 0, until: now + 320 };
    turn(way);
  };
}
