/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import {
  ColorApp,
  colorMenus,
  ColorSession,
  FilterBook,
  filterFile,
  splitLinks,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { filtersFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { startColors } from '../../src/services/colors/start.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`ColorSync Utility: ${String(error)}`);

export default defineProgram({
  start: ({ host, files }) => {
    const choose = async () => {
      const [path] = (await host.dialogs.openPaths({ files: true, prompt: 'Open' })) ?? [];
      return path === undefined
        ? null
        : { name: basename(path), bytes: new Uint8Array(await readFile(path)) };
    };
    const session = new ColorSession(
      startColors(report),
      new FilterBook(openStore(filtersFile(process.env), report)),
      {
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        choose,
        save: async (name, bytes) => {
          const path = await host.dialogs.savePath({
            title: 'Save',
            defaultName: name,
            defaultDirectory: host.fs.places.documents,
          });
          if (path !== null) await host.fs.write(path, bytes);
        },
        filter: async (filter) => {
          const file = await choose();
          return file && filterFile(file.name, file.bytes, filter);
        },
      },
    );
    const open = (given: readonly string[]): void => {
      for (const path of splitLinks(given).files)
        session.attempt(async () => {
          const bytes = new Uint8Array(await readFile(path));
          session.select(await session.port.add(basename(path, extname(path)), bytes));
          session.set({ tab: 'profiles' });
        });
    };
    open(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => colorMenus(session),
      [session.view.subscribe, session.port.subscribe],
      report,
    );
    return { render: (window) => <ColorApp window={window} session={session} />, open, stop };
  },
});
