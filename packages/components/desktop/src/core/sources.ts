/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { InputPort } from './ports.js';

/** What was typed with before the source in use. Two sources change places so. */
const before = new WeakMap<InputPort, string>();

/** Goes to the source used before this one, or on to the next one of the list. */
export function changeSource(input: InputPort, how: 'back' | 'next'): void {
  const sources = input.state();
  const at = sources.findIndex(({ selected }) => selected);
  if (sources.length < 2 || at < 0) return;
  const last = sources.find(({ id, selected }) => !selected && id === before.get(input));
  const next = sources[(at + 1) % sources.length];
  const to = how === 'back' ? (last ?? next) : next;
  const now = sources[at];
  if (!to || !now) return;
  before.set(input, now.id);
  input.select(to.id);
}
