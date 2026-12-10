/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Where each component's look comes from in a resolved theme: the theme's own layers, the Base
 * layers it inherits, or nowhere (the kit's built-in look).
 */

import { BUILTIN_CONTRACTS } from '@kgx/contracts';
import type { ResolvedTheme } from '@kgx/theme';

export type Source = 'own' | 'base' | 'none';

export interface Coverage {
  readonly contract: string;
  readonly source: Source;
  /** Slots that resolve under no intent combination. */
  readonly missing: readonly string[];
}

function combinations(intents: Readonly<Record<string, readonly string[]>> | undefined) {
  let out: Record<string, string>[] = [{}];
  for (const [axis, options] of Object.entries(intents ?? {})) {
    out = out.flatMap((combo) => options.map((option) => ({ ...combo, [axis]: option })));
  }
  return out;
}

export function coverage(theme: ResolvedTheme): readonly Coverage[] {
  return BUILTIN_CONTRACTS.map((contract) => {
    const component = theme.component(contract.name);
    const layers = new Set<string>();
    const found = new Set<string>();
    for (const combo of combinations(contract.intents)) {
      const query = component.select(combo);
      for (const slot of contract.slots) {
        const resolution = component.slot(slot, query);
        if (resolution.state === 'absent') continue;
        found.add(slot);
        layers.add(resolution.from);
      }
    }
    const own = [...layers].some((layer) => !layer.startsWith('base'));
    const source: Source = own ? 'own' : layers.size > 0 ? 'base' : 'none';
    const missing = contract.slots.filter((slot) => !found.has(slot) && slot !== 'decoration');
    return { contract: contract.name, source, missing };
  });
}
