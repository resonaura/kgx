/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import {
  parseAppMenu,
  type ApplicationMenuService,
  type PowerService,
  type TrayService,
} from '../port/shell.js';
import {
  unavailableApplicationMenu,
  unavailablePower,
  unavailableTray,
} from '../port/unavailable.js';

/** The engine's menu methods; `@kgx/native` builds before them report the menu unsupported. */
export interface NativeMenuRenderer {
  /** macOS only: the menus as JSON `parseAppMenu` produced. */
  setApplicationMenu?(json: string): void;
  onApplicationMenu?(callback: (id: string) => void): void;
}

export interface NativeShell {
  readonly applicationMenu: ApplicationMenuService;
  readonly tray: TrayService;
  readonly power: PowerService;
}

function applicationMenu(
  renderer: NativeMenuRenderer,
  platform: PlatformInfo,
): ApplicationMenuService {
  const { setApplicationMenu, onApplicationMenu } = renderer;
  if (platform.os !== 'macos')
    return unavailableApplicationMenu(
      platform,
      'the native engine draws no menu at the top of the window yet',
    );
  if (!setApplicationMenu || !onApplicationMenu)
    return unavailableApplicationMenu(platform, 'this @kgx/native build has no application menu');
  const listeners = new Set<(id: string) => void>();
  let listening = false;
  return {
    support: { supported: true },
    async set(menus) {
      // The engine draws no marks in menus yet, and refuses what it does not know.
      const json = JSON.stringify(parseAppMenu(menus), (key, value: unknown) =>
        key === 'checked' ? undefined : value,
      );
      if (!listening) {
        onApplicationMenu.call(renderer, (id) => {
          for (const listener of listeners) listener(id);
        });
        listening = true;
      }
      setApplicationMenu.call(renderer, json);
    },
    onSelect(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function nativeShell(renderer: NativeMenuRenderer, platform: PlatformInfo): NativeShell {
  return {
    applicationMenu: applicationMenu(renderer, platform),
    tray: unavailableTray(platform, 'the native engine has no tray or status item yet'),
    power: unavailablePower(platform, 'the native engine does not report power events yet'),
  };
}
