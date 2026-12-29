/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MailAccount } from '@kgx/desktop/programs';
import { json, list, text, type Fetch, type Json } from '../../src/services/mail/jmap/client.js';
import { account as imap, begin, bySubject, letter, PASSWORD } from './given.js';

const account: MailAccount = {
  ...imap,
  kind: 'jmap',
  incoming: { host: 'mail.example.org', port: 443, secure: 'tls' },
  outgoing: null,
};
interface Mail {
  id: string;
  box: string;
  keywords: Record<string, boolean>;
  subject: string;
  name: string;
  said: string;
}

/** A server with JMAP in this process, for those who come with the right key. */
class FakeJmap {
  readonly boxes = new Map([
    ['b1', { name: 'Inbox', role: 'inbox' }],
    ['b2', { name: 'Sent', role: 'sent' }],
    ['b3', { name: 'Trash', role: 'trash' }],
    ['b4', { name: 'Plans', role: '' }],
  ]);
  mails: Mail[] = [];
  readonly sent: Json[] = [];
  readonly asked: string[] = [];
  private readonly blobs: string[] = [];
  private count = 0;

  put(box: string, name: string, keywords: Record<string, boolean> = {}): Mail {
    this.count += 1;
    const mail = {
      id: `m${this.count}`,
      box,
      keywords,
      subject: name,
      name: `${name}@example.org`,
      said: `This is ${name}.`,
    };
    this.mails.push(mail);
    return mail;
  }
  readonly fetch: Fetch = async (address, options) => {
    const url = String(address);
    this.asked.push(url);
    const key = new Headers(options?.headers).get('authorization');
    if (url === 'https://mail.example.org/.well-known/jmap')
      return new Response(null, {
        status: 302,
        headers: { location: 'https://api.example.org/session' },
      });
    if (key !== `Bearer ${PASSWORD}`) return new Response(null, { status: 401 });
    if (url === 'https://api.example.org/session')
      return Response.json({
        apiUrl: '/api',
        downloadUrl: '/download/{accountId}/{blobId}/{name}?type={type}',
        uploadUrl: '/upload/{accountId}/',
        primaryAccounts: { 'urn:ietf:params:jmap:mail': 'a1' },
      });
    if (url.includes('/download/')) return new Response(`file ${url.split('/').at(-2)}`);
    if (url.includes('/upload/')) {
      this.blobs.push(
        Buffer.from(options?.body instanceof Uint8Array ? options.body : []).toString(),
      );
      return Response.json({ blobId: String(this.blobs.length - 1) });
    }
    const { methodCalls } = json(JSON.parse(String(options?.body)));
    const done: Json[] = [];
    const answers = list(methodCalls).map((one) => {
      const [name, given, id] = list(one);
      const result = this.answer(text(name), json(given), done);
      done.push(result);
      return [name, result, id];
    });
    return Response.json({ methodResponses: answers });
  };

  private answer(method: string, given: Json, done: readonly Json[]): Json {
    if (method === 'Mailbox/get')
      return { list: [...this.boxes].map(([id, box]) => ({ id, parentId: null, ...box })) };
    if (method === 'Email/query') {
      const { inMailbox, header } = json(given.filter);
      const named = text(list(header)[1]);
      const found = this.mails.filter(
        ({ box, name }) => box === inMailbox && (named === '' || name === named),
      );
      return { ids: found.map(({ id }) => id).toReversed() };
    }
    if (method === 'Email/get') {
      const ids = new Set(list(given.ids ?? done[0]?.ids));
      return {
        state: JSON.stringify(this.mails),
        list: this.mails
          .filter(({ id }) => ids.has(id))
          .map(({ id, keywords, subject, name, said }) => ({
            id,
            keywords,
            subject,
            messageId: [name],
            from: [{ name: 'Ann Lee', email: 'ann@example.org' }],
            receivedAt: '2026-12-29T16:00:00Z',
            textBody: [{ partId: '1', type: 'text/plain' }],
            htmlBody: [{ partId: '1', type: 'text/plain' }],
            bodyValues: { 1: { value: said } },
            attachments: [{ blobId: 'x1', name: 'plan.pdf', type: 'application/pdf', size: 7 }],
          })),
      };
    }
    if (method === 'Email/set') {
      this.mails = this.mails.filter(({ id }) => !list(given.destroy).includes(id));
      for (const [id, change] of Object.entries(json(given.update))) {
        const mail = this.mails.find((one) => one.id === id);
        for (const [path, value] of Object.entries(json(change))) {
          const [what, key = ''] = path.split('/');
          if (what === 'mailboxIds' && value === true && mail) mail.box = key;
          else if (what === 'keywords' && value === true && mail) mail.keywords[key] = true;
          else if (what === 'keywords' && mail) delete mail.keywords[key];
        }
      }
      return {};
    }
    if (method === 'Email/import') {
      const one = json(json(given.emails).one);
      const raw = this.blobs[Number(one.blobId)] ?? '';
      const name = /^Message-ID: <(.*)@example\.org>/m.exec(raw)?.[1] ?? '';
      const made = this.put(Object.keys(json(one.mailboxIds))[0] ?? '', name, { $seen: true });
      return { created: { one: { id: made.id } } };
    }
    if (method === 'Identity/get') return { list: [{ id: 'i1', email: '*@example.org' }] };
    if (method === 'EmailSubmission/set') {
      this.sent.push(json(json(given.create).one));
      return {};
    }
    return {};
  }
}

let stop: () => void = () => undefined;
afterEach(() => stop());
const soon = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 20 });

describe('mail over JMAP', () => {
  it('brings letters, tells what the person did, and sends', async () => {
    const server = new FakeJmap();
    const one = server.put('b1', 'one');
    server.put('b4', 'two', { $seen: true, $flagged: true, $mailflagbit2: true });
    const all = await begin({ fetch: server.fetch }, { accounts: [account] });
    ({ stop } = all);
    const { session, bodies } = all;
    await soon(() => expect(session.library.messages).toHaveLength(2));
    expect(bySubject(session, 'two')).toMatchObject({
      flag: 'blue',
      read: true,
      mailbox: 'home/=b4',
    });
    const mail = bySubject(session, 'one');
    expect(bodies.get(mail.id)).toEqual({ text: 'This is one.', html: null });
    const bytes = await session.bytes(mail, mail.attachments[0]!);
    expect(Buffer.from(bytes ?? []).toString()).toBe('file x1');

    session.mark([mail.id], true);
    session.trash([mail.id]);
    await soon(() => expect(one).toMatchObject({ box: 'b3', keywords: { $seen: true } }));
    await soon(() => expect(session.view.state().activity).toEqual([]));
    session.forget([mail.id]);
    await soon(() => expect(server.mails.map(({ subject }) => subject)).toEqual(['two']));

    await session.desk.write([{ name: '', address: 'jun@example.org' }], 'hello');
    const draft = bySubject(session, 'hello');
    bodies.set(draft.id, { text: letter('x', 'x'), html: null });
    session.put({ ...draft, name: '<hello@example.org>', due: Date.now() - 1 });
    await session.post.tick(Date.now());
    expect(server.sent).toMatchObject([
      { identityId: 'i1', envelope: { rcptTo: [{ email: 'jun@example.org' }] } },
    ]);
    await session.fetcher.all();
    expect(server.mails.filter(({ box }) => box === 'b2')).toHaveLength(1);
    expect(session.library.messages).toHaveLength(2);
    expect(bySubject(session, 'hello')).toMatchObject({ mailbox: 'home/sent' });
    expect(server.asked.every((url) => url.startsWith('https:'))).toBe(true);
  });

  it('says so when the key is not right, and never goes where others listen', async () => {
    const all = await begin({ fetch: new FakeJmap().fetch }, { accounts: [account] });
    ({ stop } = all);
    await expect(all.post.check(account, 'wrong')).rejects.toThrow('is not right');
    const { Jmap } = await import('../../src/services/mail/jmap/client.js');
    const open: Fetch = async () =>
      new Response(null, { status: 302, headers: { location: 'http://example.org/' } });
    await expect(
      Jmap.open({ server: account.incoming!, user: 'robin', password: PASSWORD, fetch: open }),
    ).rejects.toThrow('where others listen');
  });
});
