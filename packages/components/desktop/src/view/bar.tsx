/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { localizeMenu, useLocalize, useTranslation, type Message } from '../locale/i18n.js';
import * as React from 'react';
import { px } from '@kgx/ir';
import { MenuBar, YuzuLogo, type BarMenu, type MenuBarOpenOptions } from '@kgx/shell';
import { useStatus } from './status.js';
import { FullscreenPrivacyDot } from '../privacy/indicators.js';
import { Box, KgxIcon, type MenuEntry } from '@kgx/ui';
import {
  activateApp,
  EVERYWHERE,
  focusWindow,
  frontApp,
  hideApp,
  hideOthers,
  moveToSpace,
  rowOf,
  setTiled,
  showAll,
  spaceOn,
  spacesOf,
  spaceTitle,
  type Screen,
} from '@kgx/spaces';
import type { SessionEnd } from '../core/ports.js';
import type { DesktopShell } from '../core/shell.js';

import { usePort, useShell, useShellSelector } from './context.js';

const POWER_ENDS: readonly (readonly [SessionEnd, Message])[] = [
  ['sleep', 'Sleep'],
  ['restart', 'Restart…'],
  ['shut-down', 'Shut Down…'],
];

const LAYOUTS: readonly (readonly [string, Message] | 'separator')[] = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  'separator',
  ['top-left', 'Top Left'],
  ['top-right', 'Top Right'],
  ['bottom-left', 'Bottom Left'],
  ['bottom-right', 'Bottom Right'],
  'separator',
  ['left-right', 'Left & Right'],
  ['right-left', 'Right & Left'],
  ['top-bottom', 'Top & Bottom'],
  ['bottom-top', 'Bottom & Top'],
  ['quarters', 'Quarters'],
  'separator',
  ['back', 'Return to Previous Size'],
];

const item = (
  shell: DesktopShell,
  command: string,
  label: string,
  disabled = false,
): MenuEntry => ({
  label,
  shortcut: shell.keyMap.label(command),
  disabled,
  onSelect: () => shell.command(command),
});

interface MenuSlice {
  readonly front: string | undefined;
  readonly focused: number | null;
  readonly windowId: number | undefined;
  readonly resizable: boolean;
  readonly floating: boolean;
  readonly windowSpace: string | undefined;
  readonly hiddenEmpty: boolean;
  readonly spaceId: string | undefined;
  readonly spaceKind: string | undefined;
  readonly spaceTiled: boolean;
  readonly spacesKey: string;
  readonly desktopSpaces: readonly { readonly id: string; readonly label: string }[];
  readonly mineKey: string;
  readonly mine: readonly {
    readonly id: number;
    readonly title: string;
    readonly minimized: boolean;
  }[];
  readonly recentAppsKey: string;
  readonly recentApps: readonly string[];
  readonly keys: unknown;
  readonly keyboard: unknown;
  /** Programs say anew what can be chosen each time a menu is opened. */
  readonly bar: unknown;
}

const sameMenuSlice = (a: MenuSlice, b: MenuSlice): boolean =>
  (Object.keys(a) as readonly (keyof MenuSlice)[]).every(
    (key) => key === 'desktopSpaces' || key === 'mine' || key === 'recentApps' || a[key] === b[key],
  );

function useMenus(screen: Screen): readonly BarMenu[] {
  const t = useTranslation();
  const localize = useLocalize();
  const shell = useShell();
  const apps = usePort(shell.ports.apps);
  const slice = useShellSelector<MenuSlice>(({ bar, desktop, wishes }) => {
    const front = frontApp(desktop);
    const space = spaceOn(desktop, screen.id);
    const window = desktop.focused === null ? undefined : desktop.windows[desktop.focused];
    const mine = Object.values(desktop.windows)
      .filter((other) => other.app === front)
      .map(({ id, title, minimized }) => ({ id, title, minimized }));
    const desktopSpaces = spacesOf(desktop, rowOf(desktop, screen.id))
      .filter(({ kind }) => kind === 'desktop')
      .map(({ id }) => ({ id, label: spaceTitle(desktop, id) }));
    return {
      front,
      focused: desktop.focused,
      windowId: window?.id,
      resizable: window?.resizable === true,
      floating: window?.floating === true,
      windowSpace: window?.space,
      hiddenEmpty: desktop.hidden.length === 0,
      spaceId: space?.id,
      spaceKind: space?.kind,
      spaceTiled: space?.tiled === true,
      spacesKey: desktopSpaces.map(({ id, label }) => `${id}:${label}`).join('\0'),
      desktopSpaces,
      mineKey: mine
        .map(({ id, title, minimized }) => `${id}:${title}:${minimized ? 1 : 0}`)
        .join('\0'),
      mine,
      recentAppsKey: desktop.apps.join('\0'),
      recentApps: desktop.apps,
      keys: wishes.keys,
      keyboard: wishes.keyboard,
      bar,
    };
  }, sameMenuSlice);

  return React.useMemo(() => {
    const app =
      slice.front === undefined
        ? undefined
        : (apps.installed.find((entry) => entry.id === slice.front) ?? {
            id: slice.front,
            name: slice.front,
          });
    const name = localize(app?.name ?? '');
    const none = slice.windowId === undefined;
    const { can } = shell.ports.session;

    const settingsApp = apps.installed.find(
      (entry) =>
        entry.id === 'settings' ||
        entry.id.endsWith('.settings') ||
        entry.name.toLowerCase() === 'settings',
    );
    const recentSubmenu: MenuEntry[] = slice.recentApps
      .filter((id) => id !== shell.ports.apps.desktopApp)
      .slice(0, 8)
      .map((id): MenuEntry => {
        const entry = apps.installed.find((candidate) => candidate.id === id);
        return {
          label: localize(entry?.name ?? id),
          onSelect: () => shell.open(id),
        };
      });
    const powerItems = POWER_ENDS.filter(([how]) => can.includes(how)).map(
      ([how, label]): MenuEntry => ({
        label: t(label),
        onSelect: () => shell.leaveSession(how),
      }),
    );
    const userName = shell.ports.about?.userName;
    const sessionItems: MenuEntry[] = [
      ...(can.includes('lock')
        ? [
            {
              label: t('Lock Screen'),
              shortcut: shell.keyMap.label('lock') ?? '⌃⌘Q',
              onSelect: () => shell.leaveSession('lock'),
            },
          ]
        : []),
      ...(can.includes('log-out')
        ? [
            {
              label: userName ? t('logOutUser', { user: userName }) : t('Log Out…'),
              shortcut: '⇧⌘Q',
              onSelect: () => shell.leaveSession('log-out'),
            },
          ]
        : []),
    ];

    const system: BarMenu = {
      id: 'system',
      label: 'YuzuOS',
      symbol: <YuzuLogo size={17} />,
      items: [
        {
          label: t('About This Computer'),
          icon: <KgxIcon name="laptop" size={14} />,
          onSelect: () => shell.set({ asking: 'about', bar: null }),
        },
        'separator',
        ...(settingsApp
          ? [
              {
                label: t('System Settings…'),
                icon: <KgxIcon name="settings" size={14} />,
                onSelect: () => shell.open(settingsApp.id),
              },
              'separator' as const,
            ]
          : []),
        {
          label: t('Recent Items'),
          submenu:
            recentSubmenu.length > 0
              ? recentSubmenu
              : [{ label: t('No Recent Items'), disabled: true }],
        },
        ...(shell.ports.clipboard
          ? [
              {
                label: t('Clipboard History…'),
                shortcut: shell.keyMap.label('clipboard-history') ?? '⇧⌘V',
                onSelect: () => shell.set({ asking: 'clipboard', bar: null }),
              },
            ]
          : []),
        'separator',
        {
          label: t('Force Quit…'),
          shortcut: shell.keyMap.label('force-quit') ?? '⌥⌘⎋',
          onSelect: () => shell.set({ asking: 'force-quit', bar: null }),
        },
        ...(powerItems.length > 0 ? ['separator' as const, ...powerItems] : []),
        ...(sessionItems.length > 0 ? ['separator' as const, ...sessionItems] : []),
      ],
    };
    if (!app) return [system];
    return [
      system,
      {
        id: 'app',
        label: name,
        strong: true,
        items: [
          {
            label: t('hideApp', { app: name }),
            shortcut: shell.keyMap.label('hide'),
            onSelect: () => shell.act((state) => hideApp(state, app.id)),
          },
          {
            label: t('Hide Others'),
            shortcut: shell.keyMap.label('hide-others'),
            onSelect: () => shell.act(hideOthers),
          },
          {
            label: t('Show All'),
            disabled: slice.hiddenEmpty,
            onSelect: () => shell.act(showAll),
          },
          ...(app.id === shell.ports.apps.desktopApp
            ? []
            : ['separator' as const, item(shell, 'quit', t('quitApp', { app: name }))]),
        ],
      },
      ...(shell.ports.apps.menus?.(app.id, slice.windowId) ?? []).map((menu) => ({
        ...menu,
        label: localize(menu.label),
        items: localizeMenu(menu.items, localize),
      })),
      {
        id: 'window',
        label: t('Window'),
        items: [
          item(shell, 'close', t('Close'), none),
          item(shell, 'minimize', t('Minimize'), none),
          item(shell, 'fill', t('Fill'), none || !slice.resizable),
          item(shell, 'center', t('Center'), none),
          {
            label: t('Move & Resize'),
            disabled: none || !slice.resizable,
            submenu: LAYOUTS.map((entry) =>
              entry === 'separator' ? entry : item(shell, entry[0], t(entry[1])),
            ),
          },
          item(shell, 'full-screen', t('Full Screen'), none || !slice.resizable),
          {
            label: t('Move to Desktop'),
            disabled: none,
            submenu: [
              { label: t('All Desktops'), space: EVERYWHERE },
              ...slice.desktopSpaces.map(({ id, label }) => ({ label, space: id })),
            ].map(({ label, space: to }) => ({
              label,
              checked: slice.windowSpace === to,
              onSelect: () => {
                const target = slice.windowId;
                if (target !== undefined) shell.act((state) => moveToSpace(state, target, to));
              },
            })),
          },
          'separator',
          {
            label: t('Tile Windows of This Desktop'),
            shortcut: shell.keyMap.label('tile'),
            checked: slice.spaceTiled,
            disabled: slice.spaceKind !== 'desktop',
            onSelect: () => {
              const target = slice.spaceId;
              if (target !== undefined)
                shell.act((state) => setTiled(state, target, !slice.spaceTiled));
            },
          },
          {
            label: t('Float Window'),
            shortcut: shell.keyMap.label('float'),
            checked: slice.floating,
            disabled: none || !slice.spaceTiled,
            onSelect: () => shell.command('float'),
          },
          ...(slice.mine.length > 0
            ? [
                'separator' as const,
                {
                  label: t('Bring All to Front'),
                  onSelect: () => shell.act((state) => activateApp(state, app.id)),
                },
              ]
            : []),
          ...slice.mine.map(({ id, title, minimized }): MenuEntry => ({
            label: `${minimized ? '◆ ' : ''}${title || name}`,
            checked: id === slice.focused,
            onSelect: () => shell.act((state) => focusWindow(state, id)),
          })),
        ],
      },
    ];
  }, [apps, localize, shell, slice, t]);
}

/** The menu bar of a screen. In full screen it comes when the pointer goes to the top. */
export const ScreenBar = React.memo(function ScreenBar({
  screen,
  full,
}: {
  readonly screen: Screen;
  readonly full: boolean;
}): React.ReactElement {
  const shell = useShell();
  const open = useShellSelector((state) => (state.bar?.screen === screen.id ? state.bar.id : null));
  const alt = useShellSelector((state) =>
    state.bar?.screen === screen.id ? state.bar.alt === true : false,
  );
  const barWish = useShellSelector((state) => state.wishes.bar);
  const [near, setNear] = React.useState(false);
  const mode = useShellSelector((state) => state.wishes.menu.hide);
  const hide = mode === 'always' || mode === (full ? 'fullscreen' : 'desktop');
  if (!hide && near) setNear(false);
  const show = React.useCallback(
    (id: string | null, options?: MenuBarOpenOptions): void =>
      shell.set({
        bar: id === null ? null : { screen: screen.id, id, ...(options?.alt ? { alt: true } : {}) },
      }),
    [shell, screen.id],
  );
  const onEnter = React.useCallback(() => setNear(true), []);
  const onLeave = React.useCallback(() => setNear(false), []);
  const menus = useMenus(screen);
  const status = useStatus(open, show, 'menubar', false, alt);
  const shown = !hide || near || open !== null;
  return (
    <Box
      {...(hide ? { onPointerEnter: onEnter, onPointerLeave: onLeave } : {})}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), top: px(0) },
          ...(shown ? {} : { height: px(3) }),
          zIndex: 6000,
        },
      }}
    >
      {shown ? (
        <MenuBar
          menus={menus}
          status={status}
          open={open}
          onOpenChange={show}
          surface={full && barWish === 'none' ? 'glass' : barWish}
        />
      ) : (
        <FullscreenPrivacyDot screen={screen} />
      )}
    </Box>
  );
});
