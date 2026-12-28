/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Dock, DOCK, type DockItem, type DockSlot } from '@kgx/shell';
import { assignApp, EVERYWHERE, focusWindow, hideApp, spaceOn, type Screen } from '@kgx/spaces';
import { Box, type MenuEntry } from '@kgx/ui';
import type { IconLook, TrashState } from '../core/ports.js';
import { allowsTrashWallpaperTint, isWallpaper } from '../core/wallpapers.js';
import { iconLook, type Wishes } from '../core/wishes.js';
import { adaptiveTrashIconPicture, createTrashAnchor } from '../programs/trash/adaptive.js';
import { trashTileRect } from '../programs/trash/overlap.js';
import { WindowPreview } from './backstage.js';
import { useApps, usePort, usePortSelector, useShell, useShellSelector } from './context.js';

const LAUNCHPAD = 'launchpad';
const TRASH = 'trash';
const WINDOW = 'window:';
/** Between the dock and the edge of the screen. */
export const DOCK_MARGIN = 6;

interface MinimizedView {
  readonly id: number;
  readonly title: string;
  readonly app: string;
  readonly width: number;
  readonly height: number;
}

interface DockSlice {
  readonly dock: Wishes['dock'];
  readonly strength: number;
  readonly starting: readonly string[];
  readonly look: IconLook;
  readonly tintTrash: boolean;
  readonly minimizedKey: string;
  readonly minimized: readonly MinimizedView[];
}

const sameDockSlice = (a: DockSlice, b: DockSlice): boolean =>
  a.dock === b.dock &&
  a.strength === b.strength &&
  a.starting === b.starting &&
  a.look.appearance === b.look.appearance &&
  a.look.tint === b.look.tint &&
  a.look.dark === b.look.dark &&
  a.look.wash === b.look.wash &&
  a.tintTrash === b.tintTrash &&
  a.minimizedKey === b.minimizedKey;

interface BadgeCounts {
  readonly key: string;
  readonly counts: ReadonlyMap<string, number>;
}

const EMPTY_TRASH: TrashState = { count: 0 };
const readEmptyTrash = (): TrashState => EMPTY_TRASH;
const noopSubscribe = (): (() => void) => () => undefined;
const SEP_RUNNING: DockItem = { id: 'sep:running', kind: 'separator', label: '' };
const SEP_SHELF: DockItem = { id: 'sep:shelf', kind: 'separator', label: '' };
const DOCK_STYLE = { pointerEvents: 'auto' } as const;

const sameDockItem = (a: DockItem, b: DockItem): boolean =>
  a.id === b.id &&
  a.kind === b.kind &&
  a.label === b.label &&
  a.icon === b.icon &&
  a.preview === b.preview &&
  a.running === b.running &&
  a.bouncing === b.bouncing &&
  a.movable === b.movable &&
  a.badge === b.badge &&
  a.progress === b.progress;

export const ScreenDock = React.memo(function ScreenDock({
  screen,
  full,
}: {
  readonly screen: Screen;
  readonly full: boolean;
}): React.ReactElement {
  const shell = useShell();
  const { ports } = shell;
  const { dock, strength, starting, look, tintTrash, minimized } = useShellSelector<DockSlice>(
    ({ desktop, wishes, starting: currentStarting }) => {
      const list = desktop.order.flatMap((id) => {
        const window = desktop.windows[id];
        return window?.minimized
          ? [
              {
                id: window.id,
                title: window.title,
                app: window.app,
                width: window.rect.width,
                height: window.rect.height,
              },
            ]
          : [];
      });
      const space = spaceOn(desktop, screen.id);
      const activeWallpaper =
        !wishes.wallpaperAllSpaces && isWallpaper(space?.wallpaper)
          ? space.wallpaper
          : wishes.wallpaper;
      return {
        dock: wishes.dock,
        strength: wishes.strength,
        starting: currentStarting,
        look: iconLook(wishes),
        tintTrash: allowsTrashWallpaperTint(activeWallpaper),
        minimizedKey: list
          .map(({ id, title, app, width, height }) => `${id}:${app}:${title}:${width}x${height}`)
          .join('\0'),
        minimized: list,
      };
    },
    sameDockSlice,
  );
  const running = usePortSelector(ports.apps, (state) => state.running);
  const badges = usePortSelector<ReturnType<typeof ports.notifications.state>, BadgeCounts>(
    ports.notifications,
    (list) => {
      const counts = new Map<string, number>();
      for (const { appId } of list) counts.set(appId, (counts.get(appId) ?? 0) + 1);
      const key = [...counts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([appId, count]) => `${appId}:${count}`)
        .join('\0');
      return { key, counts };
    },
    (a, b) => a.key === b.key,
  );
  const trash = React.useSyncExternalStore(
    ports.trash?.subscribe ?? noopSubscribe,
    ports.trash?.state ?? readEmptyTrash,
    ports.trash?.state ?? readEmptyTrash,
  );
  const target = usePort(shell.tiles);
  const apps = useApps();
  const home = ports.apps.desktopApp;
  // The program of the desktop has the first place, whatever else the person keeps.
  const kept = [...new Set([...(home === undefined ? [] : [home]), ...dock.apps])].filter((id) =>
    apps.all.some((app) => app.id === id),
  );
  const others = running.filter((id) => !kept.includes(id));
  const launchpad = ports.apps.icon(LAUNCHPAD, look);
  const hasTrash = ports.trash !== undefined;
  const trashFull = trash.count > 0;
  const trashLook = React.useMemo<IconLook>(
    () => (tintTrash ? look : { appearance: look.appearance, tint: look.tint, dark: look.dark }),
    [tintTrash, look],
  );
  const baseTrashIcon = hasTrash
    ? ports.apps.icon(trashFull ? 'trash-full' : 'trash-empty', trashLook)
    : undefined;

  const toAppItem = (id: string, movable: boolean): DockItem => {
    const { name, icon } = apps.of(id);
    const badge = ports.apps.badge?.(id);
    const progress = ports.apps.progress?.(id);
    const count = badges.counts.get(id) ?? 0;
    return {
      id,
      label: name,
      icon,
      running: running.includes(id),
      bouncing: starting.includes(id),
      movable,
      // What a program says itself comes before a count of its notifications.
      ...(badge !== undefined ? { badge } : count > 0 ? { badge: count } : {}),
      ...(progress !== undefined ? { progress } : {}),
    };
  };

  // macOS Dock layout: [Launchpad + Pinned] | [Unpinned Running] | [Minimized Windows + Trash].
  const rawCount =
    1 +
    kept.length +
    others.length +
    minimized.length +
    (hasTrash ? 1 : 0) +
    (others.length > 0 ? 1 : 0) +
    (minimized.length > 0 || hasTrash ? 1 : 0);
  const wide = rawCount * (DOCK.tile + DOCK.gap) + DOCK.paddingX * 2;
  const maxFitTile = Math.floor(((screen.frame.width - 24) / wide) * DOCK.tile);
  const tile = Math.min(dock.tile, maxFitTile);
  const tileRange = React.useMemo<readonly [number, number]>(
    () => [32, Math.max(32, Math.min(88, maxFitTile))],
    [maxFitTile],
  );

  const part = tile / DOCK.tile;
  const sepWidth = DOCK.separator * part;
  const dockSlots: DockSlot[] = [
    { id: LAUNCHPAD, width: tile },
    ...kept.map((id) => ({ id, width: tile })),
    ...(others.length > 0 ? [{ id: 'sep:running', width: sepWidth, fixed: true }] : []),
    ...others.map((id) => ({ id, width: tile })),
    ...(minimized.length > 0 || hasTrash
      ? [{ id: 'sep:shelf', width: sepWidth, fixed: true }]
      : []),
    ...minimized.map(({ id }) => ({ id: `${WINDOW}${id}`, width: tile })),
    ...(hasTrash ? [{ id: TRASH, width: tile }] : []),
  ];
  const {
    x: trashX,
    y: trashY,
    width: trashW,
    height: trashH,
  } = trashTileRect(screen.frame, tile, dockSlots, DOCK_MARGIN);
  const [trashAnchor] = React.useState(() =>
    createTrashAnchor({ x: trashX, y: trashY, width: trashW, height: trashH }),
  );
  const trashRestRef = React.useRef({ x: trashX, y: trashY, tile });
  trashRestRef.current = { x: trashX, y: trashY, tile };
  const liveTrashOffsetRef = React.useRef<{ x: number; y: number; size: number } | null>(null);
  const watchTrash = React.useMemo(
    () => ({
      id: TRASH,
      onChange: (offset: { readonly x: number; readonly y: number; readonly size: number }) => {
        liveTrashOffsetRef.current = { x: offset.x, y: offset.y, size: offset.size };
        const rest = trashRestRef.current;
        const liveX = rest.x + rest.tile / 2 + offset.x - offset.size / 2;
        const liveY = rest.y + rest.tile / 2 + offset.y - offset.size / 2;
        trashAnchor.update(liveX, liveY, offset.size, offset.size);
      },
    }),
    [trashAnchor],
  );
  React.useLayoutEffect(() => {
    const offset = liveTrashOffsetRef.current;
    if (offset) {
      trashAnchor.update(
        trashX + tile / 2 + offset.x - offset.size / 2,
        trashY + tile / 2 + offset.y - offset.size / 2,
        offset.size,
        offset.size,
      );
    } else {
      trashAnchor.update(trashX, trashY, trashW, trashH);
    }
  }, [trashAnchor, trashX, trashY, trashW, trashH, tile]);
  const trashIcon = React.useMemo(() => {
    if (!hasTrash || baseTrashIcon === undefined) return undefined;
    if (
      tintTrash &&
      typeof baseTrashIcon === 'object' &&
      'src' in baseTrashIcon &&
      trashLook.appearance === 'clear' &&
      trashLook.dark &&
      trashLook.wash
    ) {
      return adaptiveTrashIconPicture(
        trashFull,
        {
          appearance: trashLook.appearance,
          tint: trashLook.tint,
          dark: trashLook.dark,
          wash: trashLook.wash,
        },
        screen.id,
        trashAnchor,
        baseTrashIcon,
      );
    }
    return baseTrashIcon;
  }, [
    hasTrash,
    baseTrashIcon,
    tintTrash,
    trashFull,
    trashLook.appearance,
    trashLook.tint,
    trashLook.dark,
    trashLook.wash,
    screen.id,
    trashAnchor,
  ]);

  const itemCacheRef = React.useRef(new Map<string, DockItem>());
  const stableItem = (next: DockItem): DockItem => {
    const prev = itemCacheRef.current.get(next.id);
    if (prev && sameDockItem(prev, next)) return prev;
    itemCacheRef.current.set(next.id, next);
    return next;
  };

  const previewCacheRef = React.useRef(
    new Map<number, { readonly key: string; readonly render: (size: number) => React.ReactNode }>(),
  );
  const previewOf = (
    id: number,
    width: number,
    height: number,
  ): ((size: number) => React.ReactNode) => {
    const key = `${width}x${height}`;
    const prev = previewCacheRef.current.get(id);
    if (prev && prev.key === key) return prev.render;
    const render = (size: number) => (
      <WindowPreview id={id} width={width} height={height} box={size} />
    );
    previewCacheRef.current.set(id, { key, render });
    return render;
  };

  const items: readonly DockItem[] = [
    stableItem({ id: LAUNCHPAD, label: 'Launchpad', icon: launchpad }),
    ...kept.map((id) => stableItem(toAppItem(id, id !== home))),
    ...(others.length > 0 ? [SEP_RUNNING] : []),
    ...others.map((id) => stableItem(toAppItem(id, false))),
    ...(minimized.length > 0 || hasTrash ? [SEP_SHELF] : []),
    ...minimized.map(({ id, title, app, width, height }): DockItem => {
      const { name, icon } = apps.of(app);
      return stableItem({
        id: `${WINDOW}${id}`,
        kind: 'window',
        label: title || name,
        icon,
        preview: previewOf(id, width, height),
      });
    }),
    ...(hasTrash
      ? [
          stableItem({
            id: TRASH,
            label: trash.count > 0 ? `Trash (${trash.count})` : 'Trash',
            icon: trashIcon,
            movable: false,
          }),
        ]
      : []),
  ];

  const liveRef = React.useRef({ dock, kept, running, trash, apps, screenId: screen.id });
  liveRef.current = { dock, kept, running, trash, apps, screenId: screen.id };

  const keep = React.useCallback(
    (list: readonly string[]): void =>
      shell.wish({ dock: { ...liveRef.current.dock, apps: list } }),
    [shell],
  );
  const onActivate = React.useCallback(
    (id: string) => {
      if (id === LAUNCHPAD) shell.command('launchpad');
      else if (id === TRASH) ports.trash?.open();
      else if (id.startsWith(WINDOW)) {
        shell.act((state) => focusWindow(state, Number(id.slice(WINDOW.length))));
      } else shell.open(id);
    },
    [shell, ports.trash],
  );
  const onReorder = React.useCallback(
    (ids: readonly string[]) => {
      // Only pinned apps participate in reordering; separators, running-only, minimized & Trash stay fixed.
      const pinned = ids.filter((id) => liveRef.current.kept.includes(id));
      keep(pinned);
    },
    [keep],
  );
  const onRemove = React.useCallback(
    (id: string) => keep(liveRef.current.kept.filter((other) => other !== id)),
    [keep],
  );
  const onTileResize = React.useCallback(
    (nextTile: number) => shell.wish({ dock: { ...liveRef.current.dock, tile: nextTile } }),
    [shell],
  );
  const menu = React.useCallback(
    (id: string): readonly MenuEntry[] => {
      const {
        kept: currentKept,
        running: currentRunning,
        trash: currentTrash,
        apps: currentApps,
        screenId,
      } = liveRef.current;
      if (id === LAUNCHPAD) return [];
      if (id === TRASH) {
        return [
          { label: 'Open', onSelect: () => ports.trash?.open() },
          'separator',
          {
            label: 'Empty Trash…',
            disabled: currentTrash.count === 0,
            onSelect: () => void ports.trash?.empty(),
          },
        ];
      }
      if (id.startsWith(WINDOW)) {
        const windowId = Number(id.slice(WINDOW.length));
        return [
          { label: 'Restore', onSelect: () => shell.act((state) => focusWindow(state, windowId)) },
          { label: 'Close', onSelect: () => ports.windows.close(windowId) },
        ];
      }
      const { desktop } = shell.state();
      const mine = Object.values(desktop.windows).filter((window) => window.app === id);
      const here = spaceOn(desktop, screenId);
      const assigned = desktop.assigned[id] ?? null;
      const runs = currentRunning.includes(id);
      const assign = (label: string, to: string | null): MenuEntry => ({
        label,
        checked: assigned === to,
        disabled: to === undefined,
        onSelect: () => shell.act((state) => assignApp(state, id, to)),
      });
      return [
        ...mine.map(({ id: window, title, minimized: down }): MenuEntry => ({
          label: `${down ? '◆ ' : ''}${title || currentApps.of(id).name}`,
          checked: desktop.focused === window,
          onSelect: () => shell.act((state) => focusWindow(state, window)),
        })),
        ...(mine.length > 0 ? ['separator' as const] : []),
        { label: 'New Window', onSelect: () => shell.launch(id) },
        'separator',
        {
          label: 'Options',
          submenu: [
            {
              label: 'Keep in Dock',
              checked: currentKept.includes(id),
              disabled: id === home,
              onSelect: () =>
                keep(
                  currentKept.includes(id)
                    ? currentKept.filter((other) => other !== id)
                    : [...currentKept, id],
                ),
            },
            'separator',
            { type: 'label', label: 'Assign To' },
            assign('All Desktops', EVERYWHERE),
            ...(here?.kind === 'desktop' ? [assign('This Desktop', here.id)] : []),
            assign('None', null),
          ],
        },
        ...(runs
          ? [
              {
                label: 'Show All Windows',
                disabled: mine.length === 0,
                onSelect: () => {
                  shell.open(id);
                  shell.set({ view: 'app-windows' });
                },
              },
              { label: 'Hide', onSelect: () => shell.act((state) => hideApp(state, id)) },
              ...(id === home ? [] : [{ label: 'Quit', onSelect: () => ports.apps.quit(id) }]),
            ]
          : [{ label: 'Open', onSelect: () => shell.open(id) }]),
      ];
    },
    [shell, ports, home, keep],
  );

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), bottom: px(DOCK_MARGIN) },
          display: 'flex',
          direction: 'row',
          justifyContent: 'center',
          zIndex: 5000,
        },
        pointerEvents: 'none',
      }}
    >
      <Dock
        items={items}
        tile={tile}
        magnification={dock.magnification}
        strength={strength}
        autoHide={dock.autoHide || full}
        edgeInset={DOCK_MARGIN}
        edgeWidth={screen.frame.width}
        style={DOCK_STYLE}
        onActivate={onActivate}
        menu={menu}
        target={target}
        tileAt={shell.tiles.add}
        watchPlace={hasTrash ? watchTrash : undefined}
        onTileResize={onTileResize}
        tileRange={tileRange}
        onReorder={onReorder}
        onRemove={onRemove}
      />
    </Box>
  );
});
