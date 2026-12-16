/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Box, KgxUiProvider, Picker } from '@kgx/ui';
import { pct, px } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;

describe('KGX native/WASM WheelPicker', () => {
  it.skipIf(!native)(
    'updates selection on option click, vertical drag, and scroll wheel in native/WASM',
    async () => {
      const testRoot = createTestRoot({ width: 520, height: 320 });
      const { renderer } = testRoot;
      const changes: string[] = [];
      try {
        testRoot.render(
          <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
            <Box
              style={{
                layout: {
                  width: pct(100),
                  padding: { top: px(16), right: px(16), bottom: px(16), left: px(16) },
                },
              }}
            >
              <Picker
                id="wheel-test"
                label="Refresh Rate"
                pickerStyle="wheel"
                defaultSelection="120"
                onSelectionChange={(val) => changes.push(val)}
                options={[
                  { value: '60', label: '60 Hz' },
                  { value: '90', label: '90 Hz' },
                  { value: '120', label: '120 Hz ProMotion' },
                  { value: '144', label: '144 Hz' },
                  { value: '240', label: '240 Hz' },
                ]}
              />
            </Box>
          </KgxUiProvider>,
        );
        renderer.flush();
        renderer.presentFrame();

        const wheel = renderer.findByTestId('wheel-test');
        expect(wheel).toBeTruthy();
        const wheelB = renderer.getElementBounds(wheel!.id)!;
        const cx = wheelB.x + wheelB.width / 2;
        const cy = wheelB.y + wheelB.height / 2;

        // 1. Click option above (90 Hz)
        renderer.nativeSimulateMouseDown(cx, cy - 38, 0);
        renderer.flush();
        renderer.nativeSimulateMouseUp(cx, cy - 38, 0);
        renderer.flush();
        expect(changes.at(-1)).toBe('90');
        await new Promise((r) => setTimeout(r, 150));

        // 2. Drag upward from center to spin down the list toward higher refresh rates
        const dragStartIdx = changes.length;
        renderer.nativeSimulateMouseDown(cx, cy, 0);
        renderer.flush();
        renderer.nativeSimulateMouseMove(cx, cy - 75, 0);
        renderer.flush();
        renderer.nativeSimulateMouseUp(cx, cy - 75, 0);
        renderer.flush();
        expect(changes.length).toBeGreaterThan(dragStartIdx);

        // 3. Drag back toward 60 Hz then verify wheel scroll down advances toward 144/240 Hz
        renderer.nativeSimulateMouseDown(cx, cy - 38, 0);
        renderer.flush();
        renderer.nativeSimulateMouseUp(cx, cy - 38, 0);
        renderer.flush();
        await new Promise((r) => setTimeout(r, 150));

        const wheelStartIdx = changes.length;
        // Negative native deltaY = scroll down -> moves wheel selection down the list
        renderer.nativeSimulateScrollWheel(cx, cy, 0, -60);
        renderer.flush();
        expect(changes.length).toBeGreaterThan(wheelStartIdx);
        const afterDown = Number(changes.at(-1));
        await new Promise((r) => setTimeout(r, 160));

        // Positive native deltaY = scroll up -> moves wheel selection up the list
        renderer.nativeSimulateScrollWheel(cx, cy, 0, 60);
        renderer.flush();
        const afterUp = Number(changes.at(-1));
        expect(afterUp).toBeLessThan(afterDown);
      } finally {
        testRoot.unmount();
      }
    },
  );
});
