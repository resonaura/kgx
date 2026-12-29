/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, begin, bySubject, kept, letter } from './given.js';
import { FakeImap } from './imap.js';

const SEEN = String.raw`\Seen`;
let ends: (() => void)[] = [];
afterEach(() => {
  for (const end of ends) end();
  ends = [];
});
const open = async (server: FakeImap, keep = kept()) => {
  const all = await begin({ dial: server.dial }, { keep });
  ends.push(all.stop);
  return all;
};
const soon = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 20 });
const MIXED = `MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="one"

--one
Content-Type: multipart/alternative; boundary="two"

--two
Content-Type: text/plain; charset=koi8-r
Content-Transfer-Encoding: quoted-printable

=F0=D2=C9=D7=C5=D4!
--two
Content-Type: text/html; charset=utf-8
Content-Transfer-Encoding: base64

${Buffer.from('<p>Привет!</p>').toString('base64')}
--two--
--one
Content-Type: application/pdf; name="plan.pdf"
Content-Disposition: attachment; filename*=utf-8''%D0%BF%D0%BB%D0%B0%D0%BD.pdf
Content-Transfer-Encoding: base64

JVBERi0=
--one--`;

describe('mail over IMAP', () => {
  it('brings mailboxes, letters, their texts in any letters, and files when they are asked for', async () => {
    const server = new FakeImap();
    server.box('Work/Plans');
    server.box('Work');
    server.box('&BCIENQRBBEI-');
    server.put('INBOX', letter('a', '=?utf-8?B?0J/Qu9Cw0L0=?=', MIXED, ''), SEEN);
    server.put(
      'INBOX',
      letter('b', 'Lunch'),
      String.raw`\Flagged`,
      '$MailFlagBit0',
      '$MailFlagBit1',
    );
    const { session, bodies } = await open(server);
    await soon(() => expect(session.library.messages).toHaveLength(2));
    const plan = bySubject(session, 'План');
    expect(plan).toMatchObject({ read: true, mailbox: 'home/inbox', from: { name: 'Ann Lee' } });
    expect(bodies.get(plan.id)).toEqual({ text: 'Привет!', html: '<p>Привет!</p>' });
    const [file] = plan.attachments;
    expect(file).toMatchObject({ name: 'план.pdf', type: 'application/pdf', inside: null });
    expect(Buffer.from((await session.bytes(plan, file!)) ?? []).toString()).toBe('%PDF-');
    // Three bits together are the fourth colour, as other programs have it.
    expect(bySubject(session, 'Lunch')).toMatchObject({ read: false, flag: 'green' });
    const names = session.library.mailboxes.filter(({ role }) => role === null);
    expect(names.map(({ name, parent }) => [name, parent])).toEqual([
      ['Plans', 'home/=Work'],
      ['Work', null],
      ['Тест', null],
    ]);
  });

  it('tells the server what the person did, and only that', async () => {
    const server = new FakeImap();
    for (const name of ['a', 'b', 'c']) server.put('INBOX', letter(name, name));
    const { session } = await open(server);
    await soon(() => expect(session.library.messages).toHaveLength(3));
    const [a, b, c] = ['a', 'b', 'c'].map((name) => bySubject(session, name));
    session.mark([a!.id], true);
    session.flag([a!.id], 'purple');
    session.move([b!.id], 'home/archive');
    session.trash([c!.id]);
    await soon(() => {
      expect([...server.in('INBOX')[0]!.flags].toSorted()).toEqual(
        ['$MailFlagBit0', '$MailFlagBit2', String.raw`\Flagged`, SEEN].toSorted(),
      );
      expect(server.in('Archive')).toHaveLength(1);
      expect(server.in('Trash')).toHaveLength(1);
    });
    await soon(() => expect(session.view.state().activity).toEqual([]));
    session.forget([c!.id]);
    await soon(() => expect(server.in('Trash')).toEqual([]));
    await soon(() => expect(session.view.state().activity).toEqual([]));
    await session.fetcher.all();
    expect(session.library.messages.map(({ id }) => id).toSorted()).toEqual(
      [a!.id, b!.id].toSorted(),
    );
    const count = server.said.filter((line) => line.includes('STORE')).length;
    await session.fetcher.all();
    expect(server.said.filter((line) => line.includes('STORE'))).toHaveLength(count);
  });

  it('follows what was done elsewhere, and knows a letter that was moved there', async () => {
    const server = new FakeImap();
    const inbox = server.boxes.get('INBOX')!;
    const one = server.put('INBOX', letter('a', 'a'));
    server.put('INBOX', letter('b', 'b'));
    server.put('INBOX', letter('c', 'c'));
    const { session } = await open(server);
    await soon(() => expect(session.library.messages).toHaveLength(3));
    const before = bySubject(session, 'b');
    one.flags.add(SEEN);
    const [, moved] = inbox.messages;
    inbox.messages = [one];
    server.put('Sent', moved!.raw, SEEN);
    await session.fetcher.all();
    expect(session.library.messages.map(({ subject }) => subject).toSorted()).toEqual(['a', 'b']);
    expect(bySubject(session, 'a').read).toBe(true);
    expect(bySubject(session, 'b')).toMatchObject({
      id: before.id,
      mailbox: 'home/sent',
      read: true,
    });
  });

  it('hears of a new letter at once', async () => {
    const server = new FakeImap();
    const { session } = await open(server);
    await soon(() => expect(server.said).toContain('IDLE'));
    server.put('INBOX', letter('new', 'Just now'));
    await soon(() => expect(bySubject(session, 'Just now').read).toBe(false));
  });

  it('makes, renames and removes mailboxes there', async () => {
    const server = new FakeImap({ abilities: 'IMAP4rev1 AUTH=PLAIN' });
    server.put('INBOX', letter('a', 'a'));
    const { session } = await open(server);
    await soon(() => expect(session.library.messages).toHaveLength(1));
    session.office.folder(null, 'home', 'Дом');
    const made = session.library.mailboxes.find(({ name }) => name === 'Дом')!;
    session.move([bySubject(session, 'a').id], made.id);
    await soon(() =>
      expect(server.in('&BBQEPgQ8-').map(({ raw }) => raw.includes('This is a'))).toEqual([true]),
    );
    await soon(() => expect(session.library.mailboxes.at(-1)?.id).toBe('home/=&BBQEPgQ8-'));
    session.office.folder('home/=&BBQEPgQ8-', 'home', 'House');
    await soon(() => expect(server.boxes.has('House')).toBe(true));
    await soon(() => expect(bySubject(session, 'a').mailbox).toBe('home/=House'));
    session.office.removeFolder('home/=House');
    await soon(() => expect(server.boxes.has('House')).toBe(false));
    expect(server.in('Trash').filter(({ flags }) => !flags.has(String.raw`\Deleted`))).toHaveLength(
      1,
    );
    // A server without UIDPLUS would throw away what others have marked, so nothing is asked of it.
    expect(server.said.some((line) => /^(?:UID )?EXPUNGE/.test(line))).toBe(false);
  });

  it('keeps for the server what was done while it could not be reached', async () => {
    const server = new FakeImap();
    server.put('Trash', letter('a', 'a'), SEEN);
    const keep = kept();
    const { session, stop } = await open(server, keep);
    await soon(() => expect(session.library.messages).toHaveLength(1));
    await soon(() => expect(session.view.state().activity).toEqual([]));
    stop();
    session.fetcher.start()();
    const { serve } = { serve: server.dial.open };
    Object.assign(server.dial, { open: () => Promise.reject(new Error('No network.')) });
    const again = session.start();
    session.forget([bySubject(session, 'a').id]);
    await soon(() => expect(session.view.state().trouble).not.toBeNull());
    expect(JSON.parse(keep.load() ?? '{}')).toMatchObject({ home: { gone: [{ box: 'Trash' }] } });
    Object.assign(server.dial, { open: serve });
    await session.fetcher.all();
    expect(server.in('Trash')).toEqual([]);
    expect(session.library.messages).toEqual([]);
    again();
  });

  it('says why a server does not let the person in', async () => {
    const server = new FakeImap();
    const { post } = await open(server);
    await expect(post.check(account, 'wrong')).rejects.toThrow('Wrong name or password');
    expect(server.said.some((line) => line.startsWith('AUTHENTICATE PLAIN '))).toBe(true);
  });

  it('gives colours up where the server knows only one flag', async () => {
    const server = new FakeImap({ keywords: false });
    server.put('INBOX', letter('a', 'a'));
    const { session } = await open(server);
    await soon(() => expect(session.library.messages).toHaveLength(1));
    session.flag([bySubject(session, 'a').id], 'blue');
    await soon(() => expect([...server.in('INBOX')[0]!.flags]).toEqual([String.raw`\Flagged`]));
    await session.fetcher.all();
    expect(bySubject(session, 'a').flag).toBe('blue');
  });
});
