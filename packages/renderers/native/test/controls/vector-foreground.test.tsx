/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider, Row, TrendChip } from '@kgx/ui';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;

describe('KGX native/WASM container foreground propagation to SVG icons', () => {
  it.skipIf(!native)(
    'inherits TrendChip success/critical/neutral foreground color onto SVG indicators',
    () => {
      const testRoot = createTestRoot({ width: 520, height: 180 });
      const { renderer } = testRoot;
      try {
        testRoot.render(
          <KgxUiProvider mode="dark" design={mizu} contentHost={KGX_CONTENT_HOST}>
            <Row gapPx={8} paddingPx={16}>
              <TrendChip trend="up">+14.2%</TrendChip>
              <TrendChip trend="neutral">0.0%</TrendChip>
              <TrendChip trend="down">-3.8%</TrendChip>
            </Row>
          </KgxUiProvider>,
        );
        renderer.flush();

        const svgs = renderer.findByType('svg');
        expect(svgs.length).toBe(3);

        const upEl = renderer.findByText('+14.2%');
        const neutralEl = renderer.findByText('0.0%');
        const downEl = renderer.findByText('-3.8%');
        expect(upEl).toBeTruthy();
        expect(neutralEl).toBeTruthy();
        expect(downEl).toBeTruthy();

        const allText = renderer.findByType('text');
        const textStyleOf = (node: NonNullable<typeof upEl>) =>
          allText.find((t) => t.id === node.parentId || t.id === node.id)?.style;

        const upColor = textStyleOf(upEl!)?.color as string;
        const neutralColor = textStyleOf(neutralEl!)?.color as string;
        const downColor = textStyleOf(downEl!)?.color as string;

        expect(upColor).toBeTruthy();
        expect(neutralColor).toBeTruthy();
        expect(downColor).toBeTruthy();
        expect(upColor).not.toBe(downColor);

        // Each TrendChip's <svg> must inherit the exact semantic color of its text label
        expect(svgs[0]!.style?.color).toBe(upColor);
        expect(svgs[1]!.style?.color).toBe(neutralColor);
        expect(svgs[2]!.style?.color).toBe(downColor);
      } finally {
        testRoot.unmount();
      }
    },
  );
});
