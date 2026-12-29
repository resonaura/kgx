/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Repository } from '../../keep/kept.js';
import type { Block } from '../../notes/text/types.js';

export interface Address {
  /** Empty where only the address is known. */
  readonly name: string;
  readonly address: string;
}

export const FLAGS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'] as const;
export type Flag = (typeof FLAGS)[number];
export const CATEGORIES = ['primary', 'transactions', 'updates', 'promotions'] as const;
export type Category = (typeof CATEGORIES)[number];
export const ROLES = ['inbox', 'drafts', 'sent', 'junk', 'trash', 'archive'] as const;
export type Role = (typeof ROLES)[number];

export interface Attachment {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly size: number;
  /** The name by which the text of the message shows it, where it does. */
  readonly inside: string | null;
}

/** A message without its text, which is asked for when it is read. */
export interface Message {
  readonly id: string;
  readonly account: string;
  readonly mailbox: string;
  /** Messages of one conversation have the same. */
  readonly thread: string;
  readonly from: Address;
  readonly to: readonly Address[];
  readonly cc: readonly Address[];
  readonly bcc: readonly Address[];
  /** Where an answer goes, when it is not to the sender. */
  readonly reply: readonly Address[];
  readonly subject: string;
  readonly at: number;
  /** The first words of it. */
  readonly excerpt: string;
  readonly read: boolean;
  readonly flag: Flag | null;
  readonly answered: boolean;
  readonly forwarded: boolean;
  readonly category: Category;
  readonly attachments: readonly Attachment[];
  /** Its `Message-ID`, and those of the messages before it, the nearest last. */
  readonly name: string;
  readonly after: readonly string[];
  /** Where one leaves the list that it came from: `https:` or `mailto:`. */
  readonly leave: string | null;
  /** It is out of sight until then, and then on top. */
  readonly remind: number | null;
  /** When it came back. */
  readonly reminded: number | null;
  /** When it is to be sent. */
  readonly due: number | null;
  /** The person does not want to be told that nobody answered. */
  readonly settled: boolean;
  /** What the server calls it. */
  readonly remote: string | null;
}

export interface Body {
  readonly text: string;
  readonly html: string | null;
  /** What is still written here, as it is in the window. */
  readonly draft?: DraftText;
}
export interface DraftText {
  readonly blocks: readonly Block[];
  /** The letter that is answered, as HTML; it goes below as it came. */
  readonly quote: string | null;
  readonly signature: string | null;
  /** The message that this answers or sends on. */
  readonly of: { readonly id: string; readonly how: 'answer' | 'forward' } | null;
}

export interface Mailbox {
  readonly id: string;
  readonly account: string;
  readonly name: string;
  readonly role: Role | null;
  readonly parent: string | null;
}

export interface Server {
  readonly host: string;
  readonly port: number;
  /** From the first byte, or asked for with STARTTLS. */
  readonly secure: 'tls' | 'start';
}

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly person: string;
  readonly address: string;
  readonly aliases: readonly string[];
  readonly kind: 'here' | 'imap' | 'jmap';
  readonly user: string;
  readonly incoming: Server | null;
  readonly outgoing: Server | null;
  readonly on: boolean;
  readonly signature: string | null;
}

export const ASPECTS = [
  'from',
  'to',
  'subject',
  'text',
  'account',
  'category',
  'attachment',
  'unread',
  'flagged',
  'vip',
  'answered',
  'date',
] as const;
export type Aspect = (typeof ASPECTS)[number];
/** `newer` and `older` go with a date, in days; `is` and `not` with what is so or is not. */
export type How = 'has' | 'lacks' | 'is' | 'not' | 'starts' | 'ends' | 'newer' | 'older';
export interface Condition {
  readonly what: Aspect;
  readonly how: How;
  readonly value: string;
}
export interface SmartMailbox {
  readonly id: string;
  readonly name: string;
  readonly all: boolean;
  readonly when: readonly Condition[];
}

export type Deed = 'move' | 'flag' | 'read' | 'category' | 'forward' | 'trash' | 'stop';
export interface Action {
  readonly do: Deed;
  readonly value: string;
}
export interface Rule {
  readonly id: string;
  readonly name: string;
  readonly on: boolean;
  readonly all: boolean;
  readonly when: readonly Condition[];
  readonly deeds: readonly Action[];
}

export interface Signature {
  readonly id: string;
  readonly name: string;
  /** Null for all accounts. */
  readonly account: string | null;
  readonly html: string;
}

export const SORTS = ['date', 'from', 'subject', 'size', 'flag', 'unread', 'vip'] as const;
export type Sort = (typeof SORTS)[number];
export const FILTERS = ['unread', 'flagged', 'me', 'cc', 'attachment', 'vip', 'today'] as const;
export type Filter = (typeof FILTERS)[number];
export const UNDO_SENDS = [0, 10, 20, 30] as const;

export interface MailPreferences {
  readonly place: string;
  readonly sidebar: boolean;
  /** What is folded in the sidebar. */
  readonly folded: readonly string[];
  readonly category: Category | 'all';
  readonly categories: boolean;
  readonly sort: Sort;
  readonly up: boolean;
  readonly filters: readonly Filter[];
  // General
  /** Minutes between looks at the servers; 0 for as soon as it can be, null for by hand. */
  readonly every: number | null;
  readonly sounds: boolean;
  readonly undo: (typeof UNDO_SENDS)[number];
  /** Days after which it tells of what nobody answered; 0 for never. */
  readonly followUp: number;
  // Junk
  readonly junk: boolean;
  readonly junkMoves: boolean;
  readonly trustKnown: boolean;
  // Fonts
  readonly listSize: number;
  readonly textSize: number;
  readonly monoPlain: boolean;
  readonly quoteColors: boolean;
  // Viewing
  readonly lines: number;
  readonly pictures: boolean;
  readonly threads: boolean;
  readonly newestOnTop: boolean;
  readonly protect: boolean;
  readonly remote: boolean;
  // Composing
  readonly plain: boolean;
  readonly quotes: boolean;
  readonly copyMe: boolean;
  readonly account: string | null;
}

export interface MailLibrary {
  readonly accounts: readonly Account[];
  readonly mailboxes: readonly Mailbox[];
  readonly messages: readonly Message[];
  readonly smart: readonly SmartMailbox[];
  readonly rules: readonly Rule[];
  readonly signatures: readonly Signature[];
  readonly vips: readonly Address[];
  readonly blocked: readonly string[];
  /** The categories that the person gave to senders. */
  readonly sorted: Readonly<Record<string, Category>>;
  /** People that were written to, the last first. */
  readonly known: readonly Address[];
  /** How often words were in good messages and in junk. */
  readonly words: Readonly<Record<string, readonly [good: number, junk: number]>>;
  readonly preferences: MailPreferences;
}

export interface MailChange {
  readonly messages?: readonly Message[];
  readonly goneMessages?: readonly string[];
  /** Everything else, whole where it changed. */
  readonly rest?: Partial<Omit<MailLibrary, 'messages'>>;
}
export type MailRepository = Repository<MailLibrary, MailChange>;

export const EMPTY_MAIL: MailLibrary = {
  accounts: [],
  mailboxes: [],
  messages: [],
  smart: [],
  rules: [],
  signatures: [],
  vips: [],
  blocked: [],
  sorted: {},
  known: [],
  words: {},
  preferences: {
    place: 'inbox',
    sidebar: true,
    folded: ['flagged'],
    category: 'primary',
    categories: true,
    sort: 'date',
    up: false,
    filters: [],
    every: 0,
    sounds: true,
    undo: 10,
    followUp: 3,
    junk: true,
    junkMoves: true,
    trustKnown: true,
    listSize: 13,
    textSize: 14,
    monoPlain: false,
    quoteColors: true,
    lines: 2,
    pictures: true,
    threads: true,
    newestOnTop: false,
    protect: true,
    remote: false,
    plain: false,
    quotes: true,
    copyMe: false,
    account: null,
  },
};
