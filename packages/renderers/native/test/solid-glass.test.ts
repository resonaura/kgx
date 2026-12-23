/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  BackdropMaterial,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  LiquidGlassMaterial,
  rgba,
} from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from '@kgx/renderer-dom';
import { createKgxUiTheme } from '@kgx/ui';
import { styleFor } from '../src/style.js';

const context = (appearance: 'light' | 'dark'): RenderContext => ({
  theme: createKgxUiTheme(appearance),
  viewport: { ...DEFAULT_VIEWPORT, reducedTransparency: true, highContrast: true },
  shaderRegistry: createDefaultShaderRegistry(),
});

const glasses = {
  'a thin tint': new BackdropMaterial({ blurRadius: 20, tintColor: rgba(80, 80, 80, 0.2) }),
  'a tint of its own strength': new BackdropMaterial({
    blurRadius: 20,
    tintColor: rgba(20, 20, 20, 1),
    tintOpacity: 0.4,
  }),
  'no tint': new BackdropMaterial({ blurRadius: 20 }),
  'a lens': new LiquidGlassMaterial({ tintColor: rgba(255, 255, 255, 0.1) }),
} as const;

describe('glass for a person who asked for less transparency', () => {
  it.each(Object.entries(glasses))('%s covers, and as in a browser', (_name, material) => {
    for (const appearance of ['light', 'dark'] as const) {
      const browser = compileStyleToReactCss({ material }, context(appearance)).style;
      const engine = styleFor({ material }, context(appearance));
      expect(engine.backgroundColor).toBe(browser.backgroundColor);
      expect(engine.backdropBlur ?? engine.liquidGlass ?? engine.shader).toBeUndefined();
      const alpha = Number(/([\d.]+)\)$/.exec(String(engine.backgroundColor))?.[1]);
      expect(alpha).toBeGreaterThanOrEqual(0.94);
    }
  });
});
