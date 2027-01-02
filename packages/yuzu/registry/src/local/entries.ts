/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseEntry } from '../entry.js';
import type { Origin, Program } from '../program.js';
import { dataFolders, isWithin, localeOf, orNothing, type Env } from './folders.js';

export interface FoundEntries {
  readonly programs: readonly Omit<Program, 'removable'>[];
  /** Where a new one can appear. */
  readonly folders: readonly string[];
}

/**
 * System-level Linux `.desktop` entries that either duplicate built-in YuzuOS utilities
 * (Print Center, Sound/Audio & MIDI Setup, Terminal, AirPlay receiver daemon) or are
 * low-level hardware/toolkit test utilities that clutter Launchpad and Applications.
 */
const HIDDEN_PACKAGE_ENTRIES = new Set([
  'uxplay',
  'org.pulseaudio.pavucontrol',
  'pavucontrol',
  'cups',
  'system-config-printer',
  'qv4l2',
  'qvidcap',
  'vkcube',
  'vkcubepp',
  'lstopo',
  'gcr-viewer',
  'gcr-prompter',
  'geoclue-demo-agent',
  'geoclue-where-am-i',
  'org.gnome.zenity',
  'org.gnome.meld',
  'cmake-gui',
  'vim',
  'micro',
  'btop',
  'alacritty',
  'org.gnupg.pinentry-qt',
  'polkit-gnome-authentication-agent-1',
  'xdg-desktop-portal-gtk',
  'org.freedesktop.xwayland',
]);

/**
 * The programs of all desktop entries, first those of `more`, which belong to the system. A file in an
 * earlier folder hides that of the same name in a later one.
 */
export async function findEntries(env: Env, more: readonly string[] = []): Promise<FoundEntries> {
  const seen = new Set<string>();
  const programs: Omit<Program, 'removable'>[] = [];
  const folders = new Set<string>();
  const [own = ''] = dataFolders(env);
  for (const folder of [...more, ...dataFolders(env)]) {
    const root = join(folder, 'applications');
    folders.add(root);
    const files = (await orNothing(readdir(root, { recursive: true }))) ?? [];
    for (const file of files.toSorted()) {
      if (!file.endsWith('.desktop')) continue;
      const id = file.slice(0, -'.desktop'.length).replaceAll('/', '-');
      if (seen.has(id)) continue;
      const path = join(root, file);
      const [text, about] = await Promise.all([
        orNothing(readFile(path, 'utf8')),
        orNothing(stat(path)),
      ]);
      if (text === undefined || about === undefined) continue;
      seen.add(id);
      folders.add(dirname(path));
      const entry = parseEntry(text, id, { path, locale: localeOf(env) });
      if (!entry) continue;
      const origin: Origin =
        entry.flatpak !== undefined
          ? 'flatpak'
          : isWithin(join(own, 'applications'), path)
            ? 'entry'
            : more.includes(folder)
              ? 'system'
              : 'package';
      if (origin === 'package' && HIDDEN_PACKAGE_ENTRIES.has(id.toLowerCase())) continue;
      programs.push({ ...entry, origin, modified: about.mtimeMs });
    }
  }
  return { programs, folders: [...folders] };
}
