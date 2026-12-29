/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { PAPERS } from './library/types.js';
import { grow, toggleKind } from './menus.js';
import type { StickiesSession } from './session.js';

/** What the keys with Option write on some keyboards, instead of their letter. */
const WITH_OPTION: Readonly<Record<string, string>> = { ƒ: 'f', '†': 't', '¬': 'l', µ: 'm' };

/** The keys of a note that its text does not have itself. Tells whether it was one. */
export function pressStickyKey(session: StickiesSession, event: HostKeyEvent): boolean {
  if (!event.metaKey && !event.ctrlKey) return false;
  const typed = event.key.toLowerCase();
  const { shiftKey: shift = false, altKey: alt = false } = event;
  const sticky = session.sticky();
  if (alt) {
    switch (WITH_OPTION[typed] ?? typed) {
      case 'f':
        session.change({ above: !sticky?.above });
        return true;
      case 't':
        session.change({ clear: !sticky?.clear });
        return true;
      case 'l':
        session.act(toggleKind('check'));
        return true;
      case 'm':
        session.roll();
        return true;
      default:
        return false;
    }
  }
  if (shift && typed === 's') void session.exportText();
  else if (shift && typed === 'c') session.host.panel('colors');
  else if (typed === '+' || typed === '=') session.act(grow(1));
  else if (shift) return false;
  else if (typed === 'n') session.create();
  else if (typed === 'p') session.print();
  else if (typed === 't') session.host.panel('fonts');
  else if (typed === '-') session.act(grow(-1));
  else {
    const paper = PAPERS[Number(typed) - 1];
    if (!paper) return false;
    session.paint(paper);
  }
  return true;
}
