/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import type { RenderContext } from '@kgx/host';
import {
  BackdropMaterial,
  SolidMaterial,
  Theme,
  createDefaultShaderRegistry,
  insets,
  px,
  rgba,
  type UiStyleSpec,
} from '@kgx/ir';
import { describe, expect, it } from 'vitest';
import { EMPTY_STYLE } from '../src/dom-css.js';
import { compileStyleToReactCss } from '../src/react-dom.js';

function makeContext(overrides?: {
  readonly dark?: boolean;
  readonly width?: number;
  readonly reducedMotion?: boolean;
  readonly reducedTransparency?: boolean;
}): RenderContext {
  return {
    theme: Theme.default.forAppearance(overrides?.dark ? 'dark' : 'light'),
    viewport: {
      width: overrides?.width ?? 1440,
      height: 900,
      dpr: 2,
      reducedMotion: overrides?.reducedMotion ?? false,
      reducedTransparency: overrides?.reducedTransparency ?? false,
      highContrast: false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
  };
}

describe('DOM style compilation WeakMap cache', () => {
  it('returns the exact cached result for repeated (RenderContext, UiStyleSpec) pairs', () => {
    const ctx = makeContext({ dark: true });
    const spec: UiStyleSpec = {
      layout: { direction: 'row', gap: px(8), padding: insets(4, 8) },
      material: new SolidMaterial(rgba(12, 18, 28, 0.9)),
    };

    const first = compileStyleToReactCss(spec, ctx);
    const second = compileStyleToReactCss(spec, ctx);
    expect(second).toBe(first);
    expect(second.style).toBe(first.style);
    expect(compileStyleToReactCss(EMPTY_STYLE, ctx)).toBe(compileStyleToReactCss(EMPTY_STYLE, ctx));
  });

  it('recomputes cleanly for distinct contexts, responsive viewports, and transparency flags', () => {
    const narrow = makeContext({ width: 480 });
    const wide = makeContext({ width: 1440 });
    const glass = makeContext({ reducedTransparency: false });
    const solid = makeContext({ reducedTransparency: true });

    const responsive: UiStyleSpec = {
      layout: { padding: insets(6) },
      responsive: { lg: { layout: { padding: insets(20) } } },
    };
    expect(compileStyleToReactCss(responsive, narrow).style.paddingTop).toBe('6px');
    expect(compileStyleToReactCss(responsive, wide).style.paddingTop).toBe('20px');

    const frosted: UiStyleSpec = {
      material: new BackdropMaterial({ blurRadius: 18, tintColor: rgba(255, 255, 255, 0.4) }),
    };
    expect(compileStyleToReactCss(frosted, glass).style.backdropFilter).toContain('blur(18px)');
    expect(compileStyleToReactCss(frosted, solid).style.backdropFilter).toBeUndefined();
  });
});
