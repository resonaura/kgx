/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  arrive,
  markJunk,
  sortSender,
  wake,
  type Incoming,
} from '../../src/programs/mail/library/change.js';
import { peopleLike, readAddresses, writeAddress } from '../../src/programs/mail/library/people.js';
import { readMail } from '../../src/programs/mail/library/read.js';
import { categoryOf, topicOf } from '../../src/programs/mail/library/sort.js';
import type { MailLibrary, Message, Rule } from '../../src/programs/mail/library/types.js';
import {
  conversation,
  countIn,
  messagesIn,
  rowsIn,
  unanswered,
} from '../../src/programs/mail/library/view.js';
import { HOUR, library, message, NOW } from './given.js';

const incoming = (id: string, text: string, more: Partial<Message> = {}): Incoming => {
  const { thread: _, category: __, excerpt: ___, ...rest } = message(id, { read: false, ...more });
  return { ...rest, body: { text, html: null } };
};
const at = (given: MailLibrary, place: string): MailLibrary => ({
  ...given,
  preferences: { ...given.preferences, place, category: 'all' },
});
const rule = (more: Partial<Rule>): Rule => ({
  id: 'r',
  name: 'Plans',
  on: true,
  all: true,
  when: [{ what: 'subject', how: 'has', value: 'plan' }],
  deeds: [],
  ...more,
});

describe('people', () => {
  it('reads and writes addresses with commas and quotes in names', () => {
    const people = readAddresses(
      'Ann <ann@example.org>, "Lee, Bo" <bo@example.org>; cy@example.org, x',
    );
    expect(people).toEqual([
      { name: 'Ann', address: 'ann@example.org' },
      { name: 'Lee, Bo', address: 'bo@example.org' },
      { name: '', address: 'cy@example.org' },
    ]);
    expect(people.map(writeAddress).join(', ')).toBe(
      'Ann <ann@example.org>, "Lee, Bo" <bo@example.org>, cy@example.org',
    );
  });

  it('finds people by the first letters, without those that are there', () => {
    const given = library([message('a')], {
      known: [{ name: 'Leo Ann', address: 'leo@example.org' }],
    });
    expect(peopleLike(given, 'ann').map(({ address }) => address)).toEqual([
      'ann@example.org',
      'leo@example.org',
    ]);
    expect(peopleLike(given, 'ann', [{ name: '', address: 'ANN@example.org' }])).toHaveLength(1);
  });
});

describe('what comes', () => {
  it('joins answers by their names, and by the subject where these are missing', () => {
    const start = library([message('a', { thread: 't', subject: 'Trip' })]);
    const { library: next } = arrive(
      start,
      [
        incoming('b', 'Yes', { subject: 'Re: Trip', after: ['<a@example.org>'] }),
        incoming('c', 'And?', { subject: 'Ответ: Trip', name: '' }),
        incoming('d', 'Other', { subject: 'Trip' }),
      ],
      NOW,
    );
    const thread = (id: string): string | undefined =>
      next.messages.find((one) => one.id === id)?.thread;
    expect(thread('b')).toBe('t');
    expect(thread('c')).toBe('t');
    expect(thread('d')).not.toBe('t');
    expect(topicOf('Re[2]: Fwd: AW: Trip')).toBe('Trip');
  });

  it('lets rules move, flag and send on, and stops where told', () => {
    const given = library([], {
      rules: [
        rule({
          deeds: [
            { do: 'move', value: 'work/plans' },
            { do: 'flag', value: 'green' },
            { do: 'forward', value: 'bo@example.org' },
            { do: 'stop', value: '' },
          ],
        }),
        rule({ id: 'q', deeds: [{ do: 'trash', value: '' }] }),
      ],
    });
    const {
      library: next,
      forward,
      fresh,
    } = arrive(
      given,
      [incoming('a', '', { subject: 'The plan' }), incoming('b', '', { subject: 'Lunch' })],
      NOW,
    );
    expect(next.messages.find(({ id }) => id === 'a')).toMatchObject({
      mailbox: 'work/plans',
      account: 'work',
      flag: 'green',
    });
    expect(next.messages.find(({ id }) => id === 'b')?.mailbox).toBe('home/inbox');
    expect(forward).toEqual([{ message: 'a', to: 'bo@example.org' }]);
    expect(fresh).toHaveLength(2);
  });

  it('takes the same message once', () => {
    const { library: once } = arrive(library([]), [incoming('a', 'x')], NOW);
    expect(arrive(once, [incoming('a', 'x')], NOW).library).toBe(once);
  });

  it('learns what is junk, but trusts the known', () => {
    const bad = (id: string): Message =>
      message(id, {
        from: { name: 'Lucky', address: `win@prize.example` },
        subject: 'Claim lottery prize winner',
        excerpt: 'million jackpot urgent transfer',
      });
    let given = library([bad('a'), bad('b'), bad('c')]);
    given = markJunk(given, ['a', 'b', 'c'], true);
    expect(messagesIn(given, 'all:junk', NOW)).toHaveLength(3);
    const again = incoming('d', 'million jackpot urgent transfer', {
      from: { name: '', address: 'other@prize.example' },
      subject: 'Lottery prize winner',
    });
    const box = (one: MailLibrary): string | undefined =>
      arrive(one, [again], NOW).library.messages.find(({ id }) => id === 'd')?.mailbox;
    expect(box(given)).toBe('home/junk');
    expect(box({ ...given, known: [again.from] })).toBe('home/inbox');
    expect(box({ ...given, preferences: { ...given.preferences, junk: false } })).toBe(
      'home/inbox',
    );
  });

  it('sorts mail by what it is for', () => {
    const none = library([]);
    const sort = (address: string, subject: string, leave: string | null = 'https://x.example') =>
      categoryOf({ from: { name: '', address }, subject, excerpt: '', leave }, none);
    expect(sort('ann@example.org', 'Your order', null)).toBe('primary');
    expect(sort('shop@example.org', 'Your order has shipped')).toBe('transactions');
    expect(sort('shop@example.org', 'Скидка до 40% на всё')).toBe('promotions');
    expect(sort('news@example.org', 'This week in maps')).toBe('updates');
    const own = sortSender(library([message('a')]), 'Ann@example.org', 'updates');
    expect(own.messages[0]?.category).toBe('updates');
  });
});

describe('places', () => {
  it('hides what waits for its time and brings it back on top', () => {
    const given = at(
      library([
        message('new', { at: NOW }),
        message('old', { at: NOW - 9 * HOUR, remind: NOW + HOUR }),
      ]),
      'inbox',
    );
    expect(rowsIn(given, NOW).map(({ id }) => id)).toEqual(['new']);
    expect(countIn(given, 'remind', NOW)).toBe(1);
    const { library: later, due } = wake(given, NOW + 2 * HOUR);
    expect(due).toHaveLength(1);
    expect(rowsIn(later, NOW + 2 * HOUR).map(({ id }) => id)).toEqual(['old', 'new']);
    expect(later.messages.find(({ id }) => id === 'old')?.read).toBe(false);
  });

  it('gathers conversations and shows the whole of one', () => {
    const given = at(
      library([
        message('a', { thread: 't', at: 1, read: false }),
        message('b', { thread: 't', at: 2, mailbox: 'home/sent' }),
        message('c', { thread: 't', at: 3 }),
        message('d', { thread: 't', at: 4, mailbox: 'home/trash' }),
      ]),
      'inbox',
    );
    const [row, ...more] = rowsIn(given, NOW);
    expect(more).toHaveLength(0);
    expect(row).toMatchObject({ id: 'c', count: 3, unread: true });
    expect(conversation(given, row!.head).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    const single = { ...given, preferences: { ...given.preferences, threads: false } };
    expect(rowsIn(single, NOW)).toHaveLength(2);
  });

  it('tells of questions that nobody answered', () => {
    const sent = { mailbox: 'home/sent', from: { name: '', address: 'robin@example.com' } };
    const to = [{ name: '', address: 'ann@example.org' }];
    const given = library([
      message('old', { ...sent, to, at: NOW - 100 * HOUR, excerpt: 'Is it so?' }),
      message('new', { ...sent, to, at: NOW - HOUR, excerpt: 'Is it so?' }),
      message('told', { ...sent, to, at: NOW - 100 * HOUR, excerpt: 'It is so.' }),
      message('q', { ...sent, to, thread: 'z', at: NOW - 100 * HOUR, excerpt: 'And?' }),
      message('answer', { thread: 'z', at: NOW - 90 * HOUR }),
    ]);
    expect(unanswered(given, NOW).map(({ id }) => id)).toEqual(['old']);
  });

  it('searches with tokens, letters without accents and names of files', () => {
    const file = { id: 'f', name: 'Résumé.pdf', type: 'application/pdf', size: 9, inside: null };
    const given = at(
      library([message('a', { attachments: [file] }), message('b', { subject: 'Resume work' })]),
      'inbox',
    );
    const look = (text: string, tokens: Parameters<typeof rowsIn>[2] extends infer Q ? Q : never) =>
      rowsIn(given, NOW, { tokens: tokens?.tokens ?? [], text }).map(({ id }) => id);
    expect(look('resume', undefined).toSorted()).toEqual(['a', 'b']);
    const attached = { what: 'attachment', how: 'is', value: '' } as const;
    expect(look('resume', { tokens: [attached], text: '' })).toEqual(['a']);
  });
});

it('reads what it wrote, and leaves out what is broken', () => {
  const given = library([message('a')], { rules: [rule({ deeds: [{ do: 'read', value: '' }] })] });
  expect(readMail(JSON.parse(JSON.stringify(given)))).toEqual(given);
  const broken = { ...given, messages: [{ id: 'x' }, 4, message('b', { mailbox: 'nowhere' })] };
  expect(readMail(broken)?.messages).toEqual([]);
  expect(readMail({ reminders: [] })).toBeNull();
});
