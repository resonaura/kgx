/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openKeptMail, newId } from '@kgx/desktop/data';
import {
  MailSession,
  type MailAccount,
  type MailBody,
  type MailHost,
  type MailLibrary,
  type MailMessage,
} from '@kgx/desktop/programs';
import { PostOffice, type PostOptions } from '../../src/services/mail/post.js';
import { Todo } from '../../src/services/mail/todo.js';

export const PASSWORD = 'let me in';
export const account: MailAccount = {
  id: 'home',
  name: 'Home',
  person: 'Robin Lee',
  address: 'robin@example.org',
  aliases: [],
  kind: 'imap',
  user: 'robin',
  incoming: { host: 'imap.example.org', port: 993, secure: 'tls' },
  outgoing: { host: 'smtp.example.org', port: 465, secure: 'tls' },
  on: true,
  signature: null,
};

export const letter = (
  name: string,
  subject: string,
  more = '',
  text = `This is ${name}.`,
): string =>
  `From: Ann Lee <ann@example.org>
To: Robin Lee <robin@example.org>
Subject: ${subject}
Date: Tue, 29 Dec 2026 08:00:00 -0800
Message-ID: <${name}@example.org>
${more}
${text}
`;

/** A place that keeps a text, as a file does. */
export const kept = () => {
  let text: string | null = null;
  return { load: () => text, save: (next: string) => void (text = next) };
};

/** A program for mail without its window, over servers of a test. */
export async function begin(
  options: Pick<PostOptions, 'dial' | 'fetch'>,
  {
    accounts = [account],
    keep = kept(),
  }: { accounts?: readonly MailAccount[]; keep?: ReturnType<typeof kept> } = {},
) {
  const bodies = new Map<string, MailBody>();
  const files = new Map<string, Uint8Array>();
  let library: MailLibrary | null = null;
  const store = await openKeptMail({
    load: async () => library,
    save: async () => void (library = store.state()),
    close: async () => undefined,
  });
  const troubles: unknown[] = [];
  const find = (message: MailMessage) => accounts.find(({ id }) => id === message.account);
  const own: MailHost['bodies'] = {
    read: async ({ id }) => bodies.get(id) ?? null,
    write: async (id, body) => void bodies.set(id, body),
    file: async (message, file) => {
      const here = files.get(`${message.id}/${file.id}`);
      const from = find(message);
      return here ?? (from ? post.file(from, message, file) : null);
    },
    putFile: async (id, file, bytes) => void files.set(`${id}/${file}`, bytes),
    remove: async (ids) => ids.forEach((id) => bodies.delete(id)),
    find: async () => [],
  };
  const post = new PostOffice({
    todo: new Todo(keep),
    bodies: own,
    password: async () => PASSWORD,
    report: (error) => troubles.push(error),
    ...options,
  });
  const session = new MailSession(store, {
    bodies: own,
    server: post,
    compose: () => undefined,
    pick: async () => [],
    save: async () => true,
    openLink: () => undefined,
    copy: () => undefined,
    paste: async () => null,
    picture: async () => null,
    shrink: async (file) => file,
    sound: () => undefined,
  });
  for (const one of accounts) await session.office.account(one, '');
  const stop = session.start();
  return { session, post, bodies, files, troubles, keep, stop, newId };
}
export const bySubject = (session: MailSession, subject: string): MailMessage => {
  const found = session.library.messages.find((one) => one.subject === subject);
  if (!found) throw new Error(`There is no message “${subject}”.`);
  return found;
};

/** A letter with all kinds of people in it. */
export const message: MailMessage = {
  id: 'one',
  account: 'home',
  mailbox: 'home/sent',
  thread: 'one',
  from: { name: 'Robin Lee', address: 'robin@example.org' },
  to: [{ name: 'Weber, Ines', address: 'ines@example.org' }],
  cc: [{ name: 'Ніна', address: 'nina@example.org' }],
  bcc: [{ name: '', address: 'secret@example.org' }],
  reply: [],
  subject: 'План на четверг: встречаемся у входа, а потом идём смотреть студию 🏡',
  at: Date.UTC(2026, 11, 29, 16),
  excerpt: '',
  read: true,
  flag: null,
  answered: false,
  forwarded: false,
  category: 'primary',
  attachments: [],
  name: '<one@example.org>',
  after: ['<zero@example.org>'],
  leave: null,
  remind: null,
  reminded: null,
  due: null,
  settled: false,
  remote: null,
};
