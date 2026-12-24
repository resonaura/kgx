/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

/* One style with per-side borders, text shadows and a shadow pulse, lowered by each renderer. */

import { describe, expect, it } from 'vitest';
import { createKgxUiTheme } from '@kgx/ui';
import { UiNode, createDefaultShaderRegistry, rgba, type UiStyleSpec } from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from '@kgx/renderer-dom';
import { ReactNativeRenderer } from '@kgx/renderer-mobile/compilers';
import { styleFor } from '../../src/style.js';

const context = (reducedMotion = false): RenderContext => ({
  theme: createKgxUiTheme('light'),
  viewport: {
    width: 1440,
    height: 900,
    dpr: 2,
    reducedMotion,
    reducedTransparency: false,
    highContrast: false,
  },
  shaderRegistry: createDefaultShaderRegistry(),
});

const style: UiStyleSpec = {
  border: {
    width: 1,
    style: 'solid',
    color: rgba(171, 173, 179),
    sides: { right: { color: rgba(219, 223, 230) }, left: { width: 2 } },
  },
  typography: {
    shadows: [
      { offsetX: 1, offsetY: 1, blurRadius: 0, color: rgba(15, 16, 137) },
      { offsetX: 0, offsetY: 0, blurRadius: 10, color: rgba(255, 255, 255) },
    ],
  },
  shadows: [
    {
      offsetX: 0,
      offsetY: 0,
      blurRadius: 3,
      spreadRadius: 1,
      color: rgba(52, 222, 255),
      inset: true,
    },
  ],
  shadowPulse: {
    shadows: [
      {
        offsetX: 0,
        offsetY: 0,
        blurRadius: 1,
        spreadRadius: 1,
        color: rgba(52, 222, 255),
        inset: true,
      },
    ],
    periodMs: 1000,
  },
};

describe('extended style effects lower on every renderer', () => {
  it('DOM: border longhands, text-shadow list, shared pulse keyframe', () => {
    const css = compileStyleToReactCss(style, context()).style as Record<string, unknown>;
    expect(css.borderRight).toBe('1px solid rgb(219, 223, 230)');
    expect(css.borderLeft).toBe('2px solid rgb(171, 173, 179)');
    expect(css.borderTop).toBeUndefined();
    expect(css.textShadow).toBe('1px 1px 0px rgb(15, 16, 137), 0px 0px 10px rgb(255, 255, 255)');
    expect(css.animation).toBe('kgx-shadow-pulse 1000ms ease-in-out infinite alternate');
    expect(css['--kgx-pulse-from']).toBe(css.boxShadow);
    expect(String(css['--kgx-pulse-to'])).toContain('inset 0px 0px 1px 1px');
    const still = compileStyleToReactCss(style, context(true)).style as Record<string, unknown>;
    expect(still.animation).toBeUndefined();
  });

  it('React Native: side longhands and the first text shadow', () => {
    const rn = new ReactNativeRenderer().render(
      new UiNode({ kind: 'box', style }),
      context(),
    ).style;
    expect(rn.borderRightColor).toBe('rgb(219, 223, 230)');
    expect(rn.borderLeftWidth).toBe(2);
    expect(rn.borderTopColor).toBeUndefined();
    expect(rn.textShadowOffset).toEqual({ width: 1, height: 1 });
    expect(rn.textShadowRadius).toBe(0);
  });

  it('engine: side colours, every text shadow, the pulse unless motion is reduced', () => {
    const desc = styleFor(style, context());
    expect(desc.borderRightColor).toBe('rgb(219, 223, 230)');
    expect(desc.borderLeftWidth).toBe(2);
    expect(desc.textShadow).toHaveLength(2);
    expect(desc.textShadow?.[1]).toMatchObject({ blurRadius: 10 });
    expect(desc.boxShadowPulse).toMatchObject({ periodMs: 1000 });
    expect(styleFor(style, context(true)).boxShadowPulse).toBeUndefined();
    expect(
      styleFor({ states: { focus: style } }, context()).focusVisible?.boxShadowPulse,
    ).toBeDefined();
  });

  it('every renderer turns a part of a page around', () => {
    const turned: UiStyleSpec = { layout: { writingDirection: 'rtl' } };
    const css = compileStyleToReactCss(turned, context()).style as Record<string, unknown>;
    const phone = new ReactNativeRenderer().render(
      new UiNode({ kind: 'box', style: turned }),
      context(),
    );
    expect(css.direction).toBe('rtl');
    expect(phone.style.direction).toBe('rtl');
    expect(styleFor(turned, context()).direction).toBe('rtl');
  });
});
