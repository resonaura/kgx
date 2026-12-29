/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MailRole } from '@kgx/desktop/programs';
import type { FarBox } from '../far.js';
import { saidOf, type Reply } from './client.js';
import { isList, readName, textOf } from './read.js';

const MARKS: Readonly<Record<string, MailRole>> = {
  '\\sent': 'sent',
  '\\drafts': 'drafts',
  '\\junk': 'junk',
  '\\trash': 'trash',
  '\\archive': 'archive',
};
/** How servers without such marks call them, also those in other languages. */
const NAMES: readonly (readonly [MailRole, RegExp])[] = [
  [
    'sent',
    /^(?:sent(?: (?:messages|items|mail))?|отправленные|надіслані|gesendet.*|envoy.*|enviados|inviata|wysłane)$/iu,
  ],
  [
    'drafts',
    /^(?:drafts?|черновики|чернетки|entwürfe|brouillons|borradores|rascunhos|bozze|szkice)$/iu,
  ],
  ['junk', /^(?:junk(?: (?:e-?mail|mail))?|spam|bulk mail|спам|unerwünscht)$/iu],
  [
    'trash',
    /^(?:trash|deleted(?: (?:messages|items))?|bin|корзина|кошик|удал[её]нные|papierkorb|corbeille|papelera|lixeira|cestino|kosz)$/iu,
  ],
  ['archive', /^(?:archives?|архив|архів|archiv|archivo|arquivo|archivio|archiwum)$/iu],
];

export interface Boxes {
  readonly boxes: readonly FarBox[];
  readonly delimiter: string;
  /** What stands before the names of all but the inbox: `INBOX.` on some servers. */
  readonly root: string;
}

/** Reads what `LIST` says: the paths, what they are for, and which of them hold messages. */
export function boxesOf(reply: Reply): Boxes {
  const all = saidOf(reply, 'LIST').flatMap(({ values }) => {
    const [marks, delimiter, path] = values;
    if (!isList(marks) || path === undefined) return [];
    const words = marks.map((one) => textOf(one).toLowerCase());
    return [{ words, delimiter: textOf(delimiter), path: textOf(path) }];
  });
  const isInbox = (path: string): boolean => path.toUpperCase() === 'INBOX';
  const delimiter = all.find((one) => one.delimiter !== '')?.delimiter ?? '/';
  const others = all.filter(({ path }) => !isInbox(path));
  const below = `INBOX${delimiter}`;
  const root =
    others.length > 0 && others.every(({ path }) => path.toUpperCase().startsWith(below))
      ? below
      : '';
  const taken = new Set<MailRole>();
  const marked = new Map<string, MailRole>();
  for (const { words, path } of all) {
    const role = isInbox(path) ? 'inbox' : words.flatMap((word) => MARKS[word] ?? [])[0];
    if (role && !taken.has(role)) {
      taken.add(role);
      marked.set(path, role);
    }
  }
  const short = (path: string): string => readName(path.slice(root.length));
  // One that gathers everything takes what is archived, where there is no other place for it.
  const gathers = all.find(({ words }) => words.includes('\\all'))?.path;
  if (gathers !== undefined && !taken.has('archive')) {
    taken.add('archive');
    marked.set(gathers, 'archive');
  }
  for (const { path } of others) {
    if (marked.has(path)) continue;
    const role = NAMES.find(([one, name]) => !taken.has(one) && name.test(short(path)))?.[0];
    if (role) {
      taken.add(role);
      marked.set(path, role);
    }
  }
  const boxes = all.flatMap(({ words, path }): readonly FarBox[] => {
    const role = marked.get(path) ?? null;
    if (role === null && (words.includes('\\important') || words.includes('\\flagged'))) return [];
    if (words.includes('\\nonexistent')) return [];
    const at = delimiter === '' ? -1 : path.lastIndexOf(delimiter);
    const parent = at > 0 && at >= root.length ? path.slice(0, at) : null;
    return [
      {
        box: path,
        name: role === null ? readName(path.slice(at + delimiter.length)) : '',
        parent: parent !== null && all.some((one) => one.path === parent) ? parent : null,
        role,
        own: !words.includes('\\noselect') && path !== gathers,
      },
    ];
  });
  // `[Gmail]` only holds the usual ones; nobody has to see it.
  const full = boxes.filter(
    ({ own, role, box }) =>
      own || role !== null || boxes.some((one) => one.parent === box && one.role === null),
  );
  return { boxes: full, delimiter, root };
}
