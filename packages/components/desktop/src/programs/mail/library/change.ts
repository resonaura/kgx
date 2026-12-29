/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../../notes/text/types.js';
import { ownAddresses, plainAddress, sameAddress, together } from './people.js';
import { isJunk, learn } from './junk.js';
import { meetsAll } from './query.js';
import { categoryOf, threadOf } from './sort.js';
import {
  CATEGORIES,
  FLAGS,
  type Address,
  type Body,
  type Category,
  type Flag,
  type MailLibrary,
  type Message,
  type Role,
} from './types.js';
import { mailboxOf, roleOf } from './view.js';

export type Change = (library: MailLibrary) => MailLibrary;

/** Changes some of the messages; the same library where nothing is another. */
export function changeMessages(
  library: MailLibrary,
  ids: Iterable<string>,
  change: (message: Message) => Partial<Message>,
): MailLibrary {
  const wanted = new Set(ids);
  let other = false;
  const messages = library.messages.map((message) => {
    if (!wanted.has(message.id)) return message;
    const next = change(message);
    const same = Object.entries(next).every(([key, value]) => Reflect.get(message, key) === value);
    if (same) return message;
    other = true;
    return { ...message, ...next };
  });
  return other ? { ...library, messages } : library;
}

export const moveMessages = (
  library: MailLibrary,
  ids: Iterable<string>,
  mailbox: string | Role,
): MailLibrary =>
  changeMessages(library, ids, ({ account, mailbox: before }) => {
    const box =
      library.mailboxes.find(({ id }) => id === mailbox) ??
      library.mailboxes.find((one) => one.account === account && one.role === mailbox);
    return { mailbox: box?.id ?? before, account: box?.account ?? account, remind: null };
  });

export const removeMessages = (library: MailLibrary, ids: Iterable<string>): MailLibrary => {
  const gone = new Set(ids);
  return { ...library, messages: library.messages.filter(({ id }) => !gone.has(id)) };
};

/** Says that messages are junk, or are not, and remembers it for others like them. */
export function markJunk(library: MailLibrary, ids: readonly string[], junk: boolean): MailLibrary {
  const chosen = library.messages.filter(({ id }) => ids.includes(id));
  const words = chosen.reduce((known, message) => learn(known, message, junk, true), library.words);
  return moveMessages({ ...library, words }, ids, junk ? 'junk' : 'inbox');
}

export const toggleVip = (library: MailLibrary, who: Address): MailLibrary => {
  const on = library.vips.some(({ address }) => sameAddress(address, who.address));
  return {
    ...library,
    vips: on
      ? library.vips.filter(({ address }) => !sameAddress(address, who.address))
      : [...library.vips, { name: who.name, address: plainAddress(who.address) }],
  };
};

/** Gives a sender a category, or lets the program choose again. */
export function sortSender(
  library: MailLibrary,
  address: string,
  category: Category | null,
): MailLibrary {
  const sender = plainAddress(address);
  const { [sender]: _, ...others } = library.sorted;
  const next = { ...library, sorted: category ? { ...others, [sender]: category } : others };
  const own = library.messages.filter(({ from }) => plainAddress(from.address) === sender);
  return changeMessages(
    next,
    own.map(({ id }) => id),
    (message) => ({ category: categoryOf(message, next) }),
  );
}

export const know = (library: MailLibrary, people: readonly Address[]): MailLibrary => {
  const own = ownAddresses(library);
  const others = people.filter(({ address }) => !own.has(plainAddress(address)));
  return others.length === 0
    ? library
    : { ...library, known: together(others, library.known).slice(0, 500) };
};

/** What a server or another program gives: the rest of it is found out here. */
export type Incoming = Omit<Message, 'thread' | 'category' | 'excerpt'> & { readonly body: Body };

export interface Forwarding {
  readonly message: string;
  readonly to: string;
}
export interface Arrived {
  readonly library: MailLibrary;
  /** Those that are new in an inbox, for a notice and the sound. */
  readonly fresh: readonly Message[];
  /** What the rules want to be sent on. */
  readonly forward: readonly Forwarding[];
}

export const excerptOf = ({ text }: Body): string =>
  text
    .replaceAll(/^\s*>.*$/gm, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, 260);

/** What the rules make of a message that has come. */
export function applyRules(
  library: MailLibrary,
  message: Message,
  now: number,
  body?: string,
): { readonly message: Message; readonly forward: readonly string[] } {
  let next = message;
  const forward: string[] = [];
  for (const rule of library.rules) {
    // Each rule looks at the message as it came, not as another rule left it.
    if (!rule.on || !meetsAll(library, message, rule, now, body)) continue;
    let stop = false;
    for (const { do: deed, value } of rule.deeds) {
      if (deed === 'move' || deed === 'trash') {
        const box =
          deed === 'trash'
            ? mailboxOf(library, message.account, 'trash')
            : library.mailboxes.find(({ id }) => id === value);
        if (box) next = { ...next, mailbox: box.id, account: box.account };
      } else if (deed === 'read') next = { ...next, read: true };
      else if (deed === 'flag')
        next = { ...next, flag: FLAGS.find((one) => one === value) ?? 'red' };
      else if (deed === 'category')
        next = { ...next, category: CATEGORIES.find((one) => one === value) ?? next.category };
      else if (deed === 'forward' && value !== '') forward.push(value);
      else if (deed === 'stop') stop = true;
    }
    if (stop) break;
  }
  return { message: next, forward };
}

/** Takes messages in: finds their conversations, junk and categories, and lets the rules act. */
export function arrive(library: MailLibrary, incoming: readonly Incoming[], now: number): Arrived {
  const own = ownAddresses(library);
  const there = new Set(library.messages.map(({ id }) => id));
  let messages = [...library.messages];
  let { words } = library;
  const fresh: Message[] = [];
  const forward: Forwarding[] = [];
  for (const { body, ...one } of incoming.toSorted((a, b) => a.at - b.at)) {
    if (there.has(one.id)) continue;
    const excerpt = excerptOf(body);
    let message: Message = {
      ...one,
      excerpt,
      thread: threadOf(messages, one) ?? newId(),
      category: categoryOf({ ...one, excerpt }, library),
    };
    const inbox = roleOf(library, one.mailbox) === 'inbox';
    const mine = own.has(plainAddress(one.from.address));
    if (inbox && !mine && isJunk({ ...library, words }, message)) {
      const junk = mailboxOf(library, one.account, 'junk');
      if (library.preferences.junkMoves && junk) message = { ...message, mailbox: junk.id };
      else message = { ...message, flag: message.flag ?? 'gray' };
    } else if (inbox) {
      const ruled = applyRules(library, message, now, body.text);
      message = ruled.message;
      forward.push(...ruled.forward.map((to) => ({ message: message.id, to })));
      if (!mine) words = learn(words, message, false);
      if (!message.read && !mine && roleOf(library, message.mailbox) !== 'trash')
        fresh.push(message);
    }
    messages.push(message);
  }
  if (messages.length === library.messages.length) return { library, fresh, forward };
  // An answer that came later than what follows it belongs to the same conversation.
  messages = messages.toSorted((a, b) => b.at - a.at);
  return { library: { ...library, messages, words }, fresh, forward };
}

/** Brings back what it was to remind of. */
export function wake(
  library: MailLibrary,
  now: number,
): { library: MailLibrary; due: readonly Message[] } {
  const due = library.messages.filter(({ remind }) => remind !== null && remind <= now);
  if (due.length === 0) return { library, due };
  const next = changeMessages(
    library,
    due.map(({ id }) => id),
    (message) => ({ remind: null, reminded: message.remind, read: false }),
  );
  return { library: next, due };
}

export const flagged = (
  library: MailLibrary,
  ids: Iterable<string>,
  flag: Flag | null,
): MailLibrary => changeMessages(library, ids, () => ({ flag }));
