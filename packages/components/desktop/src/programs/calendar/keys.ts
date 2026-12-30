/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { startSearch } from './menus.js';
import type { CalendarSession } from './session.js';

const VIEW_KEYS = { 1: 'day', 2: 'week', 3: 'month', 4: 'year' } as const;

function withCommand(session: CalendarSession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  const { shiftKey: shift = false } = event;
  const picked = session.view.state().picked !== null;
  const view = (VIEW_KEYS as Readonly<Record<string, (typeof VIEW_KEYS)[1 | 2 | 3 | 4]>>)[key];
  if (view) {
    session.prefer({ view });
    return true;
  }
  switch (key) {
    case 'n':
      if (shift) session.set({ dialog: { kind: 'list', list: null } });
      else session.create();
      return true;
    case 'e':
      session.open();
      return true;
    case 'f':
      startSearch(session);
      return true;
    case 't':
      session.set({ day: session.today() });
      return true;
    case 'r':
      if (!shift) return false;
      void session.refreshCalendars();
      return true;
    case 'z':
      (shift ? session.redo : session.undo)();
      return true;
    case 'd':
      if (picked) session.quick.again();
      return picked;
    case 'c':
      if (picked) session.quick.copy();
      return picked;
    case 'x':
      if (picked) session.quick.cut();
      return picked;
    case 'v':
      if (!session.quick.canPaste()) return false;
      session.quick.paste();
      return true;
    case 'arrowleft':
    case 'arrowright':
      session.turn(key === 'arrowright' ? 1 : -1);
      return true;
    default:
      return false;
  }
}

/** Keys that a line of text has a use for itself. */
export const isForText = ({ key, metaKey, ctrlKey }: HostKeyEvent): boolean =>
  key !== 'Escape' && (!(metaKey || ctrlKey) || /^(?:[acvxz]|Arrow.*|Backspace)$/i.test(key));

/** Keys of the window. True where one meant something. A field keeps its own to itself. */
export function calendarKeys(session: CalendarSession, event: HostKeyEvent): boolean {
  const { picked, query, dialog, quick } = session.view.state();
  if (dialog) return false;
  if (event.key === 'Escape') {
    if (quick) session.quick.cancel();
    else if (query !== '') session.set({ query: '' });
    else if (picked !== null) session.set({ picked: null });
    else return false;
    return true;
  }
  if (event.altKey || quick) return false;
  if (event.metaKey || event.ctrlKey) return withCommand(session, event);
  if (query !== '' || event.shiftKey) return false;
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      session.turn(event.key === 'ArrowRight' ? 1 : -1);
      return true;
    case 'ArrowUp':
    case 'ArrowDown':
      session.walk(event.key === 'ArrowDown' ? 1 : -1);
      return true;
    case 'Enter':
      if (picked !== null) session.open();
      return picked !== null;
    case 'Backspace':
    case 'Delete':
      if (picked !== null) session.remove();
      return picked !== null;
    default:
      return false;
  }
}
