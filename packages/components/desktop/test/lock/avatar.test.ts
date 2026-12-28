/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { ground, GROUNDS, isBright, isColourful } from '../../src/lock/colors.js';
import { emojiArt, keepEmojiArtIn } from '../../src/lock/emoji.js';

it('is plain until the person chooses a colour', () => {
  expect(ground(undefined)).toBe('controlFill');
  expect(ground('no such colour')).toBe('controlFill');
  expect(ground('hueRose')).toBe('hueRose');
});

it('keeps the colours of an emoji on a ground without a colour of its own', () => {
  expect(GROUNDS.filter((token) => !isColourful(token))).toEqual([
    'controlFill',
    'textSecondary',
    'infoForeground',
  ]);
});

it('takes dark glass and ink on yellow, and light ones on blue and rose', () => {
  expect(isBright([1, 0.84, 0, 1])).toBe(true);
  expect(isBright([0, 0.57, 1, 1])).toBe(false);
  expect(isBright([1, 0.22, 0.37, 1])).toBe(false);
});

it('finds the picture of an emoji, with or without its variation selector', () => {
  expect(emojiArt('🌸', 'colour')).toBe('/emoji/1f338.webp');
  expect(emojiArt('❤️', 'smoke')).toBe('/emoji/2764-smoke.webp');
  expect(emojiArt('AB', 'clear')).toBeUndefined();
  keepEmojiArtIn('/usr/share/yuzuos/emoji');
  expect(emojiArt('🌸', 'clear')).toBe('/usr/share/yuzuos/emoji/1f338-clear.webp');
});
