/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import { FIRST_PAGE, SettingsApp, splitLinks } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { settingsFrom } from '../../src/host/settings.js';

const report = (error: unknown): void => console.error(`Settings: ${String(error)}`);

export default defineProgram({
  start: ({ desktop, host, files }) => {
    const page = createValue<string>(FIRST_PAGE);
    const open = (given: readonly string[]): void => {
      const link = splitLinks(given).links.findLast(({ kind }) => kind === 'page');
      if (link) page.set(() => link.name);
    };
    open(files);
    const settings = settingsFrom(desktop, report);
    const notify = (): void => {
      host.notifications
        .notify({ tag: 'try', title: 'Tea is ready', body: 'Four minutes have passed.' })
        .catch(report);
    };
    return {
      render: (window) => (
        <SettingsApp
          window={window}
          settings={settings}
          notify={notify}
          page={page}
          keepKey={desktop.keepKey}
        />
      ),
      open,
    };
  },
});
