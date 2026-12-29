/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../../notes/text/types.js';
import { plainHtml } from '../composer.js';
import { arrive, markJunk, type Incoming } from '../library/change.js';
import {
  EMPTY_MAIL,
  ROLES,
  type Account,
  type Body,
  type Mailbox,
  type MailLibrary,
} from '../library/types.js';
import { LETTERS, ME, PEOPLE, type SampleLetter } from './letters.js';

export { sampleBytes } from './files.js';
export { LATER, ME, PEOPLE } from './letters.js';

const NAMES = {
  inbox: 'Inbox',
  drafts: 'Drafts',
  sent: 'Sent',
  junk: 'Junk',
  trash: 'Trash',
  archive: 'Archive',
} as const;

const account = (id: keyof typeof ME, name: string): Account => ({
  id,
  name,
  person: ME[id].name,
  address: ME[id].address,
  aliases: [],
  kind: 'here',
  user: '',
  incoming: null,
  outgoing: null,
  on: true,
  signature: `sign-${id}`,
});
const folder = (id: string, of: string, name: string, parent: string | null = null): Mailbox => ({
  id,
  account: of,
  name,
  role: null,
  parent,
});

/** The mailboxes that every account has. */
export const usualBoxes = (id: string): readonly Mailbox[] =>
  ROLES.map((role) => ({
    id: `${id}/${role}`,
    account: id,
    name: NAMES[role],
    role,
    parent: null,
  }));

export function bodyOfSample({ text, html }: SampleLetter): Body {
  return { text: text ?? plainHtml(html ?? ''), html: html ?? null };
}

export const incomingOf = (letter: SampleLetter, now: number): Incoming => {
  const { id, account: of, from, to = [], cc = [], subject, ago, files = [], after } = letter;
  return {
    id,
    account: of,
    mailbox: `${of}/${letter.sent ? 'sent' : 'inbox'}`,
    from,
    to,
    cc,
    bcc: [],
    reply: [],
    subject,
    at: now - ago * 60_000,
    read: letter.unread !== true,
    flag: letter.flag ?? null,
    answered: false,
    forwarded: false,
    attachments: files,
    name: `<${id}@${from.address.split('@')[1] ?? ''}>`,
    after: LETTERS.flatMap((one) =>
      one.id === after ? [`<${one.id}@${one.from.address.split('@')[1] ?? ''}>`] : [],
    ),
    leave: letter.leave ?? null,
    remind: null,
    reminded: null,
    due: null,
    settled: false,
    remote: null,
    body: bodyOfSample(letter),
  };
};

/** The text of one of the first messages; null for any other. */
export function sampleBody(id: string): Body | null {
  const letter = LETTERS.find((one) => one.id === id);
  return letter ? bodyOfSample(letter) : null;
}

/** What a new person finds: two accounts with some weeks in them. */
export function firstMail(now: number = Date.now()): MailLibrary {
  const start: MailLibrary = {
    ...EMPTY_MAIL,
    accounts: [account('home', 'Home'), account('work', 'Studio Nord')],
    mailboxes: [
      ...usualBoxes('home'),
      folder('home/receipts', 'home', 'Receipts'),
      folder('home/trips', 'home', 'Trips'),
      ...usualBoxes('work'),
      folder('work/move', 'work', 'Studio Move'),
      folder('work/move/offers', 'work', 'Offers', 'work/move'),
    ],
    vips: [PEOPLE.mira, PEOPLE.nana],
    known: Object.values(PEOPLE),
    smart: [
      {
        id: 'files',
        name: 'With Attachments',
        all: true,
        when: [{ what: 'attachment', how: 'is', value: '' }],
      },
    ],
    rules: [
      {
        id: newId(),
        name: 'Receipts',
        on: true,
        all: true,
        when: [{ what: 'from', how: 'has', value: 'paperandpine.example' }],
        deeds: [{ do: 'flag', value: 'green' }],
      },
    ],
    signatures: [
      { id: 'sign-home', name: 'Home', account: 'home', html: '<div>Yuzu</div>' },
      {
        id: 'sign-work',
        name: 'Studio Nord',
        account: 'work',
        html: '<div><b>Yuzu</b></div><div><span style="color:#6e6e73">Studio Nord, Harbour 12</span></div>',
      },
    ],
  };
  const { library } = arrive(
    start,
    LETTERS.map((letter) => incomingOf(letter, now)),
    now,
  );
  const junk = LETTERS.flatMap(({ id, junk: bad }) => (bad ? [id] : []));
  return markJunk(library, junk, true);
}
