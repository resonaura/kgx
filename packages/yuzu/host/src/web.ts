/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppHost } from '@kgx/app';
import { VirtualDisk, type DiskImage } from './disk/index.js';
import { PageDiskStorage } from './disk/page.js';
import type { AppInfo } from './port/services.js';
import type { TextStore } from './system/settings.js';
import { LocalSystem } from './system/system.js';

export { PageDiskStorage } from './disk/page.js';
export * from './disk/index.js';
export { LocalSystem, type LocalSystemOptions, type ProgramLook } from './system/system.js';

/** Texts in the storage of the page, which other tabs of it see as well. */
export function pageTexts(prefix: string, page: Window = window): TextStore {
  const { localStorage: storage } = page;
  return {
    get: (key) => storage.getItem(prefix + key),
    set: (key, text) => storage.setItem(prefix + key, text),
    delete: (key) => storage.removeItem(prefix + key),
    onChange: (listener) => {
      const heard = ({ key, newValue, storageArea }: StorageEvent): void => {
        if (storageArea === storage && key?.startsWith(prefix) === true)
          listener(key.slice(prefix.length), newValue);
      };
      page.addEventListener('storage', heard);
      return () => page.removeEventListener('storage', heard);
    },
  };
}

export interface PageSystemOptions {
  /** Names the disk and the settings among others of the same site. */
  readonly name: string;
  readonly image: DiskImage;
  readonly home: string;
  readonly apps: readonly AppInfo[];
  readonly base: (app: string) => AppHost;
  readonly launch: (app: string, files: readonly string[]) => void;
}

/** The system of a page: a virtual disk in its database, and settings in its storage. */
export function createPageSystem(options: PageSystemOptions): LocalSystem {
  const { name, image, home, apps, base, launch } = options;
  const space = async (): Promise<number | null> => {
    const { quota, usage = 0 } = await navigator.storage.estimate();
    return quota === undefined ? null : Math.max(0, quota - usage);
  };
  const fs = new VirtualDisk({ storage: new PageDiskStorage(name), image, home, space });
  return new LocalSystem({ fs, texts: pageTexts(`${name}:`), apps, base, launch });
}
