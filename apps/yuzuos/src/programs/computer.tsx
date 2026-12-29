/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as React from 'react';
import { createValue, iconLook, type SettingsPort, type VolumesPort } from '@kgx/desktop';
import { FilesSession, type MediaBridge } from '@kgx/desktop/programs';
import { createAppIcons } from '@kgx/icons/node';
import type { DBusConnection } from '@kgx/platform-desktop';
import { AppIcon } from '@kgx/shell';
import type { FileEntry, FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import { Barred } from './barred.js';
import { APPLICATIONS, mediaBridgeOf, openFiles, placesOf, remembered } from '@kgx/yuzu-files';
import type { FsService, RegistryService } from '@kgx/yuzu-host';
import { appInfoOf, type Origin, type Program } from '@kgx/yuzu-registry';
import { dataFolders, TakenError, type Env, type Registry } from '@kgx/yuzu-registry/node';
import { cacheFolder, stateFile } from '../apps/folders.js';
import { openAssociations } from '../apps/mime.js';
import { Pictures } from '../apps/pictures.js';
import { openPrograms } from '../apps/programs.js';
import { openRecents } from '../apps/recents.js';
import { IconThemes } from '../apps/theme.js';
import { TERMINAL } from './names.js';
import { Service } from '../services/bus.js';
import { openStore } from '../services/store.js';
import { openVolumes } from '../services/volumes.js';

export interface ComputerOptions {
  readonly env: Env;
  readonly home: string;
  /** Where the bundles of the system are. */
  readonly bundles: string;
  readonly fs: FsService;
  /** The programs, as the shell starts and removes them. */
  readonly shell: Pick<RegistryService, 'open' | 'remove'>;
  readonly system: DBusConnection | null;
  readonly settings: SettingsPort;
  readonly report: (message: string) => void;
}

/** What a window of Files shows of this computer. */
export interface Computer {
  readonly disk: FileSystemAdapter;
  readonly media: MediaBridge;
  readonly places: readonly FileSidebarSection[];
  readonly first: string;
  readonly volumes: VolumesPort;
  readonly session: FilesSession;
  readonly onTerminal: (folder: string) => void;
}

export interface OpenComputer extends Computer {
  readonly close: () => Promise<void>;
}

const SOURCES: Readonly<Record<Origin, string>> = {
  system: 'A part of the system',
  bundle: 'A program of your own',
  image: 'An AppImage of your own',
  flatpak: 'Flatpak',
  package: 'A package of the system',
  entry: 'An entry of your own',
};

const listed = (registry: Registry): readonly Program[] => {
  const { programs, strangers } = registry.state();
  return [...programs, ...strangers];
};

const infoOf = ({ version, origin, path, elsewhere }: Program): Record<string, string> => ({
  ...(version === undefined ? {} : { Version: version }),
  Source: SOURCES[origin],
  Path: path,
  ...(elsewhere === true ? { System: 'Made for another system' } : {}),
});

/** Where the parts of a program are. A package has them all over the disk. */
export function partsOf({
  path,
  origin,
  flatpak,
  manifest,
  elsewhere,
}: Program): string | undefined {
  if (manifest || elsewhere === true) return path;
  if (origin !== 'flatpak' || flatpak === undefined) return undefined;
  const root = path.split('/exports/share/')[0];
  return root === undefined || root === path
    ? undefined
    : `${root}/app/${flatpak}/current/active/files`;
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
    info: infoOf(program),
    icon: (size: number) => icon(program, size),
    readOnly: !program.removable,
  });
  return {
    rootId: APPLICATIONS,
    subscribe: registry.subscribe,
    list: async (id, { query = '' }) => ({
      path: [{ type: 'directory', id, name: 'Applications', parentId: null, readOnly: true }],
      entries: listed(registry)
        .filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
        .map(entryOf),
    }),
  };
}

export async function openComputer(options: ComputerOptions): Promise<OpenComputer> {
  const { env, home, bundles, fs, shell, system, settings, report } = options;
  const [data = join(home, '.local/share')] = dataFolders(env);
  const registry = await openPrograms({
    env,
    bundles,
    system,
    trash: async (path) => void (await fs.trash(path)),
    report,
  });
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
    const shown = <AppIcon icon={icon} name={entry.name} size={size} />;
    return entry.elsewhere === true ? <Barred size={size}>{shown}</Barred> : shown;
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
    media: mediaBridgeOf(fs),
    first: home,
    volumes,
    session: own,
    close: async () => {
      stop();
      recents.close();
      await registry.close();
    },
    onTerminal: (folder) => {
      shell
        .open(TERMINAL, [folder])
        .catch((error: unknown) => report(`Terminal: ${String(error)}`));
    },
    disk: openFiles({
      fs,
      programs: folderOf(registry, icon),
      installer: {
        look: async (path) => {
          // A folder may be called like a bundle and be none.
          const program = await registry.look(path).catch(() => null);
          return (
            program && {
              name: program.name,
              icon: (size: number) => icon(program, size),
              ...(program.version === undefined ? {} : { version: program.version }),
              ...(program.elsewhere === true ? { elsewhere: true } : {}),
            }
          );
        },
        run: (path) => shell.open(path),
        install: async (path, replace) => {
          try {
            await registry.install(path, { replace });
            return true;
          } catch (error) {
            if (error instanceof TakenError) return false;
            throw error;
          }
        },
        folderOf: (id) => {
          const program = listed(registry).find((one) => one.id === id);
          return program && partsOf(program);
        },
        // The shell knows nothing of those that cannot start.
        remove: (id) =>
          registry.state().strangers.some((one) => one.id === id)
            ? registry.remove(id)
            : shell.remove(id),
      },
      opening: remembered(
        openAssociations({
          env,
          apps: () => registry.state().programs.map(appInfoOf),
          launch: (id, files) => shell.open(id, files),
        }),
        recents,
        report,
      ),
      recents,
      volumes,
      wishes: own.wishes,
      launch: (id) => {
        // One for another system is asked for by its path, and the shell says why it does not start.
        const stranger = registry.state().strangers.find((one) => one.id === id);
        shell.open(stranger?.path ?? id).catch((error: unknown) => report(String(error)));
      },
    }),
  };
}
