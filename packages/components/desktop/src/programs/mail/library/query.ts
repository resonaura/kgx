/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ownAddresses, plainAddress } from './people.js';
import type { Address, Condition, Filter, MailLibrary, Message } from './types.js';

const DAY = 86_400_000;
const plain = (text: string): string =>
  text.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase();

const spell = (people: readonly Address[]): string =>
  people.map(({ name, address }) => `${name} ${address}`).join('\n');

export const isVip = ({ vips }: Pick<MailLibrary, 'vips'>, { address }: Address): boolean =>
  vips.some((one) => plainAddress(one.address) === plainAddress(address));

/** Attachments that a person would look for, not the pictures inside of the text. */
export const files = ({ attachments }: Pick<Message, 'attachments'>): Message['attachments'] =>
  attachments.filter(({ inside }) => inside === null);

function textsOf(
  message: Message,
  { what }: Condition,
  body: string | undefined,
): readonly string[] {
  switch (what) {
    case 'from':
      return [message.from.name, message.from.address, spell([message.from])];
    case 'to':
      return [...message.to, ...message.cc, ...message.bcc].flatMap((one) => [
        one.name,
        one.address,
        spell([one]),
      ]);
    case 'subject':
      return [message.subject];
    case 'account':
      return [message.account];
    case 'category':
      return [message.category];
    default:
      return [message.subject, spell([message.from, ...message.to]), body ?? message.excerpt];
  }
}

/** Whether a condition of a rule or of a smart mailbox is met. `body` is given where it is known. */
export function meets(
  library: MailLibrary,
  message: Message,
  condition: Condition,
  now: number,
  body?: string,
): boolean {
  const { what, how, value } = condition;
  const yes = how !== 'not' && how !== 'lacks';
  switch (what) {
    case 'attachment':
      return files(message).length > 0 === yes;
    case 'unread':
      return !message.read === yes;
    case 'answered':
      return message.answered === yes;
    case 'vip':
      return isVip(library, message.from) === yes;
    case 'flagged':
      return (value === '' ? message.flag !== null : message.flag === value) === yes;
    case 'date': {
      const span = Math.max(0, Number(value) || 0) * DAY;
      return how === 'older' ? message.at < now - span : message.at >= now - span;
    }
    default:
  }
  const wanted = plain(value.trim());
  if (wanted === '') return !yes;
  const texts = textsOf(message, condition, body).map(plain);
  switch (how) {
    case 'has':
      return texts.some((text) => text.includes(wanted));
    case 'lacks':
      return !texts.some((text) => text.includes(wanted));
    case 'is':
      return texts.includes(wanted);
    case 'not':
      return !texts.includes(wanted);
    case 'starts':
      return texts.some((text) => text.startsWith(wanted));
    case 'ends':
      return texts.some((text) => text.endsWith(wanted));
    default:
      return false;
  }
}

export function meetsAll(
  library: MailLibrary,
  message: Message,
  { all, when }: { readonly all: boolean; readonly when: readonly Condition[] },
  now: number,
  body?: string,
): boolean {
  if (when.length === 0) return false;
  const one = (condition: Condition): boolean => meets(library, message, condition, now, body);
  return all ? when.every(one) : when.some(one);
}

/** What the person looks for: chosen tokens, and letters that are still typed. */
export interface Query {
  readonly tokens: readonly Condition[];
  readonly text: string;
}
export const NO_QUERY: Query = { tokens: [], text: '' };
export const asks = ({ tokens, text }: Query): boolean => tokens.length > 0 || text.trim() !== '';

/** `within` are the ids of messages that have the words in their text, which is kept elsewhere. */
export function answers(
  library: MailLibrary,
  message: Message,
  { tokens, text }: Query,
  now: number,
  within: ReadonlySet<string> = new Set(),
): boolean {
  if (!tokens.every((token) => meets(library, message, token, now))) return false;
  if (within.has(message.id)) return true;
  return plain(text)
    .split(/\s+/)
    .filter(Boolean)
    .every((value) => {
      if (meets(library, message, { what: 'text', how: 'has', value }, now)) return true;
      return files(message).some(({ name }) => plain(name).includes(value));
    });
}

export function passes(
  library: MailLibrary,
  message: Message,
  filters: readonly Filter[],
  now: number,
): boolean {
  const own = ownAddresses(library);
  const mine = (people: readonly Address[]): boolean =>
    people.some(({ address }) => own.has(plainAddress(address)));
  return filters.every((filter) => {
    switch (filter) {
      case 'unread':
        return !message.read;
      case 'flagged':
        return message.flag !== null;
      case 'me':
        return mine(message.to);
      case 'cc':
        return mine(message.cc);
      case 'attachment':
        return files(message).length > 0;
      case 'vip':
        return isVip(library, message.from);
      case 'today':
        return message.at >= new Date(now).setHours(0, 0, 0, 0);
    }
  });
}
