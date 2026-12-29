/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { MailBodies, MailServer, Outgoing } from '../../programs/mail/host.js';
import type { Incoming } from '../../programs/mail/library/change.js';
import { plainAddress } from '../../programs/mail/library/people.js';
import { topicOf } from '../../programs/mail/library/sort.js';
import type { Account, Address } from '../../programs/mail/library/types.js';
import { incomingOf, LATER, PEOPLE } from '../../programs/mail/samples/index.js';
import { newId } from '../../programs/notes/text/types.js';

interface Waiting {
  readonly at: number;
  readonly mail: Incoming;
}
interface Kept {
  readonly begun: number;
  readonly waiting: readonly Waiting[];
}

const FIRST = 75_000;
const ANSWER = 25_000;
const ANSWERS = [
  'Thank you! I will read it tonight and write back.',
  'Sounds good to me. Shall we say Thursday?',
  'Got it. That is the best news of the day.',
];

export interface PageServerOptions {
  readonly keep: StorePort;
  readonly bodies: MailBodies;
  readonly accounts: () => readonly Account[];
  readonly now?: () => number;
}

function readKept(source: string | null, now: number): Kept {
  const first = {
    begun: now,
    waiting: LATER.map((letter, at) => ({
      at: now + FIRST * (at + 1),
      mail: incomingOf(letter, now),
    })),
  };
  if (source === null) return first;
  try {
    const kept: Partial<Kept> = JSON.parse(source);
    return typeof kept.begun === 'number' && Array.isArray(kept.waiting)
      ? { begun: kept.begun, waiting: kept.waiting }
      : first;
  } catch {
    return first;
  }
}

/**
 * The post of a browser, where there is no other: letters between the accounts of the page arrive,
 * and the people of the examples answer. Nothing leaves the page.
 */
export function serverOnPage({
  keep,
  bodies,
  accounts,
  now = Date.now,
}: PageServerOptions): MailServer {
  let kept = readKept(keep.load(), now());
  const watches = new Map<string, () => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const put = (waiting: readonly Waiting[]): void => {
    kept = { ...kept, waiting };
    keep.save(JSON.stringify(kept));
  };
  const ring = (at: number, account: string): void => {
    const timer = setTimeout(
      () => {
        timers.delete(timer);
        watches.get(account)?.();
      },
      Math.max(0, at - now()) + 20,
    );
    timers.add(timer);
  };
  const bring = (at: number, mail: Incoming): void => {
    put([...kept.waiting, { at, mail }]);
    ring(at, mail.account);
  };
  const deliver = async ({ message, body, files }: Outgoing, account: Account): Promise<void> => {
    const id = newId();
    for (const file of files) await bodies.putFile(id, file.id, file.bytes);
    const { thread: _thread, category: _category, excerpt: _excerpt, ...rest } = message;
    bring(now(), {
      ...rest,
      id,
      account: account.id,
      mailbox: `${account.id}/inbox`,
      // Who else got it in secret is told to nobody.
      bcc: [],
      read: false,
      flag: null,
      answered: false,
      forwarded: false,
      body,
    });
  };
  const answer = ({ message, account }: Outgoing, person: Address): void => {
    const at = now() + ANSWER;
    const [first = ''] = ANSWERS;
    const text = ANSWERS[message.subject.length % ANSWERS.length] ?? first;
    const host = person.address.split('@')[1] ?? '';
    const id = newId();
    bring(at, {
      id,
      account: account.id,
      mailbox: `${account.id}/inbox`,
      from: person,
      to: [message.from],
      cc: [],
      bcc: [],
      reply: [],
      subject: `Re: ${topicOf(message.subject)}`,
      at,
      read: false,
      flag: null,
      answered: false,
      forwarded: false,
      attachments: [],
      name: `<${id}@${host}>`,
      after: [...message.after, message.name],
      leave: null,
      remind: null,
      reminded: null,
      due: null,
      settled: false,
      remote: null,
      body: { text: `${text}\n\n${person.name}`, html: null },
    });
  };
  return {
    fetch: async (account, _library, progress, signal) => {
      const due = kept.waiting.filter(({ at, mail }) => at <= now() && mail.account === account.id);
      if (due.length > 0) {
        progress({ said: 'Checking for Mail…', account: account.id, part: 0.5 });
        await new Promise((done) => setTimeout(done, 300));
      }
      if (signal.aborted) return { incoming: [], changed: [], gone: [] };
      put(kept.waiting.filter((one) => !due.includes(one)));
      return { incoming: due.map(({ mail }) => mail), changed: [], gone: [] };
    },
    send: async (letter) => {
      await new Promise((done) => setTimeout(done, 400));
      const { to, cc, bcc } = letter.message;
      const people = new Map([...to, ...cc, ...bcc].map((one) => [plainAddress(one.address), one]));
      for (const account of accounts())
        if ([account.address, ...account.aliases].some((one) => people.has(plainAddress(one))))
          await deliver(letter, account);
      const known = Object.values(PEOPLE).find(({ address }) => people.has(address));
      if (known) answer(letter, known);
    },
    watch: (account, news) => {
      watches.set(account.id, news);
      for (const { at, mail } of kept.waiting)
        if (mail.account === account.id) ring(at, account.id);
      return () => {
        watches.delete(account.id);
      };
    },
  };
}
