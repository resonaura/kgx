/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { FilesApp, filesMenus } from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { defineProgram, type ProgramWindows } from '@kgx/yuzu-host/program';
import { patternsOf } from '../../src/apps/mime.js';
import { shareMenus } from '../../src/host/menus.js';
import { PROGRAMS } from '../../src/host/names.js';
import { settingsFrom } from '../../src/host/settings.js';
import { Chooser } from '../../src/programs/chooser.js';
import { openComputer, type Computer } from '../../src/programs/computer.js';
import { systemBus } from '../../src/services/bus.js';
import {
  openChooserPortal,
  type ChooserRequest,
  type ChosenPaths,
} from '../../src/services/portal.js';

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
    if (session)
      openChooserPortal({ bus: session, ask: choose(computer, windows), report }).catch(
        (error: unknown) => report(`The dialogs for other programs: ${String(error)}`),
      );
    const show = (at?: string): void => {
      windows.open({
        render: (space) => (
          <FilesApp
            window={space}
            {...computer}
            {...(at === undefined ? {} : { at })}
            onCopy={(text) => void host.clipboard.writeText(text).catch(report)}
          />
        ),
      });
    };
    const stop = shareMenus(
      host.applicationMenu,
      () => filesMenus(own, places),
      [own.used.subscribe, own.wishes.subscribe],
      report,
    );
    return {
      open: (folders) => {
        if (folders.length === 0) show();
        for (const folder of folders) show(folder);
      },
      end: async () => {
        stop();
        await computer.close();
        session?.close();
        system?.close();
      },
    };
  },
});
