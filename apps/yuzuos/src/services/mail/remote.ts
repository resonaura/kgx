/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MailFlag, MailLibrary, MailMessage } from '@kgx/desktop/programs';

/** Where a message is on its server, and how it was there when it was last seen. */
export interface Remote {
  readonly account: string;
  /** The path of the mailbox, or its id where the server has ids. */
  readonly box: string;
  /** Numbers of messages count only as long as this is the same. */
  readonly era: string;
  /** Empty where only its name is known. */
  readonly id: string;
  /** `S` for read, `A` answered, `W` forwarded, and `F` with a number for a colour. */
  readonly flags: string;
}

export const writeRemote = ({ account, box, era, id, flags }: Remote): string =>
  JSON.stringify([account, box, era, id, flags]);
export function readRemote(text: string | null): Remote | null {
  if (text === null) return null;
  try {
    const all: unknown = JSON.parse(text);
    if (!Array.isArray(all) || all.length !== 5 || all.some((one) => typeof one !== 'string'))
      return null;
    const [account, box, era, id, flags]: string[] = all;
    return {
      account: account ?? '',
      box: box ?? '',
      era: era ?? '',
      id: id ?? '',
      flags: flags ?? '',
    };
  } catch {
    return null;
  }
}
/** The same place, however the message is flagged there. */
export const placeKey = ({ account, box, era, id }: Omit<Remote, 'flags'>): string =>
  JSON.stringify([account, box, era, id]);

/** The colours that other programs have for the same three bits. */
const COLORS: readonly MailFlag[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'];
/** What a server says of a flag without a colour. */
export const NO_COLOR = 'F?';

type Look = Pick<MailMessage, 'read' | 'flag' | 'answered' | 'forwarded'>;
export const flagsOf = ({ read, flag, answered, forwarded }: Look): string =>
  `${read ? 'S' : ''}${answered ? 'A' : ''}${forwarded ? 'W' : ''}${flag ? `F${COLORS.indexOf(flag)}` : ''}`;
export function lookOf(flags: string, before: MailFlag | null = null): Look {
  const [, color] = /F(.)/.exec(flags) ?? [];
  const flag = color === undefined ? null : (COLORS[Number(color)] ?? before ?? 'red');
  return {
    read: flags.includes('S'),
    answered: flags.includes('A'),
    forwarded: flags.includes('W'),
    flag,
  };
}
/** Servers that know no colours do not say that one has changed. */
export const sameFlags = (one: string, other: string): boolean => {
  const plain = (flags: string): string => flags.replace(/F./, 'F');
  return one.includes(NO_COLOR) || other.includes(NO_COLOR)
    ? plain(one) === plain(other)
    : one === other;
};

const KEYWORDS: readonly string[] = ['$MailFlagBit0', '$MailFlagBit1', '$MailFlagBit2'];
/** The words that a server has for these flags: `\Seen $MailFlagBit1`. */
export function keywordsOf(flags: string, colors: boolean): readonly string[] {
  const [, color] = /F(\d)/.exec(flags) ?? [];
  const bits = colors && color !== undefined ? Number(color) : 0;
  return [
    ...(flags.includes('S') ? [String.raw`\Seen`] : []),
    ...(flags.includes('A') ? [String.raw`\Answered`] : []),
    ...(flags.includes('W') && colors ? ['$Forwarded'] : []),
    ...(flags.includes('F') ? [String.raw`\Flagged`] : []),
    ...KEYWORDS.filter((_, bit) => (bits >> bit) & 1),
  ];
}
export function flagsFrom(words: readonly string[], colors: boolean): string {
  const there = new Set(words.map((word) => word.toLowerCase().replace(/^\\/, '')));
  const bits = KEYWORDS.reduce(
    (sum, word, bit) => sum + (there.has(word.toLowerCase()) ? 1 << bit : 0),
    0,
  );
  const color = colors ? `F${Math.min(bits, 6)}` : NO_COLOR;
  return `${there.has('seen') ? 'S' : ''}${there.has('answered') ? 'A' : ''}${
    there.has('$forwarded') || there.has('forwarded') ? 'W' : ''
  }${there.has('flagged') ? color : ''}`;
}

/** A letter that is written here, or that waits to go out, is nothing for the server yet. */
const isOwn = (library: MailLibrary, { mailbox, due }: MailMessage): boolean =>
  due !== null || library.mailboxes.find(({ id }) => id === mailbox)?.role === 'drafts';

/** Whether the server has something to learn of this message. */
export function differs(
  library: MailLibrary,
  message: MailMessage,
  boxOf: (id: string) => string | undefined,
): boolean {
  const remote = readRemote(message.remote);
  if (remote === null) return !isOwn(library, message);
  return (
    remote.account !== message.account ||
    boxOf(message.mailbox) !== remote.box ||
    !sameFlags(flagsOf(message), remote.flags)
  );
}
export { isOwn };
