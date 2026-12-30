/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { focusWindow, zoomWindow, type WindowWish } from '@kgx/spaces';
import type { DesktopShell } from '../core/shell.js';
import { FilesInHand } from './files.js';

/**
 * Programs that draw their own title ask for their window to be moved, resized or enlarged. The
 * shell does it the same way as for its own: with zones, tiles, stops at other windows, and the
 * way over to the next desktop.
 */
export function followHolds(
  shell: DesktopShell,
  wishes: (listener: (wish: WindowWish) => void) => () => void,
): () => void {
  /** Only a hold that has begun here goes on: its window may have come or gone meanwhile. */
  let held: number | null = null;
  const files = new FilesInHand(shell);
  return wishes((wish) => {
    if (wish.type === 'files') {
      files.take(wish);
      return;
    }
    const { window: id } = wish;
    const window = shell.state().desktop.windows[id];
    if (wish.type === 'fill') {
      if (window && (window.zone === 'fill') !== wish.on)
        shell.act((state) => zoomWindow(focusWindow(state, id), id));
      return;
    }
    const { phase, edge, from, to, alt, meta: free } = wish;
    if (phase === 'start') {
      if (!window || shell.state().view !== 'desk') return;
      held = id;
      if (shell.state().desktop.focused !== id) shell.act((state) => focusWindow(state, id));
    } else if (held !== id) return;
    if (phase === 'end' || phase === 'cancel') held = null;
    if (edge === null) shell.drag(id, { phase, from, to, alt, free });
    else shell.resize(id, { phase, edge, dx: to.x - from.x, dy: to.y - from.y, alt, free });
  });
}
