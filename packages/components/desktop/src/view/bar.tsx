/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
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
import { Box, KgxIcon, type MenuEntry } from '@kgx/ui';
import {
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
import { useApps, usePort, useShell, useShellState } from './context.js';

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

/** The menu item of a command, with its keys. */
function item(shell: DesktopShell, command: string, label: string, disabled = false): MenuEntry {
  return {
    label,
    shortcut: shell.keyMap.label(command),
    disabled,
    onSelect: () => shell.command(command),
  };
}

function useMenus(screen: Screen): readonly BarMenu[] {
  const shell = useShell();
  const { desktop } = useShellState();
  const apps = useApps();
  const front = frontApp(desktop);
  const app = front === undefined ? undefined : apps.of(front);
  const space = spaceOn(desktop, screen.id);
  const window = desktop.focused === null ? undefined : desktop.windows[desktop.focused];
  const none = window === undefined;
  const mine = Object.values(desktop.windows).filter((other) => other.app === front);
  const { can } = shell.ports.session;

  const system: BarMenu = {
    id: 'system',
    label: 'YuzuOS',
    symbol: <YuzuLogo size={17} />,
    items: [
      { label: 'About YuzuOS', onSelect: () => shell.set({ asking: 'about' }) },
      'separator',
      item(shell, 'search', 'Search…'),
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
          disabled: desktop.hidden.length === 0,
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
        item(shell, 'fill', 'Fill', none || !window.resizable),
        item(shell, 'center', 'Center', none),
        {
          label: 'Move & Resize',
          disabled: none || !window.resizable,
          submenu: LAYOUTS.map((entry) =>
            entry === 'separator' ? entry : item(shell, entry[0], entry[1]),
          ),
        },
        item(shell, 'full-screen', 'Full Screen', none || !window.resizable),
        {
          label: 'Move to Desktop',
          disabled: none,
          submenu: [
            { label: 'All Desktops', space: EVERYWHERE },
            ...spacesOf(desktop, rowOf(desktop, screen.id))
              .filter(({ kind }) => kind === 'desktop')
              .map(({ id }) => ({ label: spaceTitle(desktop, id), space: id })),
          ].map(({ label, space: to }) => ({
            label,
            checked: window?.space === to,
            onSelect: () => {
              if (window) shell.act((state) => moveToSpace(state, window.id, to));
            },
          })),
        },
        'separator',
        {
          label: 'Tile Windows of This Desktop',
          shortcut: shell.keyMap.label('tile'),
          checked: space?.tiled === true,
          disabled: space?.kind !== 'desktop',
          onSelect: () => {
            if (space) shell.act((state) => setTiled(state, space.id, !space.tiled));
          },
        },
        {
          label: 'Float Window',
          shortcut: shell.keyMap.label('float'),
          checked: window?.floating === true,
          disabled: none || space?.tiled !== true,
          onSelect: () => shell.command('float'),
        },
        ...(mine.length > 0 ? ['separator' as const] : []),
        ...mine.map(({ id, title }): MenuEntry => ({
          label: title || app.name,
          checked: id === desktop.focused,
          onSelect: () => shell.act((state) => focusWindow(state, id)),
        })),
      ],
    },
  ];
}

function useStatus(open: string | null, show: (id: string) => void): readonly BarStatus[] {
  const shell = useShell();
  const { ports } = shell;
  const { wishes } = useShellState();
  const wifi = usePort(ports.wifi);
  const bluetooth = usePort(ports.bluetooth);
  const sound = usePort(ports.sound);
  const battery = usePort(ports.battery);
  const display = usePort(ports.display);
  const sources = usePort(ports.input);
  const notifications = usePort(ports.notifications);
  const apps = useApps();
  const now = useClock();
  const input = sources.find(({ selected }) => selected) ?? sources[0];
  const quiet = (on: boolean): void => shell.wish({ quiet: on });

  const all: readonly (BarStatus | false)[] = [
    wishes.quiet && {
      id: 'focus',
      label: 'Focus',
      symbol: <KgxIcon name="moon" size={16} />,
      panel: <FocusPanel enabled={wishes.quiet} onToggle={quiet} />,
    },
    // Only while the Control Center has sent the person there.
    open === 'bluetooth' && {
      id: 'bluetooth',
      label: 'Bluetooth',
      symbol: <KgxIcon name="link" size={16} />,
      panel: (
        <BluetoothPanel
          state={bluetooth}
          onToggle={ports.bluetooth.enable}
          onSelect={({ id, connected }) => ports.bluetooth.connect(id, !connected)}
        />
      ),
    },
    sound.available && {
      id: 'sound',
      label: 'Sound',
      symbol: <VolumeIcon level={sound.muted ? 0 : sound.volume} size={18} />,
      panel: (
        <SoundPanel
          state={sound}
          onVolume={(volume) => shell.setVolume(volume)}
          onOutput={({ id }) => ports.sound.select(id)}
        />
      ),
    },
    input !== undefined &&
      sources.length > 1 && {
        id: 'input',
        label: 'Input',
        symbol: <InputBadge>{input.short}</InputBadge>,
        panel: <InputPanel sources={sources} onSelect={({ id }) => ports.input.select(id)} />,
      },
    battery.available && {
      id: 'battery',
      label: 'Battery',
      symbol: <BatteryIcon level={battery.level} charging={battery.charging} />,
      panel: <BatteryPanel state={battery} onLowPower={ports.battery.setLowPower} />,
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
      panel: (
        <WifiPanel
          state={wifi}
          onToggle={ports.wifi.enable}
          onSelect={({ id }) => ports.wifi.connect(id)}
        />
      ),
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
      panel: (
        <ControlPanel
          wifi={wifi}
          bluetooth={bluetooth}
          sound={sound}
          display={display}
          focus={wishes.quiet}
          dark={wishes.dark}
          onWifi={() => show('wifi')}
          onBluetooth={() => show('bluetooth')}
          onOutput={() => show('sound')}
          onFocus={quiet}
          onDark={(dark) => shell.wish({ dark })}
          onVolume={(volume) => shell.setVolume(volume)}
          onBrightness={ports.display.setBrightness}
        />
      ),
    },
    {
      id: 'clock',
      label: clockLabel(now),
      panel: (
        <NotificationCenter
          notifications={notifications.map((note) => ({
            ...note,
            icon: note.icon ?? apps.of(note.appId).icon,
          }))}
          onOpen={ports.notifications.open}
          onDismiss={ports.notifications.dismiss}
          onAction={ports.notifications.act}
          onClear={(appId) => {
            for (const { id, appId: from } of notifications) {
              if (from === appId) ports.notifications.dismiss(id);
            }
          }}
        />
      ),
    },
  ];
  return all.filter((status): status is BarStatus => status !== false);
}

/** The menu bar of a screen. In full screen it comes when the pointer goes to the top. */
export function ScreenBar({
  screen,
  full,
}: {
  readonly screen: Screen;
  readonly full: boolean;
}): React.ReactElement {
  const shell = useShell();
  const { bar, wishes } = useShellState();
  const [near, setNear] = React.useState(false);
  const open = bar?.screen === screen.id ? bar.id : null;
  const show = (id: string | null): void =>
    shell.set({ bar: id === null ? null : { screen: screen.id, id } });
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
          surface={full && wishes.bar === 'none' ? 'glass' : wishes.bar}
        />
      )}
    </Box>
  );
}
