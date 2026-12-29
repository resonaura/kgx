/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  Account,
  Mailbox,
  MailLibrary,
  Message,
} from '../../src/programs/mail/library/types.js';
import { EMPTY_MAIL, ROLES } from '../../src/programs/mail/library/types.js';

export const NOW = Date.UTC(2026, 9, 14, 12);
export const HOUR = 3_600_000;

export const account = (id: string, address: string): Account => ({
  id,
  name: id,
  person: 'Robin',
  address,
  aliases: [],
  kind: 'here',
  user: address,
  incoming: null,
  outgoing: null,
  on: true,
  signature: null,
});
export const boxes = (id: string): readonly Mailbox[] =>
  ROLES.map((role) => ({ id: `${id}/${role}`, account: id, name: role, role, parent: null }));

export const message = (id: string, more: Partial<Message> = {}): Message => ({
  id,
  account: 'home',
  mailbox: 'home/inbox',
  thread: id,
  from: { name: 'Ann Lee', address: 'ann@example.org' },
  to: [{ name: 'Robin', address: 'robin@example.com' }],
  cc: [],
  bcc: [],
  reply: [],
  subject: 'Hello',
  at: NOW - HOUR,
  excerpt: '',
  read: true,
  flag: null,
  answered: false,
  forwarded: false,
  category: 'primary',
  attachments: [],
  name: `<${id}@example.org>`,
  after: [],
  leave: null,
  remind: null,
  reminded: null,
  due: null,
  settled: false,
  remote: null,
  ...more,
});

export const library = (
  messages: readonly Message[],
  more: Partial<MailLibrary> = {},
): MailLibrary => ({
  ...EMPTY_MAIL,
  accounts: [account('home', 'robin@example.com'), account('work', 'robin@studio.example')],
  mailboxes: [
    ...boxes('home'),
    ...boxes('work'),
    { id: 'work/plans', account: 'work', name: 'Plans', role: null, parent: null },
  ],
  messages,
  ...more,
});
