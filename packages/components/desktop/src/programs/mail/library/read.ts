/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readBlocks } from '../../notes/library/read.js';
import {
  ASPECTS,
  CATEGORIES,
  EMPTY_MAIL,
  FILTERS,
  FLAGS,
  ROLES,
  SORTS,
  UNDO_SENDS,
  type Account,
  type Action,
  type Address,
  type Attachment,
  type Body,
  type Condition,
  type Mailbox,
  type MailLibrary,
  type MailPreferences,
  type Message,
  type Rule,
  type Server,
  type Signature,
  type SmartMailbox,
} from './types.js';

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const orNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const number = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const time = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const texts = (value: unknown): readonly string[] => list(value).map(text).filter(Boolean);
const oneOf = <T>(all: readonly T[], value: unknown): T | undefined =>
  all.find((one) => one === value);

const readAddress = (value: unknown): readonly Address[] => {
  const { name, address } = fields(value);
  return text(address) === '' ? [] : [{ name: text(name), address: text(address) }];
};
const people = (value: unknown): readonly Address[] => list(value).flatMap(readAddress);

function readAttachment(value: unknown): readonly Attachment[] {
  const { id, name, type, size, inside } = fields(value);
  if (text(id) === '') return [];
  return [
    {
      id: text(id),
      name: text(name),
      type: text(type),
      size: number(size),
      inside: orNull(inside),
    },
  ];
}

/** Takes what is good of a saved message; null where it is none. */
export function readMessage(value: unknown): Message | null {
  const saved = fields(value);
  const [id, account, mailbox] = [text(saved.id), text(saved.account), text(saved.mailbox)];
  const at = time(saved.at);
  if (id === '' || account === '' || mailbox === '' || at === null) return null;
  return {
    id,
    account,
    mailbox,
    thread: text(saved.thread) || id,
    from: readAddress(saved.from)[0] ?? { name: '', address: '' },
    to: people(saved.to),
    cc: people(saved.cc),
    bcc: people(saved.bcc),
    reply: people(saved.reply),
    subject: text(saved.subject),
    at,
    excerpt: text(saved.excerpt),
    read: saved.read === true,
    flag: oneOf(FLAGS, saved.flag) ?? null,
    answered: saved.answered === true,
    forwarded: saved.forwarded === true,
    category: oneOf(CATEGORIES, saved.category) ?? 'primary',
    attachments: list(saved.attachments).flatMap(readAttachment),
    name: text(saved.name),
    after: texts(saved.after),
    leave: orNull(saved.leave),
    remind: time(saved.remind),
    reminded: time(saved.reminded),
    due: time(saved.due),
    settled: saved.settled === true,
    remote: orNull(saved.remote),
  };
}

function readServer(value: unknown): Server | null {
  const { host, port, secure } = fields(value);
  if (text(host) === '' || number(port) <= 0) return null;
  return { host: text(host), port: number(port), secure: secure === 'start' ? 'start' : 'tls' };
}

function readAccount(value: unknown): readonly Account[] {
  const saved = fields(value);
  if (text(saved.id) === '' || text(saved.address) === '') return [];
  return [
    {
      id: text(saved.id),
      name: text(saved.name) || text(saved.address),
      person: text(saved.person),
      address: text(saved.address),
      aliases: texts(saved.aliases),
      kind: oneOf(['here', 'imap', 'jmap'] as const, saved.kind) ?? 'here',
      user: text(saved.user),
      incoming: readServer(saved.incoming),
      outgoing: readServer(saved.outgoing),
      on: saved.on !== false,
      signature: orNull(saved.signature),
    },
  ];
}

function readMailbox(value: unknown): readonly Mailbox[] {
  const { id, account, name, role, parent } = fields(value);
  if (text(id) === '' || text(account) === '') return [];
  return [
    {
      id: text(id),
      account: text(account),
      name: text(name),
      role: oneOf(ROLES, role) ?? null,
      parent: orNull(parent),
    },
  ];
}

const HOWS = ['has', 'lacks', 'is', 'not', 'starts', 'ends', 'newer', 'older'] as const;
const DEEDS = ['move', 'flag', 'read', 'category', 'forward', 'trash', 'stop'] as const;
function readCondition(value: unknown): readonly Condition[] {
  const saved = fields(value);
  const [what, how] = [oneOf(ASPECTS, saved.what), oneOf(HOWS, saved.how)];
  return what && how ? [{ what, how, value: text(saved.value) }] : [];
}
function readAction(value: unknown): readonly Action[] {
  const saved = fields(value);
  const deed = oneOf(DEEDS, saved.do);
  return deed ? [{ do: deed, value: text(saved.value) }] : [];
}
function readSmart(value: unknown): readonly SmartMailbox[] {
  const { id, name, all, when } = fields(value);
  if (text(id) === '') return [];
  return [
    { id: text(id), name: text(name), all: all !== false, when: list(when).flatMap(readCondition) },
  ];
}
function readRule(value: unknown): readonly Rule[] {
  const [smart] = readSmart(value);
  const { on, deeds } = fields(value);
  return smart ? [{ ...smart, on: on !== false, deeds: list(deeds).flatMap(readAction) }] : [];
}
function readSignature(value: unknown): readonly Signature[] {
  const { id, name, account, html } = fields(value);
  if (text(id) === '') return [];
  return [{ id: text(id), name: text(name), account: orNull(account), html: text(html) }];
}

function readPreferences(value: unknown): MailPreferences {
  const saved = fields(value);
  const usual = EMPTY_MAIL.preferences;
  const flag = (
    key: {
      [Key in keyof MailPreferences]: MailPreferences[Key] extends boolean ? Key : never;
    }[keyof MailPreferences],
  ): boolean => {
    const found = saved[key];
    return typeof found === 'boolean' ? found : usual[key];
  };
  const within = (found: unknown, low: number, high: number, other: number): number =>
    typeof found === 'number' && found >= low && found <= high ? found : other;
  return {
    place: text(saved.place) || usual.place,
    sidebar: flag('sidebar'),
    folded: Array.isArray(saved.folded) ? texts(saved.folded) : usual.folded,
    category: oneOf([...CATEGORIES, 'all'] as const, saved.category) ?? usual.category,
    categories: flag('categories'),
    sort: oneOf(SORTS, saved.sort) ?? usual.sort,
    up: flag('up'),
    filters: list(saved.filters).flatMap((one) => oneOf(FILTERS, one) ?? []),
    every: saved.every === null ? null : within(saved.every, 0, 1440, 0),
    sounds: flag('sounds'),
    undo: oneOf(UNDO_SENDS, saved.undo) ?? usual.undo,
    followUp: within(saved.followUp, 0, 30, usual.followUp),
    junk: flag('junk'),
    junkMoves: flag('junkMoves'),
    trustKnown: flag('trustKnown'),
    listSize: within(saved.listSize, 10, 22, usual.listSize),
    textSize: within(saved.textSize, 10, 28, usual.textSize),
    monoPlain: flag('monoPlain'),
    quoteColors: flag('quoteColors'),
    lines: within(saved.lines, 0, 5, usual.lines),
    pictures: flag('pictures'),
    threads: flag('threads'),
    newestOnTop: flag('newestOnTop'),
    protect: flag('protect'),
    remote: flag('remote'),
    plain: flag('plain'),
    quotes: flag('quotes'),
    copyMe: flag('copyMe'),
    account: orNull(saved.account),
  };
}

/** Takes what is good of a saved library; null where the value is none. */
export function readMail(value: unknown): MailLibrary | null {
  const saved = fields(value);
  if (!Array.isArray(saved.accounts) || !Array.isArray(saved.messages)) return null;
  const accounts = saved.accounts.flatMap(readAccount);
  const known = new Set(accounts.map(({ id }) => id));
  const mailboxes = list(saved.mailboxes)
    .flatMap(readMailbox)
    .filter(({ account }) => known.has(account));
  const boxes = new Set(mailboxes.map(({ id }) => id));
  return {
    accounts,
    mailboxes,
    messages: saved.messages
      .flatMap((one) => readMessage(one) ?? [])
      .filter(({ mailbox }) => boxes.has(mailbox))
      .toSorted((one, other) => other.at - one.at),
    smart: list(saved.smart).flatMap(readSmart),
    rules: list(saved.rules).flatMap(readRule),
    signatures: list(saved.signatures).flatMap(readSignature),
    vips: people(saved.vips),
    blocked: texts(saved.blocked),
    sorted: Object.fromEntries(
      Object.entries(fields(saved.sorted)).flatMap(([sender, one]) => {
        const category = oneOf(CATEGORIES, one);
        return category ? [[sender, category] as const] : [];
      }),
    ),
    known: people(saved.known),
    words: Object.fromEntries(
      Object.entries(fields(saved.words)).map(([word, seen]) => {
        const [good, junk] = list(seen);
        return [word, [number(good), number(junk)] as const];
      }),
    ),
    preferences: readPreferences(saved.preferences),
  };
}

export function readMailText(source: string): MailLibrary | null {
  try {
    return readMail(JSON.parse(source));
  } catch {
    return null;
  }
}

export const readAccounts = (value: unknown): readonly Account[] =>
  list(value).flatMap(readAccount);

/** Takes what is good of a saved text of a message. */
export function readBody(value: unknown): Body | null {
  const { text: words, html, draft } = fields(value);
  if (typeof words !== 'string') return null;
  if (typeof draft !== 'object' || draft === null) return { text: words, html: orNull(html) };
  const saved = fields(draft);
  const of = fields(saved.of);
  return {
    text: words,
    html: orNull(html),
    draft: {
      blocks: readBlocks(saved.blocks),
      quote: orNull(saved.quote),
      signature: orNull(saved.signature),
      of:
        text(of.id) === ''
          ? null
          : { id: text(of.id), how: of.how === 'forward' ? 'forward' : 'answer' },
    },
  };
}
