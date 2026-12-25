/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { SearchHit, StorePort } from '@kgx/desktop';
import { createSearch, openHabits, type Found, type SearchProvider } from '../src/index.js';

const DAY = 86_400_000;
const memory = (first: string | null = null): StorePort & { text: string | null } => {
  const store = {
    text: first,
    load: () => store.text,
    save: (text: string) => void (store.text = text),
  };
  return store;
};
const found = (key: string, score: number, more: Partial<Found> = {}): Found => ({
  key,
  score,
  title: key,
  icon: { name: 'file' },
  actions: [{ id: 'open', label: 'Open', run: () => undefined }],
  ...more,
});
const provider = (
  id: string,
  search: SearchProvider['search'],
  more: Partial<SearchProvider> = {},
): SearchProvider => ({ id, group: id, priority: 0, search, ...more });

function waiting() {
  let resolve: (found: readonly Found[]) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<readonly Found[]>((done, fail) => {
    [resolve, reject] = [done, fail];
  });
  return { promise, resolve, reject };
}

function setUp(providers: readonly SearchProvider[], store = memory()) {
  let time = 0;
  const report = vi.fn();
  const habits = openHabits(store, () => time);
  const search = createSearch({ providers: () => providers, habits, report });
  const told: (readonly string[])[] = [];
  let last: readonly SearchHit[] = [];
  const find = async (query: string, signal = new AbortController().signal) => {
    told.length = 0;
    await search.find(query, signal, (hits) => {
      last = hits;
      told.push(hits.map(({ title }) => title));
    });
    return told.at(-1);
  };
  return {
    search,
    find,
    told,
    report,
    store,
    hit: (title: string) => {
      const one = last.find((hit) => hit.title === title);
      if (!one) throw new Error(`no ${title}`);
      return one;
    },
    later: (ms: number) => void (time += ms),
  };
}

describe('the order of what is found', () => {
  it('goes by the match, then by habit, then by the provider', async () => {
    const { search, find, hit, later } = setUp([
      provider('low', () => [found('Calendar', 0.9), found('Exact', 1)], { priority: 1 }),
      provider('high', () => [found('Calculator', 0.9)], { priority: 9 }),
    ]);
    expect(await find('c')).toEqual(['Exact', 'Calendar', 'Calculator']);
    search.chose('c', hit('Calendar'));
    search.chose('c', hit('Calculator'));
    search.chose('c', hit('Calculator'));
    const second = setUp([
      provider('a', () => [found('Calendar', 0.9)], { priority: 9 }),
      provider('b', () => [found('Calculator', 0.9)], { priority: 1 }),
    ]);
    expect(await second.find('c')).toEqual(['Calendar', 'Calculator']);
    second.search.chose('c', second.hit('Calculator'));
    expect(await second.find('c')).toEqual(['Calculator', 'Calendar']);
    // Habits fade: what was taken long ago gives way to what is taken now.
    second.search.chose('c', second.hit('Calculator'));
    second.later(90 * DAY);
    second.search.chose('c', second.hit('Calendar'));
    expect(await second.find('c')).toEqual(['Calendar', 'Calculator']);
    later(0);
  });

  it('remembers after a restart, and begins anew from a damaged file', async () => {
    const list = [
      provider('a', () => [found('One', 0.9)], { priority: 9 }),
      provider('b', () => [found('Two', 0.9)]),
    ];
    const first = setUp(list);
    await first.find('x');
    first.search.chose('x', first.hit('Two'));
    expect(await setUp(list, memory(first.store.text)).find('x')).toEqual(['Two', 'One']);
    expect(await setUp(list, memory('[{"id":3')).find('x')).toEqual(['One', 'Two']);
  });

  it('keeps groups together and none too long', async () => {
    const many = Array.from({ length: 9 }, (_, at) => found(`F${at}`, 0.8 - at / 1000));
    const { find } = setUp([
      provider('files', () => many),
      provider('app', () => [found('A', 0.8)]),
    ]);
    expect(await find('f')).toHaveLength(6);
  });
});

describe('providers', () => {
  it('answers at once with what is there, and adds what comes later', async () => {
    const slow = waiting();
    const { find, told } = setUp([
      provider('slow', () => slow.promise),
      provider('fast', () => [found('Fast', 0.5)]),
    ]);
    const all = find('x');
    expect(told).toEqual([['Fast']]);
    slow.resolve([found('Slow', 0.9)]);
    expect(await all).toEqual(['Slow', 'Fast']);
  });

  it('drops the answer to an old query, and says nothing of what was broken off', async () => {
    const slow = waiting();
    const { find, told, report } = setUp([provider('slow', () => slow.promise)]);
    const stop = new AbortController();
    const all = find('x', stop.signal);
    stop.abort();
    slow.reject(new Error('aborted'));
    await all;
    expect(told).toEqual([[]]);
    expect(report).not.toHaveBeenCalled();
  });

  it('goes on without one that fails', async () => {
    const { find, report } = setUp([
      provider('bad', () => {
        throw new Error('no');
      }),
      provider('worse', () => Promise.reject(new Error('never'))),
      provider('shy', () => [found('Shy', 1)], { takes: () => false }),
      provider('good', () => [found('Good', 0.5)]),
    ]);
    expect(await find('x')).toEqual(['Good']);
    expect(report.mock.calls.flat()).toEqual(['bad: Error: no', 'worse: Error: never']);
  });
});
