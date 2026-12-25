/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo } from '@kgx/desktop/data';
import type { Found, SearchProvider } from '../provider.js';

/** A program that says in its manifest that it can search. */
export interface SearchingProgram {
  readonly id: string;
  readonly name: string;
  /** Written before a query, one of these words gives it to the program. */
  readonly words: readonly string[];
}

export interface BundlesOptions {
  readonly programs: () => readonly SearchingProgram[];
  /** Asks a program that runs. Null where it does not: a search starts nothing. */
  readonly ask: (app: string, query: string, signal: AbortSignal) => Promise<unknown>;
  readonly open: (app: string, what: readonly string[]) => void;
}

const MOST = 8;
const LONGEST = 2000;

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
/** A program from elsewhere may send anything. */
const textOf = (value: unknown, most: number): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.slice(0, most) : undefined;

export function bundles({ programs, ask, open }: BundlesOptions): SearchProvider {
  const meant = (query: string) => {
    const [, word = '', rest = ''] = /^(\S+)\s+(\S.*)$/su.exec(query) ?? [];
    const small = word.toLowerCase();
    return { rest, apps: programs().filter(({ words }) => words.includes(small)) };
  };
  return {
    id: 'bundle',
    group: 'From Programs',
    priority: 150,
    takes: (query) => meant(query).apps.length > 0,
    search: async (query, signal, tell) => {
      const { rest, apps } = meant(query);
      const all: Found[] = apps.map(({ id, name }) => ({
        key: id,
        score: 0.9,
        title: `Search ${name} for “${rest}”`,
        detail: name,
        icon: { app: id },
        actions: [{ id: 'open', label: 'Open', run: () => open(id, [linkTo('search', rest)]) }],
      }));
      tell([...all]);
      await Promise.all(
        apps.map(async ({ id, name }) => {
          const answer = await ask(id, rest, signal);
          if (!Array.isArray(answer)) return;
          for (const item of answer.slice(0, MOST)) {
            const { key, title, detail, text } = fields(item);
            const [own, shown] = [textOf(key, LONGEST), textOf(title, 200)];
            if (own === undefined || shown === undefined) continue;
            const long = textOf(text, LONGEST);
            all.push({
              key: `${id} ${own}`,
              score: 1,
              title: shown,
              detail: textOf(detail, 200) ?? name,
              icon: { app: id },
              actions: [{ id: 'open', label: 'Open', run: () => open(id, [linkTo('found', own)]) }],
              ...(long === undefined ? {} : { preview: { title: shown, text: long } }),
            });
          }
          tell([...all]);
        }),
      );
      return all;
    },
  };
}
