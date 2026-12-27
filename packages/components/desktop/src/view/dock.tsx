/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, rgba } from '@kgx/ir';
import { Dock, DOCK, type DockItem } from '@kgx/shell';
import { assignApp, EVERYWHERE, focusWindow, hideApp, spaceOn, type Screen } from '@kgx/spaces';
import { Box, Mirror, type MenuEntry } from '@kgx/ui';
import type { IconLook, TrashState } from '../core/ports.js';
import { iconLook, type Wishes } from '../core/wishes.js';
import { mirrorOf } from './backstage.js';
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
  a.minimizedKey === b.minimizedKey;

interface BadgeCounts {
  readonly key: string;
  readonly counts: ReadonlyMap<string, number>;
}

const EMPTY_TRASH: TrashState = { count: 0 };
const readEmptyTrash = (): TrashState => EMPTY_TRASH;
const noopSubscribe = (): (() => void) => () => undefined;

/** Live aspect-ratio miniature preview of a minimised window rendered via `<Mirror>`. */
function WindowPreview({
  id,
  width,
  height,
  box,
}: {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly box: number;
}) {
  const aspect = width > 0 && height > 0 ? width / height : 4 / 3;
  const thumbW = aspect >= 1 ? box : Math.max(20, Math.round(box * aspect));
  const thumbH = aspect >= 1 ? Math.max(18, Math.round(box / aspect)) : box;
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          width: px(thumbW),
          height: px(thumbH),
          overflow: 'hidden',
          position: 'relative',
        },
        corners: corners(6, 'superellipse', 1.4),
        border: { width: 0.5, style: 'solid', color: colorToken('materialRim') },
        shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 6, color: rgba(0, 0, 0, 0.32) }],
      }}
    >
      <Mirror
        source={mirrorOf(id)}
        style={{
          layout: { width: px(thumbW), height: px(thumbH) },
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}

export const ScreenDock = React.memo(function ScreenDock({
  screen,
  full,
}: {
  readonly screen: Screen;
  readonly full: boolean;
}): React.ReactElement {
  const shell = useShell();
  const { ports } = shell;
  const { dock, strength, starting, look, minimized } = useShellSelector<DockSlice>(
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
      return {
        dock: wishes.dock,
        strength: wishes.strength,
        starting: currentStarting,
        look: iconLook(wishes),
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
  const trashIcon = hasTrash
    ? ports.apps.icon(trash.count > 0 ? 'trash-full' : 'trash-empty', look)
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
  const tile = Math.min(dock.tile, Math.floor(((screen.frame.width - 24) / wide) * DOCK.tile));
  const previewBox = Math.round(tile * 0.94);

  const items: readonly DockItem[] = [
    { id: LAUNCHPAD, label: 'Launchpad', icon: launchpad },
    ...kept.map((id) => toAppItem(id, id !== home)),
    ...(others.length > 0 ? [{ id: 'sep:running', kind: 'separator' as const, label: '' }] : []),
    ...others.map((id) => toAppItem(id, false)),
    ...(minimized.length > 0 || hasTrash
      ? [{ id: 'sep:shelf', kind: 'separator' as const, label: '' }]
      : []),
    ...minimized.map(({ id, title, app, width, height }): DockItem => {
      const { name, icon } = apps.of(app);
      return {
        id: `${WINDOW}${id}`,
        kind: 'window',
        label: title || name,
        icon,
        preview: <WindowPreview id={id} width={width} height={height} box={previewBox} />,
      };
    }),
    ...(hasTrash
      ? [
          {
            id: TRASH,
            label: trash.count > 0 ? `Trash (${trash.count})` : 'Trash',
            icon: trashIcon,
            movable: false,
          },
        ]
      : []),
  ];

  const keep = (list: readonly string[]): void => shell.wish({ dock: { ...dock, apps: list } });
  const menu = (id: string): readonly MenuEntry[] => {
    if (id === LAUNCHPAD) return [];
    if (id === TRASH) {
      return [
        { label: 'Open', onSelect: () => ports.trash?.open() },
        'separator',
        {
          label: 'Empty Trash…',
          disabled: trash.count === 0,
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
    const here = spaceOn(desktop, screen.id);
    const assigned = desktop.assigned[id] ?? null;
    const runs = running.includes(id);
    const assign = (label: string, to: string | null): MenuEntry => ({
      label,
      checked: assigned === to,
      disabled: to === undefined,
      onSelect: () => shell.act((state) => assignApp(state, id, to)),
    });
    return [
      ...mine.map(({ id: window, title, minimized: down }): MenuEntry => ({
        label: `${down ? '◆ ' : ''}${title || apps.of(id).name}`,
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
            checked: kept.includes(id),
            disabled: id === home,
            onSelect: () =>
              keep(kept.includes(id) ? kept.filter((other) => other !== id) : [...kept, id]),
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
  };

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
        style={{ pointerEvents: 'auto' }}
        onActivate={(id) => {
          if (id === LAUNCHPAD) shell.command('launchpad');
          else if (id === TRASH) ports.trash?.open();
          else if (id.startsWith(WINDOW)) {
            shell.act((state) => focusWindow(state, Number(id.slice(WINDOW.length))));
          } else shell.open(id);
        }}
        menu={menu}
        target={target}
        tileAt={shell.tiles.add}
        onReorder={(ids) => {
          // Only pinned apps participate in reordering; separators, running-only, minimized & Trash stay fixed.
          const pinned = ids.filter((id) => kept.includes(id));
          keep(pinned);
        }}
        onRemove={(id) => keep(kept.filter((other) => other !== id))}
      />
    </Box>
  );
});
