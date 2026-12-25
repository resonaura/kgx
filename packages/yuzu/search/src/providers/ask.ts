/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo } from '@kgx/desktop/data';
import { askAssistant, type Question } from '../assistant.js';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';

const ASKED = /^(?:\?|ai\s|ии\s|ші\s)\s*(\S.*)$/isu;
const MOST_NOTES = 4;
const LONGEST_NOTE = 1500;

/** A server that a person has set up answers questions. Nothing is sent until Enter is pressed. */
export const ask = ({
  assistant,
  notes,
  noteText,
  copy,
  open,
  appOf,
}: SearchHost): SearchProvider => {
  /** The question that Enter was pressed for, and its answer once it is whole. */
  let asked: { readonly question: string; answer?: string; names?: string } | undefined;

  const helpful = async (question: string): Promise<Question['texts']> => {
    if (!notes || !noteText) return [];
    // The store wants every word of a query, and a question has many that no note has.
    const words = question.match(/[\p{L}\p{N}]{4,}/gu) ?? [];
    const found = await Promise.all(words.slice(0, 8).map((word) => notes(word, MOST_NOTES)));
    const counts = new Map<string, { readonly title: string; count: number }>();
    for (const { id, title, locked } of found.flat()) {
      if (locked) continue;
      const known = counts.get(id) ?? { title, count: 0 };
      known.count += 1;
      counts.set(id, known);
    }
    const best = [...counts].toSorted(([, a], [, b]) => b.count - a.count).slice(0, MOST_NOTES);
    const texts = await Promise.all(
      best.map(async ([id, { title }]) => [title, await noteText(id)] as const),
    );
    return texts.flatMap(([title, text]) =>
      text === null ? [] : [[title, text.slice(0, LONGEST_NOTE)] as const],
    );
  };

  return {
    id: 'ask',
    group: 'Assistant',
    priority: 180,
    takes: () => assistant?.() !== undefined,
    search: (query): readonly Found[] => {
      const meant = ASKED.exec(query)?.[1]?.trim();
      const question = meant ?? query;
      const shared = { key: 'ask', icon: { name: 'sparkles' } } as const;
      if (asked?.question !== question) {
        return [
          {
            ...shared,
            score: meant === undefined ? 0.05 : 1,
            title: `Ask “${question}”`,
            detail: 'Assistant',
            actions: [
              {
                id: 'ask',
                label: 'Ask',
                stays: true,
                run: () => {
                  asked = { question };
                },
              },
            ],
          },
        ];
      }
      const mine = asked;
      const answer = (): string => mine.answer ?? '';
      const save = (): void =>
        open(appOf('notes'), [linkTo('new-note', `${question}\n${answer()}`)]);
      return [
        {
          ...shared,
          score: 1,
          title: question,
          detail: 'Assistant',
          actions: [
            { id: 'copy', label: 'Copy Answer', run: () => copy(answer()) },
            { id: 'save', label: 'Save in Notes', run: save },
          ],
          preview: async (signal, tell) => {
            const shown = (text: string) => ({
              title: question,
              text,
              ...(mine.names ? { rows: [['Notes', mine.names] as const] } : {}),
            });
            if (mine.answer !== undefined) return shown(mine.answer);
            const server = assistant?.();
            if (!server) return shown('The assistant is off.');
            tell(shown('…'));
            const texts = server.notes ? await helpful(question) : [];
            mine.names = texts.map(([name]) => name).join(', ');
            const { address, model } = server;
            const whole = await askAssistant(
              { address, model, key: await server.key() },
              { question, texts },
              (part) => tell(shown(part)),
              signal,
            );
            mine.answer = whole;
            return shown(whole || 'The assistant says nothing.');
          },
        },
      ];
    },
  };
};
