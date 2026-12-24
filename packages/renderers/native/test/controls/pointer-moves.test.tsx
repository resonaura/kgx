/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Box, KgxUiProvider } from '@kgx/ui';
import { SolidMaterial, colorToken, px, type UiMotionSpec } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;
const MOTION: UiMotionSpec = { initial: false, animate: { y: 0 }, durationMs: 100 };

describe.skipIf(!native)('a box that follows the pointer in the engine', () => {
  let root: ReturnType<typeof createTestRoot>;
  beforeEach(() => {
    root = createTestRoot({ width: 400, height: 300 });
  });
  afterEach(() => root.unmount());

  for (const [name, motion, reducedMotion] of [
    ['plain', undefined, false],
    ['animated', MOTION, false],
    ['animated for who wants no movement', MOTION, true],
  ] as const) {
    it(`hears moves before a press, during it and after it when ${name}`, () => {
      const log: string[] = [];
      const note = (step: string) => (event: { clientX: number; buttons: number }) =>
        void log.push(`${step} ${event.clientX} ${event.buttons}`);
      root.render(
        <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST} viewport={{ reducedMotion }}>
          <Box
            {...(motion ? { motion } : {})}
            style={{
              layout: { width: px(200), height: px(100) },
              material: new SolidMaterial(colorToken('hueBlue')),
            }}
            onPointerDownEvent={note('down')}
            onPointerMoveEvent={note('move')}
            onPointerUpEvent={note('up')}
          />
        </KgxUiProvider>,
      );
      root.renderer.nativeSimulateMouseMove(20, 20);
      root.renderer.nativeSimulateMouseDown(30, 20);
      root.renderer.nativeSimulateMouseMove(40, 20, 0);
      root.renderer.nativeSimulateMouseUp(40, 20);
      root.renderer.nativeSimulateMouseMove(50, 20);
      expect(log.map((line) => line.split(' ')[0])).toEqual(['move', 'down', 'move', 'up', 'move']);
      expect(log.filter((line) => line.startsWith('move'))).toEqual([
        'move 20 0',
        'move 40 0',
        'move 50 0',
      ]);
    });
  }
});
