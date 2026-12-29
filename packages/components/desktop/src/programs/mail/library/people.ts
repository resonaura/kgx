/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Address, MailLibrary } from './types.js';

export const isAddress = (text: string): boolean => /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(text.trim());

/** Addresses are the same however their letters are. */
export const plainAddress = (address: string): string => address.trim().toLowerCase();
export const sameAddress = (one: string, other: string): boolean =>
  plainAddress(one) === plainAddress(other);

/** Reads `Ann Lee <ann@example.org>, "Lee, Bo" <bo@example.org>; cy@example.org`. */
export function readAddresses(text: string): readonly Address[] {
  const parts: string[] = [];
  let part = '';
  let quoted = false;
  for (const sign of text) {
    if (sign === '"') quoted = !quoted;
    if (!quoted && (sign === ',' || sign === ';' || sign === '\n')) {
      parts.push(part);
      part = '';
    } else part += sign;
  }
  parts.push(part);
  return parts.flatMap((one): readonly Address[] => {
    const both = /^(.*?)<([^<>]+)>\s*$/s.exec(one.trim());
    const address = (both?.[2] ?? one).trim();
    if (!isAddress(address)) return [];
    const name = (both?.[1] ?? '').trim().replace(/^"(.*)"$/s, '$1');
    return [{ name: name.replaceAll(/\\(.)/g, '$1').trim(), address }];
  });
}

export function writeAddress({ name, address }: Address): string {
  if (name === '') return address;
  const plain = /^[\p{L}\p{N} .'_-]+$/u.test(name);
  return `${plain ? name : `"${name.replaceAll(/["\\]/g, String.raw`\$&`)}"`} <${address}>`;
}

/** What a person is called where there is little place. */
export const shownName = ({ name, address }: Address): string => name || address;

export function firstNameOf({ name, address }: Address): string {
  const [last = '', first] = name.split(',');
  return (first?.trim() || last.split(/\s+/)[0]) ?? address;
}

/** Everyone once, as they were first named. */
export function together(...lists: readonly (readonly Address[])[]): readonly Address[] {
  const seen = new Set<string>();
  return lists.flat().filter(({ address }) => {
    const key = plainAddress(address);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** All addresses at which the person gets mail. */
export const ownAddresses = ({ accounts }: Pick<MailLibrary, 'accounts'>): ReadonlySet<string> =>
  new Set(accounts.flatMap(({ address, aliases }) => [address, ...aliases].map(plainAddress)));

/** Those who may be meant by the first letters of a name or an address, the likeliest first. */
export function peopleLike(
  library: Pick<MailLibrary, 'known' | 'vips' | 'messages'>,
  typed: string,
  without: readonly Address[] = [],
  most = 6,
): readonly Address[] {
  const wanted = typed.trim().toLowerCase();
  if (wanted === '') return [];
  const out = new Set(without.map(({ address }) => plainAddress(address)));
  const all = together(
    library.known,
    library.vips,
    library.messages.map(({ from }) => from),
  );
  const place = ({ name, address }: Address): number => {
    const [low, mail] = [name.toLowerCase(), address.toLowerCase()];
    if (low.startsWith(wanted) || mail.startsWith(wanted)) return 0;
    if (low.split(/[\s,.-]+/).some((word) => word.startsWith(wanted))) return 1;
    return mail.includes(wanted) || low.includes(wanted) ? 2 : 3;
  };
  return all
    .filter((one) => !out.has(plainAddress(one.address)))
    .map((one) => ({ one, at: place(one) }))
    .filter(({ at }) => at < 3)
    .toSorted((a, b) => a.at - b.at)
    .slice(0, most)
    .map(({ one }) => one);
}

export interface LetterWish {
  readonly to: readonly Address[];
  readonly cc: readonly Address[];
  readonly bcc: readonly Address[];
  readonly subject: string;
  readonly text: string;
}
const plainWord = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
/** Reads `mailto:ann@example.org?subject=Hello`. Only what is safe in a letter is taken. */
export function readMailto(link: string): LetterWish | null {
  const found = /^mailto:([^?#]*)(?:\?([^#]*))?/i.exec(link.trim());
  if (!found) return null;
  // A plus is a plus here, and no space.
  const wishes = (found[2] ?? '').split('&').map((one) => {
    const [name = '', ...rest] = one.split('=');
    return [plainWord(name).toLowerCase(), plainWord(rest.join('='))] as const;
  });
  const all = (name: string): readonly string[] =>
    wishes.filter(([one]) => one === name).map(([, value]) => value);
  const people = (texts: readonly string[]): readonly Address[] => texts.flatMap(readAddresses);
  return {
    to: people([...(found[1] ?? '').split(',').map(plainWord), ...all('to')]),
    cc: people(all('cc')),
    bcc: people(all('bcc')),
    subject: (all('subject')[0] ?? '').replaceAll(/\s+/g, ' ').trim(),
    text: all('body').join('\n').replaceAll('\r\n', '\n'),
  };
}
