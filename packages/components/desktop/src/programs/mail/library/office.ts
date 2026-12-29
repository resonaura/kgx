/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../../notes/text/types.js';
import { moveMessages, removeMessages } from './change.js';
import type { Account, MailLibrary, Role } from './types.js';
import { mailboxOf } from './view.js';

/** One in the place of what had its id, or at the end. */
export const written = <Item extends { readonly id: string }>(
  items: readonly Item[],
  item: Item,
): readonly Item[] =>
  items.some(({ id }) => id === item.id)
    ? items.map((one) => (one.id === item.id ? item : one))
    : [...items, item];
export const without = <Item extends { readonly id: string }>(
  items: readonly Item[],
  gone: string,
): readonly Item[] => items.filter(({ id }) => id !== gone);

export function writeFolder(
  library: MailLibrary,
  id: string | null,
  account: string,
  name: string,
): MailLibrary {
  const { mailboxes } = library;
  const next =
    id === null
      ? [...mailboxes, { id: newId(), account, name, role: null, parent: null }]
      : mailboxes.map((one) => (one.id === id ? { ...one, name } : one));
  return { ...library, mailboxes: next };
}

/** Takes a mailbox away with those in it; their messages go to the trash. */
export function removeFolder(library: MailLibrary, id: string): MailLibrary {
  const box = library.mailboxes.find((one) => one.id === id);
  if (!box || box.role !== null) return library;
  const gone = new Set([id]);
  // A set grows while it is walked, so boxes inside of boxes are found as well.
  for (const parent of gone)
    for (const one of library.mailboxes) if (one.parent === parent) gone.add(one.id);
  const inside = library.messages.filter(({ mailbox }) => gone.has(mailbox)).map((one) => one.id);
  const moved = moveMessages(library, inside, 'trash');
  const { preferences } = moved;
  return {
    ...moved,
    mailboxes: moved.mailboxes.filter((one) => !gone.has(one.id)),
    preferences: gone.has(preferences.place) ? { ...preferences, place: 'inbox' } : preferences,
  };
}

/** All messages in the boxes for this, of all accounts. */
export function idsIn(library: MailLibrary, role: Role): readonly string[] {
  const boxes = new Set(
    library.accounts.flatMap(({ id }) => mailboxOf(library, id, role)?.id ?? []),
  );
  return library.messages.filter(({ mailbox }) => boxes.has(mailbox)).map(({ id }) => id);
}

const USUAL: readonly Role[] = ['inbox', 'drafts', 'sent', 'junk', 'trash', 'archive'];
export function writeAccount(library: MailLibrary, account: Account): MailLibrary {
  const fresh = !library.accounts.some(({ id }) => id === account.id);
  const boxes = USUAL.filter((role) => !mailboxOf(library, account.id, role)).map((role) => ({
    id: `${account.id}/${role}`,
    account: account.id,
    name: '',
    role,
    parent: null,
  }));
  return {
    ...library,
    accounts: written(library.accounts, account),
    mailboxes: fresh ? [...library.mailboxes, ...boxes] : library.mailboxes,
  };
}

/** Forgets an account with all of its mail. */
export function removeAccount(library: MailLibrary, id: string): MailLibrary {
  const mine = library.messages.filter(({ account }) => account === id).map((one) => one.id);
  const { preferences, ...rest } = removeMessages(library, mine);
  return {
    ...rest,
    accounts: without(rest.accounts, id),
    mailboxes: rest.mailboxes.filter(({ account }) => account !== id),
    signatures: rest.signatures.filter(({ account }) => account !== id),
    preferences: {
      ...preferences,
      place: 'inbox',
      account: preferences.account === id ? null : preferences.account,
    },
  };
}
