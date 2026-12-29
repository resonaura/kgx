/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  InfoApp,
  infoMenus,
  InfoSession,
  isSection,
  splitLinks,
  wordsOf,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { startStorage } from '../../src/services/storage/start.js';
import { startInfo } from '../../src/services/sysinfo/start.js';

const report = (error: unknown): void => console.error(`System Information: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop, files }) => {
    const settings = settingsFrom(desktop, report);
    const wishes = () => settings.state().wishes;
    const disks = startStorage(host.fs.places, report);
    const session = new InfoSession(startInfo({ storage: disks.port, wishes, report }), {
      copy: (text) => void host.clipboard.writeText(text).catch(report),
      save: async (name, text) => {
        const path = await host.dialogs.savePath({
          title: 'Save',
          defaultName: name,
          defaultDirectory: host.fs.places.documents,
        });
        if (path !== null) await host.fs.write(path, new TextEncoder().encode(text));
      },
    });
    const open = (given: readonly string[]): void => {
      for (const { kind, name } of splitLinks(given).links)
        if (kind === 'page' && isSection(name)) session.go(name);
    };
    open(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => infoMenus(session, wordsOf(wishes().timeLocale)),
      [session.view.subscribe, settings.subscribe],
      report,
    );
    return {
      render: (window) => <InfoApp window={window} session={session} />,
      open,
      stop: () => {
        stop();
        disks.stop();
      },
    };
  },
});
