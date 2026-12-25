/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { matchName } from '@kgx/shell';
import type { SearchPort } from './search.js';
import type { DesktopShell } from './shell.js';

/** Programs by their names, for a system that brings no search of its own. */
export const searchPrograms = (shell: DesktopShell): SearchPort => ({
  find: async (query, _signal, tell) => {
    tell(
      shell.ports.apps
        .state()
        .installed.map((app) => ({ app, score: matchName(query, app.name, app.keywords) }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
        .map(({ app: { id, name } }) => ({
          id: `app:${id}`,
          group: 'Applications',
          title: name,
          icon: { app: id },
          actions: [{ id: 'open', label: 'Open', run: () => shell.open(id) }],
        })),
    );
  },
  chose: () => undefined,
});
