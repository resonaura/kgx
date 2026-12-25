/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  unavailableAppearance,
  unavailableApplicationMenu,
  unavailableDialogs,
  unavailableInstance,
  unavailableLaunch,
  unavailableLifecycle,
  unavailableNotifications,
  unavailablePower,
  unavailableSecureStorage,
  unavailableTray,
  unavailableWindow,
  type AppHost,
  type PlatformInfo,
} from '@kgx/app';
import { MemoryDiskStorage, VirtualDisk, type DiskImage, type DiskStorage } from './disk/index.js';
import type { AppInfo } from './port/services.js';
import { memoryTexts } from './system/settings.js';
import { LocalSystem } from './system/system.js';

export * from './disk/index.js';
export { LocalSystem, type LocalSystemOptions, type ProgramLook } from './system/system.js';

const WHY = 'a system in memory has only what its programs share';

export interface MemorySystemOptions {
  readonly image: DiskImage;
  readonly home: string;
  readonly platform: PlatformInfo;
  readonly apps?: readonly AppInfo[];
  readonly launch?: (app: string, files: readonly string[]) => void;
  /** For a test of what stays after a restart, or of a storage that fails. */
  readonly storage?: DiskStorage;
}

/** A system for tests. It forgets everything, and its programs share a clipboard of their own. */
export function createMemorySystem(options: MemorySystemOptions): LocalSystem {
  const { image, home, platform, apps = [], launch = () => undefined } = options;
  let copied: string | null = null;
  const base = (): AppHost => ({
    platform,
    clipboard: {
      support: { supported: true },
      readText: () => Promise.resolve(copied),
      writeText: (text) => {
        copied = text;
        return Promise.resolve();
      },
    },
    window: unavailableWindow(platform, WHY),
    notifications: unavailableNotifications(platform, WHY),
    dialogs: unavailableDialogs(platform, WHY),
    secureStorage: unavailableSecureStorage(platform, WHY),
    appearance: unavailableAppearance(platform, WHY),
    lifecycle: unavailableLifecycle(platform, WHY),
    instance: unavailableInstance(platform, WHY),
    launch: unavailableLaunch(platform, WHY),
    applicationMenu: unavailableApplicationMenu(platform, WHY),
    tray: unavailableTray(platform, WHY),
    power: unavailablePower(platform, WHY),
  });
  const storage = options.storage ?? new MemoryDiskStorage();
  const fs = new VirtualDisk({ storage, image, home });
  return new LocalSystem({ fs, texts: memoryTexts(), apps, base, launch });
}
