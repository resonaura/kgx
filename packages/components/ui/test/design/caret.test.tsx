/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// @vitest-environment happy-dom

import { resolveColorToCss } from '@kgx/host';
import { colorToken, rgba } from '@kgx/ir';
import { extendTheme } from '@kgx/theme';
import { mizu } from '@kgx/theme-mizu';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KgxUiProvider,
  KgxUiThemeScope,
  useKgxUi,
  type KgxUiContextValue,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const caretedMizu = extendTheme(mizu, {
  id: 'mizu-caret-test',
  tokens: {
    caret: {
      variant: 'prismatic',
      width: 3,
      glowIntensity: 0.4,
      animation: 'blink',
      cycleMs: 1200,
      hueStart: 200,
    },
    selection: { color: colorToken('accent', 0.5) },
  },
});

let observed: KgxUiContextValue | undefined;

function Probe() {
  observed = useKgxUi();
  return null;
}

function mount(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('KgxUiProvider caret and selection resolution', () => {
  beforeEach(() => {
    observed = undefined;
    document.documentElement.removeAttribute('style');
  });

  afterEach(() => {
    document.documentElement.removeAttribute('style');
  });

  it('resolves design caret.* and selection.color tokens over the engine defaults', () => {
    const mounted = mount(
      <KgxUiProvider design={caretedMizu} mode="dark">
        <Probe />
      </KgxUiProvider>,
    );
    try {
      expect(observed?.caret).toEqual({
        variant: 'prismatic',
        fit: 'text',
        color: { kind: 'token', name: 'accent' },
        width: 3,
        glowIntensity: 0.4,
        animation: 'blink',
        cycleMs: 1200,
        hueStart: 200,
        glowRadius: 6,
        periodMs: 1060,
        minOpacity: 0,
        hueSpan: -160,
        saturation: 0.85,
        angle: 180,
      });
      expect(observed?.selectionColor).toEqual(colorToken('accent', 0.5));

      const root = document.documentElement.style;
      expect(root.getPropertyValue('--kgx-caret-color')).toBe(
        resolveColorToCss(observed!.theme.color('accent'), observed!.theme, false),
      );
      expect(root.getPropertyValue('--kgx-selection-color')).toBe(
        resolveColorToCss(colorToken('accent', 0.5), observed!.theme, false),
      );
    } finally {
      mounted.unmount();
    }
  });

  it('lets explicit provider props override tokens and writes their CSS variables', () => {
    const mounted = mount(
      <KgxUiProvider
        design={caretedMizu}
        mode="dark"
        caret={{ variant: 'plain', width: 4, color: '#22c55e' }}
        selectionColor="rgba(10, 20, 30, 0.4)"
      >
        <Probe />
      </KgxUiProvider>,
    );
    try {
      expect(observed?.caret).toMatchObject({
        variant: 'plain',
        width: 4,
        color: '#22c55e',
        animation: 'blink',
        cycleMs: 1200,
        hueStart: 200,
      });
      expect(observed?.selectionColor).toBe('rgba(10, 20, 30, 0.4)');

      const root = document.documentElement.style;
      expect(root.getPropertyValue('--kgx-caret-color')).toBe('#22c55e');
      expect(root.getPropertyValue('--kgx-selection-color')).toBe('rgba(10, 20, 30, 0.4)');
    } finally {
      mounted.unmount();
    }
  });

  it('propagates resolved caret and selection through KgxUiThemeScope', () => {
    const mounted = mount(
      <KgxUiProvider
        design={caretedMizu}
        mode="dark"
        caret={{ variant: 'glow', glowIntensity: 0.9 }}
        selectionColor={rgba(1, 2, 3, 0.25)}
      >
        <KgxUiThemeScope mode="light">
          <Probe />
        </KgxUiThemeScope>
      </KgxUiProvider>,
    );
    try {
      expect(observed?.theme.mode).toBe('light');
      expect(observed?.caret).toMatchObject({
        variant: 'glow',
        glowIntensity: 0.9,
        animation: 'blink',
        width: 3,
      });
      expect(observed?.selectionColor).toEqual(rgba(1, 2, 3, 0.25));
    } finally {
      mounted.unmount();
    }
  });

  it('falls back to the default caret and selection outside a provider', () => {
    const mounted = mount(<Probe />);
    try {
      expect(observed?.caret).toMatchObject({
        variant: 'plain',
        animation: 'pulse',
        minOpacity: 0,
        glowRadius: 6,
        width: 2,
      });
      expect(observed?.selectionColor).toEqual(colorToken('accent', 0.35));
    } finally {
      mounted.unmount();
    }
  });
});
