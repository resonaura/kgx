/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CARET_STYLE,
  DEFAULT_SELECTION_ALPHA,
  DEFAULT_SELECTION_COLOR,
  mergeCaretStyle,
  normalizeCaretAnimation,
  normalizeCaretVariant,
  rgba,
} from '../src/index.js';

describe('caret style IR', () => {
  it('exposes the native engine defaults and selection wash', () => {
    expect(DEFAULT_CARET_STYLE).toEqual({
      variant: 'glow',
      glowRadius: 6,
      glowIntensity: 0.55,
      width: 2,
      animation: 'pulse',
      periodMs: 1060,
      minOpacity: 0.3,
      cycleMs: 2400,
      hueStart: 240,
      hueSpan: -160,
      saturation: 0.85,
      angle: 180,
    });
    expect(mergeCaretStyle()).toEqual(DEFAULT_CARET_STYLE);
    expect(DEFAULT_SELECTION_ALPHA).toBe(0.35);
    expect(DEFAULT_SELECTION_COLOR).toEqual({ kind: 'token', name: 'accent', alpha: 0.35 });
  });

  it('normalizes tolerant variant and animation aliases', () => {
    expect(normalizeCaretVariant('Plain')).toBe('plain');
    expect(normalizeCaretVariant('solid')).toBe('plain');
    expect(normalizeCaretVariant('bar')).toBe('plain');
    expect(normalizeCaretVariant('Glowing')).toBe('glow');
    expect(normalizeCaretVariant('iridescent')).toBe('prismatic');
    expect(normalizeCaretVariant('rainbow')).toBe('prismatic');
    expect(normalizeCaretVariant('sparkle')).toBeUndefined();
    expect(normalizeCaretVariant(42)).toBeUndefined();

    expect(normalizeCaretAnimation('breathe')).toBe('pulse');
    expect(normalizeCaretAnimation('Hard Blink')).toBe('blink');
    expect(normalizeCaretAnimation('strobe')).toBe('blink');
    expect(normalizeCaretAnimation('static')).toBe('steady');
    expect(normalizeCaretAnimation('none')).toBe('steady');
    expect(normalizeCaretAnimation('wobble')).toBeUndefined();
    expect(normalizeCaretAnimation('')).toBeUndefined();
  });

  it('merges valid fields, normalizes angles, and lets later layers win', () => {
    const glowColor = rgba(12, 34, 56, 0.8);
    const merged = mergeCaretStyle(
      {
        variant: 'Iridescent' as never,
        animation: 'Hard Blink' as never,
        color: ' #abcdef ',
        glowColor,
        glowRadius: 10,
        glowIntensity: 0.8,
        width: 3.5,
        radius: 1.5,
        periodMs: 920,
        minOpacity: 0.2,
        cycleMs: 3200,
        hueStart: 570,
        hueSpan: -45,
        saturation: 0.6,
        lightness: 0.7,
        angle: -90,
      },
      {
        variant: 'not-a-variant' as never,
        animation: undefined,
        width: 4,
        color: '   ',
        angle: 45,
      },
    );

    expect(merged).toEqual({
      variant: 'prismatic',
      animation: 'blink',
      color: '#abcdef',
      glowColor,
      glowRadius: 10,
      glowIntensity: 0.8,
      width: 4,
      radius: 1.5,
      periodMs: 920,
      minOpacity: 0.2,
      cycleMs: 3200,
      hueStart: 210,
      hueSpan: -45,
      saturation: 0.6,
      lightness: 0.7,
      angle: 45,
    });
  });

  it('ignores invalid runtime values and keeps omitted optional fields absent', () => {
    const merged = mergeCaretStyle({
      variant: 'sparkle' as never,
      animation: 'wobble' as never,
      color: '   ',
      glowColor: 12 as never,
      glowRadius: 100,
      glowIntensity: -1,
      width: Number.NaN,
      radius: 100,
      periodMs: 10,
      minOpacity: 2,
      cycleMs: 10,
      hueStart: Number.POSITIVE_INFINITY,
      hueSpan: 999,
      saturation: 1.5,
      lightness: 2,
      angle: Number.NaN,
    });

    expect(merged).toEqual(DEFAULT_CARET_STYLE);
    expect('color' in merged).toBe(false);
    expect('glowColor' in merged).toBe(false);
    expect('radius' in merged).toBe(false);
    expect('lightness' in merged).toBe(false);
  });
});
