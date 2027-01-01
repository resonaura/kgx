/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import {
  actionsForFiles,
  FilesApp,
  filesMenus,
  linkToRun,
  readShortcuts,
  splitLinks,
} from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { defineProgram, type ProgramWindows } from '@kgx/yuzu-host/program';
import {
  APPLICATIONS,
  ICLOUD_DRIVE,
  NETWORK,
  RECENTS,
  TAG,
  TRASH,
} from '@kgx/yuzu-files';
import { shortcutsFile } from '../../src/apps/folders.js';
import { patternsOf } from '../../src/apps/mime.js';
import { shareMenus } from '../../src/host/menus.js';
import { PROGRAMS } from '../../src/host/names.js';
import { settingsFrom } from '../../src/host/settings.js';
import { appIdOf } from '../../src/programs/names.js';
import { Chooser } from '../../src/programs/chooser.js';
import { FileDrags } from '../../src/programs/drags.js';
import { openComputer, type Computer } from '../../src/programs/computer.js';
import { systemBus } from '../../src/services/bus.js';
import { borrowNearby } from '../../src/services/nearby/shared.js';
import {
  openChooserPortal,
  type ChooserRequest,
  type ChosenPaths,
} from '../../src/services/portal.js';
import { openStore } from '../../src/services/store.js';
import { byFolder, openReveal } from '../../src/services/reveal.js';
import {
  readWaylandFileClipboard,
  writeWaylandFileClipboard,
} from '../../src/services/system/clipboard.js';

const report = (error: unknown): void => console.error(`Files: ${String(error)}`);
const { env } = process;
const home = env.HOME ?? homedir();

/** Files works without a bus, only with less: no disks, and no dialogs for others. */
const orNull = (bus: Promise<DBusConnection>): Promise<DBusConnection | null> =>
  bus.catch((error: unknown) => {
    report(error);
    return null;
  });

/** Shows a dialog that another program has asked for. */
const choose =
  ({ disk, places }: Computer, windows: ProgramWindows) =>
  async (request: ChooserRequest, signal: AbortSignal): Promise<ChosenPaths | null> => {
    const kinds = request.filters.flatMap(({ rules }) =>
      rules.flatMap(({ by, value }) => (by === 'type' ? [value] : [])),
    );
    const patterns = await patternsOf(env, kinds);
    if (signal.aborted) return null;
    return new Promise((resolve) => {
      let chosen: ChosenPaths | null = null;
      const window = windows.open({
        title: request.title || 'Files',
        width: 760,
        height: 520,
        frame: 'server',
        render: ({ height }) => (
          <Chooser
            {...{ request, disk, places, home, patterns, height }}
            onDone={(answer) => {
              chosen = answer;
              window.close();
            }}
          />
        ),
      });
      signal.addEventListener('abort', window.close);
      window.onClose(() => {
        signal.removeEventListener('abort', window.close);
        resolve(chosen);
      });
    });
  };

export default defineProgram({
  start: async ({ host, desktop, windows }) => {
    const bundles = env[PROGRAMS];
    if (bundles === undefined) throw new Error('The shell does not say where its programs are.');
    const [session, system] = await Promise.all([
      orNull(DBusConnection.session({ ...env })),
      orNull(systemBus()),
    ]);
    const computer = await openComputer({
      env,
      home,
      bundles,
      fs: host.fs,
      shell: host.registry,
      system,
      settings: settingsFrom(desktop, report),
      report,
    });
    const { session: own, places } = computer;
    const diskWithClipboard = {
      ...computer.disk,
      stageClipboard: (_type: 'copy' | 'move', entries: readonly { readonly id: string }[]) => {
        const paths = entries.map((e) => e.id).filter((id) => id.startsWith('/'));
        if (paths.length > 0) writeWaylandFileClipboard(paths, env, report);
      },
      readClipboard: async () => {
        const ids = await readWaylandFileClipboard(env);
        return ids.length > 0 ? { type: 'copy' as const, ids } : null;
      },
    };
    if (session)
      openChooserPortal({ bus: session, ask: choose(computer, windows), report }).catch(
        (error: unknown) => report(`The dialogs for other programs: ${String(error)}`),
      );
    const kept = openStore(shortcutsFile(env), report);
    const quick = {
      list: () => actionsForFiles(readShortcuts(kept.load() ?? '')),
      run: (id: string, paths: readonly string[]) =>
        void host.registry
          .open(appIdOf('shortcuts'), [linkToRun(id, { files: paths })])
          .catch(report),
    };
    const drags = new FileDrags();
    const nearby = borrowNearby(host.ipc, report);
    const show = (at?: string, chosen?: readonly string[]): void => {
      windows.open({
        render: (space) => (
          <FilesApp
            window={space}
            {...computer}
            nearby={nearby.port}
            quick={quick}
            disk={diskWithClipboard}
            onNewWindow={() => show()}
            onDragOut={drags.out(space)}
            ownDrag={drags.own}
            {...(at === undefined ? {} : { at })}
            {...(chosen === undefined ? {} : { chosen })}
            onCopy={(text) => void host.clipboard.writeText(text).catch(report)}
          />
        ),
      });
    };
    if (session)
      openReveal({ bus: session, show }).catch((error: unknown) =>
        report(`Showing files for other programs: ${String(error)}`),
      );
    const isVirtualPlace = (path: string): boolean =>
      path === TRASH ||
      path === RECENTS ||
      path === APPLICATIONS ||
      path === NETWORK ||
      path === ICLOUD_DRIVE ||
      path.startsWith(`${ICLOUD_DRIVE}/`) ||
      path.startsWith(TAG);

    /** A folder is opened, and a file is shown in the one that it is in. */
    const take = async (words: readonly string[]): Promise<void> => {
      const { links, files } = splitLinks(words);
      const shown = links.flatMap(({ kind, name }) => (kind === 'reveal' ? [name] : []));
      for (const path of files) {
        if (isVirtualPlace(path)) {
          show(path);
          continue;
        }
        const entry = await host.fs.stat(path);
        if (!entry || entry.kind === 'folder') show(path);
        else shown.push(path);
      }
      for (const [folder, chosen] of byFolder(shown)) show(folder, chosen);
    };
    const stop = shareMenus(
      host.applicationMenu,
      () => filesMenus(own, places, () => show()),
      [own.used.subscribe, own.wishes.subscribe],
      report,
    );
    return {
      open: (folders) => {
        if (folders.length === 0) show();
        else take(folders).catch(report);
      },
      end: async () => {
        stop();
        nearby.stop();
        await computer.close();
        session?.close();
        system?.close();
      },
    };
  },
});
