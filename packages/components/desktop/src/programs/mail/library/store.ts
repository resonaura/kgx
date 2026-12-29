/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepIn, keepText, listChange, type Kept } from '../../keep/kept.js';
import { readMailText } from './read.js';
import { EMPTY_MAIL, type MailChange, type MailLibrary, type MailRepository } from './types.js';

export type MailStore = Kept<MailLibrary>;

/** The mail over a place that keeps a text. What is in the messages is kept apart. */
export const openMail = (port: StorePort, first: () => MailLibrary = () => EMPTY_MAIL): MailStore =>
  keepText(port, {
    read: readMailText,
    write: (library) => JSON.stringify(library),
    first,
    empty: EMPTY_MAIL,
    unread: 'The saved mail cannot be read. It is left alone, and changes are not kept.',
  });

function between(before: MailLibrary, after: MailLibrary): MailChange | null {
  if (before === after) return null;
  const { messages: _, ...parts } = after;
  const { put, gone } = listChange(before.messages, after.messages);
  const rest = Object.fromEntries(
    Object.entries(parts).filter(([key, value]) => Reflect.get(before, key) !== value),
  );
  const change: MailChange = {
    ...(put.length > 0 ? { messages: put } : {}),
    ...(gone.length > 0 ? { goneMessages: gone } : {}),
    ...(Object.keys(rest).length > 0 ? { rest } : {}),
  };
  return Object.keys(change).length > 0 ? change : null;
}

export const openKeptMail = (
  repository: MailRepository,
  first: () => MailLibrary = () => EMPTY_MAIL,
): Promise<MailStore> => keepIn(repository, { between, nothing: { ...EMPTY_MAIL }, first });
