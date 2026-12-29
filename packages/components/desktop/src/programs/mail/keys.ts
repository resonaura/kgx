/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { asks, NO_QUERY } from './library/query.js';
import { startSearch } from './menus.js';
import type { MailSession } from './session.js';

function withCommand(session: MailSession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  const { shiftKey: shift = false, altKey: alt = false } = event;
  const current = session.current();
  const picked = session.picked();
  const ids = picked.map(({ id }) => id);
  const { zoom } = session.view.state();
  if (key === 'f' && !shift) return (startSearch(session), true);
  if (alt) return false;
  if (event.ctrlKey && event.metaKey) {
    if (key === 'a') session.move(ids, 'archive');
    else if (key === 's') session.prefer({ sidebar: !session.library.preferences.sidebar });
    else return false;
    return true;
  }
  switch (key) {
    case 'n':
      void (shift ? session.fetcher.all() : session.desk.write());
      return true;
    case 'r':
      if (current) void session.desk.answer(current, shift ? 'all' : 'answer');
      return true;
    case 'f':
      if (current) void session.desk.answer(current, 'forward');
      return true;
    case 'u':
      if (!shift) return false;
      session.mark(
        ids,
        picked.some(({ read }) => !read),
      );
      return true;
    case 'j':
      if (!shift) return false;
      session.junk(ids, true);
      return true;
    case 'z':
      if (shift) session.redo();
      else session.undo();
      return true;
    case 'a':
      session.set({ chosen: session.rows().map(({ id }) => id) });
      return true;
    case 'p':
      if (current) session.print(current);
      return true;
    case ',':
      session.set({ settings: 'general' });
      return true;
    case '=':
    case '+':
      session.set({ zoom: Math.min(3, zoom * 1.15) });
      return true;
    case '-':
      session.set({ zoom: Math.max(0.5, zoom / 1.15) });
      return true;
    case '0':
      session.set({ zoom: 1 });
      return true;
    default:
      return false;
  }
}

/** Keys of the window. True where one meant something. */
export function mailKeys(session: MailSession, event: HostKeyEvent): boolean {
  const { chosen, query, look } = session.view.state();
  if (look) return false;
  if (event.metaKey || event.ctrlKey) return withCommand(session, event);
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      session.step(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey === true);
      return true;
    case 'Backspace':
    case 'Delete':
      if (chosen.length === 0) return false;
      session.trash(session.picked().map(({ id }) => id));
      return true;
    case 'Escape':
      if (!asks(query)) return false;
      session.search(NO_QUERY);
      return true;
    case 'Enter': {
      const current = session.current();
      if (!current || session.role(current) !== 'drafts') return false;
      void (current.due === null ? session.desk.edit(current.id) : session.post.hold(current.id));
      return true;
    }
    default:
      return false;
  }
}
