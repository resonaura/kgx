/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderLayeredIcon, type LayeredIconLook } from '@kgx/icons';
import { describe, expect, it } from 'vitest';
import { APP_ART } from '../../src/programs/art.js';

const LOOKS: readonly LayeredIconLook[] = [
  { appearance: 'default', dark: false },
  { appearance: 'dark', dark: true },
  { appearance: 'clear', dark: true, glass: true },
];

/** How many pictures as large as the whole icon the engine makes for it, with all that repeats. */
function picturesIn(svg: string): number {
  const groups = new Map<string, string>();
  for (const [, id = '', body = ''] of svg.matchAll(/<g id="(b\d+)">(.*?)<\/g>(?=<|$)/gs))
    groups.set(id, body);
  const count = (part: string): number => {
    const own = part.match(/<(?:g|path)[^>]* (?:mask|clip-path)="/g)?.length ?? 0;
    let more = 0;
    for (const [, id = ''] of part.matchAll(/<use href="#(b\d+)"/g))
      more += 1 + count(groups.get(id) ?? '');
    return own + more;
  };
  return count(svg.slice(svg.indexOf('</defs>')));
}

describe('icons of the programs', () => {
  it.each(Object.keys(APP_ART))(
    '%s is drawn in no time by an engine without a GPU for SVG',
    (id) => {
      const icon = APP_ART[id];
      for (const look of LOOKS)
        expect(icon && picturesIn(renderLayeredIcon(icon, look))).toBeLessThan(90);
    },
  );
});
