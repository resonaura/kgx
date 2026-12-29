/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Address, Account, MailLibrary, Message } from './types.js';
import { ownAddresses, plainAddress, together } from './people.js';
import { topicOf } from './sort.js';

export type Way = 'answer' | 'all' | 'forward';

/** Where the answer goes. An answer to one's own letter goes to those that it went to. */
export function answerTo(
  library: MailLibrary,
  message: Message,
  way: Way,
): { readonly to: readonly Address[]; readonly cc: readonly Address[] } {
  if (way === 'forward') return { to: [], cc: [] };
  const own = ownAddresses(library);
  const others = (people: readonly Address[]): readonly Address[] =>
    people.filter(({ address }) => !own.has(plainAddress(address)));
  const mine = own.has(plainAddress(message.from.address));
  const back = message.reply.length > 0 ? message.reply : [message.from];
  const to = mine ? message.to : back;
  if (way === 'answer') return { to, cc: [] };
  const all = together(to, mine ? [] : others(message.to));
  const there = new Set(all.map(({ address }) => plainAddress(address)));
  return {
    to: all,
    cc: others(message.cc).filter(({ address }) => !there.has(plainAddress(address))),
  };
}

export function answerSubject(subject: string, way: Way): string {
  const sign = way === 'forward' ? 'Fwd: ' : 'Re: ';
  return subject.toLowerCase().startsWith(sign.toLowerCase())
    ? subject
    : `${sign}${topicOf(subject)}`;
}

/** The account that a message came to: its own, or the one that it was sent to. */
export function accountOf(library: MailLibrary, message: Message | null): Account | undefined {
  const { accounts, preferences } = library;
  const on = accounts.filter(({ on: used }) => used);
  return (
    on.find(({ id }) => id === message?.account) ??
    on.find(({ id }) => id === preferences.account) ??
    on[0]
  );
}

const ID = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** A `Message-ID` that nobody else has. It tells nothing but the host of the address. */
export function newName(address: string): string {
  const random = crypto.getRandomValues(new Uint8Array(20));
  const name = Array.from(random, (byte) => ID[byte % ID.length]).join('');
  return `<${name}@${address.split('@')[1] ?? 'localhost'}>`;
}
