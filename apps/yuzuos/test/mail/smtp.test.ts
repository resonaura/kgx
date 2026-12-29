/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MailMessage } from '@kgx/desktop/programs';
import type { Dial } from '../../src/services/mail/dial.js';
import { Smtp } from '../../src/services/mail/smtp.js';
import { begin, bySubject, PASSWORD } from './given.js';
import { FakeImap, type FakeImapOptions } from './imap.js';
import { FakeSmtp } from './smtp.js';

let stop: () => void = () => undefined;
afterEach(() => stop());
const soon = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 20 });

async function servers(options: FakeImapOptions = {}) {
  const [imap, smtp] = [new FakeImap(options), new FakeSmtp()];
  const dial: Dial = {
    open: (server) => (server.port === 465 ? smtp : imap).dial.open(server),
    secure: async (line) => line,
  };
  const all = await begin({ dial });
  stop = all.stop;
  const { session } = all;
  await soon(() => expect(session.view.state().fetched).not.toBeNull());
  const write = async (more: Partial<MailMessage>): Promise<void> => {
    await session.desk.write([{ name: 'Jun', address: 'jun@example.org' }], 'Hello');
    const draft = session.library.messages.find(({ subject }) => subject === 'Hello');
    if (!draft) throw new Error('There is no draft.');
    all.bodies.set(draft.id, { text: '.\nHello\n..', html: null });
    session.put({ ...draft, name: '<hello@example.org>', due: Date.now() - 1, ...more });
    await session.post.tick(Date.now());
  };
  return { imap, smtp, write, ...all };
}

describe('mail over SMTP', () => {
  it('sends a letter as it is, to those too whom nobody sees, and keeps it at the server', async () => {
    const { imap, smtp, session, write } = await servers();
    await write({ bcc: [{ name: '', address: 'Secret@example.org' }] });
    const [sent] = smtp.got;
    expect(sent).toMatchObject({
      from: 'robin@example.org',
      to: ['jun@example.org', 'secret@example.org'],
    });
    expect(sent?.raw).toMatch(/\r\n\r\n\.\r\nHello\r\n\.\.\r\n$/);
    expect(sent?.raw).not.toMatch(/secret/i);
    // The name of the computer stays here.
    expect(smtp.said[0]).toBe('EHLO [127.0.0.1]');
    await soon(() => expect(imap.in('Sent')).toHaveLength(1));
    expect(imap.in('Sent')[0]?.raw).toContain('Bcc: Secret@example.org');
    await soon(() => expect(bySubject(session, 'Hello').remote).not.toBeNull());
    await session.fetcher.all();
    expect(imap.in('Sent')).toHaveLength(1);
    expect(session.library.messages).toHaveLength(1);
  });

  it('puts no second copy where the server keeps one by itself', async () => {
    const { imap, session, write } = await servers({
      abilities: 'IMAP4rev1 AUTH=PLAIN SASL-IR MOVE UIDPLUS X-GM-EXT-1',
    });
    await write({});
    await session.fetcher.all();
    expect(imap.in('Sent')).toEqual([]);
    imap.put('Sent', 'Message-ID: <hello@example.org>\nSubject: Hello\n\nHello');
    await session.fetcher.all();
    expect(session.library.messages).toHaveLength(1);
    expect(bySubject(session, 'Hello').remote).toContain('"Sent"');
  });

  it('keeps a letter that a server does not take, with the reason', async () => {
    const { smtp, session, write } = await servers();
    smtp.refuses = 'jun@example.org';
    await write({});
    expect(smtp.got).toEqual([]);
    expect(session.view.state().trouble).toMatchObject({
      values: { name: 'Hello', reason: 'Nobody is called so' },
    });
    expect(bySubject(session, 'Hello').due).toBeGreaterThan(Date.now());
  });

  it('says no password before nobody can listen', async () => {
    const smtp = new FakeSmtp();
    const server = { host: 'smtp.example.org', port: 587, secure: 'start' } as const;
    const options = { dial: smtp.dial, server, user: 'robin', password: PASSWORD };
    await expect(Smtp.open(options)).rejects.toThrow('no STARTTLS');
    expect(smtp.said.some((line) => line.startsWith('AUTH'))).toBe(false);
    smtp.start = true;
    (await Smtp.open(options)).close();
    expect(smtp.secured).toBe(1);
  });
});
