/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { resolveColorToCss, resolveSelectionCssColor, type RenderContext } from '@kgx/host';
import { colorToken, createDefaultShaderRegistry, rgba } from '@kgx/ir';
import { createKgxUiTheme } from '@kgx/ui';
import { describe, expect, it } from 'vitest';
import { nativeThemeFor } from '../src/input-theme.js';
import { styleFor } from '../src/style.js';

const darkTheme = createKgxUiTheme('dark');
const lightTheme = createKgxUiTheme('light');

function context(theme = darkTheme, extra: Partial<RenderContext> = {}): RenderContext {
  return {
    theme,
    viewport: {
      width: 1440,
      height: 900,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
    ...extra,
  };
}

describe('native input theme bridge', () => {
  it('maps the default context onto the engine dark palette and default caret style', () => {
    const ctx = context();
    const theme = nativeThemeFor(ctx);
    const text = resolveColorToCss(colorToken('textPrimary'), darkTheme, false);

    expect(theme).toMatchObject({
      appearance: 'dark',
      bg: resolveColorToCss(colorToken('background'), darkTheme, false),
      border: resolveColorToCss(colorToken('border'), darkTheme, false),
      text,
      textMuted: resolveColorToCss(colorToken('textMuted'), darkTheme, false),
      textFaint: resolveColorToCss(colorToken('placeholder'), darkTheme, false),
      textDim: resolveColorToCss(colorToken('textSecondary'), darkTheme, false),
      accent: resolveColorToCss(colorToken('accent'), darkTheme, false),
      caret: text,
      selection: resolveSelectionCssColor(undefined, darkTheme, false),
      caretStyle: {
        variant: 'plain',
        glowRadius: 6,
        glowIntensity: 0.55,
        width: 2,
        animation: 'pulse',
        periodMs: 1060,
        minOpacity: 0,
        cycleMs: 2400,
        hueStart: 240,
        hueSpan: -160,
        saturation: 0.85,
        angle: 180,
      },
    });
    expect(theme.caretStyle?.color).toBeUndefined();
    expect(theme.caretStyle?.glowColor).toBeUndefined();
    expect(theme.caretStyle?.radius).toBeUndefined();
    expect(theme.caretStyle?.lightness).toBeUndefined();
  });

  it('carries light appearance and explicit caret, style, and selection overrides', () => {
    const ctx = context(lightTheme, {
      caret: {
        variant: 'prismatic',
        color: rgba(17, 34, 51, 1),
        glowColor: ' #ff00aa ',
        glowRadius: 8,
        glowIntensity: 0.8,
        width: 3,
        radius: 1.5,
        animation: 'blink',
        periodMs: 900,
        minOpacity: 0.2,
        cycleMs: 3000,
        hueStart: 300,
        hueSpan: 100,
        saturation: 0.6,
        lightness: 0.7,
        angle: 45,
      },
      selectionColor: rgba(5, 6, 7, 0.4),
    });
    const theme = nativeThemeFor(ctx);

    expect(theme.appearance).toBe('light');
    expect(theme.text).toBe(resolveColorToCss(colorToken('textPrimary'), lightTheme, false));
    expect(theme.caret).toBe('rgb(17, 34, 51)');
    expect(theme.selection).toBe('rgba(5, 6, 7, 0.4)');
    expect(theme.caretStyle).toEqual({
      variant: 'prismatic',
      fit: 'text',
      color: 'rgb(17, 34, 51)',
      glowColor: '#ff00aa',
      glowRadius: 8,
      glowIntensity: 0.8,
      width: 3,
      radius: 1.5,
      animation: 'blink',
      periodMs: 900,
      minOpacity: 0.2,
      cycleMs: 3000,
      hueStart: 300,
      hueSpan: 100,
      saturation: 0.6,
      lightness: 0.7,
      angle: 45,
    });
  });

  it('propagates resolved selection colours into native host styles', () => {
    const withoutSelection = styleFor({}, context());
    expect(withoutSelection.selectionColor).toBeUndefined();

    const explicit = styleFor({}, context(darkTheme, { selectionColor: 'rgba(9, 8, 7, 0.25)' }));
    expect(explicit.selectionColor).toBe('rgba(9, 8, 7, 0.25)');

    const tokenSelection = styleFor(
      {},
      context(darkTheme, { selectionColor: colorToken('accent', 0.5) }),
    );
    expect(tokenSelection.selectionColor).toBe(
      resolveColorToCss(colorToken('accent', 0.5), darkTheme, false),
    );
  });

  it('passes the mapped theme to native text inputs and textareas', async () => {
    const { KGX_CONTENT_HOST } = await import('../src/host.js');
    const ctx = context(darkTheme, {
      caret: { variant: 'glow', color: '#abcdef' },
      selectionColor: 'rgba(1, 2, 3, 0.3)',
    });
    const input = KGX_CONTENT_HOST.renderTextInput({ value: 'hello' }, ctx);
    const inputProps = input.props as { readonly theme?: unknown };
    expect(inputProps.theme).toEqual(nativeThemeFor(ctx));
    expect((inputProps.theme as { caret?: string }).caret).toBe('#abcdef');
    expect((inputProps.theme as { selection?: string }).selection).toBe('rgba(1, 2, 3, 0.3)');

    const textarea = KGX_CONTENT_HOST.renderTextArea({ value: 'notes' }, ctx);
    const textareaProps = textarea.props as { readonly theme?: unknown };
    expect(textareaProps.theme).toEqual(nativeThemeFor(ctx));

    const hint = { value: '', placeholderColor: rgba(255, 255, 255, 0.8) };
    const fields = [hint, { ...hint }].map(
      (props) => KGX_CONTENT_HOST.renderTextInput(props, ctx).props as { readonly theme?: unknown },
    );
    expect(fields[0]?.theme).toEqual({
      ...nativeThemeFor(ctx),
      textFaint: 'rgba(255, 255, 255, 0.8)',
    });
    // The same object, or the field would be a changed one in every render.
    expect(fields[1]?.theme).toBe(fields[0]?.theme);
  });
});
