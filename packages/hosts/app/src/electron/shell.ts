/* SPDX-License-Identifier: Apache-2.0. */
import type {
  BaseWindow,
  Menu,
  MenuItem,
  MenuItemConstructorOptions,
  PowerMonitor,
  Tray,
  WebContents,
  nativeImage,
} from 'electron';
import type { PlatformInfo } from '../platform.js';
import {
  parseAppMenu,
  parseTrayOptions,
  type AppMenuEntry,
  type ApplicationMenuService,
  type MenuEntry,
  type PowerEvent,
  type PowerService,
  type TrayService,
} from '../port/shell.js';
import {
  unavailableApplicationMenu,
  unavailablePower,
  unavailableTray,
} from '../port/unavailable.js';
import type { OpenSystemMenuBar } from '../linux/menubar.js';
import { ElectronSystemMenu } from './menubar.js';

/** Electron's menu, tray, image and power APIs; `electron` itself by default. */
export interface ElectronShellApis {
  readonly Menu?: Pick<typeof Menu, 'buildFromTemplate' | 'setApplicationMenu'>;
  readonly Tray?: typeof Tray;
  readonly nativeImage?: Pick<typeof nativeImage, 'createFromBuffer'>;
  readonly powerMonitor?: Pick<
    PowerMonitor,
    'on' | 'removeListener' | 'isOnBatteryPower' | 'getSystemIdleTime'
  >;
}

export interface ElectronShellOptions {
  /** Linux: `openSystemMenuBar` from `@kgx/platform-desktop`, to show the menu in global menu bars. */
  readonly openSystemMenuBar?: OpenSystemMenuBar;
  /** The window that roles chosen from a global menu bar act on. */
  readonly window?: BaseWindow & { readonly webContents: WebContents };
}

export interface ElectronShell {
  readonly applicationMenu: ApplicationMenuService;
  readonly tray: TrayService;
  readonly power: PowerService;
  dispose(): void;
}

function template(
  entries: readonly (MenuEntry | AppMenuEntry)[],
  choose: (id: string) => void,
): MenuItemConstructorOptions[] {
  return entries.map((entry): MenuItemConstructorOptions => {
    if (entry.type === 'separator') return { type: 'separator' };
    if (entry.type === 'role') return { role: entry.role, label: entry.label };
    if (entry.type === 'submenu')
      return {
        label: entry.label,
        enabled: entry.enabled !== false,
        submenu: template(entry.items, choose),
      };
    return {
      label: entry.label,
      enabled: entry.enabled !== false,
      accelerator: 'accelerator' in entry ? entry.accelerator : undefined,
      ...('checked' in entry && entry.checked !== undefined
        ? { type: 'checkbox' as const, checked: entry.checked }
        : {}),
      click: () => choose(entry.id),
    };
  });
}

const POWER_EVENTS: ReadonlyArray<readonly [string, PowerEvent]> = [
  ['suspend', 'suspend'],
  ['resume', 'resume'],
  ['lock-screen', 'lock'],
  ['unlock-screen', 'unlock'],
  ['on-ac', 'ac'],
  ['on-battery', 'battery'],
  ['shutdown', 'shutdown'],
];

function fanOut<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    emit: (value: T) => {
      for (const listener of listeners) listener(value);
    },
    add(listener: (value: T) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get size() {
      return listeners.size;
    },
  };
}

/** The application menu, the tray and power events in Electron's main process. */
export function electronShell(
  api: ElectronShellApis,
  platform: PlatformInfo,
  live: () => void,
  options: ElectronShellOptions = {},
): ElectronShell {
  const { Menu: menus, Tray: TrayIcon, nativeImage: images, powerMonitor } = api;
  const { window, openSystemMenuBar } = options;
  // Items run as Electron's own menu runs them: roles act on the window, items call `choose`.
  const systemMenu =
    platform.os === 'linux' && openSystemMenuBar
      ? new ElectronSystemMenu<MenuItem>(openSystemMenuBar, (item) =>
          item.click({}, window, window?.webContents),
        )
      : undefined;
  const missing = (name: string) => `this Electron API set has no ${name}`;
  const selections = fanOut<string>();
  const traySelections = fanOut<string>();
  const trayClicks = fanOut<void>();
  const powerChanges = fanOut<PowerEvent>();
  let tray: Tray | undefined;
  const powerStops: Array<() => void> = [];

  const applicationMenu: ApplicationMenuService = menus
    ? {
        support: { supported: true },
        async set(entries) {
          live();
          const menu = menus.buildFromTemplate(template(parseAppMenu(entries), selections.emit));
          menus.setApplicationMenu(menu);
          await systemMenu?.set(menu.items);
        },
        onSelect: (listener) => selections.add(listener),
      }
    : unavailableApplicationMenu(platform, missing('Menu'));

  const trayService: TrayService =
    menus && TrayIcon && images
      ? {
          support: { supported: true },
          async set(raw) {
            live();
            const options = parseTrayOptions(raw);
            const image = images.createFromBuffer(Buffer.from(options.icon));
            if (image.isEmpty()) throw new TypeError('The tray icon is not a PNG or JPEG image.');
            if (options.template) image.setTemplateImage(true);
            if (tray && !tray.isDestroyed()) tray.setImage(image);
            else {
              tray = new TrayIcon(image);
              tray.on('click', () => trayClicks.emit());
            }
            tray.setToolTip(options.tooltip ?? '');
            if (platform.os === 'macos') tray.setTitle(options.title ?? '');
            tray.setContextMenu(
              options.items
                ? menus.buildFromTemplate(template(options.items, traySelections.emit))
                : null,
            );
          },
          async remove() {
            live();
            tray?.destroy();
            tray = undefined;
          },
          onSelect: (listener) => traySelections.add(listener),
          onClick: (listener) => trayClicks.add(listener),
        }
      : unavailableTray(platform, missing('Tray, Menu or nativeImage'));

  const power: PowerService = powerMonitor
    ? {
        support: { supported: true },
        async onBattery() {
          live();
          return powerMonitor.isOnBatteryPower();
        },
        async idleSeconds() {
          live();
          return powerMonitor.getSystemIdleTime();
        },
        onChange(listener) {
          live();
          // powerMonitor listens only once something does.
          if (powerStops.length === 0)
            for (const [name, event] of POWER_EVENTS) {
              const forward = () => powerChanges.emit(event);
              // Electron types each event separately; all of these take no arguments.
              powerMonitor.on(name as 'suspend', forward);
              powerStops.push(() => powerMonitor.removeListener(name as 'suspend', forward));
            }
          return powerChanges.add(listener);
        },
      }
    : unavailablePower(platform, missing('powerMonitor'));

  return {
    applicationMenu,
    tray: trayService,
    power,
    dispose() {
      systemMenu?.close();
      tray?.destroy();
      tray = undefined;
      for (const stop of powerStops.splice(0)) stop();
    },
  };
}
