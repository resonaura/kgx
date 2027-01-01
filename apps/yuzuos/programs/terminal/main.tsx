/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { systemVolumeName } from '../../src/services/system/labels.js';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { TerminalApp, terminalMenus, TerminalSession, TerminalWindow } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { openLink } from '../../src/services/links.js';
import { openStore } from '../../src/services/store.js';
import { openPty } from '../../src/services/terminal.js';

const report = (error: unknown): void => console.error(`Terminal: ${String(error)}`);

export default defineProgram({
  start: async ({ host, windows }) => {
    const { env } = process;
    const home = env.HOME ?? homedir();
    const session = new TerminalSession(
      {
        open: (options) => openPty(options, { env, home }),
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        paste: () => host.clipboard.readText(),
        link: (url) => openLink(url, report, host),
        systemVolume: await systemVolumeName(report),
        home,
      },
      openStore(join(dirname(stateFile(env)), 'terminal.json'), report),
    );
    const show = (folder = home, command?: readonly string[]): void => {
      const tabs = new TerminalWindow(session);
      tabs.add({ folder, ...(command ? { command } : {}) });
      const window = windows.open({
        render: (space) => <TerminalApp window={space} tabs={tabs} onNewWindow={() => show()} />,
      });
      tabs.onEmpty = window.close;
      window.onClose(() => tabs.dispose());
    };
    const stop = shareMenus(
      host.applicationMenu,
      () => terminalMenus(session, { newWindow: () => show() }),
      [session.used.subscribe],
      report,
    );
    return {
      // Each folder gets a window. What comes after `--` is a command, which runs in the last one.
      open: (given) => {
        const at = given.indexOf('--');
        const folders = at < 0 ? given : given.slice(0, at);
        const command = at < 0 ? undefined : given.slice(at + 1);
        for (const folder of folders.slice(0, -1)) show(folder);
        show(folders.at(-1), command);
      },
      end: async () => stop(),
    };
  },
});
