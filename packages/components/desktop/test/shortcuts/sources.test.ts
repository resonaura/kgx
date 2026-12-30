/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { changeSource } from '../../src/core/sources.js';
import { createValue } from '../../src/index.js';
import type { InputPort } from '../../src/core/ports.js';

const inputOf = (ids: readonly string[]): InputPort => {
  const value = createValue(ids.map((id, at) => ({ id, name: id, short: id, selected: at === 0 })));
  return {
    state: value.state,
    subscribe: value.subscribe,
    select: (id) =>
      value.set((all) => all.map((source) => ({ ...source, selected: source.id === id }))),
  };
};
const chosen = (input: InputPort): string | undefined =>
  input.state().find(({ selected }) => selected)?.id;

it('goes back and forth between the last two, and through all of them', () => {
  const input = inputOf(['us', 'ru', 'ua']);
  changeSource(input, 'next');
  changeSource(input, 'next');
  expect(chosen(input)).toBe('ua');
  changeSource(input, 'back');
  expect(chosen(input)).toBe('ru');
  changeSource(input, 'back');
  expect(chosen(input)).toBe('ua');
  changeSource(input, 'next');
  expect(chosen(input)).toBe('us');
});

it('leaves a single source as it is', () => {
  const input = inputOf(['us']);
  changeSource(input, 'back');
  expect(chosen(input)).toBe('us');
});
