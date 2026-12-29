/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainAddress } from './people.js';
import type { MailLibrary, Message } from './types.js';

type Words = MailLibrary['words'];
type Read = Pick<Message, 'from' | 'subject' | 'excerpt'>;

const MOST = 6000;
/** So sure it has to be, and so many messages it must have learned from. */
const SURE = 0.95;

function wordsOf({ from, subject, excerpt }: Read): ReadonlySet<string> {
  const host = plainAddress(from.address).split('@')[1] ?? '';
  const text = `${subject} ${excerpt}`.toLowerCase().match(/[\p{L}\p{N}$€£₽₴%!]{3,24}/gu) ?? [];
  return new Set([`@${host}`, ...text]);
}

/** Learns from what the person says is junk, or is not. `again` takes back what it learned before. */
export function learn(words: Words, message: Read, junk: boolean, again = false): Words {
  const next: Record<string, readonly [number, number]> = { ...words };
  for (const word of wordsOf(message)) {
    const [good, bad] = next[word] ?? [0, 0];
    next[word] = junk
      ? [Math.max(0, good - (again ? 1 : 0)), bad + 1]
      : [good + 1, Math.max(0, bad - (again ? 1 : 0))];
  }
  const all = Object.entries(next);
  if (all.length <= MOST) return next;
  // Words that were seen once tell the least.
  return Object.fromEntries(
    all.toSorted(([, a], [, b]) => b[0] + b[1] - a[0] - a[1]).slice(0, MOST * 0.8),
  );
}

/** How likely a message is junk, by its words that tell the most. */
export function junkiness(words: Words, message: Read): number {
  const signs = [...wordsOf(message)]
    .flatMap((word) => {
      const seen = words[word];
      if (!seen || seen[0] + seen[1] < 2) return [];
      const [good, bad] = seen;
      return [(bad + 0.4) / (good + bad + 0.8)];
    })
    .toSorted((a, b) => Math.abs(b - 0.5) - Math.abs(a - 0.5))
    .slice(0, 15);
  if (signs.length < 3) return 0;
  const weight = signs.reduce((sum, sign) => sum + Math.log(sign / (1 - sign)), 0);
  return 1 / (1 + Math.exp(-weight));
}

export function isJunk(library: MailLibrary, message: Read): boolean {
  const { preferences, known, vips, words, blocked } = library;
  const sender = plainAddress(message.from.address);
  if (blocked.includes(sender)) return true;
  if (!preferences.junk) return false;
  if (
    preferences.trustKnown &&
    [...known, ...vips].some((who) => plainAddress(who.address) === sender)
  )
    return false;
  return junkiness(words, message) > SURE;
}
