/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createMemorySystem, type DiskImage, type DiskStorage } from '../src/memory.js';
import type { AppInfo } from '../src/index.js';

export const HOME = '/home/yuzu';

export const IMAGE: DiskImage = {
  time: Date.UTC(2026, 11, 24),
  entries: [
    { path: '/system', protected: true },
    { path: '/system/version', data: '1', protected: true },
    { path: '/home', protected: true },
    { path: HOME, protected: true },
    ...['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'].map((name) => ({
      path: `${HOME}/${name}`,
      protected: true,
    })),
    { path: `${HOME}/Documents/Letter.txt`, data: 'Dear yuzu,' },
  ],
};

const app = (id: string, opens: readonly string[]): AppInfo => ({
  id,
  name: id,
  categories: [],
  opens,
  system: true,
});
export const APPS = [app('files', []), app('notes', ['text/plain']), app('textedit', ['text/*'])];

export const system = (
  storage?: DiskStorage,
  image: DiskImage = IMAGE,
  launch?: (app: string, files: readonly string[]) => void,
) =>
  createMemorySystem({
    image,
    home: HOME,
    platform: { os: 'linux', engine: 'native' },
    apps: APPS,
    storage,
    launch,
  });
