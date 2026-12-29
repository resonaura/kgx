/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '@kgx/desktop';
import { matchName } from '@kgx/shell';
import type { Found, SearchProvider } from '../provider.js';

const MOST = 6;

/** The shortcuts of the person, to be run from the search. */
export const shortcuts = ({ ports: { shortcuts: port } }: DesktopShell): SearchProvider => ({
  id: 'shortcut',
  group: 'Shortcuts',
  priority: 72,
  takes: () => port !== undefined,
  search: (query) => {
    if (!port) return [];
    return port
      .state()
      .library.shortcuts.map((shortcut) => ({ shortcut, score: matchName(query, shortcut.name) }))
      .filter(({ score }) => score > 0.4)
      .toSorted((one, other) => other.score - one.score)
      .slice(0, MOST)
      .map(({ shortcut: { id, name }, score }): Found => ({
        key: id,
        score: score * 0.97,
        title: name,
        detail: 'Shortcut',
        icon: { app: port.app },
        actions: [
          { id: 'run', label: 'Run', run: () => port.run(id) },
          { id: 'open', label: 'Edit', run: () => port.open(id) },
        ],
      }));
  },
});
