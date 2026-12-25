/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SearchHit, SearchPort } from '@kgx/desktop';
import type { Habits } from './habits.js';
import type { Found, SearchProvider } from './provider.js';

export interface SearchOptions {
  readonly providers: () => readonly SearchProvider[];
  readonly habits: Habits;
  /** A provider that fails is left out, and the others answer. */
  readonly report: (message: string) => void;
  /** How many of one group there are at most. */
  readonly perGroup?: number;
}

interface Ranked {
  readonly hit: SearchHit;
  /** How well it matches, in steps: within one the habits of the person decide. */
  readonly step: number;
  readonly habit: number;
  readonly priority: number;
  readonly score: number;
}

const STEPS = 10;

const order = (a: Ranked, b: Ranked): number =>
  b.step - a.step ||
  b.habit - a.habit ||
  b.priority - a.priority ||
  b.score - a.score ||
  a.hit.title.localeCompare(b.hit.title);

/** Groups in the order of their best, and each of them in its own order. */
function together(ranked: readonly Ranked[], perGroup: number): readonly SearchHit[] {
  const groups = new Map<string, SearchHit[]>();
  for (const { hit } of ranked.toSorted(order)) {
    const group = groups.get(hit.group) ?? [];
    if (group.length < perGroup) group.push(hit);
    groups.set(hit.group, group);
  }
  return [...groups.values()].flat();
}

/** Asks all providers at once, and tells what there is each time one has answered. */
export function createSearch({
  providers,
  habits,
  report,
  perGroup = 5,
}: SearchOptions): SearchPort {
  return {
    find: async (query, signal, tell) => {
      const words = query.trim();
      const all = new Map<string, readonly Ranked[]>();
      if (words === '' || signal.aborted) {
        if (!signal.aborted) tell([]);
        return;
      }
      let begun = false;
      const show = (): void => {
        if (!signal.aborted && begun) tell(together([...all.values()].flat(), perGroup));
      };
      const take = (from: SearchProvider, found: readonly Found[]): void => {
        if (signal.aborted) return;
        const ranked = found.flatMap(({ key, score, group = from.group, ...rest }) => {
          if (!(score > 0)) return [];
          const id = `${from.id}:${key}`;
          const habit = habits.weight(words, id);
          const step = Math.round(Math.min(1, score) * STEPS);
          return [{ hit: { ...rest, id, group }, step, habit, score, priority: from.priority }];
        });
        const before = all.get(from.id)?.length ?? 0;
        all.set(from.id, ranked);
        if (ranked.length > 0 || before > 0) show();
      };
      const ask = (one: SearchProvider): Promise<void> | undefined => {
        const failed = (error: unknown): void => {
          if (!signal.aborted) report(`${one.id}: ${String(error)}`);
        };
        try {
          if (one.takes?.(words) === false) return undefined;
          const answer = one.search(words, signal, (found) => take(one, found));
          if (answer instanceof Promise) return answer.then((found) => take(one, found), failed);
          take(one, answer);
        } catch (error) {
          failed(error);
        }
        return undefined;
      };
      const waiting = providers().map(ask);
      // Those that answer at once are told together, also when they have nothing: that is news too.
      begun = true;
      show();
      await Promise.all(waiting);
    },
    chose: (query, { id }) => habits.chose(query, id),
  };
}
