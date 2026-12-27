/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px } from '@kgx/ir';
import {
  BAR,
  BatteryIcon,
  BatteryPanel,
  BluetoothPanel,
  ControlPanel,
  FocusPanel,
  InputBadge,
  InputPanel,
  clockLabel,
  MenuBar,
  NotificationCenter,
  SoundPanel,
  useClock,
  VolumeIcon,
  WifiIcon,
  WifiPanel,
  YuzuLogo,
  type BarMenu,
  type BarStatus,
} from '@kgx/shell';
import { Box, KgxIcon, Text, type MenuEntry } from '@kgx/ui';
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
import { NotificationCenterWidgets } from '../widgets/view/nc-stack.js';
import { useApps, usePort, usePortSelector, useShell, useShellSelector } from './context.js';

const ENDS: readonly (readonly [SessionEnd, string])[] = [
  ['sleep', 'Sleep'],
  ['restart', 'Restart…'],
  ['shut-down', 'Shut Down…'],
  ['lock', 'Lock Screen'],
  ['log-out', 'Log Out…'],
];

const LAYOUTS: readonly (readonly [string, string] | 'separator')[] = [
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

/** Isolated minute-ticking clock label so minute turns never re-render the rest of ScreenBar. */
const BarClock = React.memo(function BarClock() {
  const now = useClock();
  return (
    <Text
      size={BAR.font}
      weight={500}
      style={{ typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') } }}
    >
      {clockLabel(now)}
    </Text>
  );
});

function ConnectedBluetoothPanel() {
  const { bluetooth } = useShell().ports;
  const state = usePort(bluetooth);
  return (
    <BluetoothPanel
      state={state}
      onToggle={bluetooth.enable}
      onSelect={({ id, connected }) => bluetooth.connect(id, !connected)}
    />
  );
}

function ConnectedControlPanel({
  show,
  quiet,
}: {
  readonly show: (id: string) => void;
  readonly quiet: (on: boolean) => void;
}) {
  const shell = useShell();
  const { ports } = shell;
  const focus = useShellSelector((state) => state.wishes.quiet);
  const dark = useShellSelector((state) => state.wishes.dark);
  return (
    <ControlPanel
      wifi={usePort(ports.wifi)}
      bluetooth={usePort(ports.bluetooth)}
      sound={usePort(ports.sound)}
      display={usePort(ports.display)}
      focus={focus}
      dark={dark}
      onWifi={() => show('wifi')}
      onBluetooth={() => show('bluetooth')}
      onOutput={() => show('sound')}
      onFocus={quiet}
      onDark={(next) => shell.wish({ autoAppearance: false, dark: next })}
      onVolume={(volume) => shell.setVolume(volume)}
      onBrightness={ports.display.setBrightness}
    />
  );
}

function ConnectedNotificationCenter() {
  const shell = useShell();
  const { notifications: port, widgets } = shell.ports;
  const notifications = usePort(port);
  const apps = useApps();
  return (
    <NotificationCenter
      notifications={notifications.map((note) => ({
        ...note,
        icon: note.icon ?? apps.of(note.appId).icon,
      }))}
      widgets={widgets ? <NotificationCenterWidgets /> : undefined}
      onOpen={port.open}
      onDismiss={port.dismiss}
      onAction={port.act}
      onClear={(appId) => {
        for (const { id, appId: from } of notifications) if (from === appId) port.dismiss(id);
      }}
    />
  );
}

/** The menu item of a command, with its keys. */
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
  readonly keys: unknown;
  readonly keyboard: unknown;
}

const sameMenuSlice = (a: MenuSlice, b: MenuSlice): boolean =>
  (Object.keys(a) as (keyof MenuSlice)[]).every(
    (k) => k === 'desktopSpaces' || k === 'mine' || Object.is(a[k], b[k]),
  );

function useMenus(screen: Screen): readonly BarMenu[] {
  const shell = useShell();
  const installed = usePortSelector(shell.ports.apps, (state) => state.installed);
  const slice = useShellSelector<MenuSlice>(({ desktop, wishes }) => {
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
      keys: wishes.keys,
      keyboard: wishes.keyboard,
    };
  }, sameMenuSlice);

  return React.useMemo(() => {
    const app =
      slice.front === undefined
        ? undefined
        : (installed.find((entry) => entry.id === slice.front) ?? {
            id: slice.front,
            name: slice.front,
          });
    const none = slice.windowId === undefined;
    const { can } = shell.ports.session;

    const system: BarMenu = {
      id: 'system',
      label: 'YuzuOS',
      symbol: <YuzuLogo size={17} />,
      items: [
        { label: 'About YuzuOS', onSelect: () => shell.set({ asking: 'about' }) },
        'separator',
        item(shell, 'search', 'Search…'),
        item(shell, 'emoji-picker', 'Emoji & Symbols…'),
        item(shell, 'launchpad', 'Launchpad'),
        item(shell, 'overview', 'All Windows'),
        'separator',
        ...ENDS.filter(([how]) => can.includes(how)).map(([how, label]): MenuEntry => ({
          label,
          onSelect: () => shell.leaveSession(how),
        })),
      ],
    };
    if (!app) return [system];
    return [
      system,
      {
        id: 'app',
        label: app.name,
        strong: true,
        items: [
          {
            label: `Hide ${app.name}`,
            shortcut: shell.keyMap.label('hide'),
            onSelect: () => shell.act((state) => hideApp(state, app.id)),
          },
          {
            label: 'Hide Others',
            shortcut: shell.keyMap.label('hide-others'),
            onSelect: () => shell.act(hideOthers),
          },
          {
            label: 'Show All',
            disabled: slice.hiddenEmpty,
            onSelect: () => shell.act(showAll),
          },
          ...(app.id === shell.ports.apps.desktopApp
            ? []
            : ['separator' as const, item(shell, 'quit', `Quit ${app.name}`)]),
        ],
      },
      ...(shell.ports.apps.menus?.(app.id) ?? []),
      {
        id: 'window',
        label: 'Window',
        items: [
          item(shell, 'close', 'Close', none),
          item(shell, 'minimize', 'Minimize', none),
          item(shell, 'fill', 'Fill', none || !slice.resizable),
          item(shell, 'center', 'Center', none),
          {
            label: 'Move & Resize',
            disabled: none || !slice.resizable,
            submenu: LAYOUTS.map((entry) =>
              entry === 'separator' ? entry : item(shell, entry[0], entry[1]),
            ),
          },
          item(shell, 'full-screen', 'Full Screen', none || !slice.resizable),
          {
            label: 'Move to Desktop',
            disabled: none,
            submenu: [
              { label: 'All Desktops', space: EVERYWHERE },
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
            label: 'Tile Windows of This Desktop',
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
            label: 'Float Window',
            shortcut: shell.keyMap.label('float'),
            checked: slice.floating,
            disabled: none || !slice.spaceTiled,
            onSelect: () => shell.command('float'),
          },
          ...(slice.mine.length > 0
            ? [
                'separator' as const,
                {
                  label: 'Bring All to Front',
                  onSelect: () => shell.act((state) => activateApp(state, app.id)),
                },
              ]
            : []),
          ...slice.mine.map(({ id, title, minimized }): MenuEntry => ({
            label: `${minimized ? '◆ ' : ''}${title || app.name}`,
            checked: id === slice.focused,
            onSelect: () => shell.act((state) => focusWindow(state, id)),
          })),
        ],
      },
    ];
  }, [installed, shell, slice]);
}

function useStatus(open: string | null, show: (id: string) => void): readonly BarStatus[] {
  const shell = useShell();
  const { ports } = shell;
  const quietOn = useShellSelector((state) => state.wishes.quiet);
  const wifi = usePort(ports.wifi);
  const sound = usePort(ports.sound);
  const battery = usePort(ports.battery);
  const sources = usePort(ports.input);
  const input = sources.find(({ selected }) => selected) ?? sources[0];
  const quiet = React.useCallback((on: boolean): void => shell.wish({ quiet: on }), [shell]);

  const all: readonly (BarStatus | false)[] = [
    quietOn && {
      id: 'focus',
      label: 'Focus',
      symbol: <KgxIcon name="moon" size={16} />,
      panel: open === 'focus' ? <FocusPanel enabled={quietOn} onToggle={quiet} /> : null,
    },
    // Only while the Control Center has sent the person there.
    open === 'bluetooth' && {
      id: 'bluetooth',
      label: 'Bluetooth',
      symbol: <KgxIcon name="link" size={16} />,
      panel: <ConnectedBluetoothPanel />,
    },
    sound.available && {
      id: 'sound',
      label: 'Sound',
      symbol: <VolumeIcon level={sound.muted ? 0 : sound.volume} size={18} />,
      panel:
        open === 'sound' ? (
          <SoundPanel
            state={sound}
            onVolume={(volume) => shell.setVolume(volume)}
            onOutput={({ id }) => ports.sound.select(id)}
          />
        ) : null,
    },
    input !== undefined &&
      sources.length > 1 && {
        id: 'input',
        label: 'Input',
        symbol: <InputBadge>{input.short}</InputBadge>,
        panel:
          open === 'input' ? (
            <InputPanel sources={sources} onSelect={({ id }) => ports.input.select(id)} />
          ) : null,
      },
    battery.available && {
      id: 'battery',
      label: 'Battery',
      symbol: <BatteryIcon level={battery.level} charging={battery.charging} />,
      panel:
        open === 'battery' ? (
          <BatteryPanel state={battery} onLowPower={ports.battery.setLowPower} />
        ) : null,
    },
    wifi.available && {
      id: 'wifi',
      label: 'Wi-Fi',
      symbol: (
        <WifiIcon
          strength={
            wifi.enabled ? (wifi.networks.find(({ connected }) => connected)?.strength ?? 0) : 0
          }
          size={18}
        />
      ),
      panel:
        open === 'wifi' ? (
          <WifiPanel
            state={wifi}
            onToggle={ports.wifi.enable}
            onSelect={({ id }) => ports.wifi.connect(id)}
          />
        ) : null,
    },
    {
      id: 'search',
      label: 'Search',
      symbol: <KgxIcon name="search" size={16} />,
      onActivate: () => shell.command('search'),
    },
    {
      id: 'control',
      label: 'Control Center',
      symbol: <KgxIcon name="sliders" size={17} />,
      panel: open === 'control' ? <ConnectedControlPanel show={show} quiet={quiet} /> : null,
    },
    {
      id: 'clock',
      label: '',
      symbol: <BarClock />,
      panel: open === 'clock' ? <ConnectedNotificationCenter /> : null,
    },
  ];
  return all.filter((status): status is BarStatus => status !== false);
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
  const barWish = useShellSelector((state) => state.wishes.bar);
  const [near, setNear] = React.useState(false);
  const show = React.useCallback(
    (id: string | null): void => shell.set({ bar: id === null ? null : { screen: screen.id, id } }),
    [shell, screen.id],
  );
  const menus = useMenus(screen);
  const status = useStatus(open, show);
  const shown = !full || near || open !== null;
  return (
    <Box
      onPointerEnter={() => setNear(true)}
      onPointerLeave={() => setNear(false)}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), top: px(0) },
          ...(shown ? {} : { height: px(3) }),
          zIndex: 6000,
        },
      }}
    >
      {shown && (
        <MenuBar
          menus={menus}
          status={status}
          open={open}
          onOpenChange={show}
          surface={full && barWish === 'none' ? 'glass' : barWish}
        />
      )}
    </Box>
  );
});
