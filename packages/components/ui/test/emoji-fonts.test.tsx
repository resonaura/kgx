/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  applySkinTone,
  codepointsOf,
  EMOJI_CATEGORIES,
  EMOJI_ITEMS,
  EmojiPanel,
  FontSpecimen,
  FontWaterfall,
  GlyphRepertoire,
  KgxUiProvider,
  searchEmoji,
} from '../src/index.js';

describe('EmojiPanel & emoji helpers', () => {
  it('exposes all 10 categories and multilingual search (English + Cyrillic)', () => {
    expect(EMOJI_CATEGORIES.length).toBe(10);
    expect(EMOJI_ITEMS.length).toBeGreaterThan(200);
    expect(searchEmoji('огонь').some((e) => e.emoji === '🔥')).toBe(true);
    expect(searchEmoji('україна').some((e) => e.emoji === '🇺🇦')).toBe(true);
    expect(searchEmoji('canada').some((e) => e.emoji === '🇨🇦')).toBe(true);
  });

  it('applies Fitzpatrick skin tones cleanly and formats Unicode scalar codepoints', () => {
    const wave = EMOJI_ITEMS.find((e) => e.emoji === '👋');
    expect(wave).toBeDefined();
    expect(applySkinTone(wave!, 'medium')).toBe('👋🏽');
    expect(applySkinTone(wave!, 'none')).toBe('👋');
    expect(codepointsOf('😀')).toBe('U+1F600');
  });

  it('renders EmojiPanel, FontSpecimen, FontWaterfall, and GlyphRepertoire cleanly', () => {
    const html = renderToStaticMarkup(
      <KgxUiProvider mode="dark">
        <EmojiPanel />
        <FontSpecimen fontFamily="Inter" />
        <FontWaterfall fontFamily="JetBrains Mono" />
        <GlyphRepertoire fontFamily="Inter" />
      </KgxUiProvider>,
    );
    expect(html).toContain('aria-label="Emoji Picker"');
    expect(html).toContain('aria-label="Type specimen in Inter"');
    expect(html).toContain('Yuzu Color Emoji');
    expect(html).toContain('font-family:&quot;Inter&quot;');
    expect(html).toContain('font-family:&quot;JetBrains Mono&quot;');
    expect(html).toContain('U+0021');
  });
});
