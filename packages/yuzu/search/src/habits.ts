/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainText } from '@kgx/shell';
import type { StorePort } from '@kgx/desktop';

/** A choice counts half as much after this time. */
const HALF = 14 * 24 * 60 * 60_000;
const MOST = 600;

interface Habit {
  readonly query: string;
  readonly id: string;
  /** What it counted at the time `at`. */
  readonly weight: number;
  readonly at: number;
}

export interface Habits {
  /** How much the person is used to this for such a query. Another query for it counts a little. */
  readonly weight: (query: string, id: string) => number;
  readonly chose: (query: string, id: string) => void;
  readonly forget: () => void;
}

const isHabit = (value: unknown): value is Habit =>
  typeof value === 'object' &&
  value !== null &&
  'query' in value &&
  typeof value.query === 'string' &&
  'id' in value &&
  typeof value.id === 'string' &&
  'weight' in value &&
  typeof value.weight === 'number' &&
  Number.isFinite(value.weight) &&
  'at' in value &&
  typeof value.at === 'number' &&
  Number.isFinite(value.at);

function read(text: string | null): readonly Habit[] {
  if (text === null) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isHabit) : [];
  } catch {
    // Habits come again by themselves, so a file that was damaged is only a new beginning.
    return [];
  }
}

/** What the person took for which query, the newer the more. */
export function openHabits(store: StorePort, now: () => number = Date.now): Habits {
  let known = [...read(store.load())];
  const today = ({ weight, at }: Habit): number => weight * 0.5 ** ((now() - at) / HALF);
  return {
    weight: (query, id) => {
      const sought = plainText(query);
      let sum = 0;
      for (const habit of known) {
        if (habit.id !== id) continue;
        // `cal` was taken for Calculator, so `ca` and `calc` likely mean it too.
        const near = habit.query.startsWith(sought) || sought.startsWith(habit.query);
        sum += today(habit) * (habit.query === sought ? 1 : near ? 0.5 : 0.1);
      }
      return sum;
    },
    chose: (query, id) => {
      const sought = plainText(query);
      if (sought === '') return;
      const before = known.find((habit) => habit.query === sought && habit.id === id);
      const next = { query: sought, id, weight: (before ? today(before) : 0) + 1, at: now() };
      known = [next, ...known.filter((habit) => habit !== before)];
      if (known.length > MOST) {
        known = known.toSorted((a, b) => today(b) - today(a)).slice(0, MOST);
      }
      store.save(JSON.stringify(known));
    },
    forget: () => {
      known = [];
      store.save('[]');
    },
  };
}
