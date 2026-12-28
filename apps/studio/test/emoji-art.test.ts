/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { emojiArt, SUGGESTED_EMOJI } from '@kgx/desktop';
import { applySkinTone, EMOJI_ITEMS, SKIN_TONES } from '@kgx/ui';
import { expect, it } from 'vitest';

const FOLDERS = ['../public', '../../yuzuos/share/yuzuos'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url)),
);

it('has all pictures of every emoji that a person can choose', () => {
  const texts = EMOJI_ITEMS.flatMap((item) => SKIN_TONES.map(({ id }) => applySkinTone(item, id)));
  const missing = texts.filter((text) =>
    (['colour', 'clear', 'smoke'] as const).some((look) => {
      const url = emojiArt(text, look);
      const file = url && new URL(url, 'http://localhost').pathname;
      return !file || FOLDERS.some((folder) => !existsSync(folder + file));
    }),
  );
  expect(missing).toEqual([]);
});

it('has the suggested ones, and leaves what it does not know to the font', () => {
  for (const text of SUGGESTED_EMOJI)
    expect(emojiArt(text, 'clear'), text).toMatch(/-clear\.webp$/);
  expect(emojiArt('Y', 'colour')).toBeUndefined();
});
