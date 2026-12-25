/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveIconProvider } from '@kgx/ui';
import { describe, expect, it } from 'vitest';
import { signalIcon, volumeIcon } from '../src/index.js';

const NAMES = [signalIcon(90), signalIcon(50), signalIcon(10), 'wifi-off', volumeIcon(30)];

describe('icons of the status items', () => {
  it.each(['tabler', 'phosphor', 'material-symbols', 'heroicons'])('%s draws its own', (id) => {
    const lucide = resolveIconProvider('lucide');
    for (const name of [...NAMES, 'sliders']) {
      const icon = resolveIconProvider(id).resolve(name);
      expect(icon, name).toHaveProperty('body');
      expect(icon).not.toBe(lucide.resolve(name));
    }
  });

  it('takes from Lucide what a pack has no mark for', () => {
    const lucide = resolveIconProvider('lucide').resolve('bluetooth');
    expect(lucide).toBeDefined();
    expect(resolveIconProvider('heroicons').resolve('bluetooth')).toBe(lucide);
  });
});
