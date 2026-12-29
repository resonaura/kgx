/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Something in a program, given to it as files are: a note, a time of an event, a page of the
 * settings, something new to write down, a file to show in its folder, or a query and what the program
 * itself found for one. The program that owns the data does the writing, so two never write at once.
 */
export const LINKS = [
  'note',
  'new-note',
  'event',
  'new-event',
  'reminder',
  'reminders',
  'new-reminder',
  'finish-reminder',
  'later-reminder',
  'move-reminder',
  /** Begins a recording. */
  'record',
  /** Runs a shortcut by its name or its own id, with a line of JSON under it for what it is given. */
  'run-shortcut',
  'page',
  'reveal',
  'search',
  'found',
] as const;
export type LinkKind = (typeof LINKS)[number];

export interface ProgramLink {
  readonly kind: LinkKind;
  readonly name: string;
}

const LINK = /^yuzu:([a-z-]+)\/(.*)$/s;
const LONGEST = 100_000;

export const linkTo = (kind: LinkKind, name: string): string =>
  `yuzu:${kind}/${encodeURIComponent(name)}`;

/** Null for a path, and for a link that this version does not know. */
export function readLink(text: string): ProgramLink | null {
  const [, word, name = ''] = LINK.exec(text) ?? [];
  const kind = LINKS.find((one) => one === word);
  if (!kind || text.length > LONGEST) return null;
  try {
    return { kind, name: decodeURIComponent(name) };
  } catch {
    // Half a character is no name.
    return null;
  }
}

/** The links among what a program was given, and the rest, which are files. */
export function splitLinks(given: readonly string[]): {
  readonly links: readonly ProgramLink[];
  readonly files: readonly string[];
} {
  return {
    links: given.flatMap((text) => readLink(text) ?? []),
    files: given.filter((text) => !text.startsWith('yuzu:')),
  };
}
