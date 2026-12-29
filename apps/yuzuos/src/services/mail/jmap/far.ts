/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Address, MailAttachment, MailRole } from '@kgx/desktop/programs';
import {
  Refused,
  type Far,
  type FarBox,
  type FarLetter,
  type FarLook,
  type Place,
} from '../far.js';
import { leaveOf } from '../mime/header.js';
import { bodyOf, nameFor, type Slot } from '../mime/shape.js';
import { flagsFrom, keywordsOf } from '../remote.js';
import { isJson, json, list, text, type Jmap, type Json } from './client.js';

export const MOST = 1000;
const STEP = 40;
const ROLES: Readonly<Record<string, MailRole>> = {
  inbox: 'inbox',
  drafts: 'drafts',
  sent: 'sent',
  junk: 'junk',
  trash: 'trash',
  archive: 'archive',
};

const people = (value: unknown): readonly Address[] =>
  list(value).map((one) => ({ name: text(json(one).name), address: text(json(one).email) }));
const names = (value: unknown): readonly string[] =>
  list(value).flatMap((one) => (typeof one === 'string' ? [`<${one}>`] : []));
/** `\Seen` is `$seen` here, and other words are the same. */
const keyword = (word: string): string => word.replace(/^\\/, '$').toLowerCase();

const PROPERTIES = [
  'id',
  'keywords',
  'receivedAt',
  'sentAt',
  'from',
  'sender',
  'to',
  'cc',
  'bcc',
  'replyTo',
  'subject',
  'messageId',
  'inReplyTo',
  'references',
  'textBody',
  'htmlBody',
  'attachments',
  'bodyValues',
  'header:List-Unsubscribe:asRaw',
];

/** Throws what the server has against a change. */
function changed(answer: Json): void {
  for (const kind of ['notCreated', 'notUpdated', 'notDestroyed']) {
    const [reason] = Object.values(json(answer[kind])).map(json);
    if (reason)
      throw new Refused(text(reason.description) || text(reason.type) || 'The server refuses.');
  }
}

/** Mailboxes over JMAP (RFC 8621). Here messages keep their ids wherever they go. */
export class JmapFar implements Far {
  readonly keepsSent = true;
  private over = false;
  constructor(readonly jmap: Jmap) {}

  closed(): boolean {
    return this.over;
  }
  close(): void {
    this.over = true;
  }

  async boxes(): Promise<readonly FarBox[]> {
    const [said] = await this.jmap.call(['Mailbox/get', { ids: null }]);
    const taken = new Set<MailRole>();
    return list(said?.list).map((one) => {
      const { id, name, parentId, role } = json(one);
      const known = ROLES[text(role)] ?? null;
      const free = known !== null && !taken.has(known) ? known : null;
      if (free) taken.add(free);
      return {
        box: text(id),
        name: text(name),
        parent: typeof parentId === 'string' ? parentId : null,
        role: free,
        own: true,
      };
    });
  }
  async create(name: string, parent: string | null): Promise<string> {
    const [said] = await this.jmap.call([
      'Mailbox/set',
      { create: { one: { name, parentId: parent, isSubscribed: true } } },
    ]);
    changed(said ?? {});
    return text(json(json(said?.created).one).id);
  }
  async rename(box: string, name: string): Promise<(box: string) => string> {
    const [said] = await this.jmap.call(['Mailbox/set', { update: { [box]: { name } } }]);
    changed(said ?? {});
    return (one) => one;
  }
  async drop(box: string): Promise<void> {
    const [said] = await this.jmap.call(['Mailbox/set', { destroy: [box] }]);
    changed(said ?? {});
  }

  async stamp(): Promise<string> {
    const [said] = await this.jmap.call(['Email/get', { ids: [] }]);
    return text(said?.state);
  }
  async look(box: string): Promise<FarLook> {
    const [found, said] = await this.jmap.call(
      [
        'Email/query',
        {
          filter: { inMailbox: box },
          sort: [{ property: 'receivedAt', isAscending: false }],
          limit: MOST,
        },
      ],
      [
        'Email/get',
        {
          '#ids': { resultOf: '0', name: 'Email/query', path: '/ids' },
          properties: ['id', 'keywords'],
        },
      ],
    );
    const flags = new Map(
      list(said?.list).map((one) => [text(json(one).id), this.flags(json(one).keywords)]),
    );
    const ids = list(found?.ids).map(text);
    return {
      era: '',
      rows: new Map(ids.flatMap((id) => (flags.has(id) ? [[id, flags.get(id) ?? '']] : []))),
      // The ids say nothing of their age.
      tooOld: () => ids.length >= MOST,
    };
  }
  private flags(value: unknown): string {
    const words = Object.entries(json(value)).flatMap(([word, on]) => (on === true ? word : []));
    return flagsFrom(
      words.map((word) => word.replace(/^\$(seen|answered|flagged)$/, String.raw`\$1`)),
      true,
    );
  }

  async read(_box: string, ids: readonly string[]): Promise<readonly FarLetter[]> {
    const letters: FarLetter[] = [];
    for (let at = 0; at < ids.length; at += STEP) {
      const [said] = await this.jmap.call([
        'Email/get',
        {
          ids: ids.slice(at, at + STEP),
          properties: PROPERTIES,
          bodyProperties: ['partId', 'blobId', 'size', 'name', 'type', 'disposition', 'cid'],
          fetchTextBodyValues: true,
          fetchHTMLBodyValues: true,
          maxBodyValueBytes: 1_000_000,
        },
      ]);
      letters.push(...list(said?.list).map((one) => this.letter(json(one))));
    }
    return letters;
  }
  private letter(one: Json): FarLetter {
    const values = json(one.bodyValues);
    const parts = (value: unknown): readonly Json[] => list(value).filter(isJson);
    const texts = parts(one.textBody).filter(({ type }) => text(type).startsWith('text/'));
    const pages = parts(one.htmlBody).filter(({ type }) => text(type).startsWith('text/'));
    const slots = Array.from(
      { length: Math.max(texts.length, pages.length) },
      (_, at): Slot<string> => {
        const [plain, html] = [texts[at], pages[at]];
        return {
          plain: plain?.type === 'text/plain' ? text(plain.partId) : null,
          html: html?.type === 'text/html' ? text(html.partId) : null,
        };
      },
    );
    const files = parts(one.attachments).map((part): MailAttachment => {
      const type = text(part.type) || 'application/octet-stream';
      const inside = text(part.cid);
      return {
        id: text(part.blobId),
        name: nameFor(text(part.name), type),
        type,
        size: typeof part.size === 'number' ? part.size : 0,
        inside: inside !== '' && part.disposition !== 'attachment' ? inside : null,
      };
    });
    const [from] = [...people(one.from), ...people(one.sender)];
    const arrived = Date.parse(text(one.receivedAt));
    const sent = Date.parse(text(one.sentAt));
    return {
      id: text(one.id),
      flags: this.flags(one.keywords),
      from: from ?? { name: '', address: '' },
      to: people(one.to),
      cc: people(one.cc),
      bcc: people(one.bcc),
      reply: people(one.replyTo),
      subject: text(one.subject),
      at: Number.isFinite(sent) && !(sent > arrived + 86_400_000) ? sent : arrived || Date.now(),
      name: names(one.messageId)[0] ?? '',
      after: [...new Set([...names(one.references), ...names(one.inReplyTo)])],
      leave: leaveOf(new Map([['list-unsubscribe', [text(one['header:List-Unsubscribe:asRaw'])]]])),
      files,
      body: bodyOf({ slots, files }, (part) => {
        const { value } = json(values[part]);
        return typeof value === 'string' ? value : undefined;
      }),
    };
  }

  file(_place: Place, { id, name, type }: MailAttachment): Promise<Uint8Array | null> {
    return this.jmap.download(id, name, type);
  }
  async find(box: string, name: string): Promise<Place | null> {
    const [said] = await this.jmap.call([
      'Email/query',
      {
        filter: { inMailbox: box, header: ['Message-ID', name.replaceAll(/[<>]/g, '')] },
        limit: 1,
      },
    ]);
    const id = text(list(said?.ids)[0]);
    return id === '' ? null : { box, era: '', id };
  }

  private async update(ids: readonly string[], change: Json): Promise<void> {
    const update = Object.fromEntries(ids.map((id) => [id, change]));
    const [said] = await this.jmap.call(['Email/set', { update }]);
    changed(said ?? {});
  }
  async flag(_box: string, ids: readonly string[], flags: string, before: string): Promise<void> {
    const [now, was] = [keywordsOf(flags, true), keywordsOf(before, true)];
    await this.update(ids, {
      ...Object.fromEntries(was.map((word) => [`keywords/${keyword(word)}`, null])),
      ...Object.fromEntries(now.map((word) => [`keywords/${keyword(word)}`, true])),
    });
  }
  async move(box: string, ids: readonly string[], to: string): Promise<readonly Place[]> {
    await this.update(ids, { [`mailboxIds/${box}`]: null, [`mailboxIds/${to}`]: true });
    return ids.map((id) => ({ box: to, era: '', id }));
  }
  async remove(_box: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const [said] = await this.jmap.call(['Email/set', { destroy: [...ids] }]);
    // What is not there any more need not go.
    const left = Object.values(json(said?.notDestroyed)).map(json);
    const reason = left.find(({ type }) => type !== 'notFound');
    if (reason) throw new Refused(text(reason.description) || 'The server refuses.');
  }
  async add(box: string, letter: Buffer, flags: string, at: number): Promise<Place | null> {
    const id = await this.bring(box, letter, flags, at);
    return { box, era: '', id };
  }
  private async bring(box: string, letter: Buffer, flags: string, at: number): Promise<string> {
    const blobId = await this.jmap.upload(letter);
    const keywords = Object.fromEntries(
      keywordsOf(flags, true).map((word) => [keyword(word), true]),
    );
    const receivedAt = new Date(at).toISOString().replace(/\.\d+Z$/, 'Z');
    const one = { blobId, mailboxIds: { [box]: true }, keywords, receivedAt };
    const [said] = await this.jmap.call(['Email/import', { emails: { one } }]);
    changed(said ?? {});
    return text(json(json(said?.created).one).id);
  }

  /** Sends a letter, and keeps it among the sent. */
  async send(from: string, to: readonly string[], letter: Buffer, at: number): Promise<void> {
    const boxes = await this.boxes();
    const sent =
      boxes.find(({ role }) => role === 'sent')?.box ?? (await this.create('Sent', null));
    const [said] = await this.jmap.call(['Identity/get', { ids: null }]);
    const own = list(said?.list).map(json);
    const plain = from.toLowerCase();
    const [, host = ''] = plain.split('@');
    const identity =
      own.find(({ email }) => text(email).toLowerCase() === plain) ??
      own.find(({ email }) => text(email).toLowerCase() === `*@${host}`);
    if (!identity) throw new Error(`The server does not let you write as ${from}.`);
    const emailId = await this.bring(sent, letter, 'S', at);
    try {
      const envelope = { mailFrom: { email: from }, rcptTo: to.map((email) => ({ email })) };
      const one = { emailId, identityId: text(identity.id), envelope };
      const [done] = await this.jmap.call(['EmailSubmission/set', { create: { one } }]);
      changed(done ?? {});
    } catch (error) {
      // It has not gone out, so it is not among the sent either.
      await this.remove(sent, [emailId]);
      throw error;
    }
  }
}
