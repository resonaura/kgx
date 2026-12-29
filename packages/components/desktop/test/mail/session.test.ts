/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverOnPage } from '../../src/mocks/mail/server.js';
import type { MailBodies, MailHost } from '../../src/programs/mail/host.js';
import { openMail } from '../../src/programs/mail/library/store.js';
import type { Body } from '../../src/programs/mail/library/types.js';
import { firstMail, sampleBody, sampleBytes } from '../../src/programs/mail/samples/index.js';
import { MailSession } from '../../src/programs/mail/session.js';
import { insertText } from '../../src/programs/notes/text/edit.js';

const memory = () => {
  let kept: string | null = null;
  return { load: () => kept, save: (text: string) => void (kept = text) };
};

function bodiesHere(): MailBodies {
  const bodies = new Map<string, Body>();
  const files = new Map<string, Uint8Array>();
  return {
    read: async ({ id }) => bodies.get(id) ?? sampleBody(id),
    write: async (id, body) => void bodies.set(id, body),
    file: async ({ id }, file) => files.get(`${id}/${file.id}`) ?? sampleBytes(file.id),
    putFile: async (id, file, bytes) => void files.set(`${id}/${file}`, bytes),
    remove: async (ids) => {
      for (const id of ids) bodies.delete(id);
    },
    find: async () => [],
  };
}

function begin(change: Partial<MailHost> = {}) {
  const bodies = bodiesHere();
  const opened: string[] = [];
  const store = openMail(memory(), () => firstMail());
  const host: MailHost = {
    bodies,
    server: serverOnPage({ keep: memory(), bodies, accounts: () => store.state().accounts }),
    compose: (id) => void opened.push(id),
    pick: async () => [],
    save: async () => true,
    openLink: vi.fn(),
    copy: vi.fn(),
    paste: async () => null,
    picture: async () => null,
    shrink: async (file) => file,
    sound: vi.fn(),
    ...change,
  };
  const session = new MailSession(store, host);
  const stop = session.start();
  const composer = () => session.composers.get(opened.at(-1) ?? '')!;
  return { session, stop, composer, opened };
}

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 9, 14, 12) }));
afterEach(() => void vi.useRealTimers());

const box = ({ library }: MailSession, id: string): string | undefined =>
  library.messages.find((one) => one.id === id)?.mailbox;

describe('sending', () => {
  it('waits, can be stopped, and then goes out and is answered', async () => {
    const { session, stop, composer, opened } = begin();
    await session.desk.write();
    const [id = ''] = opened;
    const first = composer();
    first.type('to', 'mira@papertrail.example,');
    first.set({ subject: 'The frame' });
    first.writer.act((draft) => insertText(draft, 'I take the first one.'));
    await first.send(null);
    expect(session.view.state().leaving?.id).toBe(id);
    expect(session.composers.size).toBe(0);
    await session.post.undo();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(box(session, id)).toBe('home/drafts');
    expect(composer().writer.state().draft.blocks).toHaveLength(3);

    await composer().send(null);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(box(session, id)).toBe('home/drafts');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(box(session, id)).toBe('home/sent');
    expect(session.view.state().leaving).toBeNull();
    await vi.advanceTimersByTimeAsync(30_000);
    const answer = session.library.messages.find(({ subject }) => subject === 'Re: The frame');
    expect(answer).toMatchObject({ mailbox: 'home/inbox', read: false });
    expect(answer?.thread).toBe(session.message(id)?.thread);
    stop();
  });

  it('asks before a letter without a subject, or without the file it speaks of', async () => {
    const { session, stop, composer } = begin();
    await session.desk.write();
    const one = composer();
    await one.send(null);
    expect(one.look.state().trouble).not.toBeNull();
    one.type('to', 'leo.marsh@post.example;');
    await one.send(null);
    expect(one.look.state().ask).toBe('subject');
    one.writer.act((draft) => insertText(draft, 'The plan is attached.'));
    await one.send(null, ['subject']);
    expect(one.look.state().ask).toBe('files');
    await one.send(null, ['subject', 'files']);
    expect(session.composers.size).toBe(0);
    stop();
  });

  it('sends later at its time, and delivers between own accounts with files', async () => {
    const { session, stop, composer, opened } = begin();
    await session.desk.write([{ name: '', address: 'yuzu@studio-nord.example' }], 'To myself');
    await composer().add([{ name: 'a.txt', type: 'text/plain', bytes: new Uint8Array([1, 2]) }]);
    await composer().send(Date.now() + 3_600_000);
    session.go('later');
    expect(session.rows().map(({ id }) => id)).toEqual(opened);
    await vi.advanceTimersByTimeAsync(3_602_000);
    const got = session.library.messages.find(
      ({ subject, mailbox }) => subject === 'To myself' && mailbox === 'work/inbox',
    );
    expect(got?.attachments).toMatchObject([{ name: 'a.txt', size: 2 }]);
    expect(await session.bytes(got!, got!.attachments[0]!)).toEqual(new Uint8Array([1, 2]));
    stop();
  });

  it('keeps a letter that no server takes, and says why', async () => {
    const { session, stop, composer, opened } = begin();
    vi.spyOn(session.host.server, 'send').mockRejectedValue(new Error('No connection.'));
    await session.desk.write([{ name: '', address: 'leo@post.example' }], 'Hello');
    await composer().send(null);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(session.view.state().trouble).toMatchObject({ values: { reason: 'No connection.' } });
    expect(box(session, opened[0]!)).toBe('home/drafts');
    expect(session.message(opened[0]!)?.due).toBeGreaterThan(Date.now());
    stop();
  });
});

describe('answers', () => {
  it('goes to everyone but oneself, with the letter below and its pictures', async () => {
    const { session, stop, composer } = begin();
    await session.desk.answer(session.message('plan-3')!, 'all');
    const { to, cc, subject, quote, from } = composer().look.state();
    expect([to, cc].map((all) => all.map(({ address }) => address))).toEqual([
      ['jun@studio-nord.example', 'ines@studio-nord.example'],
      [],
    ]);
    expect([subject, from]).toEqual(['Re: Studio move: the floor plan', 'work']);
    expect(quote).toContain('Thursday at 9');
    await session.desk.answer(session.message('coast')!, 'forward');
    expect(composer().look.state()).toMatchObject({
      subject: 'Fwd: Photos from the coast',
      to: [],
    });
    expect(composer().look.state().files).toHaveLength(3);
    stop();
  });

  it('throws away an answer in which nothing was written', async () => {
    const { session, stop, composer, opened } = begin();
    await session.desk.answer(session.message('sunday')!, 'answer');
    composer().close();
    expect(session.message(opened[0]!)).toBeUndefined();
    stop();
  });
});

describe('the list', () => {
  it('reads what is opened, moves on after the trash, and undoes', () => {
    const { session, stop } = begin();
    const [first, second] = session.rows();
    session.choose(first!.id);
    expect(session.message(first!.id)?.read).toBe(true);
    session.trash(session.picked().map(({ id }) => id));
    expect(session.view.state().chosen).toEqual([second!.id]);
    session.undo();
    expect(session.rows()[0]?.id).toBe(first!.id);
    session.redo();
    expect(session.rows()[0]?.id).toBe(second!.id);
    stop();
  });

  it('reminds in time', async () => {
    const { session, stop } = begin();
    const woken: string[] = [];
    session.onWake = (all) => woken.push(...all.map(({ id }) => id));
    session.remind(['sunday'], Date.now() + 60_000);
    expect(session.rows().some(({ id }) => id === 'sunday')).toBe(false);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(woken).toEqual(['sunday']);
    expect(session.rows()[0]?.id).toBe('sunday');
    stop();
  });

  it('gets letters by itself', async () => {
    const { session, stop } = begin();
    const came: string[] = [];
    session.fetcher.onNew = (all) => came.push(...all.map(({ id }) => id));
    await vi.advanceTimersByTimeAsync(200_000);
    expect(came).toEqual(['later-tea', 'later-keys']);
    expect(session.message('later-tea')?.thread).toBe(session.message('coast')?.thread);
    stop();
  });
});
