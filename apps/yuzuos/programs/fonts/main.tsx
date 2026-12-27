/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FontsApp, fontsMenus, FontsSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { createLinuxFontsHost } from '../../src/services/fonts.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Fonts: ${String(error)}`);
const ASSETS_DIR = fileURLToPath(new URL('../../assets/fonts', import.meta.url));

export default defineProgram({
  start: ({ host, desktop, files }) => {
    const fontsHost = createLinuxFontsHost({
      env: process.env,
      assetsDir: ASSETS_DIR,
      store: openStore(join(dirname(stateFile(process.env)), 'fonts.json'), report),
      copy: (text) => void host.clipboard.writeText(text),
      pickPaths: async () => {
        const picked = await host.dialogs.openPaths({
          files: true,
          multiple: true,
          prompt: 'Install',
        });
        return picked ?? [];
      },
      onRolesChange: ({ ui, mono, emoji }) => {
        void desktop.change({ wishes: { fonts: { ui, mono, emoji } } }).catch(report);
      },
      report,
    });
    const session = new FontsSession(fontsHost);

    const openFiles = async (paths: readonly string[]): Promise<void> => {
      for (const path of paths) {
        try {
          const bytes = new Uint8Array(await readFile(path));
          const installed = await fontsHost.installFile({ name: basename(path), bytes });
          session.select(installed.id);
          session.notify(`Installed “${installed.family}”.`);
        } catch (error) {
          report(error);
        }
      }
    };
    if (files.length > 0) void openFiles(files);

    const stop = shareMenus(
      host.applicationMenu,
      () => fontsMenus(session),
      [session.view.subscribe, fontsHost.subscribe],
      report,
    );
    return {
      render: (window) => <FontsApp window={window} session={session} />,
      open: (more) => void openFiles(more),
      end: async () => {
        stop();
      },
    };
  },
});
