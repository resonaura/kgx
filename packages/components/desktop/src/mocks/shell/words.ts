/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What the shell of the page needs of a disk. That of a real host fits, and so does none. */
export interface ShellDisk {
  readonly home: string;
  readonly list: (
    path: string,
  ) => Promise<
    readonly { readonly name: string; readonly kind: 'folder' | 'file'; readonly size?: number }[]
  >;
  readonly stat: (path: string) => Promise<{ readonly kind: 'folder' | 'file' } | null>;
  readonly read: (path: string) => Promise<string>;
  readonly write: (path: string, text: string) => Promise<unknown>;
  readonly makeFolder: (path: string) => Promise<unknown>;
  readonly move: (from: string, to: string) => Promise<unknown>;
  readonly copy: (from: string, to: string) => Promise<unknown>;
  readonly trash: (path: string) => Promise<unknown>;
}

/** A line taken apart as a shell does it, or what is wrong with it. */
export function wordsOf(line: string): readonly string[] | string {
  const words: string[] = [];
  let word: string | null = null;
  let quote = '';
  for (let at = 0; at < line.length; at += 1) {
    const letter = line[at] ?? '';
    if (quote !== '') {
      if (letter === quote) quote = '';
      else word = (word ?? '') + letter;
    } else if (letter === '"' || letter === "'") {
      quote = letter;
      word ??= '';
    } else if (letter === '\\') {
      at += 1;
      word = (word ?? '') + (line[at] ?? '');
    } else if (letter === ' ') {
      if (word !== null) words.push(word);
      word = null;
    } else word = (word ?? '') + letter;
  }
  if (quote !== '') return `A quote ${quote} has no end.`;
  if (word !== null) words.push(word);
  return words;
}

/** The whole path of what a person wrote. */
export function pathOf(text: string, folder: string, home: string): string {
  const from = text === '~' || text.startsWith('~/') ? home + text.slice(1) : text;
  const parts: string[] = [];
  for (const part of (from.startsWith('/') ? from : `${folder}/${from}`).split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '' && part !== '.') parts.push(part);
  }
  return `/${parts.join('/')}`;
}
