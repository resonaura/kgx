/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The canvas is an add-on: the KGX renderer alone keeps the canvas box empty and warns once;
 * composing KGX_CANVAS_HOST mounts a real native canvas.
 */

import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import type { UiContentHost } from '@kgx/host';
import { CANVAS_MISSING_MESSAGE, KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { CanvasSurface, HausUiProvider } from '@kgx/ui';
import { KGX_CANVAS_HOST, KgxCanvasElement } from '../src/index.js';

const h = React.createElement;
const native = process.platform === 'darwin' && hasNativeTestRenderer;

function mount(contentHost: UiContentHost, onCanvasReady: (canvas: unknown) => void) {
  const root = createTestRoot({ width: 320, height: 240 });
  root.render(
    h(
      HausUiProvider,
      { mode: 'dark', contentHost },
      h(CanvasSurface, { id: 'surface', width: 200, height: 120, onCanvasReady }),
    ),
  );
  root.renderer.flush();
  return root;
}

describe('KGX canvas add-on', () => {
  afterEach(() => vi.restoreAllMocks());

  it.skipIf(!native)('mounts a native canvas once KGX_CANVAS_HOST is composed in', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ready: unknown[] = [];
    const root = mount({ ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST }, (c) => ready.push(c));
    try {
      expect(root.renderer.findByTestId('surface')).toBeTruthy();
      expect(ready.some((c) => c instanceof KgxCanvasElement)).toBe(true);
      expect(
        warn.mock.calls.filter(
          ([m]) => typeof m === 'string' && m.includes(CANVAS_MISSING_MESSAGE),
        ),
      ).toHaveLength(0);
    } finally {
      root.unmount();
    }
  });

  it.skipIf(!native)('keeps an empty box and warns once without the add-on', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ready: unknown[] = [];
    for (let round = 0; round < 2; round += 1) {
      const root = mount(KGX_CONTENT_HOST, (c) => ready.push(c));
      try {
        expect(root.renderer.findByTestId('surface'), `round ${round}`).toBeTruthy();
      } finally {
        root.unmount();
      }
    }
    expect(ready).toEqual([]);
    expect(
      warn.mock.calls.filter(([m]) => typeof m === 'string' && m.includes(CANVAS_MISSING_MESSAGE)),
    ).toHaveLength(1);
  });
});
