/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { UtilityApp, utilityMenus, UtilitySession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { voiceoverOn } from '../../src/services/access/voiceover.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`VoiceOver Utility: ${String(error)}`);

export default defineProgram({
  start: async ({ host, files }) => {
    const { env } = process;
    const [{ store, speech, cues }, installed] = await Promise.all([
      voiceoverOn(env, report),
      host.registry.list(),
    ]);
    const session = new UtilitySession(
      store,
      {
        ...(speech ? { speech } : {}),
        ...(cues ? { cues } : {}),
        apps: () => installed,
        save: async (name, text) => {
          const path = await host.dialogs.savePath({
            title: 'Export',
            defaultName: name,
            defaultDirectory: host.fs.places.documents,
          });
          if (path !== null) await host.fs.write(path, new TextEncoder().encode(text));
          return path !== null;
        },
        open: async () => {
          const [path] = (await host.dialogs.openPaths({ files: true, prompt: 'Import' })) ?? [];
          return path === undefined ? null : readFile(path, 'utf8');
        },
      },
      openStore(join(dirname(stateFile(env)), 'voiceover-page'), report),
    );
    const open = (given: readonly string[]): void => {
      for (const path of given)
        readFile(path, 'utf8').then((text) => session.take(text), session.fail);
    };
    open(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => utilityMenus(session),
      [session.look.subscribe, store.subscribe],
      report,
    );
    return {
      render: (window) => <UtilityApp window={window} session={session} />,
      open,
      end: async () => {
        stop();
        speech?.stop();
      },
    };
  },
});
