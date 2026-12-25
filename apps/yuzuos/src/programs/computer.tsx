/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { createValue, iconLook, type SettingsPort, type VolumesPort } from '@kgx/desktop';
import { FilesSession } from '@kgx/desktop/programs';
import { createAppIcons } from '@kgx/icons/node';
import type { DBusConnection } from '@kgx/platform-desktop';
import { AppIcon } from '@kgx/shell';
import type { FileEntry, FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import { APPLICATIONS, openFiles, placesOf } from '@kgx/yuzu-files';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { infoOf } from '@kgx/yuzu-registry';
import { findBundles } from '@kgx/yuzu-registry/node';
import { entryOf } from '../apps/bundles.js';
import { commandOf, inTerminal, type DesktopEntry } from '../apps/entry.js';
import { cacheFolder, dataFolders, readApps, stateFile, userPlaces } from '../apps/folders.js';
import type { Env } from '../apps/folders.js';
import { openAssociations } from '../apps/mime.js';
import { Pictures } from '../apps/pictures.js';
import { IconThemes } from '../apps/theme.js';
import { TERMINAL } from './names.js';
import { Service } from '../services/bus.js';
import { askShell } from '../services/programs.js';
import { openStore } from '../services/store.js';
import { openVolumes } from '../services/volumes.js';

export interface ComputerOptions {
  readonly env: Env;
  readonly home: string;
  readonly session: DBusConnection | null;
  readonly system: DBusConnection | null;
  readonly settings: SettingsPort;
  readonly report: (message: string) => void;
}

/** What a window of Files shows of this computer. */
export interface Computer {
  readonly disk: FileSystemAdapter;
  readonly places: readonly FileSidebarSection[];
  readonly first: string;
  readonly volumes: VolumesPort;
  readonly session: FilesSession;
  readonly onTerminal: (folder: string) => void;
}

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** The list of programs as a folder. */
function programsOf(
  entries: readonly DesktopEntry[],
  icon: (entry: DesktopEntry, size: number) => React.ReactNode,
): FileSystemAdapter {
  const all = entries.map((entry): FileEntry => ({
    type: 'file',
    id: `app/${entry.id}`,
    parentId: APPLICATIONS,
    name: entry.name,
    kind: 'Application',
    size: 0,
    icon: (size: number) => icon(entry, size),
    readOnly: true,
  }));
  return {
    rootId: APPLICATIONS,
    list: async (id, { query = '' }) => ({
      path: [{ type: 'directory', id, name: 'Applications', parentId: null, readOnly: true }],
      entries: all.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase())),
    }),
  };
}

export async function openComputer(options: ComputerOptions): Promise<Computer> {
  const { env, home, session, system, settings, report } = options;
  const [data = join(home, '.local/share')] = dataFolders(env);
  const { bundles } = await findBundles(here('../../dist/programs'));
  const bundled = new Set(bundles.map(({ manifest }) => manifest.id));
  const entries = [
    ...bundles.map(entryOf),
    ...(await readApps(env, [here('../../share')])).filter(({ id }) => !bundled.has(id)),
  ].toSorted((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  const launch = async (id: string, files: readonly string[]): Promise<void> => {
    if (session && (await askShell(session, id, files))) return;
    const entry = byId.get(id);
    if (!entry || bundled.has(id)) throw new Error('This program needs the shell of YuzuOS.');
    const words = commandOf(entry, files);
    const [command, ...rest] = entry.terminal ? inTerminal(env, words) : words;
    if (command === undefined) return;
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command, rest, {
        cwd: entry.folder ?? home,
        stdio: 'ignore',
        detached: true,
      });
      child.once('error', reject);
      child.once('spawn', resolve);
      child.unref();
    });
  };

  const drawn = createValue(0);
  const pictures = new Pictures({
    icons: createAppIcons({ cacheRoot: `${cacheFolder(env)}/icons` }),
    themes: new IconThemes(env),
    onChange: () => drawn.set((count) => count + 1),
    report,
  });
  function ProgramIcon({ entry, size }: { readonly entry: DesktopEntry; readonly size: number }) {
    React.useSyncExternalStore(drawn.subscribe, drawn.state, drawn.state);
    const { wishes } = React.useSyncExternalStore(
      settings.subscribe,
      settings.state,
      settings.state,
    );
    const icon = pictures.get(entry.id, entry.icon, iconLook(wishes));
    return <AppIcon icon={icon} name={entry.name} size={size} />;
  }

  const fs = new LocalFiles({ home, data, places: await userPlaces(env, home), report });
  const disks =
    system && (await system.hasOwner('org.freedesktop.UDisks2').catch(() => false))
      ? new Service(system, 'org.freedesktop.UDisks2')
      : undefined;
  if (!disks) report('There is no UDisks2, so disks are not opened or ejected here.');
  const { port: volumes } = await openVolumes({
    ...(disks ? { disks } : {}),
    shares: join(env.XDG_RUNTIME_DIR || tmpdir(), 'gvfs'),
    report,
  });
  const own = new FilesSession(openStore(join(dirname(stateFile(env)), 'files.json'), report));
  return {
    places: placesOf(fs.places),
    first: home,
    volumes,
    session: own,
    onTerminal: (folder) => {
      launch(TERMINAL, [folder]).catch((error: unknown) => report(`Terminal: ${String(error)}`));
    },
    disk: openFiles({
      fs,
      programs: programsOf(entries, (entry, size) => <ProgramIcon entry={entry} size={size} />),
      opening: openAssociations({
        env,
        apps: [
          ...bundles.map(({ manifest }) => infoOf(manifest, true)),
          ...entries
            .filter(({ id }) => !bundled.has(id))
            .map(({ id, name, types }) => ({
              id,
              name,
              opens: types,
              categories: [],
              system: false,
            })),
        ],
        launch,
      }),
      volumes,
      wishes: own.wishes,
      launch: (id) => {
        launch(id, []).catch((error: unknown) => report(String(error)));
      },
    }),
  };
}
