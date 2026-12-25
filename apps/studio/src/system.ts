/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createWebAppHost } from '@kgx/app/web';
import type { AppInfo } from '@kgx/yuzu-host';
import { createPageSystem, type DiskImage, type LocalSystem } from '@kgx/yuzu-host/web';

const HOME = '/home/yuzu';
const FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'];
const TIME = Date.UTC(2026, 11, 20, 18, 30);

const FILES: Readonly<Record<string, string>> = {
  'Desktop/To Do.txt': 'Water the yuzu\nCall the framer\nReturn the books\n',
  'Documents/Budget 2026.txt': 'Rent 900\nFood 320\nBooks 45\nTrips 210\n',
  'Documents/Garden/Plants.txt': 'Yuzu, two pots\nMint\nThyme\n',
  'Documents/Garden/Spring.txt': 'Repot the yuzu in March.\n',
  'Documents/Letter.txt': 'Dear Hana,\n\nthe tree has its first fruit.\n',
  'Documents/Recipes/Rice.txt': 'One cup of rice, one and a quarter of water.\n',
  'Documents/Recipes/Soup.txt': 'Dashi, tofu, spring onion, a strip of yuzu peel.\n',
  'Documents/Recipes/Yuzu Tea.txt': 'One yuzu, sliced thinly.\nHoney.\nWater at 80 degrees.\n',
  'Downloads/Manual.txt': 'Hold the button for three seconds.\n',
};

/** What every new disk of the page has. Files that the person changed stay as they are. */
export const IMAGE: DiskImage = {
  time: TIME,
  entries: [
    { path: '/home', protected: true },
    { path: HOME, protected: true },
    ...FOLDERS.map((name) => ({ path: `${HOME}/${name}`, protected: true })),
    { path: `${HOME}/Music/Live` },
    { path: `${HOME}/Music/Studio` },
    { path: `${HOME}/Pictures/Holiday` },
    ...Object.entries(FILES).map(([path, data]) => ({ path: `${HOME}/${path}`, data })),
  ],
};

export const openSystem = (
  apps: readonly AppInfo[],
  launch: (app: string, files: readonly string[]) => void,
): LocalSystem =>
  createPageSystem({
    name: 'kgx.desktop.system.v1',
    image: IMAGE,
    home: HOME,
    apps,
    base: (app) => createWebAppHost({ appId: app }),
    launch,
  });
