/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '@kgx/desktop';
import { say } from '@kgx/desktop/data';
import { shownName, type MailMessage, type MailSession } from '@kgx/desktop/programs';
import type { Told } from './tell.js';

/** More than this at once are told of in one line. */
const MANY = 3;
const EXCERPT = 120;

/** What notifications say of new messages, and what is done from them. */
export function newsOf(
  messages: readonly MailMessage[],
  session: MailSession,
  locale: TimeLocale,
  show: (message?: MailMessage) => void,
): readonly Told[] {
  const { preferredLanguages: words } = locale;
  if (messages.length > MANY) {
    const body = say(words, '{count} messages', { count: messages.length });
    return [{ title: say(words, 'New Message'), body, actions: [], act: () => show() }];
  }
  return messages.map((message) => ({
    title: shownName(message.from),
    body: `${message.subject || say(words, 'No Subject')} — ${message.excerpt.slice(0, EXCERPT)}`,
    actions: [
      { id: 'read', label: say(words, 'Mark as Read') },
      { id: 'answer', label: say(words, 'Reply') },
    ],
    act: (action) => {
      const now = session.message(message.id);
      if (!now) return;
      if (action === 'read') session.mark([now.id], true);
      else if (action === 'answer') void session.desk.answer(now, 'answer');
      else show(now);
    },
  }));
}
