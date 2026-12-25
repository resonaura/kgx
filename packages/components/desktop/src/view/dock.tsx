/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Dock, DOCK, type DockItem } from '@kgx/shell';
import { assignApp, EVERYWHERE, focusWindow, hideApp, spaceOn, type Screen } from '@kgx/spaces';
import { Box, type MenuEntry } from '@kgx/ui';
import { iconLook } from '../core/wishes.js';
import { useApps, usePort, useShell, useShellState } from './context.js';

const LAUNCHPAD = 'launchpad';
const WINDOW = 'window:';
/** Between the dock and the edge of the screen. */
export const DOCK_MARGIN = 6;

export function ScreenDock({
  screen,
  full,
}: {
  readonly screen: Screen;
  readonly full: boolean;
}): React.ReactElement {
  const shell = useShell();
  const { ports } = shell;
  const { desktop, wishes, starting } = useShellState();
  const { running } = usePort(ports.apps);
  const notifications = usePort(ports.notifications);
  const apps = useApps();
  const { dock } = wishes;
  const home = ports.apps.desktopApp;
  // The program of the desktop has the first place, whatever else the person keeps.
  const kept = [...new Set([...(home === undefined ? [] : [home]), ...dock.apps])].filter((id) =>
    apps.all.some((app) => app.id === id),
  );
  const others = running.filter((id) => !kept.includes(id));
  const windows = desktop.order.flatMap((id) => {
    const window = desktop.windows[id];
    return window?.minimized ? [window] : [];
  });
  const target = usePort(shell.tiles);
  const launchpad = ports.apps.icon(LAUNCHPAD, iconLook(wishes));

  const items: readonly DockItem[] = [
    { id: LAUNCHPAD, label: 'Launchpad', icon: launchpad },
    ...[...kept, ...others].map((id): DockItem => {
      const { name, icon } = apps.of(id);
      const badge = ports.apps.badge?.(id);
      const progress = ports.apps.progress?.(id);
      const count = notifications.filter(({ appId }) => appId === id).length;
      return {
        id,
        label: name,
        icon,
        running: running.includes(id),
        bouncing: starting.includes(id),
        movable: id !== home,
        // What a program says itself comes before a count of its notifications.
        ...(badge !== undefined ? { badge } : count > 0 ? { badge: count } : {}),
        ...(progress !== undefined ? { progress } : {}),
      };
    }),
    ...(windows.length > 0 ? [{ id: 'line', kind: 'separator' as const, label: '' }] : []),
    ...windows.map(({ id, title, app }): DockItem => {
      const { name, icon } = apps.of(app);
      return { id: `${WINDOW}${id}`, kind: 'window', label: title || name, icon };
    }),
  ];

  // A row that is longer than the screen gets smaller tiles.
  const wide = items.length * (DOCK.tile + DOCK.gap) + DOCK.paddingX * 2;
  const tile = Math.min(dock.tile, Math.floor(((screen.frame.width - 24) / wide) * DOCK.tile));

  const keep = (list: readonly string[]): void => shell.wish({ dock: { ...dock, apps: list } });
  const menu = (id: string): readonly MenuEntry[] => {
    if (id === LAUNCHPAD || id.startsWith(WINDOW)) return [];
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
      ...mine.map(({ id: window, title }): MenuEntry => ({
        label: title || apps.of(id).name,
        checked: desktop.focused === window,
        onSelect: () => shell.act((state) => focusWindow(state, window)),
      })),
      ...(mine.length > 0 ? ['separator' as const] : []),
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
        strength={wishes.strength}
        autoHide={dock.autoHide || full}
        style={{ pointerEvents: 'auto' }}
        onActivate={(id) => {
          if (id === LAUNCHPAD) shell.command('launchpad');
          else if (id.startsWith(WINDOW)) {
            shell.act((state) => focusWindow(state, Number(id.slice(WINDOW.length))));
          } else shell.open(id);
        }}
        menu={menu}
        target={target}
        tileAt={shell.tiles.add}
        onReorder={(ids) => {
          // A program that is moved stays in the dock, as one that was put there.
          const before = [...kept, ...others];
          const after = ids.filter((id) => before.includes(id));
          keep(after.filter((id) => kept.includes(id) || after.indexOf(id) < kept.length));
        }}
        onRemove={(id) => keep(kept.filter((other) => other !== id))}
      />
    </Box>
  );
}
