/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { LOG_LEVELS, type LogEntry, type LogLevel } from '../../../core/log/types.js';

export const FIELDS = [
  'any',
  'process',
  'message',
  'subsystem',
  'category',
  'pid',
  'library',
] as const;
export type Field = (typeof FIELDS)[number];

/** A word that messages are to have, or not to have, in one place or in any. */
export interface Token {
  readonly field: Field;
  readonly text: string;
  readonly not?: boolean;
}

const has = (value: string | undefined, wanted: string): boolean =>
  value !== undefined && value.toLowerCase().includes(wanted);

function holds(entry: LogEntry, field: Field, wanted: string): boolean {
  const { process, message, subsystem, category, pid, library } = entry;
  switch (field) {
    case 'any':
      return (
        has(message, wanted) ||
        has(process, wanted) ||
        has(subsystem, wanted) ||
        has(category, wanted) ||
        has(library, wanted) ||
        String(pid ?? '') === wanted
      );
    case 'pid':
      return String(pid ?? '') === wanted;
    case 'process':
      return has(process, wanted);
    case 'message':
      return has(message, wanted);
    case 'subsystem':
      return has(subsystem, wanted);
    case 'category':
      return has(category, wanted);
    case 'library':
      return has(library, wanted);
  }
}

export interface Wanted {
  readonly tokens: readonly Token[];
  /** What is still being typed counts as well. */
  readonly query: string;
  readonly info: boolean;
  readonly debug: boolean;
  /** Only what went wrong. */
  readonly errors: boolean;
}

/** Words for the same place are alternatives; every place has to fit, and nothing that is not wanted. */
export function matcher({
  tokens,
  query,
  info,
  debug,
  errors,
}: Wanted): (entry: LogEntry) => boolean {
  const levels = new Set<LogLevel>(
    LOG_LEVELS.filter((level) =>
      errors
        ? level === 'fault' || level === 'error'
        : (level !== 'info' || info) && (level !== 'debug' || debug),
    ),
  );
  const typed = readTyped(query);
  const wanted = new Map<Field, string[]>();
  const without: Token[] = [];
  for (const token of [...tokens, ...(typed ? [typed] : [])]) {
    const text = token.text.toLowerCase();
    if (token.not) without.push({ ...token, text });
    // Any place is no place: each such word is to be there.
    else if (token.field === 'any') wanted.set('any', [...(wanted.get('any') ?? []), text]);
    else wanted.set(token.field, [...(wanted.get(token.field) ?? []), text]);
  }
  const places = [...wanted];
  return (entry) =>
    levels.has(entry.level) &&
    places.every(([field, texts]) =>
      field === 'any'
        ? texts.every((text) => holds(entry, field, text))
        : texts.some((text) => holds(entry, field, text)),
    ) &&
    !without.some(({ field, text }) => holds(entry, field, text));
}

/** `process:mail` and `-debug` can be typed as they are. */
export function readTyped(query: string): Token | null {
  const text = query.trim();
  const not = text.startsWith('-') && text.length > 1;
  const rest = not ? text.slice(1) : text;
  const [, word = '', value = ''] = /^([a-z]+):\s*(.+)$/i.exec(rest) ?? [];
  const field = FIELDS.find((one) => one === word.toLowerCase());
  const found = field ? { field, text: value } : { field: 'any' as const, text: rest };
  return found.text === '' ? null : { ...found, ...(not ? { not } : {}) };
}

/** Messages that say the same with other numbers in them. */
export const shapeOf = ({ process, message }: LogEntry): string =>
  `${process}\n${message.replace(/0x[\da-f]+|[\da-f]{8}-[\da-f-]{27}|\d+(\.\d+)?/gi, '#').slice(0, 300)}`;
