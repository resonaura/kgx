/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type { ApplicationMenuService, PowerService, TrayService } from '../port/shell.js';
import {
  unavailableApplicationMenu,
  unavailablePower,
  unavailableTray,
} from '../port/unavailable.js';

export interface NativeShell {
  readonly applicationMenu: ApplicationMenuService;
  readonly tray: TrayService;
  readonly power: PowerService;
}

export function nativeShell(platform: PlatformInfo): NativeShell {
  return {
    applicationMenu: unavailableApplicationMenu(
      platform,
      'the native engine shows only its standard menu so far',
    ),
    tray: unavailableTray(platform, 'the native engine has no tray or status item yet'),
    power: unavailablePower(platform, 'the native engine does not report power events yet'),
  };
}
