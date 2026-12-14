/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import { Preview } from '../src/preview.js';

const native = hasNativeTestRenderer;

function clickCenter(
  renderer: ReturnType<typeof createTestRoot>['renderer'],
  elementId: number,
): void {
  const b = renderer.getElementBounds(elementId);
  expect(b, `Expected bounds for element ${elementId}`).toBeTruthy();
  if (!b) return;
  renderer.nativeSimulateClick(b.x + b.width / 2, b.y + b.height / 2);
  renderer.flush();
}

function measureFirstGridCards(
  renderer: ReturnType<typeof createTestRoot>['renderer'],
): readonly number[] {
  const grids = renderer
    .findByType('div')
    .filter((el) => (el.style as { display?: string } | undefined)?.display === 'grid');
  const firstGrid = grids[0];
  if (!firstGrid) return [];
  return (firstGrid.children ?? []).map((cid) =>
    Math.round(renderer.getElementBounds(cid)?.height ?? 0),
  );
}

describe('Studio native Preview layout & scrolling', () => {
  it.skipIf(!native)(
    'scrolls the right pane cleanly and keeps overview grid card heights stable without wrap-cache inflation',
    () => {
      const root = createTestRoot({ width: 1100, height: 760 });
      try {
        root.render(
          React.createElement(
            KgxUiProvider,
            { design: mizu, mode: 'dark', contentHost: KGX_CONTENT_HOST },
            React.createElement(Preview, { name: 'Mizu', variant: 'filled' }),
          ),
        );
        root.renderer.flush();

        const allGridBtn = root.renderer.findByText('All categories grid');
        expect(allGridBtn).toBeTruthy();
        if (allGridBtn) clickCenter(root.renderer, allGridBtn.id);

        // Locate right-pane scroll viewport (x > 200).
        const scrollers = root.renderer
          .findByType('div')
          .filter((el) => (el.style as { overflowY?: string } | undefined)?.overflowY === 'scroll')
          .map((el) => {
            const scrollId = (el.style as { scrollId?: string } | undefined)?.scrollId;
            return {
              id: el.id,
              scrollId,
              bounds: root.renderer.getElementBounds(el.id),
              state: scrollId ? root.renderer.getScrollState(scrollId) : null,
            };
          });

        const rightScroller = scrollers.find((s) => (s.bounds?.x ?? 0) > 200);
        expect(rightScroller).toBeTruthy();
        expect(rightScroller?.state?.maxY ?? 0).toBeGreaterThan(100);

        // Verify card heights remain compact (not poisoned to 800-995px) and do not oscillate.
        const baselineHeights = measureFirstGridCards(root.renderer);
        expect(baselineHeights.length).toBeGreaterThan(0);
        for (const h of baselineHeights) {
          expect(h).toBeGreaterThan(40);
          expect(h).toBeLessThan(450);
        }

        for (let frame = 0; frame < 4; frame++) {
          root.renderer.presentFrame();
          root.renderer.flush();
          expect(measureFirstGridCards(root.renderer)).toEqual(baselineHeights);
        }

        // Scroll right pane with mouse wheel and verify scroll offset advances.
        const beforeOffsetY = rightScroller?.state?.offsetY ?? 0;
        if (rightScroller?.bounds) {
          root.renderer.nativeSimulateScrollWheel(
            rightScroller.bounds.x + 200,
            rightScroller.bounds.y + 200,
            0,
            -240,
          );
          root.renderer.flush();
        }
        const afterState = rightScroller?.scrollId
          ? root.renderer.getScrollState(rightScroller.scrollId)
          : null;
        expect(Math.abs((afterState?.offsetY ?? 0) - beforeOffsetY)).toBeGreaterThan(20);
      } finally {
        root.unmount();
      }
    },
  );
});
