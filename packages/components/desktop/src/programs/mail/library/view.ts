/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ownAddresses, plainAddress, shownName, together } from './people.js';
import { answers, asks, files, isVip, meetsAll, NO_QUERY, passes, type Query } from './query.js';
import { topicOf } from './sort.js';
import {
  FLAGS,
  type Address,
  type Category,
  type Flag,
  type Mailbox,
  type MailLibrary,
  type Message,
  type Role,
} from './types.js';

const DAY = 86_400_000;

/** Places that gather messages of all accounts. */
export const GATHERED = [
  'inbox',
  'vips',
  'flagged',
  'drafts',
  'sent',
  'later',
  'remind',
  'follow',
] as const;
export type Gathered = (typeof GATHERED)[number];
const isGathered = (place: string): place is Gathered => GATHERED.some((one) => one === place);

export type Place =
  | { readonly kind: 'gathered'; readonly name: Gathered }
  | { readonly kind: 'role'; readonly role: Role }
  | { readonly kind: 'flag'; readonly flag: Flag }
  | { readonly kind: 'vip'; readonly address: string }
  | { readonly kind: 'smart'; readonly id: string }
  | { readonly kind: 'mailbox'; readonly id: string };

/** Reads `inbox`, `all:junk`, `flag:red`, `vip:ann@example.org`, `smart:…` or the id of a mailbox. */
export function placeOf(place: string): Place {
  if (isGathered(place)) return { kind: 'gathered', name: place };
  const [, head = '', rest = ''] = /^(all|flag|vip|smart):(.*)$/s.exec(place) ?? [];
  if (head === 'flag') {
    const flag = FLAGS.find((one) => one === rest);
    if (flag) return { kind: 'flag', flag };
  }
  if (head === 'all' && (rest === 'junk' || rest === 'trash' || rest === 'archive'))
    return { kind: 'role', role: rest };
  if (head === 'vip') return { kind: 'vip', address: rest };
  if (head === 'smart') return { kind: 'smart', id: rest };
  return { kind: 'mailbox', id: place };
}

export const mailboxOf = (
  { mailboxes }: Pick<MailLibrary, 'mailboxes'>,
  account: string,
  role: Role,
): Mailbox | undefined => mailboxes.find((one) => one.account === account && one.role === role);

/** The roles of mailboxes by their ids. It is asked for each message, so it is made once. */
const roles = new WeakMap<readonly Mailbox[], ReadonlyMap<string, Role | null>>();
export function roleOf(
  { mailboxes }: Pick<MailLibrary, 'mailboxes'>,
  mailbox: string,
): Role | null {
  let known = roles.get(mailboxes);
  if (!known) {
    known = new Map(mailboxes.map(({ id, role }) => [id, role]));
    roles.set(mailboxes, known);
  }
  return known.get(mailbox) ?? null;
}

/** Those that wait for an answer: sent by the person, read by others, and answered by nobody. */
export function unanswered(library: MailLibrary, now: number): readonly Message[] {
  const { followUp } = library.preferences;
  if (followUp === 0) return [];
  const own = ownAddresses(library);
  const last = new Map<string, Message>();
  for (const message of library.messages) {
    const role = roleOf(library, message.mailbox);
    if (role === 'drafts' || role === 'trash' || role === 'junk') continue;
    const before = last.get(message.thread);
    if (!before || before.at < message.at) last.set(message.thread, message);
  }
  return [...last.values()].filter(
    (message) =>
      roleOf(library, message.mailbox) === 'sent' &&
      !message.settled &&
      message.due === null &&
      message.at < now - followUp * DAY &&
      // After a month it is too late to ask.
      message.at > now - 30 * DAY &&
      [...message.to].some(({ address }) => !own.has(plainAddress(address))) &&
      message.to.every(({ address }) => !/^(?:no-?reply|do-?not-?reply)/i.test(address)) &&
      /[?？]/.test(`${message.subject} ${message.excerpt}`),
  );
}

/** Whether a message is in a place. */
function inPlace(library: MailLibrary, place: Place, now: number): (message: Message) => boolean {
  const role = (message: Message): Role | null => roleOf(library, message.mailbox);
  const hidden = ({ remind }: Message): boolean => remind !== null && remind > now;
  const seen = (message: Message): boolean => {
    const own = role(message);
    return own !== 'trash' && own !== 'junk' && !hidden(message);
  };
  switch (place.kind) {
    case 'mailbox':
      return (message) =>
        message.mailbox === place.id &&
        message.due === null &&
        !(role(message) === 'inbox' && hidden(message));
    case 'role':
      return (message) => role(message) === place.role;
    case 'flag':
      return (message) => message.flag === place.flag && seen(message);
    case 'vip':
      return (message) => plainAddress(message.from.address) === place.address && seen(message);
    case 'smart': {
      const smart = library.smart.find(({ id }) => id === place.id);
      return (message) =>
        smart !== undefined && seen(message) && meetsAll(library, message, smart, now);
    }
    case 'gathered':
  }
  switch (place.name) {
    case 'inbox':
      return (message) => role(message) === 'inbox' && !hidden(message);
    case 'vips':
      return (message) =>
        role(message) === 'inbox' && !hidden(message) && isVip(library, message.from);
    case 'flagged':
      return (message) => message.flag !== null && seen(message);
    case 'drafts':
      return (message) => role(message) === 'drafts' && message.due === null;
    case 'sent':
      return (message) => role(message) === 'sent';
    case 'later':
      return ({ due }) => due !== null;
    case 'remind':
      return hidden;
    case 'follow': {
      const waiting = new Set(unanswered(library, now).map(({ id }) => id));
      return ({ id }) => waiting.has(id);
    }
  }
}

export const messagesIn = (library: MailLibrary, place: string, now: number): readonly Message[] =>
  library.messages.filter(inPlace(library, placeOf(place), now));

/** A row of the list: one message, or a conversation with several. */
export interface Row {
  /** The id of its newest message in this place. */
  readonly id: string;
  readonly thread: string;
  readonly head: Message;
  /** Those in this place, the newest first. */
  readonly messages: readonly Message[];
  /** All of the conversation, also what was answered. */
  readonly count: number;
  readonly unread: boolean;
  readonly flag: Flag | null;
}

/** When it counts as come: a reminder brings it back on top. */
export const timeOf = ({ at, reminded }: Message): number => Math.max(at, reminded ?? 0);

/** Whether categories part this place. */
export const hasCategories = (library: MailLibrary, place: string): boolean => {
  if (!library.preferences.categories) return false;
  const known = placeOf(place);
  if (known.kind === 'gathered') return known.name === 'inbox';
  return known.kind === 'mailbox' && roleOf(library, known.id) === 'inbox';
};

export function rowsIn(
  library: MailLibrary,
  now: number,
  query: Query = NO_QUERY,
  within?: ReadonlySet<string>,
): readonly Row[] {
  const { place, category, filters, sort, up, threads } = library.preferences;
  const looks = asks(query);
  const parted = !looks && category !== 'all' && hasCategories(library, place);
  const chosen = messagesIn(library, place, now)
    .filter((message) => !parted || message.category === category)
    .filter((message) => passes(library, message, filters, now))
    .filter((message) => !looks || answers(library, message, query, now, within))
    .toSorted((a, b) => timeOf(b) - timeOf(a));
  const whole = new Map<string, number>();
  if (threads)
    for (const { thread, mailbox } of library.messages) {
      const role = roleOf(library, mailbox);
      if (role !== 'trash' && role !== 'junk' && role !== 'drafts')
        whole.set(thread, (whole.get(thread) ?? 0) + 1);
    }
  const groups = new Map<string, Message[]>();
  for (const message of chosen) {
    const key = threads ? message.thread : message.id;
    const group = groups.get(key);
    if (group) group.push(message);
    else groups.set(key, [message]);
  }
  const rows = [...groups.values()].flatMap((messages): readonly Row[] => {
    const [head] = messages;
    if (!head) return [];
    return [
      {
        id: head.id,
        thread: head.thread,
        head,
        messages,
        count: threads ? Math.max(messages.length, whole.get(head.thread) ?? 1) : 1,
        unread: messages.some(({ read }) => !read),
        flag: messages.find(({ flag }) => flag !== null)?.flag ?? null,
      },
    ];
  });
  if (sort === 'date') return up ? rows.toReversed() : rows;
  const word = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const size = ({ messages }: Row): number =>
    messages.reduce((sum, one) => sum + files(one).reduce((all, file) => all + file.size, 0), 0);
  const by: (a: Row, b: Row) => number = {
    from: (a: Row, b: Row) => word.compare(shownName(a.head.from), shownName(b.head.from)),
    subject: (a: Row, b: Row) => word.compare(topicOf(a.head.subject), topicOf(b.head.subject)),
    size: (a: Row, b: Row) => size(b) - size(a),
    flag: (a: Row, b: Row) => flagAt(a.flag) - flagAt(b.flag),
    unread: (a: Row, b: Row) => Number(b.unread) - Number(a.unread),
    vip: (a: Row, b: Row) =>
      Number(isVip(library, b.head.from)) - Number(isVip(library, a.head.from)),
  }[sort];
  const sorted = rows.toSorted(by);
  return up ? sorted.toReversed() : sorted;
}
const flagAt = (flag: Flag | null): number => (flag === null ? FLAGS.length : FLAGS.indexOf(flag));

/** All of a conversation, the oldest first, without what is thrown away and what is not sent. */
export function conversation(library: MailLibrary, one: Message): readonly Message[] {
  const own = roleOf(library, one.mailbox);
  const seen = new Set<string>();
  return library.messages
    .filter((message) => {
      if (message.id === one.id) return true;
      if (message.thread !== one.thread) return false;
      const role = roleOf(library, message.mailbox);
      return role === own || (role !== 'trash' && role !== 'junk' && role !== 'drafts');
    })
    .toSorted((a, b) => a.at - b.at)
    .filter(({ id, name }) => {
      // What one sends to oneself is there twice.
      const key = name || id;
      if (seen.has(key)) return id === one.id;
      seen.add(key);
      return true;
    });
}

/** The number beside a place: unread messages, or all of those that wait for the person. */
export function countIn(library: MailLibrary, place: string, now: number): number {
  const messages = messagesIn(library, place, now);
  const known = placeOf(place);
  const all =
    (known.kind === 'gathered' && ['drafts', 'later', 'remind', 'follow'].includes(known.name)) ||
    (known.kind === 'mailbox' && roleOf(library, known.id) === 'drafts');
  if (known.kind === 'gathered' && known.name === 'sent') return 0;
  return all ? messages.length : messages.filter(({ read }) => !read).length;
}

export function countCategory(library: MailLibrary, category: Category, now: number): number {
  return messagesIn(library, library.preferences.place, now).filter(
    (message) => message.category === category && !message.read,
  ).length;
}

/** Whom a row is about: the sender, or in one's own mailboxes those it goes to. */
export function peopleOf(library: MailLibrary, { head, messages }: Row): readonly Address[] {
  const own = ownAddresses(library);
  const role = roleOf(library, head.mailbox);
  if (role === 'sent' || role === 'drafts') return together(head.to, head.cc);
  const senders = together(messages.map(({ from }) => from));
  const others = senders.filter(({ address }) => !own.has(plainAddress(address)));
  return others.length > 0 ? others : senders;
}
