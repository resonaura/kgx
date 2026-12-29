/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { colorToken } from '@kgx/ir';
import type { Message } from '../../locale/messages.js';
import type {
  Aspect,
  Category,
  Deed,
  Filter,
  Flag,
  How,
  MailLibrary,
  Role,
  Sort,
} from './library/types.js';
import { placeOf, type Gathered } from './library/view.js';
import type { SettingsPage } from './session.js';

type Hue = Parameters<typeof colorToken>[0];

export const ROLE_NAMES: Readonly<Record<Role, Message>> = {
  inbox: 'Inbox',
  drafts: 'Drafts',
  sent: 'Sent',
  junk: 'Junk',
  trash: 'Trash',
  archive: 'Archive',
};
export const GATHERED_NAMES: Readonly<Record<Gathered, Message>> = {
  inbox: 'All Inboxes',
  vips: 'VIPs',
  flagged: 'Flagged',
  drafts: 'All Drafts',
  sent: 'All Sent',
  later: 'Send Later',
  remind: 'Remind Me',
  follow: 'Follow Up',
};
export const FLAG_NAMES: Readonly<Record<Flag, Message>> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
  gray: 'Gray',
};
export const FLAG_COLORS: Readonly<Record<Flag, Hue>> = {
  red: 'hueRed',
  orange: 'hueOrange',
  yellow: 'hueYellow',
  green: 'hueGreen',
  blue: 'hueBlue',
  purple: 'hueViolet',
  gray: 'textMuted',
};
export const CATEGORY_NAMES: Readonly<Record<Category | 'all', Message>> = {
  primary: 'Primary',
  transactions: 'Transactions',
  updates: 'Updates',
  promotions: 'Promotions',
  all: 'All Mail',
};
export const CATEGORY_COLORS: Readonly<Record<Category | 'all', Hue>> = {
  primary: 'hueBlue',
  transactions: 'hueGreen',
  updates: 'hueViolet',
  promotions: 'hueRose',
  all: 'textSecondary',
};
export const SORT_NAMES: Readonly<Record<Sort, Message>> = {
  date: 'Date',
  from: 'From',
  subject: 'Subject',
  size: 'Size',
  flag: 'Flags',
  unread: 'Unread',
  vip: 'VIP',
};
export const FILTER_NAMES: Readonly<Record<Filter, Message>> = {
  unread: 'Unread',
  flagged: 'Flagged',
  me: 'To: Me',
  cc: 'Cc: Me',
  attachment: 'Only Mail with Attachments',
  vip: 'Only from VIPs',
  today: 'Only Mail Sent Today',
};
export const ASPECT_NAMES: Readonly<Record<Aspect, Message>> = {
  from: 'From',
  to: 'To',
  subject: 'Subject',
  text: 'Message Content',
  account: 'Account',
  category: 'Category',
  attachment: 'Has Attachments',
  unread: 'Unread',
  flagged: 'Flagged',
  vip: 'Sender is VIP',
  answered: 'Message was replied to',
  date: 'Date Received',
};
export const HOW_NAMES: Readonly<Record<How, Message>> = {
  has: 'contains',
  lacks: 'does not contain',
  is: 'is',
  not: 'is not',
  starts: 'begins with',
  ends: 'ends with',
  newer: 'is in the last',
  older: 'is not in the last',
};
export const DEED_NAMES: Readonly<Record<Deed, Message>> = {
  move: 'Move Message',
  flag: 'Mark as Flagged',
  read: 'Mark as Read',
  category: 'Set Category',
  forward: 'Forward Message',
  trash: 'Delete Message',
  stop: 'Stop evaluating rules',
};
export const PAGE_NAMES: Readonly<Record<SettingsPage, Message>> = {
  general: 'General',
  accounts: 'Accounts',
  junk: 'Junk Mail',
  fonts: 'Fonts & Colors',
  viewing: 'Viewing',
  composing: 'Composing',
  signatures: 'Signatures',
  rules: 'Rules',
};

/** What a place is called: a text of the system, or a name that a person gave. */
export function placeName(library: MailLibrary, place: string): string {
  const known = placeOf(place);
  switch (known.kind) {
    case 'gathered':
      return GATHERED_NAMES[known.name];
    case 'role':
      return ROLE_NAMES[known.role];
    case 'flag':
      return FLAG_NAMES[known.flag];
    case 'vip': {
      const vip = library.vips.find(({ address }) => address === known.address);
      return vip?.name || known.address;
    }
    case 'smart':
      return library.smart.find(({ id }) => id === known.id)?.name ?? '';
    case 'mailbox':
      return library.mailboxes.find(({ id }) => id === known.id)?.name ?? '';
  }
}
