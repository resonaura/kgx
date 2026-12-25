/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as React from 'react';
import { createValue, iconLook, type SettingsPort, type VolumesPort } from '@kgx/desktop';
import { FilesSession } from '@kgx/desktop/programs';
import { createAppIcons } from '@kgx/icons/node';
import type { DBusConnection } from '@kgx/platform-desktop';
import { AppIcon } from '@kgx/shell';
import type { FileEntry, FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import { APPLICATIONS, openFiles, placesOf, remembered } from '@kgx/yuzu-files';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { appInfoOf, commandOf, inTerminal, isForeign, type Program } from '@kgx/yuzu-registry';
import { dataFolders, TakenError, type Env, type Registry } from '@kgx/yuzu-registry/node';
import { cacheFolder, stateFile, userPlaces } from '../apps/folders.js';
import { openAssociations } from '../apps/mime.js';
import { Pictures } from '../apps/pictures.js';
import { openPrograms } from '../apps/programs.js';
import { openRecents } from '../apps/recents.js';
import { IconThemes } from '../apps/theme.js';
import { TERMINAL } from './names.js';
import { Service } from '../services/bus.js';
import { askRemoval, askShell } from '../services/programs.js';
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

export interface OpenComputer extends Computer {
  readonly close: () => Promise<void>;
}

/** The list of programs as a folder. */
function folderOf(
  registry: Registry,
  icon: (program: Program, size: number) => React.ReactNode,
): FileSystemAdapter {
  const entryOf = (program: Program): FileEntry => ({
    type: 'file',
    id: `app/${program.id}`,
    parentId: APPLICATIONS,
    name: program.name,
    kind: 'Application',
    modified: program.modified,
    ...(program.size === undefined ? {} : { size: program.size }),
    ...(program.version === undefined ? {} : { info: { Version: program.version } }),
    icon: (size: number) => icon(program, size),
    readOnly: !program.removable,
  });
  return {
    rootId: APPLICATIONS,
    subscribe: registry.subscribe,
    list: async (id, { query = '' }) => ({
      path: [{ type: 'directory', id, name: 'Applications', parentId: null, readOnly: true }],
      entries: registry
        .state()
        .programs.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
        .map(entryOf),
    }),
  };
}

export async function openComputer(options: ComputerOptions): Promise<OpenComputer> {
  const { env, home, session, system, settings, report } = options;
  const [data = join(home, '.local/share')] = dataFolders(env);
  const fs = new LocalFiles({ home, data, places: await userPlaces(env, home), report });
  const registry = await openPrograms({
    env,
    system,
    trash: async (path) => void (await fs.trash(path)),
    report,
  });
  const find = (id: string): Program | undefined =>
    registry.state().programs.find((program) => program.id === id);

  const launch = async (id: string, files: readonly string[]): Promise<void> => {
    if (session && (await askShell(session, id, files))) return;
    const entry = find(id);
    // The shell starts bundles, and asks before those from elsewhere.
    if (!entry || entry.manifest || isForeign(entry))
      throw new Error('This program needs the shell of YuzuOS.');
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
  function ProgramIcon({ entry, size }: { readonly entry: Program; readonly size: number }) {
    React.useSyncExternalStore(drawn.subscribe, drawn.state, drawn.state);
    const { wishes } = React.useSyncExternalStore(
      settings.subscribe,
      settings.state,
      settings.state,
    );
    const icon = pictures.get(entry.id, entry.icon, iconLook(wishes));
    return <AppIcon icon={icon} name={entry.name} size={size} />;
  }

  const icon = (entry: Program, size: number): React.ReactNode => (
    <ProgramIcon entry={entry} size={size} />
  );
  const disks =
    system && (await system.hasOwner('org.freedesktop.UDisks2').catch(() => false))
      ? new Service(system, 'org.freedesktop.UDisks2')
      : undefined;
  if (!disks) report('There is no UDisks2, so disks are not opened or ejected here.');
  const { port: volumes, stop } = await openVolumes({
    ...(disks ? { disks } : {}),
    shares: join(env.XDG_RUNTIME_DIR || tmpdir(), 'gvfs'),
    report,
  });
  const recents = await openRecents(data, report);
  const own = new FilesSession(openStore(join(dirname(stateFile(env)), 'files.json'), report));
  return {
    places: placesOf(fs.places),
    first: home,
    volumes,
    session: own,
    close: async () => {
      stop();
      recents.close();
      await registry.close();
    },
    onTerminal: (folder) => {
      launch(TERMINAL, [folder]).catch((error: unknown) => report(`Terminal: ${String(error)}`));
    },
    disk: openFiles({
      fs,
      programs: folderOf(registry, icon),
      installer: {
        look: async (path) => {
          // A folder may be called like a bundle and be none.
          const program = await registry.at(path).catch(() => null);
          return program && { name: program.name, icon: (size: number) => icon(program, size) };
        },
        run: async (path) => {
          if (!session || !(await askShell(session, path, [])))
            throw new Error('This program needs the shell of YuzuOS.');
        },
        install: async (path, replace) => {
          try {
            await registry.install(path, { replace });
            return true;
          } catch (error) {
            if (error instanceof TakenError) return false;
            throw error;
          }
        },
        remove: async (id) => {
          if (!session || !(await askRemoval(session, id))) await registry.remove(id);
        },
      },
      opening: remembered(
        openAssociations({
          env,
          apps: () => registry.state().programs.map(appInfoOf),
          launch,
        }),
        recents,
        report,
      ),
      recents,
      volumes,
      wishes: own.wishes,
      launch: (id) => {
        launch(id, []).catch((error: unknown) => report(String(error)));
      },
    }),
  };
}
