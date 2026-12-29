/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ShortcutsState } from '../../../core/shortcuts.js';
import type { Port } from '../../../core/ports.js';
import { createValue } from '../../../core/value.js';
import type { ShortcutsSession } from '../session.js';

/** What the desktop sees of the program: its shortcuts, and how far those are that run. */
export function stateOfShortcuts(session: ShortcutsSession): Port<ShortcutsState> {
  const look = (): ShortcutsState => ({
    library: session.library,
    running: new Map(
      [...session.view.state().going].flatMap(([id, { state, share }]) =>
        state === 'running' ? [[id, share] as const] : [],
      ),
    ),
  });
  const seen = createValue<ShortcutsState>(look());
  const follow = (): void =>
    seen.set((before) => {
      const now = look();
      const same =
        before.library === now.library &&
        before.running.size === now.running.size &&
        [...now.running].every(([id, share]) => before.running.get(id) === share);
      return same ? before : now;
    });
  session.store.subscribe(follow);
  session.view.subscribe(follow);
  return { state: seen.state, subscribe: seen.subscribe };
}
