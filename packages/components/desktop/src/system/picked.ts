/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What is chosen in a list, and the line that a range begins at. */
export interface Picked {
  readonly ids: ReadonlySet<string>;
  readonly anchor: string | null;
}
export type PickHow = 'one' | 'range' | 'toggle';

export const howOf = (event: {
  readonly shiftKey?: boolean;
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
}): PickHow => (event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'one');

/** Chooses as lists of files do: one, one more or less, or all up to a line. */
export function pick(
  { ids, anchor }: Picked,
  all: readonly string[],
  id: string,
  how: PickHow,
): Picked {
  if (how === 'toggle') {
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    return { ids: next, anchor: id };
  }
  const from = anchor === null ? -1 : all.indexOf(anchor);
  const to = all.indexOf(id);
  if (how === 'range' && from >= 0)
    return { ids: new Set(all.slice(Math.min(from, to), Math.max(from, to) + 1)), anchor };
  return { ids: new Set([id]), anchor: id };
}
